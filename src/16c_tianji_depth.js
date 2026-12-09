// ---------------------------------------------------------------- TianjiDepth: Strategy B (4K Panorama + Real-Time 2.5D Depth-Map Parallax Reprojection + Depth-Occluded Clouds)
// For Map 2 (天脊峰 / Grand Crest, style: 'alpine').
// build.js copies data/tianji_depth.jpg to dist/assets/tianji_depth.jpg for on-demand lazy-loading.
// Integration interface for 05_sky.js / 16_vista.js:
//   - Call TianjiDepth.init(gfx) outside any render pass (e.g. inside Vista.init / Vista.ensureAlpine).
//   - Bind tFarA = Vista.activeBgTex() (2048px tianji_vista.jpg) and tFarB = TianjiDepth.tex (1024x576 depth map).
//   - Include TianjiDepth.WGSL_SNIPPET in pipeSky's lib array and call tianjiDepthPhoto(d, mu, col) when M.cs.w > 1.5.
const TianjiDepth = (() => {
  const DEPTH_URL = 'assets/tianji_depth.jpg';
  const D = {
    tex: null,
    ready: false,
    w: 1024,
    h: 576,
  };
  let loading = false;

  // Create a 1x1 fallback depth texture (255 = sky/far) synchronously so tFarB is always valid before async decode finishes.
  function ensureFallback(gfx) {
    if (D.tex || !gfx) return;
    D.tex = gfx.texture({
      w: 1,
      h: 1,
      format: 'rgba8',
      filter: 'linear',
      wrap: 'clamp',
      mips: false,
      data: new Uint8Array([255, 255, 255, 255]),
    });
  }

  D.init = function (gfx) {
    if (!gfx) return;
    ensureFallback(gfx);
    if (D.ready || loading) return;
    if (typeof Image === 'undefined' || !DEPTH_URL || DEPTH_URL.startsWith('__')) return;
    loading = true;
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || 1024;
        const h = img.naturalHeight || 576;
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const px = ctx.getImageData(0, 0, w, h).data;
        // Uploaded outside any render pass; mips: false avoids genMips overhead & pass-order issues.
        D.tex = gfx.texture({
          w,
          h,
          format: 'rgba8',
          filter: 'linear',
          wrap: 'clamp',
          mips: false,
          data: new Uint8Array(px.buffer),
        });
        D.w = w;
        D.h = h;
        D.ready = true;
      } catch (e) {
        console.warn('TianjiDepth:', e);
        loading = false;
      }
    };
    img.onerror = () => { loading = false; };
    img.src = DEPTH_URL;
  };

  // Cold Smoke SSL (typed WGSL subset, WebGPU + WebGL2 compatible).
  // Expects:
  //   tFarA = 4K color panorama (data/tianji_vista.jpg)
  //   tFarB = edge-aware grayscale depth map (data/tianji_depth.jpg, sky=1.0, far=0.72..0.92, mid=0.41..0.68, near=0.12..0.37)
  //   M.ns.zw = (1 / bgW, 1 / bgH), M.fr.rgb = far sun light, M.wa.w = heavy snow overcast
  D.WGSL_SNIPPET = `
fn tjDepthNearness(dp: f32) -> f32 {
  let notSky: f32 = 1.0 - smoothstep(0.93, 0.985, dp);
  let n: f32 = saturate((0.92 - dp) / 0.80);
  return n * n * notSky;
}

fn tjCloudLayer(uvBase: vec2f, pVec: vec2f, dC: f32, panoDepth: f32, tm: f32, drift: f32, scale: vec2f, seed: vec2f, vLo: f32, vHi: f32, peakV: f32, opacity: f32, mu: f32, cloudSun: vec3f, cloudBase: vec3f) -> vec4f {
  // Soft depth test against panorama depth: clouds physically pass BEHIND nearer ridges (panoDepth < dC)
  // and IN FRONT OF distant peaks & sky (panoDepth > dC).
  let depthVis: f32 = smoothstep(dC - 0.06, dC + 0.08, panoDepth);
  if (depthVis <= 0.002) { return vec4f(0.0); }
  // Anchor each cloud plane to its own 2.5D depth parallax so clouds move coherently with ridges at depth dC.
  let nC: f32 = tjDepthNearness(dC);
  let cuv: vec2f = uvBase + pVec * nC;
  // Tight altitude band so clouds form delicate orographic mountain wisps (zero blanket fog).
  let vBand: f32 = smoothstep(vLo, peakV, cuv.y) * (1.0 - smoothstep(peakV, vHi, cuv.y));
  if (vBand <= 0.002) { return vec4f(0.0); }
  // Domain-warped 2-octave translucent wisp noise drifting horizontally on alpine winds.
  let q: vec2f = vec2f(cuv.x * scale.x - tm * drift, cuv.y * scale.y) + seed;
  let w: f32 = vnoise2(q * 0.55 + vec2f(tm * drift * 0.25, 1.7));
  let n1: f32 = fbm2(q + vec2f(w * 0.45, -w * 0.22));
  let n2: f32 = vnoise2(q * 2.15 + vec2f(-tm * drift * 0.40, 3.9));
  let rawD: f32 = n1 * 0.68 + n2 * 0.32;
  let dens: f32 = smoothstep(0.56, 0.84, rawD) * vBand;
  if (dens <= 0.002) { return vec4f(0.0); }
  // Sun silver-lining on thin sunlit rims + bright upper crest lighting.
  let rim: f32 = smoothstep(0.04, 0.40, dens) * (1.0 - smoothstep(0.40, 0.88, dens));
  let silver: f32 = rim * (0.35 + 1.45 * hg(mu, 0.72)) * U.sunDir.w;
  let litF: f32 = saturate(smoothstep(0.52, 0.82, n1) + (peakV - cuv.y) * 2.2);
  let col: vec3f = mix(cloudBase, cloudSun, litF) + M.fr.rgb * (silver * 0.85);
  let a: f32 = saturate(dens * depthVis * opacity);
  return vec4f(col, a);
}

fn tianjiDepthPhoto(d: vec3f, mu: f32, colIn: vec3f) -> vec3f {
  let az: f32 = atan2(d.x, -d.z);
  let el: f32 = atan2(d.y, max(length(d.xz), 1e-4));

  // Floating-origin-safe world coordinates: U.origin.xyz is mod 1024, so frequencies in multiples of
  // 2*PI / 1024 (0.006135923 rad/m) are 100% continuous with zero jumps across origin shifts.
  let TAU_1024: f32 = 0.006135923;
  let wx: f32 = U.origin.x + U.camPos.x;
  let wy: f32 = U.origin.y + U.camPos.y;
  let wz: f32 = U.origin.z + U.camPos.z;

  // Descent progress from forward travel (-z) and vertical altitude drop (-y), smoothly bounded in [0, 1].
  let descZ: f32 = 0.5 - 0.5 * cos((-wz) * TAU_1024);
  let descY: f32 = 0.5 - 0.5 * cos((-wy) * TAU_1024 * 2.0);
  let desc: f32 = 0.65 * descZ + 0.35 * descY;
  // Lateral carving shift driven by real skier lateral position (x) + subtle body lean feel.
  let carve: f32 = sin(wx * TAU_1024 * 3.0) * 0.85 + clamp(U.misc.y, -1.0, 1.0) * 0.15;

  // Base panoramic projection with a safe zoom margin so parallax never exposes border clamps.
  let zoom: f32 = 1.06 + 0.09 * desc;
  let azDrift: f32 = 0.018 * sin((-wz) * TAU_1024 * 0.5);
  let u0: f32 = ((az - azDrift) / (1.84 / zoom)) + 0.5;
  let v0: f32 = ((0.295 - el) / (0.76 / zoom));

  let uEdge: f32 = smoothstep(-0.02, 0.10, u0) * (1.0 - smoothstep(0.90, 1.02, u0));
  let vTop: f32 = smoothstep(-0.04, 0.16, v0);
  let mask: f32 = uEdge * vTop;
  if (mask <= 0.001) { return colIn; }

  let uv0: vec2f = clamp(vec2f(u0, v0), vec2f(0.004), vec2f(0.996));

  // 2.5D parallax displacement vector (applied scaled by quadratic nearness = 0 for sky, max for near foothills):
  // - Nearer valley ridges shift noticeably faster during lateral carving (x) and expand/rise during descent (y, z).
  // - Distant Teton/Fitz Roy peaks barely move; sky pixels have nearness=0 so sky edges never tear or swim.
  let pVec: vec2f = vec2f(
    0.036 * carve + (uv0.x - 0.5) * (0.055 * desc),
    -0.028 * desc + (uv0.y - 0.32) * (0.042 * desc)
  );

  // 2-step iterative depth-guided UV reprojection:
  let d0: f32 = texLod(tFarB, uv0, 0.0).r;
  let n0: f32 = tjDepthNearness(d0);
  let uv1: vec2f = clamp(uv0 + pVec * (n0 * 0.5), vec2f(0.003), vec2f(0.997));
  let d1: f32 = texLod(tFarB, uv1, 0.0).r;
  // Prevent sky pixels from pulling mountain silhouette pixels across the skyline boundary.
  let isSky0: f32 = smoothstep(0.93, 0.985, d0);
  let dRef: f32 = mix(min(d0, d1), d0, isSky0);
  let n1: f32 = tjDepthNearness(dRef);
  let uvP: vec2f = clamp(uv0 + pVec * n1, vec2f(0.003), vec2f(0.997));
  let panoDepth: f32 = texLod(tFarB, uvP, 0.0).r;

  // Crisp GPU unsharp-mask sampling on the 4K panoramic vista so granite crags & snow crests stay razor-sharp.
  let rawC: vec3f = texLod(tFarA, uvP, 0.0).rgb;
  let ts: vec2f = M.ns.zw;
  let blur4: vec3f = 0.25 * (
    texLod(tFarA, uvP + vec2f(ts.x, 0.0), 0.0).rgb +
    texLod(tFarA, uvP - vec2f(ts.x, 0.0), 0.0).rgb +
    texLod(tFarA, uvP + vec2f(0.0, ts.y), 0.0).rgb +
    texLod(tFarA, uvP - vec2f(0.0, ts.y), 0.0).rgb
  );
  let raw: vec3f = clamp(rawC + (rawC - blur4) * 0.25, vec3f(0.0), vec3f(1.0));

  // Decode sRGB & match scene sun/sky/twilight lighting while preserving native 4K winter photography grading.
  var c: vec3f = pow(max(raw, vec3f(0.0)), vec3f(2.05));
  let dayK: f32 = U.sunDir.w;
  let sunNorm: vec3f = U.sunCol.rgb / max(luma(U.sunCol.rgb), 0.05);
  let dayExp: f32 = 0.62 + 0.56 * saturate(luma(M.fr.rgb) * 0.28 + 0.44);
  let litTint: vec3f = mix(U.ambSky.rgb * 0.52 + vec3f(0.012, 0.018, 0.036), mix(vec3f(1.0), sunNorm, 0.28) * dayExp, dayK);
  let twiTint: vec3f = vec3f(1.0, 1.0, 1.0) + U.twi.rgb * 0.35;
  c = c * litTint * twiTint * 1.38;

  // Depth-aware high-altitude aerial perspective (crisp blue lift on distant peaks only; zero blanket fog).
  let hd: vec3f = normalize(vec3f(d.x, max(d.y, -0.02) * 0.4 + 0.03, d.z));
  let airCol: vec3f = skyLut(hd) + U.sunCol.rgb * (hg(mu, 0.72) * 0.55 + hg(mu, 0.2) * 0.15) * 0.25;
  let farAir: f32 = smoothstep(0.45, 0.92, panoDepth) * (1.0 - smoothstep(0.93, 0.985, panoDepth));
  c = mix(c, airCol, (0.02 + 0.05 * farAir) * dayK);

  // Depth-Occluded Volumetric Cloud Wisps at 3 explicit depth planes (dC = 0.78, 0.58, 0.38):
  // Composited back-to-front so far wisps pass behind mid ridges and mid wisps pass behind near foothills!
  let tm: f32 = U.camPos.w;
  let cloudSun: vec3f = vec3f(1.0, 0.99, 0.97) * (M.fr.rgb * (0.68 + 0.65 * hg(mu, 0.62)) + U.ambSky.rgb * 1.32);
  let cloudBase: vec3f = U.ambSky.rgb * vec3f(0.82, 0.90, 1.08) * 1.04 + M.fr.rgb * 0.22;

  // Plane 1 (FAR, dC = 0.78): high peak banner clouds drifting behind mid ridges & weaving past distant spires
  let cFar: vec4f = tjCloudLayer(uv0, pVec, 0.78, panoDepth, tm, 0.0055, vec2f(6.5, 16.0), vec2f(1.3, 2.7), 0.16, 0.48, 0.31, 0.66, mu, cloudSun, cloudBase);
  c = mix(c, cFar.rgb, cFar.a);

  // Plane 2 (MID, dC = 0.58): translucent mid-mountain ribbons floating in front of far peaks, occluded by nearer ridges
  let cMid: vec4f = tjCloudLayer(uv0, pVec, 0.58, panoDepth, tm, 0.0105, vec2f(7.8, 19.0), vec2f(9.2, 5.4), 0.34, 0.64, 0.49, 0.62, mu, cloudSun, cloudBase);
  c = mix(c, cMid.rgb, cMid.a);

  // Plane 3 (NEAR-MID, dC = 0.38): delicate lower-slope wisps drifting across upper foothills, occluded by foreground shoulders
  let cNear: vec4f = tjCloudLayer(uv0, pVec, 0.38, panoDepth, tm, 0.0160, vec2f(9.5, 22.0), vec2f(4.8, 8.1), 0.52, 0.76, 0.64, 0.46, mu, cloudSun, cloudBase);
  c = mix(c, cNear.rgb, cNear.a);

  // Blend cleanly into overcast only during heavy snow weather
  c = mix(c, vistaHaze(d), M.wa.w * 0.82);
  return mix(colIn, c, mask);
}
`;

  return D;
})();
