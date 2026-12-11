// ---------------------------------------------------------------- [car] 车辆控制器
// 为什么要有这个文件：原游戏的 step() 是滑雪物理（压刃、卡宾、前后重心），
// 无论怎么调常数，运动感都是"滑雪"而不是"开车"。这里在每步之后用车辆模型接管
// 位置、速度与朝向——雪道地形、扬雪、相机、姿态仍然全部沿用原引擎。
//
// 模型：单轨（自行车）模型 + 侧滑衰减
//   v̇ = 油门 - 刹车 - 空气阻力 - 滚阻
//   ψ̇ = v / L · tan(δ)          δ 随速度收窄（高速转向更钝）
//   横向速度按抓地系数衰减（雪地抓地低 → 车尾会滑）
(() => {
  if (typeof Game === 'undefined' || typeof Course === 'undefined') return;
  if (Game.__carPhys) return;
  Game.__carPhys = true;

  // ---- 可调参数（雪地拉力车）
  const P = {
    accel: 7.0,          // m/s² 油门（低速满载）
    brake: 10.0,         // m/s² 刹车
    drag: 0.00135,       // 空气阻力系数（×v²）
    roll: 0.30,          // 滚阻 m/s²
    vmax: 56,            // m/s 上限（约 200 km/h）
    wheelbase: 2.62,     // m
    steerMax: 0.36,      // rad 低速最大前轮转角（约 20.6°）
    steerSpeedK: 52,     // 高速转向衰减常数（原 26 过低，150 km/h 仅剩 3°）
    steerRate: 10.0,     // 转向输入响应速率（1/s，打方向干脆不迟钝）
    steerReturn: 15.0,   // 松手回正速率（1/s，0.5 s 内干净回正）
    muLat: 1.06,         // 横向轮胎抓地上限（g，WRC 镶钉雪地胎实测 ~1.0–1.05 g，配合弯道内倾重力可达 1.25 g）
    gripLat: 9.2,        // 横向速度恢复刚度（1/s，缩短入弯建立侧向力滞后）
    betaLeadMax: 0.105,  // rad（约 6.0°）正常抓地过弯允许的车头领先侧滑角（避免车头过度领先轨迹造成假推头感）
    yawAssistK: 5.4,     // 1/s 车头咬弯与松手回正（caster 自回正）增益
    yawTurnMax: 2.15,    // rad/s 车身角速度上限保护（约 123°/s）
    trailBrakeK: 0.18,   // 循迹刹车载荷前移带来的前轴抓地增益（轻刹/收油压前轮咬弯）
    coastBiteK: 0.08,    // 收油入弯前轴轻度加压增益
    bankGravK: 1.00,     // 弯道横向坡度重力投影系数（让外弯路拱真实兜住车身）
    driftMuPathK: 1.28,  // 漂移时前轮咬雪 + 4WD 车头牵引 + 雪埂铲雪的综合向心能力倍率
    driftYawGain: 1.35,  // 漂移持续转向率倍率
    driftEntryBoost: 0.95, // rad/s 起手锁后轮瞬间尾部释放角速度脉冲
    driftBetaTarget: 0.47, // rad（约 27°）稳态漂移目标侧滑角
    driftBetaCap: 0.60,  // rad（约 34.4°）漂移侧滑硬限幅，物理杜绝原地打转
    driftBetaStiff: 5.5, // 1/s 侧滑角调节刚度，独立于轨迹曲率、不再反杀 yawRate
    driftScrub: 4.8,     // m/s² 沿速度矢量方向的铲雪减速，不产生向外推力
    driftGasHold: 0.55,  // 按住油门四驱顶油漂移时保留 55% 铲雪抵消，松油手刹全力收速切发夹
    driftRecoverK: 7.8,  // 松手刹后自回正增益，顺滑收回不反甩（≤ 0.35 s 收回）
    grav: 9.81,          // m/s² 重力加速度
    airThresh: 0.16,     // m 超过悬挂自由行程（16 cm）才进入真正腾空，过滤雪面微噪
    airSteerK: 0.14,     // 空中转向微调倍率（离地无胎面抓地）
    airLatDamp: 0.35,    // 空中侧滑阻尼（1/s，基本保持抛体惯性）
    landV0: 4.0,         // m/s 沿坡面法向的免费缓冲阈值（顺坡落地不掉速）
    landLossK: 0.32,     // 超出阈值后的重落地掉速系数
    landLossMax: 0.25,   // 单次重落地最多损失当前速度的比例
    vyLaunchMax: 16.0,   // m/s 起跳竖直速度上限保护
    // ---- 腾空评分与顺坡落地推进参数
    airMinT: 0.45,       // s 触发腾空评分与落地评级的最短滞空时长（屏蔽小颠簸）
    airMinPeak: 0.80,    // m 触发腾空评分的最低离地高度
    perfectImpactMax: 2.4, // m/s 完美顺坡着陆法向冲击上限
    perfectBetaMax: 18 * Math.PI / 180, // rad 完美顺坡着陆允许的最大侧滑角（18°）
    perfectBoostV: 3.8,  // m/s（+13.7 km/h）完美顺坡瞬时推进
    perfectCapAdd: 4.0,  // m/s 完美顺坡临时极速帽放宽
    perfectCapDur: 1.2,  // s 完美顺坡临时极速帽持续时长
    cleanBoostV: 1.8,    // m/s（+6.5 km/h）干净落地瞬时推进
    cleanCapAdd: 2.0,    // m/s 干净落地临时极速帽放宽
    cleanCapDur: 0.8,    // s 干净落地临时极速帽持续时长
    airBadgeDur: 1.65,   // s 侧边落地加分浮标停留时长
    // ---- 氮气与技巧充能参数（漂移 + 腾空顺坡落地统一汇入氮气能量；按一下释放固定半槽 50%，可连按叠放）
    nitroMinUse: 0.50,   // 最低可释放门槛（半槽 50%）
    nitroBurstCost: 0.50,// 单次点按消耗固定半槽（50%）
    nitroBurstDur: 1.80, // s 单次半槽持续喷射时长（满槽连按两下 = 3.60 s）
    nitroDrainRate: 0.50 / 1.80, // 1/s 半槽匀速消耗率（约 0.278 / s）
    nitroAccel: 6.8,     // m/s² 氮气纵向额外推力（起喷 1.14× 爆发，尾段平滑收束至 0.96×）
    nitroCapAdd: 8.0,    // m/s 临时极速上限提升（56 -> 64 m/s = 230.4 km/h）
    nitroCapTau: 0.85,   // s 喷射结束后极速帽平滑衰减常数（2 s 内自然回落至 ≤205 km/h）
    nitroDriftRate: 0.27,// 1/s 稳态漂移充能速率（90 km/h 27° 漂移 2 s 充 ~29%）
    nitroDriftMinBeta: 0.26, // rad（~15°）有效漂移充能门槛（过滤直道晃动）
    nitroDriftMinV: 12.0,// m/s 有效漂移充能最低车速
    nitroDriftWarmup: 0.30, // s 连续有效漂移 0.3 s 后才开始充能（防画龙刷气）
    nitroAirRate: 0.10,  // 1/s 滞空充能速率
    nitroPerfectAdd: 0.25, // 完美顺坡落地额外充能 +25%
    nitroCleanAdd: 0.12, // 干净落地额外充能 +12%
    nitroResetLoss: 0.35,// 撞树/出界回中扣除 35% 氮气
    driftBadgeDur: 1.25, // s 漂移结束侧边提示停留时长
    // ---- 自然边界与碰撞回中重置参数
    vergeW: 2.2,         // m 软雪缓冲路肩宽度（超过 limNorm + vergeW 判定出界）
    treeHitPad: 1.05,    // m 车体半宽碰撞半径（与树干半径 tn.r 叠加）
    resetBeatDur: 0.26,  // s 撞击停顿反馈时长（总回中耗时 < 0.30 s，镜头 0.6 s 内完全回稳）
    resetVKeep: 0.45,    // 回中后保留撞前速度比例
    resetVMin: 11.5,     // m/s（41.4 km/h）回中最低起步速
    resetVMax: 18.0,     // m/s（64.8 km/h）回中最高限速
    resetPenaltyS: 2.0,  // s 计时赛每次出界/撞树回中罚时（与漏门同档，透明计入总成绩）
    resetCooldown: 1.6,  // s 回中后防连触冷却时间
  };

  // ---- 原始按键（不用游戏的滑雪输入映射）
  const KEY = new Set();
  const onKey = (e, down) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (down) KEY.add(k); else KEY.delete(k);
    // 赛车键位不需要游戏默认的滑雪语义，避免两套输入打架
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'w', 'a', 's', 'd', 'e', 'Shift'].includes(k)) e.preventDefault?.();
  };
  addEventListener('keydown', e => onKey(e, true), { passive: false });
  addEventListener('keyup', e => onKey(e, false));
  addEventListener('blur', () => KEY.clear());

  // 四轮接地局部坐标 [右, 上, 后]（17_tracks 约定：-z 为车头方向），轮距 1.88 m、轴距 2.62 m
  const CAR_WHEELS = [
    [-0.94, 0, -1.31], // FL
    [+0.94, 0, -1.31], // FR
    [-0.94, 0, +1.31], // RL
    [+0.94, 0, +1.31], // RR
  ];

  // ---- 车辆状态
  const C = {
    on: false, x: 0, y: 0, z: 0, yaw: 0, v: 0, vlat: 0, vx: 0, vy: 0, vz: 0, steer: 0,
    yawRate: 0, ay: 0, aLatGrav: 0, beta: 0, alphaF: 0, alphaR: 0, frontSat: 0, rearSat: 0, understeer: 0, understeerT: 0,
    drifting: false, driftK: 0, latNorm: 0, limNorm: 13.5, wallHit: false, wallHardHit: false, bankDepth: 0, wallImpactV: 0,
    resetting: false, resetT: 0, resetCd: 0, resetPreV: 0, resetReason: '', resetCount: 0, lastResetPen: 0, lastReset: null, stuckT: 0, resetToastT: 0,
    _bankSprayT: 0, _bankSndT: 0, _driftSprayT: 0, _usSprayT: 0, _wasWall: false, _wasHard: false,
    air: false, airT: 0, airH: 0, airPeak: 0, unweighted: false, unwT: 0,
    airX0: 0, airZ0: 0,
    landV: 0, lastAirT: 0, lastAirPeak: 0, lastImpactV: 0, lastAirDist: 0,
    lastAirScore: 0, lastLandGrade: 'none', lastLandBoost: 0,
    airScoreTotal: 0, cleanLandings: 0, perfectLandings: 0,
    boostCapT: 0, boostCapDur: 0, boostCapAdd: 0,
    airBadgeT: 0, airBadgeGrade: 'none', airBadgeScore: 0, airBadgeDist: 0, airBadgeAirT: 0, airBadgePeak: 0,
    nitro: 0, nitroOn: false, nitroBurstRem: 0, nitroBurstAge: 0, nitroFlame: 0, _nitroKeyPrev: false, nitroCapBonus: 0, nitroChargedTotal: 0, nitroUsedTotal: 0,
    driftChargeT: 0, driftGainRun: 0, driftMaxDegRun: 0, driftBadgeT: 0, driftBadgeGain: 0, driftBadgeMaxDeg: 0, _nitroSprayT: 0,
    jumps: 0, minDeltaY: 0,
    env: { preset: 'day', muK: 1, dragK: 1, rollK: 1, sprayK: 1 },
    autoBrake: false, brakeT: 0, brakeV0: 0, brakeDur: 2.2
  };

  function resetCar() {
    C.on = false; C.v = 0; C.vlat = 0; C.vx = 0; C.vy = 0; C.vz = 0; C.steer = 0;
    C.yawRate = 0; C.ay = 0; C.aLatGrav = 0; C.beta = 0; C.alphaF = 0; C.alphaR = 0; C.frontSat = 0; C.rearSat = 0; C.understeer = 0; C.understeerT = 0;
    C.drifting = false; C.driftK = 0;
    C.wallHit = false; C.wallHardHit = false; C.bankDepth = 0; C.wallImpactV = 0;
    C.resetting = false; C.resetT = 0; C.resetCd = 0; C.resetPreV = 0; C.resetReason = ''; C.resetCount = 0; C.lastResetPen = 0; C.lastReset = null; C.stuckT = 0; C.resetToastT = 0;
    C._bankSprayT = 0; C._bankSndT = 0; C._driftSprayT = 0; C._usSprayT = 0; C._wasWall = false; C._wasHard = false;
    C.air = false; C.airT = 0; C.airH = 0; C.airPeak = 0; C.unweighted = false; C.unwT = 0;
    C.airX0 = 0; C.airZ0 = 0;
    C.landV = 0; C.lastAirT = 0; C.lastAirPeak = 0; C.lastImpactV = 0; C.lastAirDist = 0;
    C.lastAirScore = 0; C.lastLandGrade = 'none'; C.lastLandBoost = 0;
    C.airScoreTotal = 0; C.cleanLandings = 0; C.perfectLandings = 0;
    C.boostCapT = 0; C.boostCapDur = 0; C.boostCapAdd = 0;
    C.airBadgeT = 0; C.airBadgeGrade = 'none'; C.airBadgeScore = 0; C.airBadgeDist = 0; C.airBadgeAirT = 0; C.airBadgePeak = 0;
    C.nitro = 0; C.nitroOn = false; C.nitroBurstRem = 0; C.nitroBurstAge = 0; C.nitroFlame = 0; C._nitroKeyPrev = false; C.nitroCapBonus = 0; C.nitroChargedTotal = 0; C.nitroUsedTotal = 0;
    C.driftChargeT = 0; C.driftGainRun = 0; C.driftMaxDegRun = 0; C.driftBadgeT = 0; C.driftBadgeGain = 0; C.driftBadgeMaxDeg = 0; C._nitroSprayT = 0;
    C.jumps = 0; C.minDeltaY = 0;
    C.autoBrake = false; C.brakeT = 0; C.brakeV0 = 0;
  }
  function setBrake(on, dur) {
    if (!on) { C.autoBrake = false; C.brakeT = 0; C.brakeV0 = 0; return; }
    C.autoBrake = true; C.brakeT = 0; C.brakeV0 = Math.max(C.v, 0.5);
    C.brakeDur = typeof dur === 'number' ? Math.max(0.4, dur) : Math.max(1.2, Math.min(1.9, C.brakeV0 / 28));
  }
  function parkCar() {
    C.v = 0; C.vlat = 0; C.vx = 0; C.vy = 0; C.vz = 0; C.steer = 0; C.yawRate = 0; C.ay = 0; C.beta = 0; C.autoBrake = false;
    C.air = false; C.airT = 0; C.airH = 0; C.unweighted = false; C.unwT = 0;
  }

  // 用赛道坐标初始化：进入 run 时把车摆在雪道中线上
  function place(S) {
    C.x = S.p[0]; C.z = S.p[2];
    C.y = Course.height(C.x, C.z, 0.5);
    C.yaw = Math.atan2(S.v[0], -S.v[2]) || 0;
    if (!isFinite(C.yaw)) C.yaw = 0;
    C.v = Math.hypot(S.v[0], S.v[2]);
    C.vlat = 0; C.steer = 0; C.yawRate = 0; C.ay = 0;
    const fx0 = Math.sin(C.yaw), fz0 = -Math.cos(C.yaw);
    C.vx = fx0 * C.v; C.vz = fz0 * C.v;
    const n0 = Course.normal(C.x, C.z, 0.35);
    C.vy = -(n0[0] * C.vx + n0[2] * C.vz) / Math.max(0.2, n0[1]);
    C.air = false; C.airT = 0; C.airH = 0; C.airPeak = 0; C.unweighted = false; C.unwT = 0;
    C.airX0 = C.x; C.airZ0 = C.z;
    C.landV = 0; C.minDeltaY = 0;
    if (Game.runT < 0.1) {
      C.lastAirT = 0; C.lastAirPeak = 0; C.lastImpactV = 0; C.lastAirDist = 0;
      C.lastAirScore = 0; C.lastLandGrade = 'none'; C.lastLandBoost = 0;
      C.airScoreTotal = 0; C.cleanLandings = 0; C.perfectLandings = 0;
      C.boostCapT = 0; C.boostCapDur = 0; C.boostCapAdd = 0;
      C.airBadgeT = 0; C.airBadgeGrade = 'none'; C.airBadgeScore = 0;
      C.nitro = 0; C.nitroOn = false; C.nitroBurstRem = 0; C.nitroBurstAge = 0; C.nitroFlame = 0; C._nitroKeyPrev = false; C.nitroCapBonus = 0; C.nitroChargedTotal = 0; C.nitroUsedTotal = 0;
      C.driftChargeT = 0; C.driftGainRun = 0; C.driftMaxDegRun = 0; C.driftBadgeT = 0; C.driftBadgeGain = 0; C.driftBadgeMaxDeg = 0;
      C.jumps = 0;
    }
    C.autoBrake = false; C.brakeT = 0; C.on = true;
  }

  let calls = 0;
  function makeHook(inner) {
   const hook = function (S, h) {
    calls++;
    if (!Game.mode || Game.mode !== 'run') {
      if (inner) inner(S, h);
      if (Game.mode === 'title') resetCar();
      return;
    }
    // 清理底层滑雪 step() 本步可能推入的起跳/落地事件，由车辆竖直动力学统一发出
    if (Game.events && Game.events.length) {
      for (let i = Game.events.length - 1; i >= 0; i--) {
        const ev = Game.events[i];
        if ((ev.type === 'takeoff' || ev.type === 'land') && !ev.__car) Game.events.splice(i, 1);
      }
    }
    if (!C.on || (Game.runT < 0.05 && Math.hypot(S.p[0] - C.x, S.p[2] - C.z) > 10)) place(S);

    let fx, fz;
    const _tn = C._tn || (C._tn = {});
    C.resetCd = Math.max(0, C.resetCd - h);
    C.resetToastT = Math.max(0, C.resetToastT - h);
    C.boostCapT = Math.max(0, C.boostCapT - h);
    if (C.boostCapT <= 0) C.boostCapAdd = 0;
    C.airBadgeT = Math.max(0, C.airBadgeT - h);
    C.driftBadgeT = Math.max(0, C.driftBadgeT - h);
    C._nitroSprayT = Math.max(0, C._nitroSprayT - h);
    // ---- 氮气点按半槽状态机（按一下触发固定 50% 半槽喷射，松键不中断；余量 >= 50% 可再次点按续喷）
    const nitroWant = KEY.has('Shift') || KEY.has('e');
    const nitroTap = nitroWant && !C._nitroKeyPrev;
    C._nitroKeyPrev = nitroWant;
    if (C.autoBrake || C.resetting) {
      C.nitroOn = false; C.nitroBurstRem = 0; C.nitroBurstAge = 0;
    } else {
      if (nitroTap && !C.air) {
        const avail = C.nitro - C.nitroBurstRem;
        if (avail >= P.nitroBurstCost - 1e-4) {
          C.nitroBurstRem = Math.min(C.nitro, C.nitroBurstRem + P.nitroBurstCost);
          C.nitroOn = true;
          C.nitroBurstAge = 0;
          if (typeof Game.fovKick === 'number') Game.fovKick = Math.max(Game.fovKick, 0.035);
        }
      }
      if (C.nitroOn) {
        C.nitroBurstAge += h;
        if (!C.air) {
          const rate = P.nitroBurstCost / Math.max(0.2, P.nitroBurstDur);
          const drain = Math.min(C.nitroBurstRem, C.nitro, rate * h);
          C.nitro = Math.max(0, C.nitro - drain);
          C.nitroBurstRem = Math.max(0, C.nitroBurstRem - drain);
          C.nitroUsedTotal += drain;
        }
        if (C.nitroBurstRem <= 1e-4 || C.nitro <= 1e-4) {
          C.nitroOn = false; C.nitroBurstRem = 0;
        }
      }
    }
    const flameTgt = C.nitroOn ? 1 : 0;
    C.nitroFlame += (flameTgt - C.nitroFlame) * Math.min(1, (C.nitroOn ? 18 : 7.5) * h);
    if (!C.nitroOn && C.nitroFlame < 0.005) C.nitroFlame = 0;
    const nitroCapTarget = C.nitroOn ? P.nitroCapAdd : 0;
    const nitroTau = C.nitroOn ? 0.14 : P.nitroCapTau;
    C.nitroCapBonus += (nitroCapTarget - C.nitroCapBonus) * (1 - Math.exp(-h / nitroTau));
    if (!C.nitroOn && C.nitroCapBonus < 0.01) C.nitroCapBonus = 0;
    const landCapAdd = (C.boostCapT > 0 && C.boostCapDur > 0 ? C.boostCapAdd * (C.boostCapT / C.boostCapDur) : 0);
    const vCap = P.vmax + Math.max(landCapAdd, C.nitroCapBonus);
    if (C.resetting) {
      // ---- 撞树/出界回中短停顿（0.26 s）：强减速与抖动，避免继续钻林子
      C.resetT += h;
      C.v *= Math.max(0, 1 - 6.5 * h);
      C.vlat *= Math.max(0, 1 - 12 * h);
      C.steer *= Math.max(0, 1 - 10 * h);
      C.yawRate = 0; C.ay = 0; C.understeer = 0; C.understeerT = 0;
      fx = Math.sin(C.yaw); fz = -Math.cos(C.yaw);
    } else if (C.autoBrake) {
      // ---- 比赛冲线后的自动刹停：平滑减至 0（< 2.5 s），忽略玩家输入，车头顺回赛道
      C.brakeT += h;
      const u = Math.min(1, C.brakeT / Math.max(0.2, C.brakeDur));
      const eas = u * u * (3 - 2 * u);
      const vt = C.brakeV0 * (1 - eas);
      C.v = u >= 1 ? 0 : Math.max(0, Math.min(C.v, vt));
      C.vlat *= Math.max(0, 1 - 10 * h);
      C.steer *= Math.max(0, 1 - 8 * h);
      const ty = Course.yawAt(-C.z);
      let dy = ty - C.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      C.yaw += dy * Math.min(1, 3.0 * h);
      C.yawRate = 0; C.ay = 0;
      fx = Math.sin(C.yaw); fz = -Math.cos(C.yaw);
    } else {
      // ---- 输入
      const thr = (KEY.has('ArrowUp') || KEY.has('w')) ? 1 : 0;
      const brk = (KEY.has('ArrowDown') || KEY.has('s')) ? 1 : 0;
      const hand = KEY.has(' ') ? 1 : 0;
      let st = 0;
      if (KEY.has('ArrowLeft') || KEY.has('a')) st -= 1;
      if (KEY.has('ArrowRight') || KEY.has('d')) st += 1;
      const sRate = st !== 0 ? P.steerRate : P.steerReturn;
      C.steer += (st - C.steer) * Math.min(1, sRate * h);

      if (C.air) {
        // ---- 空中状态：轮胎离地，无驱动力与轮胎刹车，仅剩空气阻力 + 极轻姿态微调
        const aAir = -(P.drag * (C.env.dragK || 1)) * C.v * C.v;
        C.v = Math.max(0, Math.min(vCap, C.v + aAir * h));
        const delta = P.steerMax / (1 + C.v / P.steerSpeedK) * C.steer;
        let yawRate = (C.v * Math.tan(delta) / P.wheelbase) * P.airSteerK;
        const yawMax = (P.muLat * 9.81) / Math.max(C.v, 1);
        yawRate = Math.max(-yawMax, Math.min(yawMax, yawRate));
        C.yaw += yawRate * h;
        C.yawRate = yawRate;
        C.ay = 0; // 离地无轮胎侧向力
        C.vlat *= Math.max(0, 1 - P.airLatDamp * h);
        C.beta = C.v > 1.5 ? -Math.atan2(C.vlat, Math.max(C.v, 1.5)) : 0;
        fx = Math.sin(C.yaw); fz = -Math.cos(C.yaw);
      } else {
        // ---- 贴地纵向与转向：从 (C.v, C.vlat, C.yaw) 还原速度矢量与侧滑角 β = wrap(yaw - velYaw)
        fx = Math.sin(C.yaw); fz = -Math.cos(C.yaw);
        const rxS = Math.cos(C.yaw), rzS = Math.sin(C.yaw);
        const vx0 = fx * C.v + rxS * C.vlat;
        const vz0 = fz * C.v + rzS * C.vlat;
        let spd = Math.hypot(vx0, vz0);
        let velYaw = spd > 0.2 ? Math.atan2(vx0, -vz0) : C.yaw;
        const beta = spd > 1.2 ? Math.atan2(Math.sin(C.yaw - velYaw), Math.cos(C.yaw - velYaw)) : 0;
        const drifting = !!(hand && spd > 6);

        // 下坡重力分量（沿速度矢量的坡度）
        const y0 = Course.height(C.x, C.z, 0.5);
        const vfx = spd > 0.2 ? vx0 / spd : fx;
        const vfz = spd > 0.2 ? vz0 / spd : fz;
        const y1 = Course.height(C.x + vfx * 2, C.z + vfz * 2, 0.5);
        const slopeVel = Math.asin(Math.max(-0.6, Math.min(0.6, (y1 - y0) / 2)));

        // 横向坡度重力分量：右轮高（hR > hL）时 latSlope > 0，重力沿坡面向左（-rx）拉车，左弯外倾路拱提供真实向心支持
        const hR = Course.height(C.x + rxS * 1.1, C.z + rzS * 1.1, 0.5);
        const hL = Course.height(C.x - rxS * 1.1, C.z - rzS * 1.1, 0.5);
        const latSlope = Math.max(-0.55, Math.min(0.55, (hR - hL) / 2.2));
        const aLatGrav = -P.grav * latSlope * P.bankGravK;
        C.aLatGrav = aLatGrav;
        // 载荷前移：轻刹或收油入弯时前轴受压增大，前轮抓地提升；全油门出弯略偏中性；叠加气候抓地倍率 C.env.muK
        const loadBite = (brk ? P.trailBrakeK : 0) + (!thr && Math.abs(C.steer) > 0.15 ? P.coastBiteK : 0);
        const muEff = P.muLat * (C.env.muK || 1) * (1 + loadBite);
        const deltaMax = P.steerMax / (1 + spd / P.steerSpeedK);
        const deltaCmd = deltaMax * C.steer;
        const yawKinMax = spd * Math.tan(deltaMax) / P.wheelbase;
        const bankHelp = Math.max(0, Math.sign(C.steer) * aLatGrav);
        const yawGripMax = (muEff * P.grav + bankHelp * 0.85) / Math.max(spd, 1);
        const yawSteady = Math.min(yawKinMax, yawGripMax) * C.steer;
        const speedK = Math.min(1, spd / 14);

        if (drifting) {
          // ---- 手刹漂移态：解耦轨迹偏航率 pathYawRate 与后轴侧滑角 betaRate + 沿速度矢量铲雪减速
          const resist = (P.drag * (C.env.dragK || 1)) * spd * spd + (P.roll * (C.env.rollK || 1));
          const nitroKick = C.nitroOn ? (1.14 - 0.18 * Math.min(1, C.nitroBurstAge / Math.max(0.2, P.nitroBurstDur))) : 0;
          const nitroPush = C.nitroOn ? P.nitroAccel * nitroKick : 0;
          const straightHandBrk = !thr && !brk && Math.abs(C.steer) < 0.08 && Math.abs(beta) < 0.035;
          let aLong = thr * P.accel * (1 - Math.min(1, spd / vCap) * 0.85) + nitroPush - brk * P.brake - resist - P.grav * slopeVel;
          aLong -= straightHandBrk
            ? P.brake
            : (P.driftScrub * (1 - thr * P.driftGasHold) + 2.2 * Math.abs(Math.sin(beta))) * (spd > 1 ? 1 : 0);
          spd = Math.max(0, Math.min(vCap, spd + aLong * h));

          const maxPathRate = (muEff * P.driftMuPathK * P.grav + bankHelp * 0.85) / Math.max(spd, 1);
          let pathYawRate, betaRate;
          if (Math.abs(C.steer) < 0.08) {
            if (Math.abs(beta) < 0.035) {
              // 直行纯拉手刹：直线稳定减速，无跑偏
              pathYawRate = 0;
              betaRate = -beta * P.driftBetaStiff;
            } else {
              // 弯中带滑角纯拉手刹：温和维持/慢收 beta 并保留少量向心衰减，不再瞬间猛掰直
              const betaTgt = beta * 0.96;
              betaRate = P.driftBetaStiff * (betaTgt - beta);
              pathYawRate = Math.max(-maxPathRate * 0.45, Math.min(maxPathRate * 0.45, Math.sin(beta) * maxPathRate * 0.55));
            }
          } else {
            const steerSign = Math.sign(C.steer);
            const betaTarget = C.steer * P.driftBetaTarget * speedK;
            // 前轮咬雪转向 + 后轴侧滑车头内指分量共同驱动轨迹偏航率，不被 beta 调节反向抵消
            const rearContrib = Math.max(0, steerSign * Math.sin(beta)) * maxPathRate * 0.45;
            const rawPath = yawSteady * P.driftYawGain + steerSign * rearContrib;
            pathYawRate = Math.max(-maxPathRate, Math.min(maxPathRate, rawPath));
            // 独立控制侧滑角：起手脉冲随 |beta| 逼近目标滑角平滑归零，稳态锁定在 driftBetaTarget
            const alignedBeta = steerSign * beta;
            const entryK = Math.max(0, 1 - Math.max(0, alignedBeta) / Math.max(0.1, P.driftBetaTarget));
            betaRate = P.driftBetaStiff * (betaTarget - beta) + C.steer * P.driftEntryBoost * speedK * entryK;
          }

          const yawRate = Math.max(-P.yawTurnMax, Math.min(P.yawTurnMax, pathYawRate + betaRate));
          velYaw += pathYawRate * h;
          C.yaw += yawRate * h;
          let betaNew = Math.atan2(Math.sin(C.yaw - velYaw), Math.cos(C.yaw - velYaw));
          if (Math.abs(betaNew) > P.driftBetaCap) {
            betaNew = Math.sign(betaNew) * P.driftBetaCap;
            C.yaw = velYaw + betaNew;
          }
          // 回写 C.v / C.vlat，无缝兼容位置积分、四轮胎痕与前后轴饱和度监测
          C.v = spd * Math.cos(betaNew);
          C.vlat = -spd * Math.sin(betaNew);
          C.yawRate = yawRate;
          C.drifting = true;
          C.beta = betaNew;
          C.ay = spd * pathYawRate;
          const vEff = Math.max(C.v, 2.0);
          const alphaF = deltaCmd - Math.atan2(C.vlat + 1.26 * yawRate, vEff);
          const alphaR = -Math.atan2(C.vlat - 1.36 * yawRate, vEff);
          C.alphaF = alphaF; C.alphaR = alphaR;
          const aLatMaxRef = muEff * P.driftMuPathK * P.grav;
          const tireRatio = Math.min(1, Math.abs(C.ay) / Math.max(0.5, aLatMaxRef));
          const fSatRaw = Math.min(1, Math.abs(alphaF) / 0.17);
          const rSatRaw = Math.min(1, Math.abs(alphaR) / 0.095);
          C.frontSat = fSatRaw * (0.45 + 0.55 * tireRatio);
          C.rearSat = Math.max(rSatRaw, Math.min(1, Math.abs(C.beta) / 0.28));
          C.understeer += (0 - C.understeer) * Math.min(1, 10 * h);
          C.understeerT = Math.max(0, C.understeerT - 3 * h);
        } else {
          // ---- 正常抓地态（含松手刹平滑回正）
          const resist = (P.drag * (C.env.dragK || 1)) * C.v * C.v + (P.roll * (C.env.rollK || 1));
          const nitroKick = C.nitroOn ? (1.14 - 0.18 * Math.min(1, C.nitroBurstAge / Math.max(0.2, P.nitroBurstDur))) : 0;
          const nitroPush = C.nitroOn ? P.nitroAccel * nitroKick : 0;
          let a = thr * P.accel * (1 - Math.min(1, C.v / vCap) * 0.85) + nitroPush - brk * P.brake - resist - P.grav * slopeVel;
          if (hand) {
            if (!thr && !brk) a -= P.brake;
            else if (C.v > 0.3) a -= P.driftScrub * (1 - thr * P.driftGasHold);
          }
          C.v = Math.max(0, Math.min(vCap, C.v + a * h));
          if ((hand || brk) && !thr && C.v < 0.25) { C.v = 0; C.vlat = 0; }

          const betaTarget = C.steer * P.betaLeadMax * speedK;
          const kAlign = Math.abs(beta) > 0.20 ? P.driftRecoverK : P.yawAssistK;
          const yawBite = kAlign * (betaTarget - beta);
          const yawRate = Math.max(-P.yawTurnMax, Math.min(P.yawTurnMax, yawSteady + yawBite));
          C.yaw += yawRate * h;
          C.yawRate = yawRate;
          C.drifting = false;

          // ---- 车体坐标系侧向动力学：惯性离心（-v·ψ̇）+ 弯道坡面重力（aLatGrav）+ 轮胎侧向抓地（上限 muEff·g）
          if (C.v > 1.2) {
            C.vlat += (-C.v * yawRate + aLatGrav) * h;
            const aLatMax = muEff * P.grav;
            const aLatDes = -C.vlat * P.gripLat;
            const aLat = Math.max(-aLatMax, Math.min(aLatMax, aLatDes));
            C.vlat += aLat * h;
            // 侧滑硬保护
            const bCheck = -Math.atan2(C.vlat, Math.max(C.v, 1.2));
            if (Math.abs(bCheck) > P.driftBetaCap) {
              C.vlat = -Math.sign(bCheck) * Math.max(C.v, 1.2) * Math.tan(P.driftBetaCap);
            }
            // 轮胎滑移产生的轻微能量损耗，防止高侧滑角白嫖速度
            C.v = Math.max(0, C.v - Math.abs(aLat * Math.sin(beta)) * 0.35 * h);
            C.ay = aLat + aLatGrav; // 总侧向加速度（含路拱重力支撑）
            C.beta = -Math.atan2(C.vlat, Math.max(C.v, 1.2));
            // 前后轴滑移角与饱和度（a=1.26 m 前轴, b=1.36 m 后轴）：量化前轮是否先饱和（可读推头信号）
            const vEff = Math.max(C.v, 2.0);
            const alphaF = deltaCmd - Math.atan2(C.vlat + 1.26 * yawRate, vEff);
            const alphaR = -Math.atan2(C.vlat - 1.36 * yawRate, vEff);
            C.alphaF = alphaF; C.alphaR = alphaR;
            const tireRatio = Math.min(1, Math.abs(aLat) / Math.max(0.5, aLatMax));
            const fSatRaw = Math.min(1, Math.abs(alphaF) / 0.135);
            const rSatRaw = Math.min(1, Math.abs(alphaR) / 0.145);
            C.frontSat = Math.max(fSatRaw * (0.45 + 0.55 * tireRatio), Math.abs(C.steer) > 0.2 ? tireRatio * Math.min(1, Math.abs(alphaF) / 0.08) : 0);
            C.rearSat = rSatRaw * (0.45 + 0.55 * tireRatio);
            const usRaw = (C.v > 12 && Math.abs(C.steer) > 0.25 && tireRatio > 0.88 && C.frontSat > C.rearSat + 0.08)
              ? Math.min(1, Math.max(0, (C.frontSat - 0.72) / 0.28))
              : 0;
            C.understeer += (usRaw - C.understeer) * Math.min(1, 10 * h);
            C.understeerT = C.understeer > 0.55 ? C.understeerT + h : Math.max(0, C.understeerT - 3 * h);
          } else {
            C.vlat *= Math.max(0, 1 - 12 * h);
            C.ay = 0; C.beta = 0; C.alphaF = 0; C.alphaR = 0;
            C.frontSat = 0; C.rearSat = 0; C.understeer = 0; C.understeerT = 0;
          }
        }
        fx = Math.sin(C.yaw); fz = -Math.cos(C.yaw);
        C.driftK = Math.max(0, Math.min(1, (Math.abs(C.beta) - 0.16) / 0.28));
        C._driftSprayT = Math.max(0, C._driftSprayT - h);
        C._usSprayT = Math.max(0, C._usSprayT - h);
        if (C.driftK > 0.15 && C.v > 8 && C._driftSprayT <= 0 && typeof Spray !== 'undefined' && Spray.puff && Spray.grain && typeof App !== 'undefined') {
          // 双后轮连续雪浪 + 晶粒喷射：外后轮主雪幕（高扬背光雪墙 + 抛体雪块 + 晶粒）+ 内后轮副尾流
          const rxD = Math.cos(C.yaw), rzD = Math.sin(C.yaw);
          const outS = C.beta >= 0 ? -1 : 1;
          const cvx = fx * C.v + rxD * C.vlat, cvz = fz * C.v + rzD * C.vlat, cvy = C.vy;
          const spdD = Math.hypot(cvx, cvz), spdK = Math.min(1.35, Math.max(0.45, spdD / 24));
          const dk = C.driftK, nD = Course.normal(C.x, C.z, 0.35), tNow = App.t;
          const axX = C.x - fx * 1.31, axZ = C.z - fz * 1.31;
          for (let w = 0; w < 2; w++) {
            const isOut = w === 0;
            const side = isOut ? outS : -outS;
            const wx0 = axX + side * rxD * 0.94, wz0 = axZ + side * rzD * 0.94;
            const wy0 = Course.height(wx0, wz0, 0.5) + 0.08;
            const envSp = C.env.sprayK || 1;
            const nP = Math.round((isOut ? (8 + 8 * dk) : (4 + 4 * dk)) * envSp);
            const nG = Math.round((isOut ? (14 + 16 * dk) : (6 + 8 * dk)) * envSp);
            for (let i = 0; i < nP; i++) {
              const jt = ((i + Math.random()) / nP) * 0.035, u = Math.random(), u2 = Math.random();
              const px = wx0 - cvx * jt + (Math.random() - 0.5) * 0.28;
              const pz = wz0 - cvz * jt + (Math.random() - 0.5) * 0.28;
              const py = wy0 + 0.05 * u;
              const carry = 0.14 + 0.20 * u;
              const vOut = (isOut ? 3.4 + 4.8 * u2 : 1.8 + 2.8 * u2) * spdK * (0.55 + 0.55 * dk);
              const vBack = (isOut ? 1.4 + 2.6 * Math.random() : 2.0 + 2.8 * Math.random()) * spdK;
              const vUp = (isOut ? 2.0 + 3.2 * u2 : 1.0 + 1.9 * u2) * (0.55 + 0.65 * dk) * Math.min(1.2, spdK);
              const pvx = cvx * carry + outS * rxD * vOut - fx * vBack + nD[0] * vUp + (Math.random() - 0.5) * 1.1;
              const pvy = cvy * carry + nD[1] * vUp + (Math.random() - 0.3) * 0.7;
              const pvz = cvz * carry + outS * rzD * vOut - fz * vBack + nD[2] * vUp + (Math.random() - 0.5) * 1.1;
              const fine = !isOut || Math.random() < 0.72;
              const f = fine ? (0.74 + 0.24 * Math.random()) : (0.20 + 0.20 * Math.random());
              const r0 = (isOut ? (fine ? 0.09 + 0.11 * Math.random() : 0.045 + 0.045 * Math.random()) : (0.07 + 0.08 * Math.random())) * (0.75 + 0.35 * dk);
              const dens = (isOut ? (fine ? 2.0 + 1.6 * dk : 4.2 + 2.0 * dk) : (1.5 + 1.3 * dk));
              const lifeK = isOut ? (fine ? 1.10 + 0.45 * dk : 0.60 + 0.25 * u) : (0.85 + 0.35 * dk);
              const brake = isOut ? (fine ? 1.3 + 1.0 * u : 2.6 + 1.8 * u) : (1.1 + 0.8 * u);
              Spray.puff(tNow - jt, px, py, pz, pvx, pvy, pvz, f, r0, dens, 1, lifeK, brake);
            }
            for (let i = 0; i < nG; i++) {
              const jt = ((i + Math.random()) / nG) * 0.035, u2 = Math.random();
              const px = wx0 - cvx * jt + (Math.random() - 0.5) * 0.30;
              const pz = wz0 - cvz * jt + (Math.random() - 0.5) * 0.30;
              const py = wy0 + 0.08 * Math.random();
              const carry = 0.16 + 0.22 * Math.random();
              const vOut = (isOut ? 4.4 + 6.0 * u2 : 2.2 + 3.2 * u2) * spdK * (0.55 + 0.55 * dk);
              const vBack = (isOut ? 1.6 + 3.0 * Math.random() : 2.2 + 3.0 * Math.random()) * spdK;
              const vUp = (isOut ? 2.5 + 4.2 * u2 : 1.2 + 2.2 * u2) * (0.55 + 0.65 * dk) * Math.min(1.2, spdK);
              const gvx = cvx * carry + outS * rxD * vOut - fx * vBack + nD[0] * vUp + (Math.random() - 0.5) * 1.6;
              const gvy = cvy * carry + nD[1] * vUp + 0.4 * Math.random();
              const gvz = cvz * carry + outS * rzD * vOut - fz * vBack + nD[2] * vUp + (Math.random() - 0.5) * 1.6;
              const fg = Math.random(), pwr = (isOut ? 2.0 + 3.2 * fg * fg : 1.2 + 2.0 * fg * fg);
              Spray.grain(tNow - jt, px, py, pz, gvx, gvy, gvz, Math.random(), pwr, 1.0 + 0.35 * dk, isOut ? 1.8 + 1.4 * u2 : 1.4 + 0.9 * u2);
            }
          }
          C._driftSprayT = 0.035;
        } else if (C.understeer > 0.55 && C.v > 14 && C._usSprayT <= 0 && typeof Spray !== 'undefined' && Spray.slap && typeof App !== 'undefined') {
          // 推头前外轮铲雪视觉信号：提示前轮已达抓地极限，轻刹/收油可压前轴咬弯
          const rxU = Math.cos(C.yaw), rzU = Math.sin(C.yaw);
          const outF = C.steer >= 0 ? -1 : 1;
          const spF = [C.x + fx * 1.31 + outF * rxU * 0.94, C.y + 0.12, C.z + fz * 1.31 + outF * rzU * 0.94];
          const nU = Course.normal(C.x, C.z, 0.35);
          Spray.slap(App.t, spF, [fx * C.v * 0.55 + outF * rxU * 3.2, 1.0, fz * C.v * 0.55 + outF * rzU * 3.2], nU, 0.28 + 0.42 * C.understeer);
          C._usSprayT = 0.11;
        }
        // ---- 漂移氮气充能（单套技巧回报体系，防画龙 0.3 s 门槛）与喷射雪尘尾流
        const absB = Math.abs(C.beta);
        const validDrift = !C.air && !C.wallHit && !C.resetting && !C.autoBrake && C.v > P.nitroDriftMinV && absB >= P.nitroDriftMinBeta;
        if (validDrift) {
          C.driftChargeT += h;
          const degNow = absB * 180 / Math.PI;
          if (degNow > C.driftMaxDegRun) C.driftMaxDegRun = degNow;
          if (C.driftChargeT >= P.nitroDriftWarmup) {
            const angK = Math.max(0, Math.min(1, (absB - P.nitroDriftMinBeta) / 0.26));
            const spdK = Math.max(0.5, Math.min(1.2, C.v / 25));
            const dn = P.nitroDriftRate * angK * spdK * h;
            C.nitro = Math.min(1, C.nitro + dn);
            C.nitroChargedTotal += dn;
            C.driftGainRun += dn;
          }
        } else {
          if (C.driftGainRun >= 0.03 && !C.resetting && !C.autoBrake) {
            C.driftBadgeT = P.driftBadgeDur;
            C.driftBadgeGain = C.driftGainRun;
            C.driftBadgeMaxDeg = C.driftMaxDegRun;
          }
          C.driftChargeT = 0;
          C.driftGainRun = 0;
          C.driftMaxDegRun = 0;
        }
        if (C.nitroOn && !C.air && C.v > 12 && C._nitroSprayT <= 0 && typeof Spray !== 'undefined' && Spray.puff && Spray.grain && typeof App !== 'undefined') {
          const rxN = Math.cos(C.yaw), rzN = Math.sin(C.yaw), nN = Course.normal(C.x, C.z, 0.35), tN = App.t;
          const axX = C.x - fx * 1.45, axZ = C.z - fz * 1.45;
          for (const side of [-1, 1]) {
            const wx0 = axX + side * rxN * 0.88, wz0 = axZ + side * rzN * 0.88, wy0 = Course.height(wx0, wz0, 0.5) + 0.12;
            for (let i = 0; i < 4; i++) {
              Spray.puff(tN, wx0, wy0, wz0, fx * C.v * 0.18 - fx * (4 + 3 * Math.random()) + side * rxN * 1.1, 1.4 + 1.2 * Math.random(), fz * C.v * 0.18 - fz * (4 + 3 * Math.random()) + side * rzN * 1.1, 0.82, 0.09 + 0.07 * Math.random(), 2.2, 1, 0.75, 1.5);
            }
            for (let i = 0; i < 8; i++) {
              Spray.grain(tN, wx0, wy0 + 0.05, wz0, fx * C.v * 0.22 - fx * (5 + 4 * Math.random()) + (Math.random() - 0.5) * 1.6, 1.8 + 1.6 * Math.random(), fz * C.v * 0.22 - fz * (5 + 4 * Math.random()) + (Math.random() - 0.5) * 1.6, Math.random(), 2.6, 1.1, 1.6);
            }
          }
          C._nitroSprayT = 0.04;
        }
      }
    }

    // ---- 积分水平位置
    const rx = Math.cos(C.yaw), rz = Math.sin(C.yaw);
    let vx = fx * C.v + rx * C.vlat;
    let vz = fz * C.v + rz * C.vlat;
    if (!C.resetting) {
      C.x += vx * h;
      C.z += vz * h;
    } else {
      C.x += vx * h * 0.25;
      C.z += vz * h * 0.25;
    }
    // ---- 自然边界（树线 + 软雪路肩）与碰撞回中重置（替代空气硬墙摩擦）
    {
      const s = -C.z, cc = Course.at(s);
      C._bankSprayT = Math.max(0, C._bankSprayT - h);
      C._bankSndT = Math.max(0, C._bankSndT - h);
      if (C.resetting) {
        if (C.resetT >= P.resetBeatDur) {
          // 执行回中：放到当前 s 的赛道中线，车头顺切线，恢复至合理巡航速度（41–65 km/h）
          const sReset = Math.max(15, -C.z);
          const ccR = Course.at(sReset);
          const tyR = Course.tanAt ? Course.tanAt(sReset) : Course.yawAt(sReset);
          C.x = ccR.cx;
          C.z = -sReset;
          C.y = Course.height(C.x, C.z, 0.5);
          C.yaw = tyR;
          C.v = Math.max(P.resetVMin, Math.min(P.resetVMax, C.resetPreV * P.resetVKeep));
          C.vlat = 0; C.steer = 0; C.yawRate = 0; C.ay = 0; C.aLatGrav = 0; C.beta = 0;
          C.frontSat = 0; C.rearSat = 0; C.understeer = 0; C.understeerT = 0; C.drifting = false; C.driftK = 0;
          C.air = false; C.airT = 0; C.airH = 0; C.unweighted = false; C.unwT = 0;
          C.wallHit = false; C.wallHardHit = false; C.bankDepth = 0; C.latNorm = 0; C.stuckT = 0;
          fx = Math.sin(C.yaw); fz = -Math.cos(C.yaw);
          vx = fx * C.v; vz = fz * C.v;
          const nR = Course.normal(C.x, C.z, 0.35);
          C.vy = -(nR[0] * vx + nR[2] * vz) / Math.max(0.2, nR[1]);
          C.resetting = false;
          C.resetT = 0;
          C.resetCd = P.resetCooldown;
          C.lastReset = {
            s: +sReset.toFixed(1),
            reason: C.resetReason,
            durS: +P.resetBeatDur.toFixed(3),
            preKmh: +(C.resetPreV * 3.6).toFixed(1),
            postKmh: +(C.v * 3.6).toFixed(1),
            penS: C.lastResetPen,
          };
          if (Game.onCarReset) Game.onCarReset(C.x, C.y, C.z, C.yaw);
          if (typeof Tracks !== 'undefined' && Tracks.reset) Tracks.reset();
        }
      } else if (cc && cc.hw) {
        const cosT = cc.cosT || 1;
        const normHw = cc.hw * cosT;
        const limNorm = Math.min(Math.max(7.5, normHw * 0.75), 13.5);
        const vergeW = P.vergeW;
        const lat = C.x - cc.cx;
        const latNorm = lat * cosT;
        const overNorm = Math.abs(latNorm) - limNorm;
        const wasWall = C._wasWall;
        C.latNorm = latNorm;
        C.limNorm = limNorm;
        C.wallHit = overNorm > 0;
        C.wallHardHit = overNorm > vergeW;
        C.bankDepth = overNorm > 0 ? Math.min(1, overNorm / vergeW) : 0;

        // 1) 真实树干碰撞检测（边缘自然树线）
        let hitTree = false;
        if (C.resetCd <= 0 && !C.autoBrake && C.airH < 3.5 && Math.abs(latNorm) > limNorm - 0.5 && Course.nearTree) {
          Course.nearTree(C.x, C.z, _tn);
          if (_tn.ok && !_tn.soft && _tn.d < (_tn.r || 0.9) + P.treeHitPad) hitTree = true;
        }
        // 2) 软雪缓冲路肩陷车计时
        if (overNorm > 1.2 && C.v < 10) C.stuckT += h;
        else C.stuckT = Math.max(0, C.stuckT - 2 * h);
        // 3) 触发自动回中：撞树 OR 冲出软雪路肩（> limNorm + 2.2 m）OR 陷雪超时（> 0.65 s）
        const hitOut = !C.autoBrake && C.resetCd <= 0 && (overNorm > vergeW || C.stuckT > 0.65);

        if (hitTree || hitOut) {
          const sg = Math.sign(lat) || 1;
          const ty = Course.tanAt ? Course.tanAt(s) : Course.yawAt(s);
          const vOut = Math.max(2, sg * (vx * Math.cos(ty) + vz * Math.sin(ty)));
          const hitPos = hitTree ? [_tn.x, C.y + 0.4, _tn.z] : [C.x + sg * rx * 0.95, C.y + 0.3, C.z + sg * rz * 0.95];
          const nWall = Course.normal(C.x, C.z, 0.35);
          C.wallImpactV = vOut;
          C.resetPreV = C.v;
          C.resetReason = hitTree ? 'tree' : 'offtrack';
          C.resetCount++;
          C.resetting = true;
          C.resetT = 0;
          C.resetToastT = 1.65;
          C.v *= 0.35;
          C.vlat *= 0.15;
          // 撞树/出界惩罚：扣除 35% 氮气并打断当前漂移充能连段
          C.nitro = Math.max(0, C.nitro - P.nitroResetLoss);
          C.nitroOn = false; C.nitroBurstRem = 0; C.nitroBurstAge = 0;
          C.driftChargeT = 0; C.driftGainRun = 0; C.driftMaxDegRun = 0; C.driftBadgeT = 0;
          if (typeof Game.shake === 'number') Game.shake = Math.max(Game.shake, 0.055);
          if (typeof Game.fovKick === 'number') Game.fovKick = Math.max(Game.fovKick, 0.045);
          if (typeof Spray !== 'undefined' && Spray.slap && typeof App !== 'undefined') {
            Spray.slap(App.t, hitPos, [vx * 0.5, 2.8, vz * 0.5], nWall, 1.5);
          }
          if (Game.events) Game.events.push({ type: 'crash', x: hitPos[0], z: hitPos[2], v: Math.max(5, vOut), __car: true });
          const raceActive = typeof Rings !== 'undefined' && Rings.line && Rings.line.st === 'go' && Rings.addResetPenalty;
          C.lastResetPen = raceActive ? P.resetPenaltyS : 0;
          if (raceActive) Rings.addResetPenalty(P.resetPenaltyS);
          vx = fx * C.v; vz = fz * C.v;
        } else if (overNorm > 0) {
          // 软深雪路肩（limNorm .. limNorm+2.2m）：渐进阻力 + 雪堆微抖 + 扬雪，玩家及时打回仍可救车不重置
          const sg = Math.sign(lat) || 1;
          const depthK = C.bankDepth;
          const spdK = Math.min(1, C.v / 22);
          const ty = Course.tanAt ? Course.tanAt(s) : Course.yawAt(s);
          let dy = ty - C.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          const vOut = Math.max(0, sg * (vx * Math.cos(ty) + vz * Math.sin(ty)));
          const hitPos = [C.x + sg * rx * 0.95, C.y + 0.25, C.z + sg * rz * 0.95];
          const nWall = Course.normal(C.x, C.z, 0.35);
          const snowDecel = (2.6 + 4.8 * depthK) + (0.002 + 0.004 * depthK) * C.v * C.v;
          C.v = Math.max(0, C.v - snowDecel * h);
          C.vlat *= Math.max(0, 1 - (2.0 + 4.0 * depthK) * h);
          // [car][天脊峰] 软肩不再免费把车头自动掰回赛道切线（滑雪物理 07_game 早已删掉同款隐形回正）：
          // 天脊峰是高速宽缓山脊/雪道，此前松手或懒打方向也被这把回正 + 出界传送一路救回，玩家全程不用主动漂/打方向。
          // 这里仅天脊峰(style alpine)关掉这份额外切线回正；车身对速度的自回正(yawBite/driftRecover)仍在，玩家主动打方向/漂移可救车；
          // 不操作则继续宽出、深雪减速，最终照旧走硬出界/撞树/陷雪回中并 +2s（出界回中与漏门 +2s 罚时原样保留）。寒烟/丹崖(style 非 alpine)不变。
          if (Course.style !== 'alpine') C.yaw += dy * Math.min(1, (1.2 + 2.0 * depthK) * h);
          if (typeof Game.shake === 'number') Game.shake = Math.max(Game.shake, (0.014 + 0.030 * depthK) * spdK);
          if (!wasWall && vOut > 1.0) C.wallImpactV = vOut;
          if (C.v > 4 && C._bankSprayT <= 0 && typeof Spray !== 'undefined' && Spray.slap && typeof App !== 'undefined') {
            Spray.slap(App.t, hitPos, [vx, 1.4, vz], nWall, 0.45 + 0.85 * depthK * spdK);
            C._bankSprayT = 0.11;
          }
          if (C.v > 4 && C._bankSndT <= 0 && Game.events) {
            Game.events.push({ type: 'brush', x: hitPos[0], z: hitPos[2], v: C.v, __car: true });
            C._bankSndT = 0.32;
          }
          fx = Math.sin(C.yaw); fz = -Math.cos(C.yaw);
          const rx2 = Math.cos(C.yaw), rz2 = Math.sin(C.yaw);
          vx = fx * C.v + rx2 * C.vlat;
          vz = fz * C.v + rz2 * C.vlat;
        }
        C._wasWall = C.wallHit;
        C._wasHard = C.wallHardHit;
      }
    }
    C.vx = vx; C.vz = vz;

    // ---- 竖直动力学：抛体自由落体 vs 地形支持力（统一支持跳台起跳与自然坡顶腾空）
    const gy = Course.height(C.x, C.z, 0.5);
    const n = Course.normal(C.x, C.z, 0.35);
    const vh = Math.hypot(vx, vz);
    const gVy = -(n[0] * vx + n[2] * vz) / Math.max(0.2, n[1]);
    const yFree = C.y + C.vy * h - 0.5 * P.grav * h * h;
    const vyFree = C.vy - P.grav * h;
    if (yFree <= gy) {
      // 触地 / 贴地：硬夹至 gy，落地穿透量严格为 0
      C.y = gy;
      if (C.air) {
        // 按着陆坡面法向计算真实冲击速度：顺坡落地（impactV <= 2.4）获完美推进，干净落地（<= 4.0）获小推进，重落地（> 4.0）按超阈值掉速
        const vn = vx * n[0] + vyFree * n[1] + vz * n[2];
        const impactV = Math.max(0, -vn);
        const flightT = C.airT;
        const peakH = C.airPeak;
        const airDist = Math.hypot(C.x - C.airX0, C.z - C.airZ0);
        C.landV = impactV;
        C.lastAirT = flightT;
        C.lastAirPeak = peakH;
        C.lastImpactV = impactV;
        C.lastAirDist = airDist;
        C.jumps++;

        const qualified = flightT >= P.airMinT && peakH >= P.airMinPeak;
        let grade = 'none', score = 0, boostV = 0;
        if (qualified) {
          const baseScore = Math.round(120 * flightT + 45 * peakH + 2.5 * airDist);
          if (impactV <= P.perfectImpactMax && Math.abs(C.beta) < P.perfectBetaMax) {
            grade = 'perfect';
            score = Math.round(baseScore * 1.5);
            boostV = P.perfectBoostV;
            C.cleanLandings++;
            C.perfectLandings++;
            if (!C.autoBrake && !C.resetting) {
              C.nitro = Math.min(1, C.nitro + P.nitroPerfectAdd);
              C.nitroChargedTotal += P.nitroPerfectAdd;
              C.boostCapAdd = Math.max(C.boostCapAdd, P.perfectCapAdd);
              C.boostCapDur = P.perfectCapDur;
              C.boostCapT = P.perfectCapDur;
              C.v = Math.min(P.vmax + C.boostCapAdd, C.v + boostV);
              if (typeof Game.fovKick === 'number') Game.fovKick = Math.max(Game.fovKick, 0.045);
              if (typeof Spray !== 'undefined' && Spray.slap && typeof App !== 'undefined') {
                const spL = [C.x - fx * 1.31 - rx * 0.88, gy + 0.10, C.z - fz * 1.31 - rz * 0.88];
                const spR = [C.x - fx * 1.31 + rx * 0.88, gy + 0.10, C.z - fz * 1.31 + rz * 0.88];
                Spray.slap(App.t, spL, [vx * 0.5 - rx * 2.2, 1.4, vz * 0.5 - rz * 2.2], n, 0.55);
                Spray.slap(App.t, spR, [vx * 0.5 + rx * 2.2, 1.4, vz * 0.5 + rz * 2.2], n, 0.55);
              }
            }
          } else if (impactV <= P.landV0) {
            grade = 'clean';
            score = baseScore;
            boostV = P.cleanBoostV;
            C.cleanLandings++;
            if (!C.autoBrake && !C.resetting) {
              C.nitro = Math.min(1, C.nitro + P.nitroCleanAdd);
              C.nitroChargedTotal += P.nitroCleanAdd;
              C.boostCapAdd = Math.max(C.boostCapAdd, P.cleanCapAdd);
              C.boostCapDur = P.cleanCapDur;
              C.boostCapT = P.cleanCapDur;
              C.v = Math.min(P.vmax + C.boostCapAdd, C.v + boostV);
              if (typeof Game.fovKick === 'number') Game.fovKick = Math.max(Game.fovKick, 0.025);
            }
          } else {
            grade = 'heavy';
            score = Math.round(baseScore * 0.4);
            if (!C.autoBrake) {
              const loss = Math.min(C.v * P.landLossMax, P.landLossK * (impactV - P.landV0));
              C.v = Math.max(0, C.v - loss);
            }
          }
          C.airScoreTotal += score;
          C.airBadgeT = P.airBadgeDur;
          C.airBadgeGrade = grade;
          C.airBadgeScore = score;
          C.airBadgeDist = airDist;
          C.airBadgeAirT = flightT;
          C.airBadgePeak = peakH;
        } else if (impactV > P.landV0 && !C.autoBrake) {
          const loss = Math.min(C.v * P.landLossMax, P.landLossK * (impactV - P.landV0));
          C.v = Math.max(0, C.v - loss);
        }
        C.lastAirScore = score;
        C.lastLandGrade = grade;
        C.lastLandBoost = boostV;

        // 速度变化后同步更新世界速度向量与贴坡竖直速度（不弹跳）
        vx = fx * C.v + rx * C.vlat;
        vz = fz * C.v + rz * C.vlat;
        C.vx = vx; C.vz = vz;
        const gVyPost = -(n[0] * vx + n[2] * vz) / Math.max(0.2, n[1]);
        const hit = Math.min(1, Math.max(0, (impactV - 1.5) / 9.5));
        if (typeof Game.shake === 'number') Game.shake = Math.max(Game.shake, 0.032 * hit + 0.012 * Math.min(1, flightT));
        if (typeof Game.fovKick === 'number') Game.fovKick = Math.max(Game.fovKick, 0.055 * hit);
        if (Game.events) Game.events.push({ type: 'land', v: impactV, airT: flightT, peak: peakH, dist: airDist, grade, score, __car: true });
        C.air = false;
        C.airT = 0;
        C.airH = 0;
        C.vy = gVyPost;
      } else {
        // 贴地：沿来向后向差分获取坡面切向速度，避免 lip 前 0.35 m 提前平均到下坡而吃掉上抛动量
        if (vh > 0.8 && !C.autoBrake) {
          const ds = Math.max(0.35, vh * h);
          const inv = ds / vh;
          const hBack = Course.height(C.x - vx * inv, C.z - vz * inv, 0.5);
          const vyBack = ((gy - hBack) / ds) * vh;
          C.vy = Math.max(-38, Math.min(P.vyLaunchMax, vyBack));
        } else {
          C.vy = gVy;
        }
        C.airH = 0;
      }
      C.unweighted = false;
      C.unwT = 0;
    } else {
      // 离地抛体运动
      C.y = yFree;
      C.vy = vyFree;
      const gap = C.y - gy;
      C.airH = gap;
      C.unweighted = true;
      C.unwT += h;
      if (!C.air && gap >= P.airThresh) {
        C.air = true;
        C.airT = C.unwT;
        C.airPeak = gap;
        C.airX0 = C.x - vx * C.unwT;
        C.airZ0 = C.z - vz * C.unwT;
        if (Game.events) Game.events.push({ type: 'takeoff', __car: true });
      } else if (C.air) {
        C.airT += h;
        if (gap > C.airPeak) C.airPeak = gap;
        if (!C.autoBrake && !C.resetting && C.airT >= P.airMinT && C.airPeak >= 0.6) {
          const dnAir = P.nitroAirRate * h;
          C.nitro = Math.min(1, C.nitro + dnAir);
          C.nitroChargedTotal += dnAir;
        }
      }
    }
    const dyNow = C.y - gy;
    if (dyNow < C.minDeltaY) C.minDeltaY = dyNow;

    // ---- 写回引擎状态
    const rxW = Math.cos(C.yaw), rzW = Math.sin(C.yaw);
    S.p[0] = C.x; S.p[1] = C.y; S.p[2] = C.z;
    S.v[0] = fx * C.v + rxW * C.vlat;
    S.v[1] = C.vy;
    S.v[2] = fz * C.v + rzW * C.vlat;
    S.h = gy;
    S.e = Math.max(0, C.y - gy);
    S.leg = 0;
    S.air = C.air;
    S.contact = !C.air;
    S.airT = C.airT;
    S.landV = C.landV;
    const airKT = C.air ? Math.min(1, Math.max(0.4, C.airH / 0.6)) * Math.min(1, C.airT / 0.14) : 0;
    S.airK = (S.airK || 0) + (airKT - (S.airK || 0)) * Math.min(1, (C.air ? 14 : 16) * h);
    S.beta = 0; S.betaV = 0;          // 朝向由 yaw 决定，不再让滑雪的姿态系统插手
    S.dp = 0; S.dpGo = 0;             // 屏蔽滑雪双杖撑雪脉冲（避免停车时追尾相机 FOV/距离被撑杖周期拉动）
    S.yaw = C.yaw;
    S.speed = C.v;
    S.aReac = C.ay;
    // ---- 四轮接地坐标（车体局部 [右, 上, 后]）喂给 Tracks 与 Spray：轮距 1.88 m（±0.94 m），轴距 2.62 m（±1.31 m），外缘 2.19 m 匹配 2.26 m 车宽
    // 漂移时按侧滑强度加深胎痕（最高 1.85×），由 17_tracks 原生侧滑刮雪生成深沟与雪埂
    S.carWheels = CAR_WHEELS;
    S.carFwd = [fx, 0, fz];
    S.carTrackDeep = 1.0 + 0.85 * (C.driftK || 0);
    if (inner) inner(S, h);
   };
   hook.__carHook = true;
   return hook;
  }
  if (Game.reset && !Game.reset.__carReset) {
    const R0 = Game.reset;
    const rHook = function () { const out = R0.apply(this, arguments); resetCar(); return out; };
    rHook.__carReset = true;
    Game.reset = rHook;
  }
  function install() {
    if (Game.onStep && Game.onStep.__carHook) return;
    Game.onStep = makeHook(Game.onStep);
  }
  install();
  // ---- 轻量化驾驶状态提示（推头/漂移/氮气条/回中重置/侧边腾空与漂移充能浮标）
  let gripEl = null, gripFill = null, gripLbl = null, gripLastTxt = '', toastEl = null, toastLastTxt = '';
  let airEl = null, airMain = null, airSub = null, airLastMain = '', airLastSub = '';
  let nitroEl = null, nitroFill = null, nitroPct = null, nitroLbl = null, nitroLastPct = '';
  let driftPopEl = null, driftPopMain = null, driftPopSub = null, driftPopLastM = '', driftPopLastS = '';
  function updateGripHud() {
    if (typeof document === 'undefined') return;
    const host = document.getElementById('hud') || document.getElementById('app');
    if (!host) return;
    if (!gripEl) {
      const st = document.createElement('style');
      st.textContent = '#car-grip{position:absolute;left:var(--gl,24px);bottom:calc(var(--gb,22px) + 144px);display:flex;flex-direction:column;gap:4px;pointer-events:none;opacity:0;transition:opacity .18s;font-family:var(--f-ui,system-ui);text-shadow:0 1px 10px rgba(5,8,13,.65)}'
        + '#car-grip.on{opacity:1}#car-grip .lbl{font-size:11px;letter-spacing:.18em;color:#ffd08a;font-weight:500}'
        + '#car-grip.us .lbl{color:#ff9d7a}#car-grip.dr .lbl{color:#8be9ff}'
        + '#car-grip .bar{width:92px;height:3px;border-radius:2px;background:rgba(244,247,251,.18);overflow:hidden}'
        + '#car-grip .bar i{display:block;height:100%;width:0;background:#ffd08a;transition:width .06s linear,background .15s}'
        + '#car-grip.us .bar i{background:#ff7a59}#car-grip.dr .bar i{background:#7ce8ff}'
        + '#car-nitro{position:absolute;left:var(--gl,24px);bottom:calc(var(--gb,22px) + 106px);display:flex;flex-direction:column;gap:4px;pointer-events:none;opacity:0;transition:opacity .2s;font-family:var(--f-ui,system-ui);font-variant-numeric:tabular-nums;text-shadow:0 1px 10px rgba(5,8,13,.7);z-index:4}'
        + '#car-nitro.on{opacity:1}#car-nitro .nr{display:flex;align-items:baseline;justify-content:space-between;gap:6px;width:136px;font-size:10px;letter-spacing:.10em;white-space:nowrap;color:rgba(244,247,251,.72)}'
        + '#car-nitro.ready .nr{color:#ffd08a}#car-nitro.fire .nr{color:#fff4d2}'
        + '#car-nitro .nb{position:relative;width:136px;height:6px;border-radius:3px;background:rgba(244,247,251,.16);border:1px solid rgba(244,247,251,.16);overflow:hidden;box-shadow:0 2px 8px rgba(4,8,15,.35)}'
        + '#car-nitro .nb i{display:block;height:100%;width:0;background:linear-gradient(90deg,#3ca8ff,#8be9ff);transition:width .05s linear,background .16s}'
        + '#car-nitro .nb .tick{position:absolute;left:50%;top:0;bottom:0;width:1.5px;background:rgba(6,12,22,.82);box-shadow:0 0 2px rgba(255,255,255,.35);pointer-events:none}'
        + '#car-nitro.ready .nb{border-color:rgba(120,214,255,.68);box-shadow:0 0 10px rgba(72,188,255,.28)}#car-nitro.ready .nb i{background:linear-gradient(90deg,#3bb6ff,#b4f0ff)}'
        + '#car-nitro.fire .nb{border-color:rgba(180,242,255,.95);box-shadow:0 0 16px rgba(56,178,255,.72)}#car-nitro.fire .nb i{background:linear-gradient(90deg,#2fa8ff,#d8fbff)}'
        + '#car-nitro.fire .nr{color:#b8f0ff}'
        + '#app.car-pad-on #car-nitro{bottom:auto;top:172px;left:16px}#app.car-pad-on #car-grip{bottom:auto;top:208px;left:16px}'
        + '#car-toast{position:absolute;top:24%;left:50%;transform:translate(-50%,-6px);padding:8px 18px;border-radius:999px;background:rgba(8,12,20,.62);border:1px solid rgba(255,157,122,.48);color:#ffe4d8;font:500 13px/1.2 var(--f-ui,system-ui);letter-spacing:.18em;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .2s,transform .25s;z-index:6}'
        + '#car-toast.on{opacity:1;transform:translate(-50%,0)}'
        + '#car-air{position:absolute;right:var(--gl,24px);top:28%;transform:translate3d(28px,0,0) scale(.96);display:flex;flex-direction:column;align-items:flex-end;gap:3px;min-width:142px;padding:9px 14px 9px 16px;border-radius:10px;background:rgba(10,14,22,.62);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border:1px solid rgba(244,247,251,.16);border-left:3px solid rgba(244,247,251,.55);box-shadow:0 8px 24px rgba(4,8,15,.36);color:#f4f7fb;font-family:var(--f-ui,system-ui);font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .2s ease,transform .24s cubic-bezier(.22,1,.36,1),border-color .18s;text-shadow:0 1px 8px rgba(5,8,13,.65);z-index:5}'
        + '#car-air.on{opacity:1;transform:translate3d(0,0,0) scale(1)}'
        + '#car-air .m{display:flex;align-items:baseline;gap:8px;font-size:12px;font-weight:500;letter-spacing:.12em;line-height:1.15}'
        + '#car-air .m b{font-size:18px;font-weight:600;letter-spacing:.04em}'
        + '#car-air .s{font-size:10px;letter-spacing:.12em;color:rgba(244,247,251,.68);line-height:1.1}#car-air .s:empty{display:none}'
        + '#car-air.perfect{border-color:rgba(255,208,138,.36);border-left-color:#ffd08a;background:rgba(20,16,10,.66)}#car-air.perfect .m{color:#ffe2b3}#car-air.perfect .m b{color:#ffd08a}'
        + '#car-air.clean{border-color:rgba(139,233,255,.34);border-left-color:#8be9ff;background:rgba(10,18,28,.64)}#car-air.clean .m{color:#c9f4ff}#car-air.clean .m b{color:#8be9ff}'
        + '#car-air.heavy{border-color:rgba(255,157,122,.34);border-left-color:#ff9d7a;background:rgba(24,12,10,.64)}#car-air.heavy .m{color:#ffd2c2}#car-air.heavy .m b{color:#ff9d7a}'
        + '#car-drift-pop{position:absolute;right:var(--gl,24px);top:calc(28% + 66px);transform:translate3d(28px,0,0) scale(.96);display:flex;flex-direction:column;align-items:flex-end;gap:2px;min-width:136px;padding:8px 14px 8px 16px;border-radius:10px;background:rgba(10,16,26,.60);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border:1px solid rgba(139,233,255,.28);border-left:3px solid #7ce8ff;box-shadow:0 8px 22px rgba(4,8,15,.34);color:#dff8ff;font-family:var(--f-ui,system-ui);font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .18s ease,transform .22s cubic-bezier(.22,1,.36,1),border-color .18s;text-shadow:0 1px 8px rgba(5,8,13,.65);z-index:5}'
        + '#car-drift-pop.on{opacity:1;transform:translate3d(0,0,0) scale(1)}'
        + '#car-drift-pop.done{border-color:rgba(255,208,138,.42);border-left-color:#ffd08a;background:rgba(20,16,10,.64);color:#ffe7be}'
        + '#car-drift-pop .m{display:flex;align-items:baseline;gap:8px;font-size:12px;font-weight:500;letter-spacing:.12em;line-height:1.15}'
        + '#car-drift-pop .m b{font-size:16px;font-weight:600;color:#8be9ff}#car-drift-pop.done .m b{color:#ffd08a}'
        + '#car-drift-pop .s{font-size:10px;letter-spacing:.12em;color:rgba(244,247,251,.66);line-height:1.1}#car-drift-pop .s:empty{display:none}'
        + '@media (max-width:680px){#car-air{right:12px;top:21%;padding:7px 11px 7px 13px;min-width:120px}#car-air .m{font-size:11px;gap:6px}#car-air .m b{font-size:15px}#car-drift-pop{right:12px;top:calc(21% + 58px);padding:6px 11px 6px 13px;min-width:118px}#car-drift-pop .m{font-size:11px}#car-drift-pop .m b{font-size:14px}}';
      document.head.appendChild(st);
      gripEl = document.createElement('div');
      gripEl.id = 'car-grip';
      gripEl.innerHTML = '<div class="lbl"></div><div class="bar"><i></i></div>';
      host.appendChild(gripEl);
      gripLbl = gripEl.querySelector('.lbl');
      gripFill = gripEl.querySelector('.bar i');
      nitroEl = document.createElement('div');
      nitroEl.id = 'car-nitro';
      nitroEl.innerHTML = '<div class="nr"><span class="nl">NITRO [Shift]</span><b class="np">0%</b></div><div class="nb"><i></i><span class="tick"></span></div>';
      host.appendChild(nitroEl);
      nitroLbl = nitroEl.querySelector('.nl');
      nitroPct = nitroEl.querySelector('.np');
      nitroFill = nitroEl.querySelector('.nb i');
      toastEl = document.createElement('div');
      toastEl.id = 'car-toast';
      (document.getElementById('app') || host).appendChild(toastEl);
      airEl = document.createElement('div');
      airEl.id = 'car-air';
      airEl.innerHTML = '<div class="m"></div><div class="s"></div>';
      host.appendChild(airEl);
      airMain = airEl.querySelector('.m');
      airSub = airEl.querySelector('.s');
      driftPopEl = document.createElement('div');
      driftPopEl.id = 'car-drift-pop';
      driftPopEl.innerHTML = '<div class="m"></div><div class="s"></div>';
      host.appendChild(driftPopEl);
      driftPopMain = driftPopEl.querySelector('.m');
      driftPopSub = driftPopEl.querySelector('.s');
    }
    const en = typeof I18N !== 'undefined' && I18N.en && I18N.en();
    const active = Game.mode === 'run' && C.on && !C.autoBrake && C.v > 8;
    const showUS = active && !C.resetting && C.understeerT > 0.22;
    const showDR = active && !C.resetting && !showUS && C.driftK > 0.30;
    const show = showUS || showDR;
    gripEl.classList.toggle('on', show);
    gripEl.classList.toggle('us', showUS);
    gripEl.classList.toggle('dr', showDR);
    if (show) {
      const txt = showUS ? (en ? 'UNDERSTEER · LIFT / BRAKE' : '推头 · 轻刹入弯') : (en ? 'DRIFT' : '漂移控制');
      if (txt !== gripLastTxt) { gripLbl.textContent = txt; gripLastTxt = txt; }
      const pct = Math.round(Math.min(1, showUS ? C.frontSat : C.driftK) * 100);
      gripFill.style.width = pct + '%';
    }
    const showToast = Game.mode === 'run' && C.resetToastT > 0;
    toastEl.classList.toggle('on', showToast);
    if (showToast) {
      const why = C.resetReason === 'tree' ? (en ? 'TREE IMPACT' : '撞树') : (en ? 'OFF TRACK' : '冲出赛道');
      const penTxt = C.lastResetPen > 0 ? (en ? ' · +' + C.lastResetPen + ' s' : ' · +' + C.lastResetPen + ' 秒') : '';
      const tTxt = why + (en ? ' · RECENTERED' : ' · 回中重置') + penTxt;
      if (tTxt !== toastLastTxt) { toastEl.textContent = tTxt; toastLastTxt = tTxt; }
    }
    const liveAir = Game.mode === 'run' && C.on && !C.autoBrake && !C.resetting && C.air && C.airT > 0.25;
    const badgeAir = Game.mode === 'run' && C.on && !C.resetting && !liveAir && C.airBadgeT > 0 && C.airBadgeGrade !== 'none';
    const showAir = liveAir || badgeAir;
    airEl.classList.toggle('on', showAir);
    airEl.classList.toggle('perfect', badgeAir && C.airBadgeGrade === 'perfect');
    airEl.classList.toggle('clean', badgeAir && C.airBadgeGrade === 'clean');
    airEl.classList.toggle('heavy', badgeAir && C.airBadgeGrade === 'heavy');
    if (liveAir) {
      const mHtml = '<span>' + (en ? 'AIR ' : '腾空 ') + C.airT.toFixed(2) + ' s · ' + C.airPeak.toFixed(1) + ' m</span>';
      if (mHtml !== airLastMain) { airMain.innerHTML = mHtml; airLastMain = mHtml; }
      if (airLastSub !== '') { airSub.textContent = ''; airLastSub = ''; }
    } else if (badgeAir) {
      const g = C.airBadgeGrade, sc = C.airBadgeScore;
      let lbl;
      if (g === 'perfect') lbl = en ? 'PERFECT · BOOST' : '顺坡完美 · 推进';
      else if (g === 'clean') lbl = en ? 'CLEAN · BOOST' : '干净落地 · 推进';
      else lbl = en ? 'HEAVY LANDING' : '重落地';
      const mHtml = '<span>' + lbl + '</span><b>+' + sc + '</b>';
      const nAdd = g === 'perfect' ? ' · +' + Math.round(P.nitroPerfectAdd * 100) + '% ' + (en ? 'NITRO' : '氮气') : (g === 'clean' ? ' · +' + Math.round(P.nitroCleanAdd * 100) + '% ' + (en ? 'NITRO' : '氮气') : '');
      const sTxt = C.airBadgeAirT.toFixed(2) + ' s · ' + C.airBadgePeak.toFixed(1) + ' m · ' + Math.round(C.airBadgeDist) + ' m' + nAdd;
      if (mHtml !== airLastMain) { airMain.innerHTML = mHtml; airLastMain = mHtml; }
      if (sTxt !== airLastSub) { airSub.textContent = sTxt; airLastSub = sTxt; }
    }
    // ---- 氮气能量条（两段半槽 50%/100%，点按释放半槽；桌面左下车速上方 / 手机左上避开触控区）
    const showNitro = Game.mode === 'run' && C.on && !C.autoBrake;
    const nPct = Math.round(Math.max(0, Math.min(1, C.nitro)) * 100);
    const nAvail = Math.max(0, C.nitro - C.nitroBurstRem);
    const nSegs = Math.floor((C.nitro + 1e-4) / P.nitroBurstCost);
    nitroEl.classList.toggle('on', showNitro);
    nitroEl.classList.toggle('ready', nAvail >= P.nitroBurstCost - 1e-4 && !C.nitroOn);
    nitroEl.classList.toggle('fire', !!C.nitroOn);
    if (showNitro) {
      nitroFill.style.width = nPct + '%';
      const pTxt = nPct + '%';
      if (pTxt !== nitroLastPct) { nitroPct.textContent = pTxt; nitroLastPct = pTxt; }
      const segTag = nSegs > 0 ? (' · ' + nSegs + '/2') : '';
      const nLblTxt = C.nitroOn ? (en ? 'NITRO BOOST' : '氮气喷射') : (en ? 'NITRO [Shift]' + segTag : '氮气 [Shift]' + segTag);
      if (nitroLbl.textContent !== nLblTxt) nitroLbl.textContent = nLblTxt;
    }
    // ---- 侧边漂移充能实时弹出（与 #car-air 同侧同视觉语系，统一归口氮气回报）
    const liveDriftPop = Game.mode === 'run' && C.on && !C.autoBrake && !C.resetting && C.driftChargeT >= P.nitroDriftWarmup && C.driftGainRun >= 0.01;
    const doneDriftPop = Game.mode === 'run' && C.on && !C.resetting && !liveDriftPop && C.driftBadgeT > 0 && C.driftBadgeGain >= 0.03;
    driftPopEl.classList.toggle('on', liveDriftPop || doneDriftPop);
    driftPopEl.classList.toggle('done', doneDriftPop);
    if (liveDriftPop) {
      const deg = Math.round(Math.abs(C.beta) * 180 / Math.PI);
      const gainP = Math.max(1, Math.round(C.driftGainRun * 100));
      const mH = '<span>' + (en ? 'DRIFT ' + deg + '°' : '漂移 ' + deg + '°') + '</span><b>+' + gainP + '%</b>';
      const sT = en ? 'CHARGING NITRO' : '氮气充能中';
      if (mH !== driftPopLastM) { driftPopMain.innerHTML = mH; driftPopLastM = mH; }
      if (sT !== driftPopLastS) { driftPopSub.textContent = sT; driftPopLastS = sT; }
    } else if (doneDriftPop) {
      const gainP = Math.max(1, Math.round(C.driftBadgeGain * 100));
      const maxD = Math.round(C.driftBadgeMaxDeg);
      const mH = '<span>' + (en ? 'CLEAN DRIFT' : '漂亮漂移') + '</span><b>+' + gainP + '%</b>';
      const sT = (en ? 'NITRO +' + gainP + '% · MAX ' + maxD + '°' : '氮气 +' + gainP + '% · 峰值 ' + maxD + '°');
      if (mH !== driftPopLastM) { driftPopMain.innerHTML = mH; driftPopLastM = mH; }
      if (sT !== driftPopLastS) { driftPopSub.textContent = sT; driftPopLastS = sT; }
    }
  }

  // 99_main 在启动阶段会重装 onStep，所以持续盯着，被顶掉就重新包一层；同时回到 title 时清理车状态
  (function watch() { install(); if (Game.mode === 'title' && (C.on || C.autoBrake)) resetCar(); updateGripHud(); requestAnimationFrame(watch); })();
  // 给外部调参/调试/比赛控制用
  function setEnv(cfg) {
    if (!cfg || typeof cfg !== 'object') return C.env;
    C.env.preset = cfg.preset || 'day';
    C.env.muK = isFinite(cfg.muK) ? cfg.muK : 1;
    C.env.dragK = isFinite(cfg.dragK) ? cfg.dragK : 1;
    C.env.rollK = isFinite(cfg.rollK) ? cfg.rollK : 1;
    C.env.sprayK = isFinite(cfg.sprayK) ? cfg.sprayK : 1;
    return C.env;
  }
  window.__car = { P, C, reset: resetCar, setBrake, park: parkCar, setEnv, press: (k, down) => { if (down) KEY.add(k); else KEY.delete(k); }, info: () => ({ mode: Game.mode, installed: !!(Game.onStep && Game.onStep.__carHook), calls }), dbg: (s) => { const c = Course.at(s); return { cx: c.cx, hw: c.hw, yaw: Course.yawAt(s), y: Course.height(c.cx, -s, 0.5) }; }, h: (x, z) => Course.height(x, z, 0.5), refs: () => ({ Course, Game, Render: typeof Render !== 'undefined' ? Render : null, UI: typeof UI !== 'undefined' ? UI : null, I18N: typeof I18N !== 'undefined' ? I18N : null }) };
})();
