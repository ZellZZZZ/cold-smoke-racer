// ---------------------------------------------------------------- TianjiProc3D (Strategy A):
// Pure-code, zero-image-dependency real-time 3D raymarched Grand Teton alpine massif
// with true 3D perspective parallax & depth-interleaved volumetric mountain clouds.
// Wired into Sky's pipeSky (05_sky.js) for Course.style === 'alpine' (alpbg === 'a').
const TianjiProc3D = (() => {
  const WGSL_FN = `
// ---- TianjiProc3D: fast ridged multifractal using shared tiling noise texture tDetail ----
fn tjRidgeOct(p: vec2f, lod: f32) -> f32 {
  let n: f32 = texLod(tDetail, p, lod).z;
  let r: f32 = 1.0 - abs(n * 2.0 - 1.0);
  return r * r;
}

// Winding glacial valley centerline (km, -z is downhill forward)
fn tjValleyX(z: f32) -> f32 {
  return 1.15 * sin(z * 0.16 + 0.35) + 0.45 * sin(z * 0.37 + 1.80);
}

// Winding glacial river inside the valley floor
fn tjRiverX(z: f32) -> f32 {
  return tjValleyX(z) + 0.32 * sin(z * 0.48 + 0.90) + 0.14 * sin(z * 1.15 - 0.60);
}

// Fast 3-octave domain-warped ridged alpine heightfield (in km, relative to summit eye y=0)
// Used during raymarching & sun shadow marching.
fn tjHeight(p: vec2f) -> f32 {
  let r: f32 = length(p);
  let az: f32 = atan2(p.x, -p.y);
  let u: f32 = p.x - tjValleyX(p.y);
  let au: f32 = abs(u);

  // Domain warp for organic folded gneiss/granite ridges
  let wv: vec2f = texLod(tDetail, p * 0.011 + vec2f(0.17, 0.63), 2.0).xy - vec2f(0.5, 0.5);
  let q: vec2f = p + wv * 2.8;

  // 3-octave weighted ridged multifractal (rotated octaves prevent axis alignment)
  let r0: f32 = tjRidgeOct(q * 0.026 + vec2f(0.11, 0.27), 1.5);
  let w1: f32 = clamp(r0 * 1.75 + 0.18, 0.0, 1.0);
  let q1: vec2f = vec2f(q.x * 0.80 - q.y * 0.60, q.x * 0.60 + q.y * 0.80);
  let r1: f32 = tjRidgeOct(q1 * 0.058 + vec2f(0.43, 0.19), 1.0) * w1;
  let w2: f32 = clamp(r1 * 1.85 + 0.14, 0.0, 1.0);
  let q2: vec2f = vec2f(q.x * 0.60 + q.y * 0.80, -q.x * 0.80 + q.y * 0.60);
  let r2: f32 = tjRidgeOct(q2 * 0.125 + vec2f(0.71, 0.52), 0.5) * w2;
  let ridge: f32 = r0 * 0.58 + r1 * 0.29 + r2 * 0.13;

  // Deep U-shaped glacial valley floor (-1.12 to -1.26 km)
  let floorY: f32 = -1.12 - 0.12 * smoothstep(2.0, 16.0, r);

  // Layer 1: Near forested foothills & dramatic valley spurs (3..10 km) — strong 3D carving parallax!
  let spurEnv: f32 = smoothstep(1.05, 6.2, au) * smoothstep(1.8, 5.2, r);
  let sideWall: f32 = spurEnv * (0.42 + 1.18 * pow(max(ridge, 0.001), 1.30));

  // Layer 2: Iconic Grand Teton / Cathedral granite horns & cirques (11..26 km)
  // Asymmetric skyline: Grand Horn left-center, Twin Spires right-center, flanking bastions, open central glacial pass
  let dGrand: f32 = (az + 0.23) / 0.19;
  let dTwin: f32 = (az - 0.25) / 0.18;
  let dWest: f32 = (az + 0.64) / 0.23;
  let dEast: f32 = (az - 0.62) / 0.22;
  let dPass: f32 = (az - 0.01) / 0.10;
  let spireEnv: f32 = 0.34
    + 0.82 * exp(-dGrand * dGrand)
    + 0.74 * exp(-dTwin * dTwin)
    + 0.44 * exp(-dWest * dWest)
    + 0.42 * exp(-dEast * dEast)
    - 0.24 * exp(-dPass * dPass);
  // Concave glacial horn profile: sharp pyramidal peaks rising 1.5..3.4 km above the valley floor
  let hornShape: f32 = pow(max(ridge, 0.001), 1.58);
  let massif: f32 = smoothstep(10.5, 21.5, r) * spireEnv * hornShape * 3.55;

  // Layer 3: Distant secondary alpine back-range peeking through the central pass (23..42 km)
  let dBack: f32 = az / 0.42;
  let backEnv: f32 = 0.52 + 0.48 * exp(-dBack * dBack);
  let backRange: f32 = smoothstep(22.0, 36.0, r) * backEnv * pow(max(ridge, 0.001), 1.45) * 3.90;

  // Gentle moraine hummocks on the valley floor + carved glacial lake basin (r = 8.5..13.5 km)
  let valleyMask: f32 = 1.0 - smoothstep(1.2, 4.8, au);
  let moraine: f32 = valleyMask * (texLod(tDetail, p * 0.09 + vec2f(0.31, 0.77), 1.0).z - 0.45) * 0.12;
  let lakeDist: f32 = length(vec2f((u - 0.12) * 1.15, (r - 11.2) * 0.42));
  let inLake: f32 = 1.0 - smoothstep(0.75, 1.35, lakeDist);

  // Combine + subtle Earth curvature (-r^2 / 2R)
  let hRaw: f32 = floorY + sideWall + max(massif, backRange) + moraine * (1.0 - inLake) - inLake * 0.035 - r * r * 0.000078;
  // Soft elevation cap so razor-sharp spires stay framed cleanly inside the alpine sky
  let maxH: f32 = r * 0.168;
  return select(hRaw, maxH + (hRaw - maxH) * 0.14, hRaw > maxH);
}

// High-detail height evaluation at the hit point (adds crisp granite couloirs, strata & rock crags)
fn tjHeightDetail(p: vec2f, baseH: f32, dist: f32) -> f32 {
  let lod: f32 = clamp(log2(max(dist * 0.12, 1.0)), 0.0, 3.0);
  let f0: f32 = tjRidgeOct(p * 0.28 + vec2f(0.19, 0.83), lod);
  let f1: f32 = texLod(tDetail, p * 0.65 + vec2f(0.61, 0.29), lod).z - 0.5;
  let amp: f32 = 0.042 * smoothstep(-0.95, 0.15, baseH) * (1.0 - smoothstep(26.0, 42.0, dist));
  return baseH + (f0 * 0.65 + f1 * 0.35) * amp;
}

// 4-step fast 3D self-shadow march toward the sun
fn tjSunShadow(hp: vec3f, sunDir: vec3f) -> f32 {
  if (sunDir.y <= 0.01) { return 0.0; }
  var sh: f32 = 1.0;
  let s0: f32 = 0.32;
  let p0: vec3f = hp + sunDir * s0;
  sh = min(sh, smoothstep(-0.04, 0.08, (p0.y - tjHeight(p0.xz)) / s0));
  let s1: f32 = 0.95;
  let p1: vec3f = hp + sunDir * s1;
  sh = min(sh, smoothstep(-0.035, 0.075, (p1.y - tjHeight(p1.xz)) / s1));
  let s2: f32 = 2.40;
  let p2: vec3f = hp + sunDir * s2;
  sh = min(sh, smoothstep(-0.03, 0.07, (p2.y - tjHeight(p2.xz)) / s2));
  let s3: f32 = 5.20;
  let p3: vec3f = hp + sunDir * s3;
  sh = min(sh, smoothstep(-0.025, 0.065, (p3.y - tjHeight(p3.xz)) / s3));
  return saturate(sh);
}

// Volumetric 3D mountain cloud layer evaluated at a real 3D distance along the view ray.
// Returns vec4f(litColor, alpha), smoothly depth-tested against terrain hitDist!
fn tjCloudLayer(
  ro: vec3f,
  d: vec3f,
  mu: f32,
  hitDist: f32,
  cDist: f32,
  yMin: f32,
  yMax: f32,
  freq: vec2f,
  drift: vec2f,
  thresh: f32,
  maxAlpha: f32,
  depthSoft: f32,
  seedOff: vec2f
) -> vec4f {
  // Depth-interleaving test: clouds occlude smoothly BEHIND nearer ridges (hitDist < cDist)
  // and float IN FRONT OF farther peaks & open sky (hitDist > cDist).
  let depthVis: f32 = smoothstep(cDist - depthSoft, cDist + depthSoft * 0.85, hitDist);
  if (depthVis <= 0.002) { return vec4f(0.0); }

  let cp: vec3f = ro + d * cDist;
  // Vertical altitude band envelope (discrete mid-slope & peak-banner clouds, never valley soup)
  let bandLo: f32 = smoothstep(yMin, yMin + (yMax - yMin) * 0.30, cp.y);
  let bandHi: f32 = 1.0 - smoothstep(yMax - (yMax - yMin) * 0.35, yMax, cp.y);
  let altMask: f32 = bandLo * bandHi;
  if (altMask <= 0.003) { return vec4f(0.0); }

  // Horizontal wind-sheared 3D cloud coordinates (billowing lenticular / alpine cumulus patches)
  let tm: f32 = U.camPos.w;
  let uvA: vec2f = vec2f(cp.x * freq.x + cp.z * freq.x * 0.28, cp.y * freq.y) + drift * tm + seedOff;
  let nA: f32 = texLod(tDetail, uvA, 0.8).z;
  let uvB: vec2f = vec2f(cp.x * freq.x * 2.15 - cp.z * freq.x * 0.45, cp.y * freq.y * 1.95) + drift * (tm * 1.35) + seedOff * 1.7 + vec2f(0.37, 0.71);
  let nB: f32 = texLod(tDetail, uvB, 0.5).z;
  let uvC: vec2f = uvA * 0.42 + vec2f(0.61, 0.19) + drift * (tm * 0.45);
  let macroPatch: f32 = texLod(tDetail, uvC, 1.5).z;

  // Sculpted isolated puffs with clear blue sky & crisp mountain gaps between them
  let rawD: f32 = nA * 0.56 + nB * 0.28 + macroPatch * 0.16;
  let dens: f32 = smoothstep(thresh, thresh + 0.26, rawD) * altMask;
  if (dens <= 0.003) { return vec4f(0.0); }

  // 1-step directional self-shadowing toward sun for crisp 3D volume & sunlit silver-lining
  let sunStep: vec3f = U.sunDir.xyz * (0.45 + cDist * 0.035);
  let cpSun: vec3f = cp + sunStep;
  let uvSun: vec2f = vec2f(cpSun.x * freq.x + cpSun.z * freq.x * 0.28, cpSun.y * freq.y) + drift * tm + seedOff;
  let densSun: f32 = smoothstep(thresh, thresh + 0.26, texLod(tDetail, uvSun, 1.0).z * 0.72 + macroPatch * 0.28);
  let selfLit: f32 = exp(-max(densSun - dens * 0.35, 0.0) * 3.4 - dens * 0.85);

  // Height gradient inside puff (brighter tops, cooler alpine-sky undersides)
  let topGrad: f32 = saturate((cp.y - yMin) / max(yMax - yMin, 0.05));
  let hgFwd: f32 = hg(mu, 0.76) * 1.45 + hg(mu, 0.24) * 0.45;
  // Crisp sunlit silver-lining along thin edges & forward-scattered rims
  let rim: f32 = (1.0 - dens * 0.62) * (0.45 + 0.55 * selfLit);
  let silver: vec3f = M.fr.rgb * (0.72 * selfLit + hgFwd * rim * 0.95);
  let skyFill: vec3f = U.ambSky.rgb * vec3f(0.84, 0.94, 1.18) * (0.78 + 0.42 * topGrad) + U.ambGnd.rgb * 0.18;
  let baseDark: vec3f = U.ambSky.rgb * vec3f(0.62, 0.74, 1.02) * 0.82 + M.fr.rgb * 0.14;
  var cloudCol: vec3f = mix(baseDark, silver + skyFill, saturate(0.28 + 0.72 * selfLit * (0.55 + 0.45 * topGrad)));

  // Subtle high-altitude aerial tint with distance (crisp, never milky)
  let cHaze: vec3f = mix(vistaHaze(d), vistaHaze(d) * vec3f(0.78, 0.93, 1.18), 0.45 * U.sunDir.w * (1.0 - M.wa.w));
  cloudCol = mix(cHaze, cloudCol, exp(-cDist / 58.0));

  let alpha: f32 = dens * maxAlpha * depthVis;
  return vec4f(cloudCol, alpha);
}

// ---- Main entry point for Strategy A (Pure-Code 3D Raymarched Alpine Vista + Volumetric Clouds) ----
fn tianjiProc3D(d: vec3f, mu: f32, colIn: vec3f) -> vec3f {
  // Fast early-out for zenith sky well above all peaks and mountain clouds
  if (d.y > 0.26) { return colIn; }

  // Real moving 3D camera origin in km (unwraps Render.origin.y mod-1024 for smooth downhill drop)
  let oy: f32 = select(U.origin.y, U.origin.y - 1024.0, U.origin.y > 64.0);
  let camX: f32 = (U.origin.x + U.camPos.x) * 0.001;
  let camY: f32 = clamp((oy + U.camPos.y) * 0.001, -0.85, 0.25);
  let camZ: f32 = (U.origin.z + U.camPos.z) * 0.001;
  // Tactile true 3D perspective parallax: nearer valley ridges shift much faster than 25 km spires
  let ro: vec3f = vec3f(camX * 1.60, camY * 0.45, camZ * 1.35);

  // ---- 1. True 3D Raymarching of the Grand Teton Alpine Range (30 exponential steps + 5 binary refinement) ----
  var hit: bool = false;
  var hitDist: f32 = 90.0;
  var hitH: f32 = 0.0;

  if (d.y < 0.20) {
    let tMin: f32 = 1.60;
    let kStep: f32 = 0.11047; // exp(30 * 0.11047) * 1.60 ~= 44.0 km
    var tPrev: f32 = tMin;
    var hPrev: f32 = (ro.y + d.y * tMin) - tjHeight(ro.xz + d.xz * tMin);

    for (var i: i32 = 1; i <= 30; i++) {
      let t: f32 = tMin * exp(f32(i) * kStep);
      let p: vec3f = ro + d * t;
      let terrH: f32 = tjHeight(p.xz);
      let diff: f32 = p.y - terrH;
      if (diff <= 0.0) {
        // 5-iteration binary search refinement for razor-sharp, band-free ridge silhouettes
        var lo: f32 = tPrev;
        var hi: f32 = t;
        for (var j: i32 = 0; j < 5; j++) {
          let mid: f32 = 0.5 * (lo + hi);
          let pm: vec3f = ro + d * mid;
          let hm: f32 = tjHeight(pm.xz);
          if (pm.y - hm <= 0.0) {
            hi = mid;
            hitH = hm;
          } else {
            lo = mid;
          }
        }
        hitDist = 0.5 * (lo + hi);
        hit = true;
        break;
      }
      tPrev = t;
      hPrev = diff;
    }
  }

  var col: vec3f = colIn;

  // ---- 2. Photorealistic 3D Alpine Surface Shading ----
  if (hit) {
    let hp: vec3f = ro + d * hitDist;
    let eps: f32 = clamp(hitDist * 0.0022, 0.014, 0.085);
    let hC: f32 = tjHeightDetail(hp.xz, hitH, hitDist);
    let hX: f32 = tjHeightDetail(hp.xz + vec2f(eps, 0.0), tjHeight(hp.xz + vec2f(eps, 0.0)), hitDist);
    let hZ: f32 = tjHeightDetail(hp.xz + vec2f(0.0, eps), tjHeight(hp.xz + vec2f(0.0, eps)), hitDist);
    let N: vec3f = normalize(vec3f(hC - hX, eps, hC - hZ));

    let L: vec3f = U.sunDir.xyz;
    let ndl: f32 = dot(N, L);
    let sh: f32 = tjSunShadow(vec3f(hp.x, hC + 0.015, hp.z), L);

    // High-contrast alpine lighting: crisp sunlit snow + deep sapphire sky fill in shadows
    let amb: vec3f = U.ambSky.rgb * vec3f(0.86, 1.00, 1.30) * (1.05 + 0.85 * N.y)
      + U.ambGnd.rgb * (0.34 - 0.22 * N.y)
      + twiLight(N) * 0.45;

    // Fine granite fracture & wind-scoured snowfield modulation
    let rkGrain: f32 = texLod(tDetail, hp.xz * 0.48 + vec2f(0.23, 0.67), 0.5).z * 0.65
      + texLod(tDetail, hp.xz * 1.45 + vec2f(0.71, 0.14), 0.0).z * 0.35;
    let strata: f32 = texLod(tDetail, vec2f(hp.x * 0.35 + hp.z * 0.35, hC * 4.2), 0.5).z;

    // Sheer charcoal-granite walls vs wind-blown snow ledges & couloirs
    // Steep faces (low N.y) expose dark granite; ledges, bowls & gentler ridges hold bright snow
    let snowLineSlope: f32 = N.y + (rkGrain - 0.5) * 0.22 + (strata - 0.5) * 0.10;
    let rockMask: f32 = 1.0 - smoothstep(0.58, 0.84, snowLineSlope);

    let snowAlb: vec3f = vec3f(0.95, 0.98, 1.00);
    let rockAlb: vec3f = mix(vec3f(0.075, 0.092, 0.130), vec3f(0.155, 0.175, 0.215), rkGrain * 0.65 + strata * 0.35);

    let snowLit: vec3f = snowAlb * (M.fr.rgb * 1.18 * saturate((ndl + 0.14) / 1.14) * sh + amb);
    let rockLit: vec3f = rockAlb * (M.fr.rgb * 1.08 * saturate(ndl) * sh + amb * 0.92);
    var surf: vec3f = mix(snowLit, rockLit, rockMask);

    // Glacial turquoise alpine lake & winding river in the deep valley floor
    let rHp: f32 = length(hp.xz);
    let uVal: f32 = hp.x - tjValleyX(hp.z);
    let lakeDist: f32 = length(vec2f((uVal - 0.12) * 1.15, (rHp - 11.2) * 0.42));
    let lakeN: f32 = (texLod(tDetail, hp.xz * 0.55 + vec2f(0.14, 0.48), 1.0).z - 0.5) * 0.24;
    let isLake: f32 = (1.0 - smoothstep(0.78, 1.12, lakeDist + lakeN)) * smoothstep(0.86, 0.96, N.y);
    let rivDist: f32 = abs(hp.x - tjRiverX(hp.z));
    let rivW: f32 = 0.045 + 0.025 * texLod(tDetail, hp.xz * 0.7, 1.0).z;
    let isRiver: f32 = (1.0 - smoothstep(rivW * 0.5, rivW * 1.35, rivDist)) * (1.0 - smoothstep(10.5, 16.5, rHp)) * smoothstep(0.84, 0.95, N.y);
    let waterMask: f32 = max(isLake, isRiver);

    // Dark subalpine conifer forest carpet along lower valley slopes & foothills (below timberline)
    let treeNoise: f32 = (texLod(tDetail, hp.xz * 0.24 + vec2f(0.51, 0.19), 1.0).z - 0.5) * 0.28;
    let belowTreeline: f32 = 1.0 - smoothstep(-0.78, -0.34, hC + treeNoise);
    let forestSlope: f32 = smoothstep(0.68, 0.86, N.y);
    let bankClear: f32 = smoothstep(rivW * 1.8, rivW * 5.0, rivDist) * smoothstep(0.92, 1.42, lakeDist + lakeN * 0.7);
    let standN: f32 = texLod(tDetail, hp.xz * 0.42 + vec2f(0.31, 0.82), 0.5).z * 0.62
      + texLod(tDetail, hp.xz * 1.35 + vec2f(0.77, 0.22), 0.0).z * 0.38;
    let forestCov: f32 = belowTreeline * forestSlope * bankClear * smoothstep(0.32, 0.64, standN) * (1.0 - waterMask);

    if (forestCov > 0.01) {
      let canopy: f32 = texLod(tDetail, hp.xz * 2.2 + vec2f(0.41, 0.13), 0.5).z;
      let pineAlb: vec3f = mix(vec3f(0.020, 0.052, 0.046), vec3f(0.052, 0.102, 0.076), canopy);
      let pineLit: vec3f = pineAlb * (M.fr.rgb * saturate(ndl * 0.75 + 0.18) * sh + amb * 0.74) * (0.68 + 0.32 * canopy);
      surf = mix(surf, pineLit, forestCov * 0.92);
    }

    if (waterMask > 0.01) {
      let wave: f32 = texLod(tDetail, hp.xz * 2.4 + vec2f(U.camPos.w * 0.025, -U.camPos.w * 0.012), 0.5).z;
      let skyRef: vec3f = skyLut(normalize(vec3f(d.x, max(-d.y * 0.65, 0.08), d.z)));
      let halfV: vec3f = normalize(L - d);
      let wN: vec3f = normalize(vec3f((wave - 0.5) * 0.11, 1.0, (wave - 0.5) * 0.11));
      let glint: f32 = pow(saturate(dot(halfV, wN)), 52.0) * sh;
      let turq: vec3f = vec3f(0.055, 0.30, 0.46) * (amb * 1.05 + M.fr.rgb * 0.52 * sh);
      let waterCol: vec3f = mix(turq, skyRef * vec3f(0.76, 0.96, 1.15), 0.40 + 0.14 * wave) + M.fr.rgb * (glint * 2.4);
      surf = mix(surf, waterCol, waterMask * 0.94);
    }

    // Crisp high-altitude cobalt aerial perspective (NO milky blanket fog!)
    let baseHaze: vec3f = vistaHaze(d);
    let alpHaze: vec3f = mix(baseHaze, baseHaze * vec3f(0.74, 0.91, 1.22), 0.58 * U.sunDir.w * (1.0 - M.wa.w));
    // Slight extra clarity at high summit elevation, subtle cool depth in deep valley floor
    let altClear: f32 = 1.0 + 0.35 * smoothstep(-1.1, 0.8, hC);
    let trans: f32 = exp(-hitDist / (54.0 * altClear));
    surf = mix(alpHaze, surf, trans);

    // Smooth blend at far horizon edge so distant range never pops
    let farFade: f32 = 1.0 - smoothstep(38.5, 43.5, hitDist);
    col = mix(colIn, surf, farFade);
  }

  // ---- 3. True 3D Depth-Interleaved Volumetric Mountain Clouds (Back-to-Front: 16 km -> 9 km -> 4.2 km) ----
  // Fade mountain clouds gently out during heavy snowstorm overcast
  let cloudVisK: f32 = 1.0 - M.wa.w * 0.78;
  if (cloudVisK > 0.01) {
    // Layer 3 (FAR, 16.0 km): High peak banner & leeward wisps — pass BEHIND nearer ridges, float IN FRONT OF 20..35 km spires!
    let cFar: vec4f = tjCloudLayer(
      ro, d, mu, hitDist,
      16.0, 0.05, 2.35,
      vec2f(0.036, 0.24), vec2f(-0.0042, 0.0005),
      0.56, 0.74 * cloudVisK, 1.80, vec2f(0.13, 0.41)
    );
    col = mix(col, cFar.rgb, cFar.a);

    // Layer 2 (MID, 9.0 km): Half-mountain sculpted alpine puffs — occluded by near 3..8 km spurs, drifting across Grand Teton flanks!
    let cMid: vec4f = tjCloudLayer(
      ro, d, mu, hitDist,
      9.0, -0.62, 0.88,
      vec2f(0.052, 0.34), vec2f(-0.0068, 0.0008),
      0.58, 0.72 * cloudVisK, 1.25, vec2f(0.57, 0.23)
    );
    col = mix(col, cMid.rgb, cMid.a);

    // Layer 1 (NEAR, 4.2 km): Delicate valley-shoulder wisps — wrap softly in front of mid ridges & around near spurs!
    let cNear: vec4f = tjCloudLayer(
      ro, d, mu, hitDist,
      4.2, -0.82, 0.22,
      vec2f(0.078, 0.46), vec2f(-0.0105, 0.0012),
      0.64, 0.56 * cloudVisK, 0.75, vec2f(0.83, 0.67)
    );
    col = mix(col, cNear.rgb, cNear.a);
  }

  // Blend cleanly into overcast only during heavy snow weather
  col = mix(col, vistaHaze(d), M.wa.w * 0.75);
  return col;
}
`;

  return { WGSL_FN };
})();
