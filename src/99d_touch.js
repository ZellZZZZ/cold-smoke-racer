// ---------------------------------------------------------------- [car] 手机分体多点触控按键
// 挂载在 #app 内部（随 #app.rot / #app.rot.flip 自动旋转，与引擎画面、安全区、命中区坐标完全一致）：
//   - 左手区（左下）：仅转向（左转 / 右转），支持拇指在两键间无缝滑动切换
//   - 右手区（右下）：三键手持布局（油门左移 + 右上 45° 手刹 + 上方氮气），支持与左手任意组合多点触控
//   - 热区设计：视觉圆直径 64–74 px，外层透明命中区 80–90 px，互不重叠，按下即时缩放高亮反馈
//   - 隐藏原滑雪触控 UI（#pad / #cross / #steer），不遮挡顶部 HUD 与中央赛道光门
(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__carPad) return;
  window.__carPad = true;

  // ---- 样式（使用 #app 内部旋转坐标系与安全区变量 --gl / --gr / --gt / --gb）
  const css = document.createElement('style');
  css.textContent = `
    #carPadRoot {
      position: absolute; inset: 0; pointer-events: none; z-index: 6;
      user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
      -webkit-tap-highlight-color: transparent; touch-action: none;
    }
    #app.menuopen #carPadRoot, #app.photo #carPadRoot, #app.bare #carPadRoot { display: none !important; }
    /* 赛车模式下永久隐藏原滑雪按钮与左手指引十字（前压/后压），绝不复活 */
    #app.car-mode #pad, #app.car-mode #cross, #app.car-mode #steer {
      display: none !important; pointer-events: none !important;
    }
    #carPadRoot.off .cp-zone { display: none; }

    /* 左右手分体控制区 */
    #carPadRoot .cp-zone {
      position: absolute;
      bottom: max(calc(var(--gb, 18px) - 8px), 8px);
      pointer-events: none;
    }
    #carPadRoot .cp-l {
      left: max(calc(var(--gl, 20px) - 8px), 10px);
      display: flex; align-items: flex-end; gap: 4px;
    }
    #carPadRoot .cp-r {
      right: max(calc(var(--gr, 20px) - 8px), 10px);
      width: 204px; height: 196px;
    }

    /* 外层按钮即实际触控热区（比视觉圆更大，允许指腹轻微偏移） */
    #carPadRoot .cp-btn {
      position: relative; box-sizing: border-box;
      width: 90px; height: 90px; padding: 10px;
      display: flex; align-items: center; justify-content: center;
      pointer-events: auto; touch-action: none; cursor: pointer;
      background: transparent; border: 0; margin: 0; outline: none;
    }
    /* 右手三键手持 45° 斜线排布：油门左移至拇指自然落点，手刹在油门右上方约 45°，氮气在油门上方独立点按区 */
    #carPadRoot .cp-r .cp-btn { position: absolute; }
    #carPadRoot .cp-btn-gas   { width: 88px; height: 88px; padding: 8px; right: 98px; bottom: 4px; }
    #carPadRoot .cp-btn-hand  { width: 82px; height: 82px; padding: 8px; right: 8px; bottom: 96px; }
    #carPadRoot .cp-btn-nitro { width: 80px; height: 80px; padding: 8px; right: 112px; bottom: 102px; }
    @media (max-width: 420px) {
      #carPadRoot .cp-btn       { width: 82px; height: 82px; padding: 8px; }
      #carPadRoot .cp-btn-gas   { width: 88px; height: 88px; padding: 8px; right: 98px; bottom: 4px; }
      #carPadRoot .cp-btn-hand  { width: 82px; height: 82px; padding: 8px; right: 8px; bottom: 96px; }
      #carPadRoot .cp-btn-nitro { width: 80px; height: 80px; padding: 8px; right: 112px; bottom: 102px; }
    }

    /* 内层视觉圆盘（直径 64–76 px，清晰半透毛玻璃 + 细描边，不挡雪面） */
    #carPadRoot .cp-face {
      width: 100%; height: 100%; border-radius: 50%;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
      color: rgba(244, 247, 251, .92);
      background: rgba(8, 14, 24, .34);
      border: 1.5px solid rgba(244, 247, 251, .42);
      box-shadow: 0 3px 14px rgba(5, 8, 13, .32), inset 0 1px 0 rgba(255, 255, 255, .14);
      backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
      text-shadow: 0 1px 6px rgba(5, 8, 13, .65);
      pointer-events: none;
      transition: transform .07s ease, background .08s ease, border-color .08s ease, box-shadow .08s ease, color .08s ease;
    }
    #carPadRoot .cp-face svg {
      width: 24px; height: 24px; fill: none; stroke: currentColor;
      stroke-width: 2.1; stroke-linecap: round; stroke-linejoin: round;
    }
    #carPadRoot .cp-face b {
      font: 500 11px/1 var(--f-ui, system-ui, sans-serif);
      letter-spacing: .12em; text-indent: .12em; opacity: .88;
    }
    /* 油门：冷烟金细环主按键 */
    #carPadRoot .cp-btn-gas .cp-face {
      border-color: rgba(255, 208, 138, .62);
      background: rgba(18, 18, 16, .36);
      color: #ffe2b3;
    }
    /* 手刹（含直行刹车与漂移）：冷冰蓝识别 */
    #carPadRoot .cp-btn-hand .cp-face {
      border-color: rgba(190, 224, 255, .48);
    }
    #carPadRoot .cp-btn-hand .cp-face svg { width: 20px; height: 20px; }
    /* 氮气：未满半槽半透，>=50% 亮电蓝环，喷射炽亮电蓝 */
    #carPadRoot .cp-btn-nitro .cp-face {
      border-color: rgba(244, 247, 251, .28);
      opacity: .52;
    }
    #carPadRoot .cp-btn-nitro .cp-face svg { width: 20px; height: 20px; }
    #carPadRoot .cp-btn-nitro.ready .cp-face {
      opacity: 1;
      border-color: rgba(112, 212, 255, .86);
      background: rgba(10, 24, 38, .56);
      color: #c8f2ff;
      box-shadow: 0 0 14px rgba(68, 186, 255, .36);
    }
    #carPadRoot .cp-btn-nitro.fire .cp-face,
    #carPadRoot .cp-btn-nitro.on .cp-face {
      opacity: 1;
      background: rgba(58, 178, 255, .88);
      border-color: #e6fbff;
      box-shadow: 0 0 24px rgba(58, 178, 255, .75);
      color: #061826; text-shadow: none;
    }

    /* 按下实时反馈（缩放 + 亮边 + 发光填充） */
    #carPadRoot .cp-btn.on .cp-face {
      transform: scale(.90);
      background: rgba(96, 178, 245, .58);
      border-color: rgba(215, 240, 255, .95);
      box-shadow: 0 0 20px rgba(96, 178, 245, .48), inset 0 0 0 1px rgba(255, 255, 255, .35);
      color: #fff;
    }
    #carPadRoot .cp-btn-gas.on .cp-face {
      background: rgba(255, 196, 108, .86);
      border-color: #fff2d6;
      box-shadow: 0 0 22px rgba(255, 196, 108, .55);
      color: #1b1408; text-shadow: none;
    }
    #carPadRoot .cp-btn-hand.on .cp-face {
      background: rgba(124, 206, 255, .74);
      border-color: #e6f6ff;
      box-shadow: 0 0 18px rgba(124, 206, 255, .48);
      color: #081826; text-shadow: none;
    }
  `;
  document.head.appendChild(css);

  // ---- DOM：挂载到 #app 内部（紧跟 #hud 后，继承 #app.rot / #app.rot.flip 旋转与安全区）
  const root = document.createElement('div');
  root.id = 'carPadRoot';
  root.innerHTML = `
    <div class="cp-zone cp-l" id="cpLeft">
      <div class="cp-btn cp-btn-steer" data-k="ArrowLeft" data-role="left" role="button" aria-label="左转">
        <div class="cp-face">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 5.5L8.5 12l7 6.5"/></svg>
          <b>左转</b>
        </div>
      </div>
      <div class="cp-btn cp-btn-steer" data-k="ArrowRight" data-role="right" role="button" aria-label="右转">
        <div class="cp-face">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.5L15.5 12l-7 6.5"/></svg>
          <b>右转</b>
        </div>
      </div>
    </div>
    <div class="cp-zone cp-r" id="cpRight">
      <div class="cp-btn cp-btn-nitro" data-k="Shift" data-role="nitro" role="button" aria-label="氮气">
        <div class="cp-face">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3L5.5 13.5h5.5L10 21l8.5-10.5H13L13 3z"/></svg>
          <b>氮气</b>
        </div>
      </div>
      <div class="cp-btn cp-btn-hand" data-k=" " data-role="handbrake" role="button" aria-label="手刹">
        <div class="cp-face">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><path d="M10.2 9.2h2.3a1.8 1.8 0 0 1 0 3.6h-2.3V9.2zm0 3.6V15.5"/></svg>
          <b>手刹</b>
        </div>
      </div>
      <div class="cp-btn cp-btn-gas" data-k="ArrowUp" data-role="gas" role="button" aria-label="油门">
        <div class="cp-face">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 14.5L12 9l5.5 5.5M8 18.5l4-3.8 4 3.8"/></svg>
          <b>油门</b>
        </div>
      </div>
    </div>`;

  function mountRoot() {
    const app = document.getElementById('app');
    if (app) {
      app.classList.add('car-mode');
      if (root.parentNode !== app) {
        const hud = document.getElementById('hud');
        if (hud && hud.nextSibling) app.insertBefore(root, hud.nextSibling);
        else app.appendChild(root);
      }
      return true;
    }
    if (!root.parentNode && document.body) document.body.appendChild(root);
    return false;
  }
  mountRoot();

  const press = (k, down) => {
    if (window.__car && window.__car.press) window.__car.press(k, down);
  };

  // ---- 多点触控指针表：每个 pointerId 独立追踪所属按键，支持双指/三指同时操作，永不互抢或卡键
  const pointerOwner = new Map(); // pointerId -> { el, key, steerGroup }
  const keyRefs = new Map();      // key -> Set<pointerId>

  function setButtonVisual(el, active) {
    if (el) el.classList.toggle('on', active);
  }

  function acquire(pid, el) {
    const key = el.dataset.k;
    const prev = pointerOwner.get(pid);
    if (prev && prev.el === el) return;
    if (prev) release(pid);
    pointerOwner.set(pid, { el, key, steerGroup: el.classList.contains('cp-btn-steer') });
    let refs = keyRefs.get(key);
    if (!refs) { refs = new Set(); keyRefs.set(key, refs); }
    const wasEmpty = refs.size === 0;
    refs.add(pid);
    setButtonVisual(el, true);
    if (wasEmpty) {
      press(key, true);
      try { if (navigator.vibrate) navigator.vibrate(8); } catch (_) {}
    }
  }

  function release(pid) {
    const own = pointerOwner.get(pid);
    if (!own) return;
    pointerOwner.delete(pid);
    const refs = keyRefs.get(own.key);
    if (refs) {
      refs.delete(pid);
      if (refs.size === 0) {
        setButtonVisual(own.el, false);
        press(own.key, false);
      }
    }
  }

  function releaseAll() {
    for (const pid of Array.from(pointerOwner.keys())) release(pid);
    for (const [k, refs] of keyRefs.entries()) {
      refs.clear();
      press(k, false);
    }
    root.querySelectorAll('.cp-btn.on').forEach(el => el.classList.remove('on'));
  }

  // ---- Pointer Events：统一处理真机多指触控、鼠标及自动化双指输入
  const btns = Array.from(root.querySelectorAll('.cp-btn'));
  btns.forEach(el => {
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      acquire(e.pointerId, el);
    }, { passive: false });

    // 左手转向支持拇指直接左右滑动切向（无需抬指）
    el.addEventListener('pointermove', e => {
      const own = pointerOwner.get(e.pointerId);
      if (!own || !own.steerGroup) return;
      e.preventDefault();
      e.stopPropagation();
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const targetBtn = hit && hit.closest ? hit.closest('.cp-btn-steer') : null;
      if (targetBtn && targetBtn !== own.el) {
        acquire(e.pointerId, targetBtn);
      }
    }, { passive: false });

    const onUp = e => {
      if (!pointerOwner.has(e.pointerId)) return;
      e.preventDefault();
      e.stopPropagation();
      try { if (el.hasPointerCapture && el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); } catch (_) {}
      release(e.pointerId);
    };
    el.addEventListener('pointerup', onUp, { passive: false });
    el.addEventListener('pointercancel', onUp, { passive: false });
    el.addEventListener('lostpointercapture', onUp);
    el.addEventListener('contextmenu', e => e.preventDefault());
  });

  // 防止任何漏网指针（例如移出捕获）残留卡键
  addEventListener('pointerup', e => { if (pointerOwner.has(e.pointerId)) release(e.pointerId); });
  addEventListener('pointercancel', e => { if (pointerOwner.has(e.pointerId)) release(e.pointerId); });
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

  // ---- 触屏设备检测：移动端自动显示分体触控按键，桌面端隐藏（已移除陀螺仪与右上角方向盘图标，杜绝误关按键与旧滑雪 UI 复活）
  const isTouch = () => (window.matchMedia && matchMedia('(hover: none) and (pointer: coarse)').matches) || (navigator.maxTouchPoints > 0);
  let forcePad = null;
  const padVisibleDevice = () => forcePad !== null ? forcePad : isTouch();
  let on = padVisibleDevice();
  const nitroBtn = root.querySelector('.cp-btn-nitro');

  function apply() {
    on = padVisibleDevice();
    root.classList.toggle('off', !on);
    if (!on) releaseAll();
  }
  apply();

  let wasVisible = false, appCache = null, hintCache = null;
  (function follow() {
    mountRoot();
    if (!appCache) appCache = document.getElementById('app');
    if (!hintCache) hintCache = document.getElementById('hint');
    const app = appCache;
    if (app && !app.classList.contains('car-mode')) app.classList.add('car-mode');
    const running = !!(window.__car && window.__car.info && window.__car.info().mode === 'run');
    const menuOpen = !!(app && (app.classList.contains('menuopen') || app.classList.contains('photo')));
    const cardOpen = !!(typeof Rings !== 'undefined' && Rings.line && Rings.line.st === 'card');
    const visible = running && !menuOpen && !cardOpen;
    root.style.visibility = visible ? 'visible' : 'hidden';
    if (app) app.classList.toggle('car-pad-on', visible && on);
    if (wasVisible && (!visible || !on)) releaseAll();
    wasVisible = visible && on;

    // 触屏按键激活时隐藏旧的文字键位提示
    if (hintCache) hintCache.style.display = (visible && on) ? 'none' : '';
    if (nitroBtn && window.__car && window.__car.C) {
      const cc = window.__car.C;
      const minU = (window.__car.P && window.__car.P.nitroBurstCost) || 0.50;
      const avail = Math.max(0, cc.nitro - (cc.nitroBurstRem || 0));
      nitroBtn.classList.toggle('ready', avail >= minU - 1e-4 && !cc.nitroOn);
      nitroBtn.classList.toggle('fire', !!cc.nitroOn);
    }
    requestAnimationFrame(follow);
  })();

  // ---- 调试与自动化验收接口
  window.__carPadDbg = () => {
    const app = document.getElementById('app');
    const buttons = {};
    for (const el of btns) {
      const role = el.dataset.role;
      const face = el.querySelector('.cp-face');
      const hr = el.getBoundingClientRect();
      const fr = face ? face.getBoundingClientRect() : hr;
      const cx = hr.left + hr.width * 0.5;
      const cy = hr.top + hr.height * 0.5;
      const hitAtCenter = document.elementFromPoint(cx, cy);
      const hitsSelf = !!(hitAtCenter && (hitAtCenter === el || el.contains(hitAtCenter)));
      buttons[role] = {
        key: el.dataset.k,
        pressed: el.classList.contains('on'),
        hitRect: { left: +hr.left.toFixed(1), top: +hr.top.toFixed(1), right: +hr.right.toFixed(1), bottom: +hr.bottom.toFixed(1), w: +hr.width.toFixed(1), h: +hr.height.toFixed(1) },
        faceRect: { left: +fr.left.toFixed(1), top: +fr.top.toFixed(1), right: +fr.right.toFixed(1), bottom: +fr.bottom.toFixed(1), w: +fr.width.toFixed(1), h: +fr.height.toFixed(1) },
        center: [+cx.toFixed(1), +cy.toFixed(1)],
        centerHitsSelf: hitsSelf,
      };
    }
    const activeKeys = [];
    for (const [k, refs] of keyRefs.entries()) if (refs.size > 0) activeKeys.push(k);
    return {
      mountedInApp: !!(app && root.parentNode === app),
      appRot: !!(app && app.classList.contains('rot')),
      appFlip: !!(app && app.classList.contains('flip')),
      padOn: on,
      toggleExists: !!document.getElementById('cpToggle'),
      gyroRemoved: !(window.__car && window.__car.setGyro),
      visible: root.style.visibility === 'visible',
      activeKeys,
      activePointerCount: pointerOwner.size,
      buttons,
    };
  };
  window.__carPadSet = v => { forcePad = v == null ? null : !!v; apply(); };
})();
