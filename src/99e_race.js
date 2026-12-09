// ---------------------------------------------------------------- [car] 比赛闭环与气候赛事胶水层
// 1) 复用 92_rings.js 的「速降线」（LINES.a）完整状态机：
//    倒计时(hold) → 起跑(go) → 分站计时与最佳对比 → 终点圈(lineEnd()/Course.segs[Course.ROUTE.length].s0，终点下标由 ROUTE 行数派生)
//    → 车辆平滑刹停(autoBrake) → 停车(park) → 结算卡 + localStorage 分气候纪录 → 回车再来一局
// 2) 阶段 4 赛事气候/时段预设（晴昼 / 黄昏 / 暴雪 / 极光夜）：
//    锁定时段与天气（Sky.rate=0, Weather.auto=false）、联动车辆物理 C.env（抓地/风阻/滚阻/雪雾）、
//    联动夜间车头大灯功率/曝光/弯道风灯，并按气候分榜（coldsmoke.line4.*）。
(() => {
  if (typeof window === 'undefined' || typeof Game === 'undefined' || typeof Rings === 'undefined') return;
  if (window.__race) return;

  const WX_STORE = 'carWeatherPreset';
  const CITY_STORE = 'carHideCity';
  const PRESET_LIST = [
    ['day', '晴昼', 'Clear Day'],
    ['sunset', '黄昏', 'Sunset'],
    ['blizzard', '暴雪', 'Blizzard'],
    ['aurora', '极光夜', 'Aurora Night'],
  ];
  const PRESETS = {
    day: {
      id: 'day', zh: '晴昼', en: 'Clear Day',
      clock: (typeof Sky !== 'undefined' && Sky.times && Sky.times.day) ? Sky.times.day : 619.7,
      wx: 'light', snowKind: 'a', sigCap: null, forceShow: null,
      lampPower: 37, nightStop: 0.20, lanterns: 1.0,
      env: { preset: 'day', muK: 1.00, dragK: 1.00, rollK: 1.00, sprayK: 1.00 },
    },
    sunset: {
      id: 'sunset', zh: '黄昏', en: 'Sunset',
      clock: 1095,
      wx: 'light', snowKind: 'a', sigCap: null, forceShow: null,
      lampPower: 48, nightStop: 0.20, lanterns: 1.15,
      env: { preset: 'sunset', muK: 0.96, dragK: 1.00, rollK: 0.95, sprayK: 1.00 },
    },
    blizzard: {
      id: 'blizzard', zh: '暴雪', en: 'Blizzard',
      clock: 700,
      wx: 'heavy', snowKind: 'b', sigCap: 0.0026, forceShow: null,
      lampPower: 48, nightStop: 0.20, lanterns: 1.20,
      env: { preset: 'blizzard', muK: 0.85, dragK: 1.12, rollK: 1.35, sprayK: 1.30 },
    },
    aurora: {
      id: 'aurora', zh: '极光夜', en: 'Aurora Night',
      clock: (typeof Sky !== 'undefined' && Sky.times && Sky.times.night) ? Sky.times.night : 1424.7,
      wx: 'clear', snowKind: 'a', sigCap: null, forceShow: 'aurora',
      // lampPower 92->115（环境压暗后灯要更亮才能切开暗雪面）；lampAir 0.012->0.0018（空气光柱几乎不可见）；
      // nightStop 0.10->0.42（这个值越大夜越暗，原 0.10 比普通夜晚 0.20 还亮，导致车灯压不出对比）
      lampPower: 115, lampAir: 0.0018, nightStop: 0.42, lanterns: 1.35,
      env: { preset: 'aurora', muK: 0.92, dragK: 1.00, rollK: 0.92, sprayK: 1.00 },
    },
  };

  let curWx = 'day';
  try {
    const saved = localStorage.getItem(WX_STORE);
    if (saved && PRESETS[saved]) curWx = saved;
  } catch (e) {}
  let curHideCity = false;
  try {
    const savedCity = localStorage.getItem(CITY_STORE);
    if (savedCity === '1' || savedCity === 'true') curHideCity = true;
    else if (savedCity === '0' || savedCity === 'false') curHideCity = false;
  } catch (e) {}
  if (typeof Vista !== 'undefined') Vista.hideCity = curHideCity;
  if (typeof window !== 'undefined' && window.__syncCarCityUi) window.__syncCarCityUi();

  function applyHideCity(v, save) {
    curHideCity = !!v;
    if (save !== false) {
      try { localStorage.setItem(CITY_STORE, curHideCity ? '1' : '0'); } catch (e) {}
    }
    if (typeof Vista !== 'undefined') {
      Vista.hideCity = curHideCity;
      Vista.shadowElev = -9;
      if (Vista.ready && Vista.updateShadow) Vista.updateShadow(true);
    }
    if (typeof Weather !== 'undefined' && Weather.update) {
      try { Weather.cityOut = curHideCity ? 1 : Weather.kc * (0.45 + 0.45 * (typeof Sky !== 'undefined' ? Sky.night || 0 : 0)); } catch (e) {}
    }
    if (typeof window !== 'undefined' && window.__syncCarCityUi) window.__syncCarCityUi();
    return curHideCity;
  }

  const state = {
    runsStarted: 0,
    lastGo: null,
    lastFinish: null,
    finishWallT: 0,
  };

  function applyWeather(id, instant) {
    const p = PRESETS[id] || PRESETS.day;
    curWx = p.id;
    try { localStorage.setItem(WX_STORE, curWx); } catch (e) {}
    if (typeof Sky !== 'undefined') {
      Sky.rate = 0;
      Sky.forceShow = p.forceShow;
      Sky.nightStop = p.nightStop;
      if (Sky.setClock) Sky.setClock(p.clock);
      if (Sky.update) Sky.update();
    }
    if (typeof Clouds !== 'undefined') Clouds.baked = false;
    if (typeof Vista !== 'undefined') { Vista.shadowElev = -9; if (Vista.updateShadow) Vista.updateShadow(true); }
    if (typeof Render !== 'undefined') Render.lampPower = p.lampPower;
    if (typeof Shafts !== 'undefined') {
      Shafts.lampAir = (p.lampAir != null) ? p.lampAir : 0.012;   // 只有极光夜压低，其余预设保持原值
      // 关键：05b_weather.js 每帧会把 Shafts.lampAir 重算成 W.lampAir0*(1+3*ks)，只改 Shafts.lampAir 会在下一帧被冲掉
      if (typeof Weather !== 'undefined') Weather.lampAir0 = Shafts.lampAir;   // 无条件写：lampAir0 若还没缓存，写进去也没害处
    }
    if (typeof Gates !== 'undefined') Gates.lanterns = p.lanterns;
    if (typeof Variants !== 'undefined' && Variants.val && Variants.val.snow !== p.snowKind) {
      Variants.set('snow', p.snowKind);
    }
    if (typeof Weather !== 'undefined') {
      Weather.auto = false;
      if (Weather.set) Weather.set(p.wx, instant !== false);
      if (p.sigCap && Weather.P && Weather.P.sig > p.sigCap) Weather.P.sig = p.sigCap;
    }
    if (window.__car && window.__car.setEnv) window.__car.setEnv(p.env);
    if (typeof window.__syncCarWxUi === 'function') window.__syncCarWxUi();
    return p;
  }

  // 初始同步保存的气候预设（默认晴昼，保持 0 速率锁定与物理乘子一致；计时赛已取消难度设置，不覆写也不依赖 Variants.ringdiff）
  if (typeof window.__car !== 'undefined' && window.__car.setEnv) {
    window.__car.setEnv((PRESETS[curWx] || PRESETS.day).env);
  }
  if (curWx !== 'day') {
    setTimeout(() => applyWeather(curWx, true), 0);
  }

  // 挂接 92_rings 生命周期钩子
  if (Rings.hooks && Array.isArray(Rings.hooks.go)) {
    Rings.hooks.go.push(info => {
      state.runsStarted++;
      state.lastGo = info;
      state.lastFinish = null;
      state.finishWallT = 0;
      applyWeather(curWx, true);
      if (window.__car) {
        if (window.__car.setBrake) window.__car.setBrake(false);
        if (window.__car.reset) window.__car.reset();
      }
    });
  }
  if (Rings.hooks && Array.isArray(Rings.hooks.finish)) {
    Rings.hooks.finish.push(info => {
      state.lastFinish = info;
      state.finishWallT = performance.now();
      if (window.__car && window.__car.setBrake) window.__car.setBrake(true);
    });
  }

  // 倒计时在起点门内（hold + count）：确保车辆保持在起跑位，同时维持暴雪雪粒密度封顶（防 200+ km/h 糊屏）
  (function watchRace() {
    const L = Rings.line;
    if (L && L.st === 'count' && window.__car && window.__car.C && (window.__car.C.on || window.__car.C.autoBrake)) {
      window.__car.reset();
    }
    const p = PRESETS[curWx];
    if (p && p.sigCap && typeof Weather !== 'undefined' && Weather.P && Weather.P.sig > p.sigCap) {
      Weather.P.sig = p.sigCap;
    }
    requestAnimationFrame(watchRace);
  })();

  function mapSuf() {
    try {
      const m = typeof Course !== 'undefined' && Course.mountainBySeed ? Course.mountainBySeed() : null;
      return m && m.id === 'hanyan' ? '' : '.s' + (typeof Course !== 'undefined' ? Course.seed : 0);
    } catch (e) { return ''; }
  }
  function wxSuf(wxOverride) {
    const w = wxOverride || curWx || 'day';
    return w && w !== 'day' ? '.w_' + w : '';
  }
  function resolveWx(a, b) {
    if (b && PRESETS[b]) return b;
    if (a && PRESETS[a]) return a;
    return undefined;
  }
  function recKey(lineId, a, b) {
    const L = Rings.line || {};
    const id = lineId || L.id || 'a';
    const wx = resolveWx(a, b);
    if (Rings.recKeyFor) return Rings.recKeyFor(id, '', wx);
    return 'coldsmoke.line4.' + id + mapSuf() + wxSuf(wx);
  }
  function rec(lineId, a, b) {
    const L = Rings.line || {};
    const id = lineId || L.id || 'a';
    const wx = resolveWx(a, b);
    if (Rings.recLoadFor) return Rings.recLoadFor(id, '', wx);
    try { return JSON.parse(localStorage.getItem(recKey(id, wx)) || 'null'); }
    catch (e) { return null; }
  }
  function legacyRecs(lineId, wxOverride) {
    const L = Rings.line || {};
    const id = lineId || L.id || 'a';
    return Rings.legacyRecsFor ? Rings.legacyRecsFor(id, wxOverride) : {};
  }

  // 一键开跑速降线（供按钮或自动化测试用；兼容旧签名 start(diff, wx) 与新签名 start(wx)，忽略 diff）
  function start(a, b) {
    const wx = resolveWx(a, b) || curWx;
    applyWeather(wx, true);
    if (typeof Variants !== 'undefined') {
      Variants.set('rline', 'a');
    }
    if (typeof UI !== 'undefined' && UI.state === 'title') {
      Rings.chal = true;
      UI.go();
      return true;
    }
    return false;
  }

  function info() {
    const L = Rings.line || {};
    const car = window.__car || null;
    const cardEl = L.el && L.q ? L.q('card') : null;
    const tmEl = L.el && L.q ? L.q('tm') : null;
    const subEl = L.el && L.q ? L.q('sub') : null;
    const popEl = L.el && L.q ? L.q('pop') : null;
    const prgEl = L.el && L.q ? L.q('prg') : null;
    const activeRace = L.st === 'count' || L.st === 'go' || L.st === 'done';
    return {
      st: L.st || null,
      line: L.id || null,
      diff: L.diff || null,
      weather: curWx,
      sEnd: L.sEnd ? +L.sEnd.toFixed(1) : 0,
      progress: activeRace ? +(L.prgFrac || 0).toFixed(4) : null,
      pct: activeRace ? (L.prgPct || 0) : null,
      rem: activeRace ? +(L.prgRem || 0).toFixed(1) : null,
      splits: L.split ? L.split.length : 0,
      nSegs: L.cut ? L.cut.length : 0,
      passed: Rings.passed || 0,
      missed: Rings.missed || 0,
      resets: L.resets || 0,
      offPen: L.offPen || 0,
      pen: L.pen || 0,
      parked: !!L.parked,
      braking: !!L.braking,
      mode: Game.mode || null,
      uiState: typeof UI !== 'undefined' ? UI.state : null,
      runT: +(Game.runT || 0).toFixed(3),
      s: Game.s ? +(-Game.s.p[2]).toFixed(2) : null,
      carV: car ? +car.C.v.toFixed(3) : null,
      carOn: car ? !!car.C.on : false,
      carAutoBrake: car ? !!car.C.autoBrake : false,
      calls: car ? car.info().calls : 0,
      cardOn: !!(cardEl && cardEl.classList.contains('on')),
      rlineTm: tmEl ? tmEl.textContent : null,
      rlineSub: subEl ? subEl.textContent : null,
      rlinePop: popEl ? popEl.textContent : null,
      rlinePrg: prgEl && prgEl.classList.contains('on') ? prgEl.textContent : null,
      hasStageClock: !!document.getElementById('stage'),
      recKey: recKey(),
    };
  }

  window.__race = {
    start, info, rec, recKey, legacyRecs, state,
    PRESETS, PRESET_LIST,
    weather: () => curWx,
    setWeather: applyWeather,
    hideCity: () => (typeof Vista !== 'undefined' ? !!Vista.hideCity : curHideCity),
    setHideCity: applyHideCity,
  };
})();
