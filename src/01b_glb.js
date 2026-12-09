// ---------------------------------------------------------------- lightweight glTF 2.0 (.glb) loader & PBR + IBL static/prop renderer
// Zero dependencies. Parses standard binary .glb files (meshes, hierarchy transforms, embedded Albedo / Normal / Metallic-Roughness
// PBR textures) and renders them with Cold Smoke's GGX PBR + Sky/Snow IBL lighting, shadows, and atmospheric fog.
//
// Usage:
//   const model = await GLB.load(gfx, 'assets/cabin.glb');          // or GLB.parse(gfx, arrayBuffer)
//   GLB.draw(model, worldMat4, shadowTex, skyTex);                  // draw with full PBR + IBL + shadows + fog
//   GLB.drawShadow(model, worldMat4);                               // cast into shadow map

const GLB = (() => {
  const MAGIC = 0x46546C67; // 'glTF'
  const CHUNK_JSON = 0x4E4F534A;
  const CHUNK_BIN  = 0x004E4942;
  const COMP_SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const TYPE_NUMS  = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

  let pbrPipe = null, shadowPipe = null, glassPipe = null, defWhite = null, defNrm = null, defOrm = null, curGfx = null;

  function ensurePipelines(gfx) {
    if (pbrPipe && curGfx === gfx) return;
    curGfx = gfx;
    defWhite = gfx.texture({ w: 1, h: 1, format: 'rgba8', data: new Uint8Array([255, 255, 255, 255]), filter: 'linear', wrap: 'repeat' });
    defNrm   = gfx.texture({ w: 1, h: 1, format: 'rgba8', data: new Uint8Array([128, 128, 255, 255]), filter: 'linear', wrap: 'repeat' });
    defOrm   = gfx.texture({ w: 1, h: 1, format: 'rgba8', data: new Uint8Array([255, 180, 0, 255]),   filter: 'linear', wrap: 'repeat' });

    const BUFS = [{ attrs: [['pos', 'vec3f'], ['nrm', 'vec3f'], ['uv', 'vec2f']] }];
    pbrPipe = gfx.pipeline({
      name: 'glbPBR',
      lib: [SL.common, SL.fog, SL.shadow],
      buffers: BUFS,
      varyings: { wp: 'vec3f', nrm: 'vec3f', uv: 'vec2f' },
      uniforms: { m0: 'vec4f', m1: 'vec4f', m2: 'vec4f', m3: 'vec4f', pbr: 'vec4f', base: 'vec4f', env: 'vec4f' },
      textures: { tAlb: '2d', tNrm: '2d', tOrm: '2d', tShadow: 'shadow', tSky: '2d' },
      vs: `fn vert(a: VIn) -> VOut {
        var v: VOut;
        let W: mat4x4f = mat4x4f(M.m0, M.m1, M.m2, M.m3);
        let wp: vec4f = W * vec4f(a.pos, 1.0);
        v.wp = wp.xyz;
        v.nrm = normalize((W * vec4f(a.nrm, 0.0)).xyz);
        v.uv = a.uv;
        v.clip = U.viewProj * wp;
        return v;
      }`,
      fs: `fn frag(v: VOut) -> FOut {
        var o: FOut;
        let ts: vec4f = tex(tAlb, v.uv);
        if (ts.a * M.base.a < 0.35) { discard; }
        let alb: vec3f = pow(max(ts.rgb, vec3f(0.0001)), vec3f(2.2)) * M.base.rgb;
        let orm: vec4f = tex(tOrm, v.uv);
        let rough: f32 = clamp(orm.g * M.pbr.x, 0.05, 0.98);
        let metal: f32 = clamp(orm.b * M.pbr.y, 0.0, 1.0);
        let ao: f32 = mix(1.0, orm.r, M.pbr.z);

        var N: vec3f = normalize(v.nrm);
        let nm: vec3f = tex(tNrm, v.uv).xyz * 2.0 - 1.0;
        let dp1: vec3f = dpdx(v.wp); let dp2: vec3f = dpdy(v.wp);
        let duv1: vec2f = dpdx(v.uv); let duv2: vec2f = dpdy(v.uv);
        let dp2p: vec3f = cross(dp2, N); let dp1p: vec3f = cross(N, dp1);
        let T: vec3f = dp2p * duv1.x + dp1p * duv2.x;
        let B: vec3f = dp2p * duv1.y + dp1p * duv2.y;
        let invM: f32 = 1.0 / max(sqrt(max(dot(T, T), dot(B, B))), 1e-6);
        N = normalize(N * nm.z + (T * nm.x - B * nm.y) * (invM * M.pbr.w));

        let V: vec3f = normalize(U.camPos.xyz - v.wp);
        let L: vec3f = U.sunDir.xyz;
        let H: vec3f = normalize(V + L);
        let ndl: f32 = max(dot(N, L), 0.0);
        let ndv: f32 = max(dot(N, V), 0.001);
        let ndh: f32 = max(dot(N, H), 0.0);
        let hdv: f32 = max(dot(H, V), 0.0);
        let sh: f32 = shadowAt(v.wp + N * 0.04, 0.0018);

        // Cook-Torrance GGX direct sun lighting
        let f0: vec3f = mix(vec3f(0.04), alb, metal);
        let a: f32 = rough * rough; let a2: f32 = a * a;
        let dn: f32 = ndh * ndh * (a2 - 1.0) + 1.0;
        let D: f32 = a2 / max(3.14159265 * dn * dn, 1e-5);
        let kG: f32 = (rough + 1.0) * (rough + 1.0) * 0.125;
        let G: f32 = (ndv / (ndv * (1.0 - kG) + kG)) * (ndl / (ndl * (1.0 - kG) + kG));
        let F: vec3f = f0 + (vec3f(1.0) - f0) * pow(1.0 - hdv, 5.0);
        let specD: vec3f = (D * G * F) / max(4.0 * ndv * ndl, 0.001);
        let kD: vec3f = (vec3f(1.0) - F) * (1.0 - metal);
        let sunCol: vec3f = (kD * alb / 3.14159265 + specD) * U.sunCol.rgb * ndl * sh * 3.14159265;

        // Sky + Snow hemisphere IBL (diffuse + roughness-weighted specular reflection)
        // Optional M.env (rgb = albedo lift, w = canyon snow-bounce fill) keeps backlit 3D cliff models luminous without affecting characters!
        let amb: vec3f = U.ambSky.rgb * (0.5 + 0.5 * N.y) + U.ambGnd.rgb * (0.5 - 0.5 * N.y) * 1.25 + twiLight(N) + vec3f(0.55, 0.38, 0.32) * M.env.w * (0.55 + 0.45 * U.sunDir.w);
        let albLit: vec3f = alb * M.env.rgb;
        let R: vec3f = reflect(-V, N);
        var env: vec3f = skyLut(normalize(vec3f(R.x, abs(R.y) * 0.9 + 0.02, R.z)));
        env = mix(env, vec3f(0.75, 0.80, 0.90) * (U.ambSky.rgb + U.sunCol.rgb * 0.35), smoothstep(0.05, -0.25, R.y));
        let Fenv: vec3f = f0 + (max(vec3f(1.0 - rough), f0) - f0) * pow(1.0 - ndv, 5.0);
        let specIBL: vec3f = env * Fenv * (1.0 - rough * 0.85) * ao;
        var col: vec3f = sunCol * M.env.rgb + kD * albLit * amb * ao + specIBL;
        col = applyFog(col, v.wp);
        o.color = vec4f(col, 1.0);
        return o;
      }`,
    });

    shadowPipe = gfx.pipeline({
      name: 'glbShadow',
      lib: [SL.common],
      buffers: BUFS,
      varyings: {},
      uniforms: { m0: 'vec4f', m1: 'vec4f', m2: 'vec4f', m3: 'vec4f' },
      textures: {},
      colorFormat: null,
      cull: 'none',
      depthBias: 0,
      depthBiasSlope: 0,
      vs: `fn vert(a: VIn) -> VOut {
        var v: VOut;
        let W: mat4x4f = mat4x4f(M.m0, M.m1, M.m2, M.m3);
        let wp: vec4f = W * vec4f(a.pos, 1.0);
        v.clip = U.shadowVP * wp;
        return v;
      }`,
      fs: null,
    });

    // [car] 玻璃透明管线（驾驶舱专用，见 PLAN_cockpit_glass.md）：
    // GLB 的 glass 三角已烘焙成"正反重合双层"，所以必须 cull:'back'——硬件只留面向相机那一层，
    // 每像素精确混合一次；用 cull:'none' 会每个像素混两次（透明度翻倍、法线打架、重影）。
    // blend:'premul' 让"低遮挡透射"与"菲涅尔天空反射/太阳高光"解耦，压透明度的同时反光不被压扁。
    // depthWrite:false 保住景深：动态模糊、太阳光晕(pVis 读 depth>=0.9999999)、扬雪都不会被 0.74 m 截断。
    // 只能挂在 Render.passes.transparent 里画：opaque 里会被 Terrain.draw / Sky.draw 完全覆盖。
    glassPipe = gfx.pipeline({
      name: 'glbGlass',
      lib: [SL.common, SL.fog, SL.hash, SL.noise],   // skyLut 在 SL.fog 里；雪点/溅雪用 SL.hash + SL.noise
      buffers: BUFS,
      varyings: { wp: 'vec3f', nrm: 'vec3f', lp: 'vec3f' },
      uniforms: { m0: 'vec4f', m1: 'vec4f', m2: 'vec4f', m3: 'vec4f', lm0: 'vec4f', lm1: 'vec4f', lm2: 'vec4f', lm3: 'vec4f', tint: 'vec4f', glass: 'vec4f', snow: 'vec4f', splashP: 'vec4f' },
      textures: { tSky: '2d' },
      cull: 'back',
      blend: 'premul',
      depthTest: true,
      depthWrite: false,
      depthFunc: 'lequal',
      vs: `fn vert(a: VIn) -> VOut {
        var v: VOut;
        let W: mat4x4f = mat4x4f(M.m0, M.m1, M.m2, M.m3);
        let LM: mat4x4f = mat4x4f(M.lm0, M.lm1, M.lm2, M.lm3);
        let wp: vec4f = W * vec4f(a.pos, 1.0);
        v.wp = wp.xyz;
        v.nrm = normalize((W * vec4f(a.nrm, 0.0)).xyz);
        v.lp = (LM * vec4f(a.pos, 1.0)).xyz;
        v.clip = U.viewProj * wp;
        return v;
      }`,
      fs: `fn glassFlakeLayer(p: vec2f, t: f32, spd: f32, inten: f32, side: f32, sd: f32) -> f32 {
        let id: vec2f = floor(p);
        let f: vec2f = p - id;
        let h: vec2f = hash22(id + vec2f(sd, sd * 1.7));
        let dur: f32 = mix(0.45, 0.90, h.x);
        let u: f32 = t / dur + h.y;
        let cyc: f32 = floor(u);
        let ph: f32 = u - cyc;
        let r: vec2f = hash22(id + vec2f(cyc * 19.3 + sd, cyc * 37.1));
        let gate: f32 = hash21(id + vec2f(cyc * 53.7, sd + 11.3));
        if (gate > inten * 0.72) { return 0.0; }
        let c0: vec2f = vec2f(0.24 + 0.52 * r.x, 0.22 + 0.44 * r.y);
        let drift: vec2f = vec2f(side * 0.14 * spd, mix(-0.10, 0.30, spd)) * ph;
        let d: vec2f = f - (c0 + drift);
        let streak: f32 = 1.0 + 2.6 * spd * smoothstep(0.05, 0.65, ph);
        let dist: f32 = length(vec2f(d.x * (1.0 + 0.35 * spd), d.y / streak));
        let rad: f32 = mix(0.075, 0.145, r.y) * (1.0 - 0.32 * ph);
        let env: f32 = smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.24, 1.0, ph));
        return (1.0 - smoothstep(rad * 0.22, rad, dist)) * env;
      }
      fn glassSplashClumps(p: vec2f, blow: f32, spl: f32, wu: f32, sd: f32) -> f32 {
        let q: vec2f = vec2f(p.x, p.y - blow * 2.8);
        let id: vec2f = floor(q);
        let f: vec2f = q - id;
        let h: vec2f = hash22(id + vec2f(sd * 7.3, sd * 13.1));
        let gate: f32 = hash21(id + vec2f(sd * 29.7, 5.1));
        let dens: f32 = pow(spl, 0.72) * clamp(1.22 - 0.78 * wu, 0.18, 1.0);
        if (gate > dens * 0.90) { return 0.0; }
        let c: vec2f = vec2f(0.20 + 0.60 * h.x, 0.20 + 0.60 * h.y);
        let d: vec2f = f - c;
        let stretch: f32 = 1.0 + min(2.6, blow * 2.2);
        let dist: f32 = length(vec2f(d.x * (1.0 + 0.25 * min(1.5, blow)), d.y / stretch));
        let rad: f32 = mix(0.14, 0.30, h.y) * (0.72 + 0.50 * spl);
        return (1.0 - smoothstep(rad * 0.26, rad, dist)) * smoothstep(0.0, 0.12, spl);
      }
      fn frag(v: VOut) -> FOut {
        var o: FOut;
        let N: vec3f = normalize(v.nrm);
        let V: vec3f = normalize(U.camPos.xyz - v.wp);
        let L: vec3f = U.sunDir.xyz;
        let ndv: f32 = clamp(abs(dot(N, V)), 0.001, 1.0);
        let F: f32 = 0.04 + 0.96 * pow(1.0 - ndv, 4.5);
        let R: vec3f = reflect(-V, N);
        let Rsky: vec3f = normalize(vec3f(R.x, abs(R.y) * 0.85 + 0.06, R.z));
        let env: vec3f = skyLut(Rsky);
        let ambLum: vec3f = U.ambSky.rgb + U.sunCol.rgb * 0.18;
        let tintCol: vec3f = M.tint.rgb * ambLum;
        let refl: vec3f = env * F * M.glass.y;
        let rdl: f32 = max(dot(Rsky, L), 0.0);
        let sunSpec: vec3f = U.sunCol.rgb * (pow(rdl, 96.0) * 0.45 + pow(rdl, 14.0) * 0.05) * F * M.glass.z;
        let baseA: f32 = M.glass.x;
        let alphaEff: f32 = clamp(baseA + F * M.glass.w, 0.05, 0.30);
        var col: vec3f = tintCol * baseA + refl + sunSpec;
        var outA: f32 = alphaEff;

        // [car] 挡风玻璃落雪 + 边缘微霜 + 落地溅雪（仅前风挡，硬件 depthTest 自动被方向盘/A柱遮挡）
        // 注意：GLSL/WebGL2 里 smoothstep(a, b, x) 要求 a < b，降序必须写成 1.0 - smoothstep(lo, hi, x)
        let inten: f32 = M.snow.x;
        let spl: f32 = M.snow.w;
        if (inten > 0.004 || spl > 0.004) {
          let wsMask: f32 = (1.0 - smoothstep(-0.32, -0.22, v.lp.z)) * smoothstep(0.70, 0.82, v.lp.y);
          if (wsMask > 0.001) {
            let wx: f32 = v.lp.x;
            let wu: f32 = clamp((v.lp.z + 1.12) / 0.83, 0.0, 1.0);
            let wy: f32 = (v.lp.z + 1.12) * 1.04;
            let spd: f32 = M.snow.y;
            let t: f32 = M.snow.z;
            let side: f32 = select(-1.0, 1.0, wx >= 0.0);
            // 驾驶员正前方主视线区略减薄，保住高速旗门清晰度
            let sightD: f32 = length(vec2f((wx + 0.345) * 1.6, (wu - 0.52) * 2.2));
            let sightK: f32 = mix(0.72, 1.0, smoothstep(0.18, 0.55, sightD));

            var flakeA: f32 = 0.0;
            var frostA: f32 = 0.0;
            if (inten > 0.004) {
              let f1: f32 = glassFlakeLayer(vec2f(wx * 16.0, wy * 16.0), t, spd, inten, side, 1.0);
              let f2: f32 = glassFlakeLayer(vec2f(wx * 25.0 + 7.3, wy * 25.0 + 13.7), t * 1.15, spd, inten, side, 3.7);
              flakeA = min(0.26, (f1 * 0.26 + f2 * 0.20) * sightK);
              let edgeX: f32 = smoothstep(0.55, 0.72, abs(wx));
              let edgeB: f32 = 1.0 - smoothstep(0.01, 0.15, wu);
              let fnz: f32 = vnoise2(vec2f(wx * 9.0, wy * 9.0)) * 0.62 + vnoise2(vec2f(wx * 22.0, wy * 22.0)) * 0.38;
              frostA = clamp((edgeX + edgeB * 0.85) * fnz * (0.25 + 0.75 * inten), 0.0, 0.08);
            }
            let steadyA: f32 = min(0.28, flakeA + frostA) * wsMask;

            var splashA: f32 = 0.0;
            if (spl > 0.004) {
              let splE: f32 = pow(spl, 0.72);
              let age: f32 = M.splashP.x;
              let sd: f32 = M.splashP.y;
              let blow: f32 = age * (0.30 + 1.05 * spd);
              let reach: f32 = 0.42 + 0.36 * splE + min(0.28, blow * 0.48);
              let spUv: vec2f = vec2f(wx * 4.2 + sd * 1.7, (wy - blow * 0.55) * 5.2 + sd * 3.1);
              let plumeN: f32 = vnoise2(spUv) * 0.60 + vnoise2(spUv * 2.6 + vec2f(3.7, -1.9)) * 0.40;
              let fineN: f32 = vnoise2(vec2f(wx * 14.0 + sd * 2.3, (wy - blow * 0.85) * 16.0));
              // 下沿涌上的雪浪幕：刚落地从前挡下沿扑起，随车速被风扯高并吹散
              let topHi: f32 = max(0.12, reach + (plumeN - 0.38) * 0.34);
              let topLo: f32 = max(0.0, topHi - 0.34);
              let waveTop: f32 = 1.0 - smoothstep(topLo, topHi, wu);
              let botBoost: f32 = 1.0 - smoothstep(0.0, 0.65, wu);
              let surgeIn: f32 = smoothstep(0.0, 0.06, age + 0.03);
              let plume: f32 = waveTop * smoothstep(0.16, 0.74, plumeN) * (0.50 + 0.50 * fineN) * (0.48 + 0.52 * botBoost) * splE * surgeIn * 0.88;
              let c1: f32 = glassSplashClumps(vec2f(wx * 7.8, wy * 7.8), blow, spl, wu, sd + 1.0);
              let c2: f32 = glassSplashClumps(vec2f(wx * 14.5 + 4.1, wy * 14.5 + 9.2), blow * 1.15, spl, wu, sd + 5.3);
              let clumps: f32 = (c1 * 0.78 + c2 * 0.54) * (1.0 - smoothstep(0.06, 0.94, wu));
              let splSight: f32 = mix(0.68, 1.0, smoothstep(0.14, 0.48, sightD));
              splashA = clamp((plume + clumps) * splSight, 0.0, 0.76) * wsMask;
            }

            let snowA: f32 = clamp(steadyA + splashA * (1.0 - steadyA), 0.0, 0.78);
            if (snowA > 0.001) {
              // 雪粒/溅雪粉雾按环境光+太阳光缩放；阴天大雪里略提亮雪白，使扑到玻璃上的雪清晰可辨
              let rimShade: f32 = mix(0.92, 1.24, smoothstep(0.08, 0.46, snowA));
              let snowCol: vec3f = (U.ambSky.rgb * 1.92 + U.sunCol.rgb * 0.54 + U.ambGnd.rgb * 0.38 + U.twi.rgb * 0.35) * vec3f(0.96, 0.98, 1.04) * rimShade;
              col = col * (1.0 - snowA * 0.72) + snowCol * snowA;
              outA = clamp(alphaEff + snowA * (1.0 - alphaEff), 0.05, 0.84);
            }
          }
        }
        o.color = vec4f(col, outA);
        return o;
      }`,
    });
  }

  function readAccessor(gltf, bin, accIdx) {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const byteOff = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const nComp = TYPE_NUMS[acc.type] || 1;
    const compSize = COMP_SIZES[acc.componentType] || 4;
    const stride = bv.byteStride || (nComp * compSize);
    const count = acc.count;
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    const out = acc.componentType === 5126 ? new Float32Array(count * nComp) : new Uint32Array(count * nComp);
    for (let i = 0; i < count; i++) {
      const base = byteOff + i * stride;
      for (let c = 0; c < nComp; c++) {
        const o = base + c * compSize;
        if (acc.componentType === 5126) out[i * nComp + c] = dv.getFloat32(o, true);
        else if (acc.componentType === 5123) out[i * nComp + c] = dv.getUint16(o, true);
        else if (acc.componentType === 5125) out[i * nComp + c] = dv.getUint32(o, true);
        else if (acc.componentType === 5121) out[i * nComp + c] = dv.getUint8(o);
        else if (acc.componentType === 5122) out[i * nComp + c] = dv.getInt16(o, true);
        else out[i * nComp + c] = dv.getInt8(o);
      }
    }
    return { data: out, count, nComp };
  }

  function nodeLocalMat(node) {
    if (node.matrix) return node.matrix.slice();
    const t = node.translation || [0, 0, 0];
    const q = node.rotation || [0, 0, 0, 1];
    const s = node.scale || [1, 1, 1];
    const [x, y, z, w] = q;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    return [
      (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
      (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
      (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
      t[0], t[1], t[2], 1,
    ];
  }

  async function decodeImageTex(gfx, gltf, bin, texInfo) {
    if (!texInfo || texInfo.index == null) return null;
    const tex = gltf.textures && gltf.textures[texInfo.index];
    if (!tex || tex.source == null) return null;
    const imgDef = gltf.images && gltf.images[tex.source];
    if (!imgDef || imgDef.bufferView == null) return null;
    const bv = gltf.bufferViews[imgDef.bufferView];
    const bytes = new Uint8Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength);
    const blob = new Blob([bytes], { type: imgDef.mimeType || 'image/png' });
    if (typeof createImageBitmap !== 'undefined' && typeof document !== 'undefined') {
      const bmp = await createImageBitmap(blob);
      const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
      const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0);
      const id = cx.getImageData(0, 0, bmp.width, bmp.height);
      if (bmp.close) bmp.close();
      return gfx.texture({ w: id.width, h: id.height, format: 'rgba8', data: new Uint8Array(id.data.buffer), filter: 'linear', wrap: 'repeat' });
    }
    return null;
  }

  const BB = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  async function parse(gfx, arrayBuffer) {
    BB.min = [Infinity, Infinity, Infinity]; BB.max = [-Infinity, -Infinity, -Infinity];
    const dv = new DataView(arrayBuffer);
    if (dv.getUint32(0, true) !== MAGIC) throw new Error('GLB: invalid magic header');
    const totalLen = dv.getUint32(8, true);
    let off = 12, gltf = null, bin = null;
    while (off + 8 <= totalLen) {
      const cLen = dv.getUint32(off, true), cType = dv.getUint32(off + 4, true);
      off += 8;
      if (cType === CHUNK_JSON) {
        const txt = new TextDecoder('utf-8').decode(new Uint8Array(arrayBuffer, off, cLen));
        gltf = JSON.parse(txt);
      } else if (cType === CHUNK_BIN) {
        bin = new Uint8Array(arrayBuffer, off, cLen);
      }
      off += cLen;
    }
    if (!gltf || !bin) throw new Error('GLB: missing JSON or BIN chunk');
    if (gfx) ensurePipelines(gfx);

    // Decode all embedded materials (Albedo, Normal, MetallicRoughness)
    const mats = [];
    for (const mdef of (gltf.materials || [])) {
      const pbr = mdef.pbrMetallicRoughness || {};
      const tAlb = gfx ? (await decodeImageTex(gfx, gltf, bin, pbr.baseColorTexture)) || defWhite : null;
      const tNrm = gfx ? (await decodeImageTex(gfx, gltf, bin, mdef.normalTexture)) || defNrm : null;
      const tOrm = gfx ? (await decodeImageTex(gfx, gltf, bin, pbr.metallicRoughnessTexture)) || defOrm : null;
      const bf = pbr.baseColorFactor || [1, 1, 1, 1];
      mats.push({
        name: mdef.name || '', alphaMode: mdef.alphaMode || 'OPAQUE', doubleSided: !!mdef.doubleSided,
        tAlb, tNrm, tOrm,
        base: [bf[0], bf[1], bf[2], bf[3] != null ? bf[3] : 1],
        pbr: [pbr.roughnessFactor != null ? pbr.roughnessFactor : 1.0, pbr.metallicFactor != null ? pbr.metallicFactor : 1.0, mdef.occlusionTexture ? 1.0 : 0.0, mdef.normalTexture && mdef.normalTexture.scale != null ? mdef.normalTexture.scale : 1.0],
      });
    }
    const defMat = { name: '', alphaMode: 'OPAQUE', doubleSided: false, tAlb: defWhite, tNrm: defNrm, tOrm: defOrm, base: [1, 1, 1, 1], pbr: [0.7, 0.0, 0.0, 1.0] };

    // Traverse scene graph to collect world transforms per mesh instance
    const nodes = gltf.nodes || [];
    const worldM = new Array(nodes.length);
    const ID = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
    function visit(ni, parentM) {
      const node = nodes[ni]; if (!node) return;
      const W = m4.mul(parentM, nodeLocalMat(node));
      worldM[ni] = W;
      if (node.children) for (const ch of node.children) visit(ch, W);
    }
    const sc = (gltf.scenes && gltf.scenes[gltf.scene || 0]) || { nodes: nodes.map((_, i) => i) };
    for (const r of (sc.nodes || [])) visit(r, ID);

    // [car] 方向盘转向骨架：'steering_wheel' 节点的 world 变换直接给出转轴与轴心。
    // 这个节点在建模时就是可旋转的父级，但 parse 把层级压平烘进了每个 part 的 localM，
    // 所以这里把轴心和轴向单独提出来，draw 时给 steering_* 的 part 额外乘一个绕轴旋转。
    let steerRig = null;
    for (let ni = 0; ni < nodes.length; ni++) {
      const n = nodes[ni];
      if (n && n.name === 'steering_wheel' && worldM[ni]) {
        const W = worldM[ni];
        const ax = [-W[4], -W[5], -W[6]];                       // 节点局部 -Y = 转向柱轴线（向驾驶员仰起约 20°）
        const ln = Math.hypot(ax[0], ax[1], ax[2]) || 1;
        steerRig = { pivot: [W[12], W[13], W[14]], axis: [ax[0] / ln, ax[1] / ln, ax[2] / ln] };
        break;
      }
    }
    if (!steerRig) steerRig = { pivot: [-0.346, 0.7989, -0.3457], axis: [0, 0.34202, 0.93969] };   // 实测回退值

    // Build GPU buffers for every primitive
    const parts = [];
    for (let ni = 0; ni < nodes.length; ni++) {
      const node = nodes[ni];
      if (!node || node.mesh == null) continue;
      const mesh = gltf.meshes[node.mesh];
      const W = worldM[ni] || ID;
      for (const prim of (mesh.primitives || [])) {
        if (prim.attributes.POSITION == null) continue;
        const pos = readAccessor(gltf, bin, prim.attributes.POSITION);
        const nrm = prim.attributes.NORMAL != null ? readAccessor(gltf, bin, prim.attributes.NORMAL) : null;
        const uv  = prim.attributes.TEXCOORD_0 != null ? readAccessor(gltf, bin, prim.attributes.TEXCOORD_0) : null;
        const idx = prim.indices != null ? readAccessor(gltf, bin, prim.indices).data : Uint32Array.from({ length: pos.count }, (_, i) => i);
        const V = new Float32Array(pos.count * 8);
        for (let i = 0; i < pos.count; i++) {
          const o = i * 8;
          V[o] = pos.data[i * 3]; V[o + 1] = pos.data[i * 3 + 1]; V[o + 2] = pos.data[i * 3 + 2];
          V[o + 3] = nrm ? nrm.data[i * 3] : 0; V[o + 4] = nrm ? nrm.data[i * 3 + 1] : 1; V[o + 5] = nrm ? nrm.data[i * 3 + 2] : 0;
          V[o + 6] = uv ? uv.data[i * 2] : 0; V[o + 7] = uv ? uv.data[i * 2 + 1] : 0;
        }
        // [car] 记录每个部件的包围盒（accessor 自带 min/max，按 localM 变换后并入整体）
        const pacc = gltf.accessors[prim.attributes.POSITION];
        if (pacc && pacc.min && pacc.max && pacc.min.length >= 3) {
          const mn = pacc.min, mx = pacc.max;
          for (let bx = 0; bx < 2; bx++) for (let by = 0; by < 2; by++) for (let bz = 0; bz < 2; bz++) {
            const lp = [bx ? mx[0] : mn[0], by ? mx[1] : mn[1], bz ? mx[2] : mn[2]];
            const wp = [
              W[0]*lp[0] + W[4]*lp[1] + W[8]*lp[2] + W[12],
              W[1]*lp[0] + W[5]*lp[1] + W[9]*lp[2] + W[13],
              W[2]*lp[0] + W[6]*lp[1] + W[10]*lp[2] + W[14],
            ];
            for (let k = 0; k < 3; k++) { if (wp[k] < BB.min[k]) BB.min[k] = wp[k]; if (wp[k] > BB.max[k]) BB.max[k] = wp[k]; }
          }
        }
        const mt = prim.material != null && mats[prim.material] ? mats[prim.material] : defMat;
        parts.push({
          vb: gfx ? gfx.buffer(V, 'vertex') : null,
          ib: gfx ? gfx.buffer(idx, 'index') : null,
          count: idx.length,
          nv: pos.count,
          localM: W,
          mat: mt,
          // 名字元数据：玻璃筛选靠它，不能用 alpha 阈值一刀切（会误伤尾灯/大灯）
          name: node.name || mesh.name || '',
          meshName: mesh.name || '',
          matName: mt.name || '',
        });
      }
    }
    return { parts, gltf, bbox: { min: BB.min.slice(), max: BB.max.slice() }, steerRig };
  }

  async function load(gfx, url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('GLB.load HTTP ' + res.status + ' for ' + url);
    return parse(gfx, await res.arrayBuffer());
  }

  function matCols(W) {
    return {
      m0: [W[0], W[1], W[2], W[3]],
      m1: [W[4], W[5], W[6], W[7]],
      m2: [W[8], W[9], W[10], W[11]],
      m3: [W[12], W[13], W[14], W[15]],
    };
  }

  const DEF_ENV = [1, 1, 1, 0];
  function draw(model, worldMat, shadowTex, skyTex, envTint, filter, partMat) {
    if (!model || !pbrPipe || !curGfx) return;
    const ev = envTint || DEF_ENV;
    for (const p of model.parts) {
      if (!p.vb || !p.ib || !p.count) continue;
      if (filter && !filter(p)) continue;
      // partMat 是可选钩子：返回非空则用它的矩阵（方向盘这类部件级动画），否则走默认静态矩阵
      let W = partMat ? partMat(p) : null;
      if (!W) W = worldMat ? m4.mul(worldMat, p.localM) : p.localM;
      const cols = matCols(W);
      curGfx.draw(pbrPipe, {
        u: { m0: cols.m0, m1: cols.m1, m2: cols.m2, m3: cols.m3, pbr: p.mat.pbr, base: p.mat.base, env: ev },
        tex: { tAlb: p.mat.tAlb, tNrm: p.mat.tNrm, tOrm: p.mat.tOrm, tShadow: shadowTex, tSky: skyTex },
        vb: [p.vb], ib: p.ib, count: p.count,
      });
    }
  }

  function drawShadow(model, worldMat, filter, partMat) {
    if (!model || !shadowPipe || !curGfx) return;
    for (const p of model.parts) {
      if (!p.vb || !p.ib || !p.count) continue;
      if (filter && !filter(p)) continue;
      let W = partMat ? partMat(p) : null;
      if (!W) W = worldMat ? m4.mul(worldMat, p.localM) : p.localM;
      const cols = matCols(W);
      curGfx.draw(shadowPipe, { u: cols, tex: {}, vb: [p.vb], ib: p.ib, count: p.count });
    }
  }

  // [car] 玻璃透明通道。只画筛选出的玻璃件，用 glassPipe。返回本次 draw call 数。
  const GLASS_DEF = { tint: [0.16, 0.22, 0.26, 1.0], baseAlpha: 0.07, skyRefl: 0.55, sunGlint: 0.65, fresnelAlpha: 0.42 };
  const GLASS_Z4 = [0, 0, 0, 0];
  function drawGlass(model, worldMat, skyTex, filter, cfg) {
    if (!model || !glassPipe || !curGfx) return 0;
    const c = cfg || {};
    const gv = [
      c.baseAlpha != null ? c.baseAlpha : GLASS_DEF.baseAlpha,
      c.skyRefl != null ? c.skyRefl : GLASS_DEF.skyRefl,
      c.sunGlint != null ? c.sunGlint : GLASS_DEF.sunGlint,
      c.fresnelAlpha != null ? c.fresnelAlpha : GLASS_DEF.fresnelAlpha,
    ];
    const tint = c.tint || GLASS_DEF.tint;
    const snowVec = c.snowVec || GLASS_Z4;
    const splashVec = c.splashVec || GLASS_Z4;
    let n = 0;
    for (const p of model.parts) {
      if (!p.vb || !p.ib || !p.count) continue;
      if (filter && !filter(p)) continue;
      const W = worldMat ? m4.mul(worldMat, p.localM) : p.localM;
      const cols = matCols(W);
      const lcols = matCols(p.localM);
      curGfx.draw(glassPipe, {
        u: {
          m0: cols.m0, m1: cols.m1, m2: cols.m2, m3: cols.m3,
          lm0: lcols.m0, lm1: lcols.m1, lm2: lcols.m2, lm3: lcols.m3,
          tint: tint, glass: gv, snow: snowVec, splashP: splashVec,
        },
        tex: { tSky: skyTex },
        vb: [p.vb], ib: p.ib, count: p.count,
      });
      n++;
    }
    return n;
  }

  return { load, parse, draw, drawShadow, drawGlass, isGlassReady: () => !!(glassPipe && curGfx) };
})();
