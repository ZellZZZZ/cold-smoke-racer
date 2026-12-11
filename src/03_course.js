// ---------------------------------------------------------------- the mountain: an endless course made of ~30 s segments
// World: x right, y up, the fall line runs toward -z.  s = -z is distance travelled downhill.
// Everything here is plain double-precision JS; rendering samples it into clipmap textures, physics calls it directly.

const SEG_TYPES = {
  //           slope  hw  dish shoulder gul gw  gAmp rollA rollL mog forest glade powder ridge mean kick
  bowl:    { slope: 0.36, hw: 30, dish: 1.6, shoulder: 0.34, gul: 0, gw: 14, gAmp: 0, rollA: 0, rollL: 40, mog: 0, forest: 0.85, glade: 0, powder: 0.25, ridge: 0, mean: 1.0, kick: 0, enc: 0, gU: 0 },
  steeps:  { slope: 0.60, hw: 17, dish: 2.6, shoulder: 0.55, gul: 0, gw: 14, gAmp: 0, rollA: 0, rollL: 40, mog: 0, forest: 0.80, glade: 0, powder: 0.15, ridge: 0, mean: 0.55, kick: 0, enc: 0, gU: 0 },
  glade:   { slope: 0.33, hw: 44, dish: 0.8, shoulder: 0.26, gul: 0, gw: 14, gAmp: 0, rollA: 0.25, rollL: 34, mog: 0, forest: 1.0, glade: 1, powder: 0.6, ridge: 0, mean: 0.8, kick: 0, enc: 0, gU: 0 },
  rollers: { slope: 0.31, hw: 26, dish: 1.2, shoulder: 0.32, gul: 0, gw: 14, gAmp: 0, rollA: 1.5, rollL: 30, mog: 0, forest: 0.7, glade: 0, powder: 0.2, ridge: 0, mean: 0.7, kick: 0, enc: 0, gU: 0 },
  gully:   { slope: 0.36, hw: 24, dish: 0.6, shoulder: 0.42, gul: 5.5, gw: 9.5, gAmp: 13, rollA: 0, rollL: 40, mog: 0, forest: 0.8, glade: 0, powder: 0.3, ridge: 0, mean: 0.5, kick: 0, enc: 0, gU: 0 },
  kickers: { slope: 0.35, hw: 28, dish: 1.0, shoulder: 0.34, gul: 0, gw: 14, gAmp: 0, rollA: 0, rollL: 40, mog: 0, forest: 0.75, glade: 0, powder: 0.3, ridge: 0, mean: 0.5, kick: 1, enc: 0, gU: 0 },
  powder:  { slope: 0.42, hw: 46, dish: 2.2, shoulder: 0.30, gul: 0, gw: 14, gAmp: 0, rollA: 0.5, rollL: 60, mog: 0, forest: 0.45, glade: 0.12, powder: 1, ridge: 0, mean: 0.9, kick: 0, enc: 0, gU: 0 },
  ridge:   { slope: 0.30, hw: 14, dish: -0.8, shoulder: 0.30, gul: 0, gw: 14, gAmp: 0, rollA: 0.5, rollL: 46, mog: 0, forest: 0.15, glade: 0, powder: 0.2, ridge: 1, mean: 0.45, kick: 0, enc: 0, gU: 0 },
  moguls:  { slope: 0.40, hw: 22, dish: 1.4, shoulder: 0.38, gul: 0, gw: 14, gAmp: 0, rollA: 0, rollL: 40, mog: 1, forest: 0.8, glade: 0, powder: 0.1, ridge: 0, mean: 0.6, kick: 0, enc: 0, gU: 0 },
  // (经典编排 only: a narrow lane through tall forest that winds, the trees close at its edges; never dealt on a random mountain)
  corridor: { slope: 0.2, hw: 13, dish: 0.9, shoulder: 0.5, gul: 0, gw: 14, gAmp: 0, rollA: 0.3, rollL: 32, mog: 0, forest: 1.0, glade: 0, powder: 0.5, ridge: 0, mean: 0.4, kick: 0, enc: 1, gU: 0 },
};
const SEG_KEYS = ['slope', 'hw', 'dish', 'shoulder', 'gul', 'gw', 'gAmp', 'rollA', 'rollL', 'mog', 'forest', 'glade', 'powder', 'ridge', 'mean', 'kick', 'enc', 'gU'];
const SEG_NAMES = { bowl: '开阔大坡', steeps: '陡坡', glade: '树林', rollers: '起伏', gully: '雪槽', kickers: '跳台', powder: '深粉雪', ridge: '山脊', moguls: '蘑菇', corridor: '林道' };
// how fast each kind of run is covered (metres of mountain per second, measured with the test pilot, who weaves): its length is set so
// that it lasts about half a minute
// (re-measured for the feel the owner chose, 2026-11-13 (Variants 'feel' b: deep powder drags, a hard turn at speed washes out): the
// pilot's speed on two fixed mountains, scaled from the old figures by b over a)
const SEG_PACE = { bowl: 18.7, steeps: 28.6, glade: 11.6, rollers: 14.1, gully: 14.6, kickers: 17.0, powder: 10.8, ridge: 21.2, moguls: 15.3, corridor: 12.5 };
// ---- the richer mountain (Variants 'terr' b) and how much of it there is (Variants 'tdiff': 轻松 / 标准 / 野雪). With 'terr' a the
// mountain is the one it always was, to the last bit, whatever 'tdiff' says. With b three things come onto it, each from a random stream of
// its own, so the deck, the runs and the jumps of a seed stay what they are:
//   the pitch changes along the run: a run is no longer one even slope but steeper and easier pitches, with a rollover where it steepens
//   (the snow drops out of sight beyond it) and a bench where it eases, the same fall over the whole run;
//   the run is no longer the same on both sides: stretches where it leans to one side (off-camber) and stretches where one edge curls up
//   into a natural wall (a side hit) to ride up and come back down;
//   rock: snow-capped boulders along the edges and out on the open runs, and small drops, a snow-covered ledge with a soft landing below. A drop
//   never spans the run: there is always a way round, and the first turns of a mountain are free of them.
// tdiff scales all of it, and the run itself: slope and width. Every level keeps a clean line down; nothing here moves the camera.
const TERR_LV = {
  //   slope  width pitch  tilt   bank  drops  dropH       rocks islands mogul  pace (how far a run of ~30 s reaches at this level: test pilot, 2026-11-14)
  a: { slope: 0.82, hw: 1.22, pitch: 0.22, tilt: 0.035, bank: 1.4, drops: 0, dropH: [0, 0], rocks: 0.5, isl: 0.6, mog: 0.75, pace: 0.81, lanes: 0.8 },
  b: { slope: 1.00, hw: 1.00, pitch: 0.42, tilt: 0.075, bank: 2.8, drops: 0.6, dropH: [1.2, 2.0], rocks: 1.0, isl: 1.0, mog: 1.0, pace: 0.93, lanes: 1.4 },
  c: { slope: 1.10, hw: 0.86, pitch: 0.60, tilt: 0.12, bank: 4.0, drops: 1.4, dropH: [1.8, 3.5], rocks: 1.6, isl: 1.4, mog: 1.2, pace: 1.04, lanes: 2.0 },
};
// how much of each the kinds of run take (pitch, sides, rock): busy or narrow runs less, the open ones more
const TERR_K = {
  bowl: [1, 1, 1], steeps: [0.7, 0.6, 0.5], glade: [0.9, 0.7, 0.8], rollers: [0.5, 0.8, 0.8], gully: [0.9, 0.4, 0.6],
  kickers: [0.4, 0.5, 0.4], powder: [1, 0.9, 1.2], ridge: [0.8, 0, 0.3], moguls: [0.6, 0.6, 0.3], corridor: [0.5, 0, 0.3],
};
if (typeof Variants !== 'undefined') {
  Variants.def('terr', '地形', [['a', '原来'], ['b', '丰富']], 'b');
  Variants.def('tdiff', '地形难度', [['a', '轻松'], ['b', '标准'], ['c', '野雪']], 'b');
  // how steep the mountain is (owner, 2026-11-14: make the slope a choice. The review found the runs steeper than real ones: a bowl about
  // 20 degrees, a red run, and the steeps about 31, a steep black, so a skier just weaving runs at 80-120 km/h, where a real one averages
  // 40-45). a: as it was. b: real piste pitches (x0.75: a bowl about 15 degrees, a blue-red; the steeps about 24, a black). c: gentle
  // (x0.6: the steeps about 20 degrees). Every run's fall is scaled, nothing else: the deck, the features and their places stay the
  // same random draws, and speed falls by physics alone (no brakes anywhere). On top of 地形难度 (whose levels scale slope as well)
  Variants.def('slope', '坡度', [['a', '原来'], ['b', '真实雪道'], ['c', '平缓']], 'a');
  // 雪道 (owner, 2026-11-17: the mountain is fixed now, so make its run a designed, classic one, and lay it out like a Chinese garden: it winds,
  // the view is hidden and then given back, sometimes you are down inside the trees or the land). a: the runs dealt from the seed as before.
  // b: 经典编排, the first lap is a set order of stations (ROUTE below) that alternates 藏 (a winding lane closed in by forest, a deep U
  // gully) and 露 (out onto a crest that looks down the valley at the city in the clouds), then the dealt runs carry on as before.
  // Live for everyone since 2026-11-17 (owner: 合并上线).
  Variants.def('route', '雪道', [['a', '随机'], ['b', '经典编排']], 'b');
  // 雪道清障 (owner, 2026-11-17: no trees in the middle of the U gully). The lone groups of trees out on the run were placed knowing nothing of
  // the lines the run is built round, so they stood on the gully's floor, in a jump's run-in and landing and in the mogul field's smooth
  // channel. b keeps those lines clear. a: as it was
  Variants.def('rclear', '雪道清障', [['a', '原来'], ['b', '雪道上无树']], 'b');
  // (a change lays the same mountain out again)
  // 跳台 (owner, 2026-11-26: "跳台可以多加几种错落开，就是可以有几个选择"). a: as it was, one line of flagged kickers down the middle of a
  // kicker run, to the last bit. b: jumps in three sizes by how long they keep a rider in the air (small humps in a row, a medium and a
  // large kicker), laid side by side in a kicker run as three lanes whose lips are staggered down the hill, merging after each group so a
  // rider can change lane; and on the other runs a few jumps beside the main line (a side hit on the edge, a row of small humps, a medium
  // kicker). Each has a way past it that does not jump. On a random stream of its own (jrng): nothing else on the mountain moves
  Variants.def('jumps', '跳台', [['a', '原来'], ['b', '错落']], 'b');
  Variants.on((n, v, init) => { if (!init && (n === 'terr' || n === 'tdiff' || n === 'slope' || n === 'route' || n === 'rclear' || n === 'jumps') && typeof App !== 'undefined' && App.ready && App.newMountain) App.newMountain(Course.seed); });
}
// slope scale and how much further a run of ~30 s then reaches (pace: the test pilot's distance over 30 s against a, 2026-11-14)
const SLOPE_K = { a: { k: 1, pace: 1 }, b: { k: 0.75, pace: 0.89 }, c: { k: 0.6, pace: 0.69 } };
const HREF_SLOPE = 0.36;        // reference plane removed from heights before they go into float textures
const TREE_CELL = 4.5;

const Course = ((vn1, vn2, h2U) => {
  const C = { seed: 261111, style: 'hanyan', alpine: false, segs: [], feats: new Map(), mogK: 1, rockCap: 0, rich: false, lv: 'b', isl: 1 };
  // the shape of a mogul field (owner, 2026-11-14: are the bumps too tall and too close together? What do real ones look like?).
  // L: metres from one row of bumps to the next down the fall line; W: across; H: crest over trough of an average bump (big scales it
  // B0..B0+B1); Q: where in a row the crest stands (the rest is the short steep face below); R: how round the crown is; J: how far rows wander.
  // a: as it was (a dense field of tall, pointed bumps: 0.5-1.3 m, faces to about 40 degrees). b: a resort field skiers made, as measured
  // (Physics Today: natural moguls about 5.7 m apart, a checkerboard; 0.4-0.8 m tall): lower, rounder, a little uneven. c: a built FIS
  // course (moguls about 3.5-4 m apart down the line, 26-28 degree pitch), close, tall and regular
  Variants.def('mogf', '蘑菇形状', [['a', '原来'], ['b', '雪场'], ['c', '比赛']], 'b');
  const MOGF = {
    a: { L: 5.2, W: 4.2, H: 0.92, B0: 0.58, B1: 0.84, Q: 0.62, R: 0, J: 0.13, I: 1 },
    b: { L: 5.6, W: 5.0, H: 0.58, B0: 0.65, B1: 0.7, Q: 0.58, R: 0.7, J: 0.22, I: 1 },
    c: { L: 3.7, W: 4.0, H: 0.8, B0: 0.88, B1: 0.24, Q: 0.55, R: 0.6, J: 0.04, I: 1 },
  };
  const FEATS = C.feats;      // (the module's own map; C.feats is swapped for a lap-aware view while the mountain loops: C.setLoop)
  const CH = 2048, NF = 23;       // metres per cache chunk, fields per metre
  const F = { baseY: 0, cx: 1, hw: 2, dish: 3, shoulder: 4, gul: 5, gw: 6, goff: 7, roll: 8, mog: 9, forest: 10, glade: 11, powder: 12, ridge: 13, wall: 14, rtail: 15, tilt: 16, bank: 17, enc: 18, gU: 19, cosT: 20, envL: 21, envR: 22 };
  const chunks = new Map();
  // Adjacent terrain texels query the same nine tree cells for ambient occlusion.
  const nearbyCells = new Array(64 * 64);
  let rng = RNG(C.seed), planned = 0, lastTypes = [], deck = [], pairs = [];
  let jrng = rng;      // (Variants 'jumps' b) the stream the staggered jumps are drawn from
  let LV = null, trng = rng;      // the richer mountain: its level (TERR_LV) or null for the mountain as it was, and its own random stream
  // running integrals carried across chunks
  const integ = new Map();   // chunkIndex -> {baseY, rollPh, gPh} at chunk start

  // ---- one number makes the mountain. C.seed is that number (1..999999); outside dev it stays HOME (寒烟山). KEY is that number hashed, and every
  // random choice in this module hangs on it: the deck of runs (rng, toss), every noise field, every hash. For seed HOME the key is 0, which
  // leaves each of them exactly what it was when there was only one mountain: HOME (the test harness boots on it) is that mountain's ground
  // to the last bit, its runs in the order deal() gives them now; with C.classic set, in the order they had: the first mountain itself.
  const HOME = 261111, FIRST = 20261111;
  let KEY = 0, KZ = 0;
  // the helpers of 00_util.js, keyed. They shadow the plain ones for everything below, so no call site needs to know: a field's tag is
  // mixed with the key (four fields are tagged C.seed + k: those go back onto the first mountain's own number first), and the grid of
  // hashes (tree cells, the size of each bump) is read from another part of the same endless sheet
  const vnoise1 = (x, s) => vn1(x, (s < C.seed ? s : s - C.seed + FIRST) ^ KEY), vnoise2 = (x, y, s) => vn2(x, y, s ^ KEY), hash2U = (a, b) => h2U(a + KEY, b + KZ);
  // lay the mountain out again from seed n (anything that is not a number from 1 up: the same mountain again). Whoever keeps things made
  // from the course (terrain, trees, tracks, the game) has to be told: App.newMountain does all of that
  C.setSeed = function (n) {
    n = Math.floor(+n); if (n >= 1) C.seed = (n - 1) % 999999 + 1;
    const mt = C.mountainBySeed ? C.mountainBySeed(C.seed) : null;
    C.style = (mt && mt.style) || 'hanyan';
    C.alpine = !!(mt && mt.alpine);
    // [car][P2 三山赛道] 按官方山选择各自 authored ROUTE / CAR_FORKS；未知种子/自定义回退寒烟山基准。
    // ROUTE_REGISTRY/FORK_REGISTRY 在下方 ROUTE/CAR_FORKS 定义后填充（setSeed 首次实际调用在模块末 C.reset）。
    activeRoute = (ROUTE_REGISTRY[C.style]) || ROUTE;
    activeForks = (FORK_REGISTRY[C.style]) || CAR_FORKS;
    C.ROUTE = activeRoute; C.CAR_FORKS = activeForks;
    KEY = hashU(C.seed) ^ hashU(HOME); KZ = Math.imul(KEY, 0x9e3779b1);
    C.segs = []; FEATS.clear(); chunks.clear(); integ.clear(); rng = RNG(FIRST ^ KEY); planned = 0; lastTypes = []; deck = []; pairs = [];
    nearbyCells.fill(undefined);
    hand = []; dealt = []; toss = RNG(KEY + TOSS);
    const tv = typeof Variants !== 'undefined' ? Variants.val : {};
    C.lv = TERR_LV[tv.tdiff] ? tv.tdiff : 'b'; LV = tv.terr === 'b' ? TERR_LV[C.lv] : null; C.rich = !!LV; C.isl = LV ? LV.isl : 1;
    trng = RNG((KEY ^ 0x7e4a11) + 131 * C.lv.charCodeAt(0));
    C.route = tv.route === 'b'; C.rclear = tv.rclear === 'b';
    C.jb = tv.jumps === 'b'; jrng = RNG((KEY ^ 0x51a7e3) + 977);
    planTo(4000);
    // [perf] 远处 course chunk/规划的预热移到加载/换山路径（见 C.prefetchFar），避免高速滑雪时粗级地形条带在游戏帧里同步补生成。
    if (C.prefetchFar) C.prefetchFar(16000);
    return C.seed;
  };
  C.reset = C.setSeed;
  // Official mountains (id, seed, Chinese name, English name). Play opens on the first, 寒烟山. `released` ones are offered in 滑过的山;
  // a mountain the player has skied stays on their list too. A later mountain is another entry here.
  C.mountains = [
    { id: 'hanyan', seed: HOME, zh: '寒烟山', en: 'Mount Cold Smoke', style: 'hanyan', alpine: false, released: true },
    { id: 'tianji', seed: 261126, zh: '天脊峰', en: 'Grand Crest', style: 'alpine', alpine: true, released: true },
    { id: 'danya', seed: 261127, zh: '丹崖谷', en: 'Red Rock Crest', style: 'redrock', alpine: true, released: true },
  ];
  C.mountainBySeed = n => { const s = n == null ? C.seed : Math.floor(+n) || 0; return C.mountains.find(q => q.seed === s) || null; };
  C.mountainName = n => { const m = C.mountainBySeed(n); return m ? m.zh : ''; };

  // ---- 经典编排 (Variants 'route' b): the first lap of the mountain is laid out by hand, station by station, the way a Chinese garden leads a
  // walker: the view is screened before it is given (欲扬先抑), the way winds so that what lies ahead is hidden (曲径通幽), each turn shows
  // something else (步移景异), and the far country, the city standing in the cloud sea, is borrowed into the picture at the moments the run
  // opens toward it (借景). 藏: a lane through tall forest that winds (corridor), a U gully with walls taller than the lens. 露: out of the
  // trees onto a crest, the run swung round to face the city. Each station: type; sec (seconds it lasts, about); wind (how far the run
  // swings either way in its S bends, rad) and lam (metres from one bend to the next of the same hand); aim (the run turns to face the city);
  // U (the gully as a U with a flat floor and steep walls). After the last station the dealt runs carry on as on any mountain.
  const AIM = 0.14;        // the city in the clouds stands this far (rad) to the right of straight down the mountain (16_vista.js V.cityAz)
  // 22 段节拍赛道（数值逐行取自 docs/AGY-TRACK-DESIGN.md §3 表，len 合计 6000）。wind 为弧度（度×π/180）；
  // bankK 是一次性换算好的绝对系数（设计稿 ×0.6/0.8/1.0/1.3/1.6 倍率 × 同 type 旧 ROUTE/FREE_CURVE 参考值），运行时直接用、不再乘倍率；
  // len=确定性段长（覆盖旧 pace/sec/rng 长度模型），hwSet=绝对 authored 走廊半宽（在所有 hw 缩放与 hwMin 之后赋值；仅四窄峰 S11/S16/S21/S22=15）。
  // U:1 保留给 gully 雪槽（headSeg/st.U 的 wind>0.6 大弯分支）。旧 bias/enc/shape 字段的读取器与 FREE_CURVE 值保留，§3 未给这些 authored 值故新行不填。
  const ROUTE = [
    { type: 'bowl', len: 300, wind: 0.099, lam: 700, hwSet: 30, bankK: 0.48, kind: '起步跑道' },             // S1 0-300 R 开阔起步
    { type: 'ridge', len: 200, wind: 0.232, lam: 400, hwSet: 20, bankK: 0.75, kind: 'R150流畅弯' },          // S2 300-500 F
    { type: 'corridor', len: 300, wind: 0.663, lam: 290, hwSet: 18, bankK: 1.50, kind: 'R58连续弯' },        // S3 500-800 B 教学刹车
    { type: 'glade', len: 200, wind: 0.164, lam: 200, hwSet: 20, bankK: 1.10, kind: 'R130小摆' },            // S4 800-1000 F
    { type: 'rollers', len: 250, wind: 0.148, lam: 500, hwSet: 26, bankK: 0.39, kind: 'R300跑道' },          // S5 1000-1250 R 氮气
    { type: 'steeps', len: 300, wind: 0.658, lam: 300, hwSet: 18, bankK: 1.30, kind: 'R60陡坡刹车' },        // S6 1250-1550 B
    { type: 'kickers', len: 250, wind: 0.159, lam: 500, hwSet: 26, bankK: 0.36, kind: 'J1跳台跑道' },        // S7 1550-1800 J1
    { type: 'gully', U: 1, len: 400, wind: 0.646, lam: 260, hwSet: 18, bankK: 0.91, kind: 'R52雪槽连续弯' }, // S8 1800-2200 B 3 Apex
    { type: 'ridge', len: 150, wind: 0.154, lam: 300, hwSet: 22, bankK: 0.75, kind: 'R180缓冲' },             // S9 2200-2350 F
    { type: 'rollers', len: 250, wind: 0.014, lam: 900, hwSet: 26, bankK: 0.39, kind: '直线跑道' },           // S10 2350-2600 R 氮气峰速
    { type: 'corridor', len: 300, wind: 0.909, lam: 300, hwSet: 15, bankK: 1.84, kind: 'R44连续弯窄峰' },    // S11 2600-2900 B 重刹 窄15
    { type: 'glade', len: 350, wind: 0.497, lam: 350, hwSet: 20, bankK: 1.10, kind: 'R90长弯漂移' },        // S12 2900-3250 F 漂移秀场
    { type: 'kickers', len: 250, wind: 0.194, lam: 500, hwSet: 26, bankK: 0.36, kind: 'J2跳台跑道' },        // S13 3250-3500 J2
    { type: 'gully', U: 1, len: 300, wind: 0.705, lam: 300, hwSet: 18, bankK: 0.91, kind: 'R55雪槽连续弯' },  // S14 3500-3800 B
    { type: 'ridge', len: 250, wind: 0.161, lam: 250, hwSet: 22, bankK: 0.75, kind: 'R180缓冲' },             // S15 3800-4050 F
    { type: 'corridor', len: 300, wind: 0.820, lam: 300, hwSet: 15, bankK: 1.84, kind: 'R42连续弯窄峰' },    // S16 4050-4350 B 第三峰 窄15
    { type: 'rollers', len: 300, wind: 0.206, lam: 600, hwSet: 26, bankK: 0.39, kind: 'R300跑道' },          // S17 4350-4650 R 氮气
    { type: 'glade', len: 300, wind: 0.358, lam: 300, hwSet: 20, bankK: 1.10, kind: 'R100流畅' },           // S18 4650-4950 F
    { type: 'kickers', len: 300, wind: 0.209, lam: 500, hwSet: 26, bankK: 0.36, kind: 'J3跳台跑道' },        // S19 4950-5250 J3
    { type: 'steeps', len: 250, wind: 0.586, lam: 250, hwSet: 18, bankK: 1.30, kind: 'R52陡坡' },            // S20 5250-5500 B
    { type: 'gully', U: 1, len: 250, wind: 0.705, lam: 250, hwSet: 15, bankK: 1.12, kind: 'R44雪槽窄峰' },   // S21 5500-5750 B 窄15
    { type: 'corridor', len: 250, wind: 0.834, lam: 250, hwSet: 15, bankK: 1.84, kind: 'R38终峰冲线' },      // S22 5750-6000 B 终峰 窄15
  ];
  // [car][P2 山2 天脊峰 alpine] 高速流畅骨架：len/s0 与寒烟山同（6000m、四幕、J1/J2/J3 跳台站 idx6/12/18、落地 1710/3400/5120），
  // 但段型组成明显偏 rollers/ridge/glade/bowl（17/22），无 corridor 发卡林道、无 U gully 窄槽；wind 较寒烟/丹崖整体更低、lam 拉长 → 弯半径大、
  // 发卡少、hwSet 更宽（22-30，无 15 窄峰）、bankK 更低（≤1.05）。四幕峰值递增（高速大回旋/跳台，而非急刹发卡）。
  // 2026-12 两次真人试玩「直道还是太多、操作没大区别」：初版为高速流畅把 wind 压太低、lam 拉长（多段 len<lam，一个完整 S 弯都装不满，
  // 首尾包络又各吃掉 25%）。d7b9254 抬过 15 个弯道 wind（meanT2.5->3.4、T<=2.5 低窗集合对齐寒烟），但 T<=2.5 阈值低于真人「要主动打方向/
  // 漂移」的门槛——天脊峰 T3-5 的软峰窗在体感里仍是直道；3938dbd 关软肩自动回正只改变零输入/深肩被动 bot（none 43 回中是撞硬回中安全网的
  // 伪差异，主动 lazy/drift 仅 8/5-7 且改前改后同量级），不触真人巡航负荷。改用 T<5 连续巡航段量（寒烟/丹崖峰段 6-10、谷 0.2-2.5 标定）：
  // 改前 s0-2750 连 11 窗无强弯（最长巡航 2750m，24 窗仅 4 窗 >=5；寒烟最长 1000m、11-13 窗 >=5，丹崖 500m、15 窗）。
  // 本次只调 peak/connector 的 wind+lam（lam 缩到 <=len 以装满持续弯、减长包络过渡）；谷（bowl/氮气 rollers4/9/16/跳台6/12/18/短缓冲8/14）
  // 与 len/s0/段型/hwSet/bankK/门/叉/跳台一律不动。复测 meanT4.6、engaging 12/24、最长巡航 1000m（与寒烟同构的起步/跳台/氮气谷 + 终幕前
  // 刻意释放），四幕 6.6<7.1<7.7<10；38 门 sn23/au15/viol6/down[]、落地 1710/3400/5120、J1/J2/J3 GREEN；仍无 corridor/gully/U、hw22-30
  // 最宽、bankK<=1.05、开放 glade/ridge/steeps/rollers 高速大回旋而非丹崖窄发卡。headless 是粗二值 pilot，体感仍建议作者真机过一眼。
  // 回退：git revert 本次提交，或按 git show HEAD~1:src/03_course.js 把 ROUTE_TIANJI 的 wind/lam 改回；纯数据、无 RNG/门位/分叉/结构迁移。
  const ROUTE_TIANJI = [
    { type: 'bowl',    len: 300, wind: 0.099, lam: 700, hwSet: 30, bankK: 0.48, kind: '开阔起步跑道' },          // T1 0-300
    { type: 'ridge',   len: 200, wind: 0.262, lam: 420, hwSet: 22, bankK: 0.70, kind: 'R200山脊流畅弯' },         // T2 300-500
    { type: 'glade',   len: 300, wind: 0.576, lam: 310, hwSet: 24, bankK: 0.85, kind: 'R150林道高速弯' },        // T3 500-800（原发卡林道→长 glade 大回旋）
    { type: 'glade',   len: 200, wind: 0.367, lam: 240, hwSet: 22, bankK: 0.80, kind: 'R180小林道摆' },          // T4 800-1000
    { type: 'rollers', len: 250, wind: 0.148, lam: 520, hwSet: 26, bankK: 0.40, kind: '起伏氮气跑道' },           // T5 1000-1250
    { type: 'steeps',  len: 300, wind: 0.628, lam: 300, hwSet: 22, bankK: 0.95, kind: '开阔陡坡大回转' },          // T6 1250-1550 幕1（陡坡但大半径，非发卡）
    { type: 'kickers', len: 250, wind: 0.159, lam: 500, hwSet: 26, bankK: 0.36, kind: 'J1跳台跑道' },            // T7 1550-1800 J1
    { type: 'glade',   len: 400, wind: 0.663, lam: 320, hwSet: 24, bankK: 0.80, kind: '长树林流畅道' },           // T8 1800-2200（原 U 雪槽→开阔 glade）
    { type: 'ridge',   len: 150, wind: 0.244, lam: 320, hwSet: 22, bankK: 0.70, kind: '山脊缓冲' },               // T9 2200-2350
    { type: 'rollers', len: 250, wind: 0.014, lam: 900, hwSet: 26, bankK: 0.39, kind: '直线峰速跑道' },            // T10 2350-2600
    { type: 'ridge',   len: 300, wind: 0.750, lam: 320, hwSet: 22, bankK: 1.00, kind: '高山脊长回旋' },          // T11 2600-2900 幕2（原窄发卡→开阔山脊大弯）
    { type: 'glade',   len: 350, wind: 0.559, lam: 350, hwSet: 22, bankK: 0.85, kind: '长弯漂移林' },             // T12 2900-3250
    { type: 'kickers', len: 250, wind: 0.194, lam: 500, hwSet: 26, bankK: 0.36, kind: 'J2跳台跑道' },             // T13 3250-3500 J2
    { type: 'ridge',   len: 300, wind: 0.681, lam: 320, hwSet: 22, bankK: 0.95, kind: '山脊流畅回旋' },           // T14 3500-3800（原 U 雪槽→山脊）
    { type: 'ridge',   len: 250, wind: 0.262, lam: 300, hwSet: 22, bankK: 0.70, kind: '山脊缓冲' },               // T15 3800-4050
    { type: 'glade',   len: 300, wind: 0.750, lam: 300, hwSet: 22, bankK: 1.00, kind: '林道高速长弯' },           // T16 4050-4350 幕3（原窄峰发卡→长 glade 回旋）
    { type: 'rollers', len: 300, wind: 0.206, lam: 600, hwSet: 26, bankK: 0.39, kind: '起伏氮气跑道' },           // T17 4350-4650
    { type: 'glade',   len: 300, wind: 0.454, lam: 340, hwSet: 22, bankK: 0.85, kind: '流畅树林道' },             // T18 4650-4950
    { type: 'kickers', len: 300, wind: 0.209, lam: 500, hwSet: 26, bankK: 0.36, kind: 'J3跳台跑道' },            // T19 4950-5250 J3
    { type: 'steeps',  len: 250, wind: 0.663, lam: 260, hwSet: 22, bankK: 1.00, kind: '开阔陡坡快弯' },           // T20 5250-5500
    { type: 'rollers', len: 250, wind: 0.524, lam: 270, hwSet: 24, bankK: 0.60, kind: '起伏波浪道' },              // T21 5500-5750（原窄雪槽→流畅 rollers）
    { type: 'ridge',   len: 250, wind: 0.838, lam: 260, hwSet: 22, bankK: 1.05, kind: '山脊终段高速回旋' },       // T22 5750-6000 终幕（原发卡冲线→高速山脊大回旋）
  ];
  // [car][P2 山3 丹崖谷 redrock] 技术密集骨架：len/s0 与寒烟山同（6000m、四幕递增、J1/J2/J3 idx6/12/18、落地 1710/3400/5120），
  // 但 corridor/gully/steeps 发卡更密（原 glade 释放段 idx3/idx11 改 corridor），技术峰 wind↑、lam↓ → 弯半径更小，hwSet 15/16
  // 窄档更多、bankK 更高，gully 保留 U 槽；rollers 跑道仅 idx4/idx9、kickers(6/12/18)、短 ridge 缓冲(8/14) 保留为节拍谷。
  // 终盘地狱化：idx16 原 rollers 氮气跑道改 steeps 连续刹车（CUES_DANYA 4420/4580 同步 straight→apex），act3 后撤掉长释放谷，
  // 低 T 窗 8→7（4500 谷消除）、M3 低窗间距 1250→1750；四幕峰仍严格递增、终点 10 最高，38 门/fork/主道判定不变。
  const ROUTE_DANYA = [
    { type: 'bowl',     len: 300, wind: 0.099, lam: 700, hwSet: 30, bankK: 0.48, kind: '起步跑道' },              // D1 0-300
    { type: 'ridge',    len: 200, wind: 0.280, lam: 340, hwSet: 18, bankK: 0.90, kind: '收紧山脊弯' },             // D2 300-500
    { type: 'corridor', len: 300, wind: 0.680, lam: 285, hwSet: 16, bankK: 1.50, kind: 'R52林道发卡' },          // D3 500-800 幕1教学（略收，教学峰不压过后三幕）
    { type: 'corridor', len: 200, wind: 0.500, lam: 250, hwSet: 15, bankK: 1.40, kind: '连续林道弯' },            // D4 800-1000（原 glade 释放→技术 corridor，中等密度）
    { type: 'rollers',  len: 250, wind: 0.148, lam: 500, hwSet: 26, bankK: 0.39, kind: '起伏氮气跑道' },           // D5 1000-1250 谷
    { type: 'steeps',   len: 300, wind: 0.640, lam: 295, hwSet: 16, bankK: 1.40, kind: '陡坡快转' },               // D6 1250-1550 幕1峰（教学强度，峰值须低于幕2/3/4）
    { type: 'kickers',  len: 250, wind: 0.159, lam: 500, hwSet: 26, bankK: 0.36, kind: 'J1跳台跑道' },            // D7 1550-1800 J1
    { type: 'gully', U: 1, len: 400, wind: 0.720, lam: 240, hwSet: 16, bankK: 1.15, kind: '深槽连续发卡' },       // D8 1800-2200 幕2前段
    { type: 'ridge',    len: 150, wind: 0.154, lam: 300, hwSet: 22, bankK: 0.75, kind: '山脊短缓冲' },             // D9 2200-2350 泄
    { type: 'rollers',  len: 250, wind: 0.014, lam: 900, hwSet: 26, bankK: 0.39, kind: '直线跑道' },              // D10 2350-2600 谷
    { type: 'corridor', len: 300, wind: 0.950, lam: 280, hwSet: 15, bankK: 1.84, kind: 'R40窄峰重刹' },          // D11 2600-2900 幕2峰 窄15
    { type: 'corridor', len: 350, wind: 0.620, lam: 300, hwSet: 16, bankK: 1.50, kind: '长林道技术弯' },          // D12 2900-3250（原 glade 漂移释放→技术 corridor）
    { type: 'kickers',  len: 250, wind: 0.194, lam: 500, hwSet: 26, bankK: 0.36, kind: 'J2跳台跑道' },            // D13 3250-3500 J2 谷
    { type: 'gully', U: 1, len: 300, wind: 0.760, lam: 270, hwSet: 16, bankK: 1.15, kind: '雪槽密集弯' },         // D14 3500-3800
    { type: 'ridge',    len: 250, wind: 0.161, lam: 250, hwSet: 22, bankK: 0.75, kind: '山脊缓冲' },               // D15 3800-4050 泄
    { type: 'corridor', len: 300, wind: 0.880, lam: 280, hwSet: 15, bankK: 1.84, kind: 'R42第三窄峰' },           // D16 4050-4350 幕3峰 窄15
    { type: 'steeps',   len: 300, wind: 0.66, lam: 250, hwSet: 16, bankK: 1.50, kind: '陡坡连续刹车（原跑道）' },  // D17 4350-4650 终盘地狱：act3 后氮气跑道改陡坡刹车，不释放
    { type: 'glade',    len: 300, wind: 0.380, lam: 300, hwSet: 20, bankK: 1.10, kind: '收紧林间释放' },          // D18 4650-4950 F（保留释放，略紧于寒烟）
    { type: 'kickers',  len: 300, wind: 0.209, lam: 500, hwSet: 26, bankK: 0.36, kind: 'J3跳台跑道' },            // D19 4950-5250 J3 谷
    { type: 'steeps',   len: 250, wind: 0.660, lam: 230, hwSet: 16, bankK: 1.50, kind: '陡坡发卡' },             // D20 5250-5500 终盘爬坡
    { type: 'gully', U: 1, len: 250, wind: 0.780, lam: 230, hwSet: 15, bankK: 1.20, kind: '窄槽连续弯' },        // D21 5500-5750 窄15
    { type: 'corridor', len: 250, wind: 0.920, lam: 230, hwSet: 15, bankK: 1.84, kind: 'R36终峰冲线' },           // D22 5750-6000 终幕 窄15
  ];
  // [car] BUG-08：作者路线（ROUTE 全部行，现 22 段/约 6 km）之后的无尽自由段（ROUTE.length 之后）按段落类型赋予程序化弯道曲线，
  // 消除原版 st===null 退化为 headFree（R=555..1570 m、数公里笔直公路）的问题；不触碰 ROUTE 段与 38 旗门
  const FREE_CURVE = {
    steeps:   { wind: 0.90, lam: 370, hwMin: 18, bankK: 1.00, kind: '陡坡S弯' },
    moguls:   { wind: 0.86, lam: 350, hwMin: 18, bankK: 0.95, kind: '节奏S弯' },
    glade:    { wind: 1.08, lam: 410, shape: 1.25, enc: 0.40, hwMin: 18, bankK: 1.10, kind: '林间发夹' },
    gully:    { wind: 1.12, lam: 430, shape: 1.25, hwMin: 18, bankK: 0.70, kind: '雪槽发夹' },
    corridor: { wind: 1.10, lam: 380, shape: 1.20, hwMin: 18, bankK: 1.15, kind: '林道发夹' },
    powder:   { wind: 0.78, lam: 480, hwMin: 18, bankK: 0.85, kind: '粉雪大回旋' },
    ridge:    { wind: 0.76, lam: 500, hwMin: 18, bankK: 0.75, kind: '山脊大回旋' },
    bowl:     { wind: 0.72, lam: 490, hwMin: 18, bankK: 0.80, kind: '宽坡回旋' },
    rollers:  { wind: 0.56, lam: 440, hwMin: 18, bankK: 0.65, kind: '起伏弯道' },
    kickers:  { wind: 0.42, lam: 480, hwMin: 22, bankK: 0.45, kind: '飞坡长弯' },
  };
  let activeRoute = ROUTE;
  const ROUTE_REGISTRY = { hanyan: ROUTE, alpine: ROUTE_TIANJI, redrock: ROUTE_DANYA };
  C.ROUTE = ROUTE;
  // [car][fork 阶段3 分叉—汇合] 方向一单站验证：仅 J2/S13（idx12，s3250-3500 kickers，hwSet26→三线物理走廊31）。
  // 把 jumpZones 既有 S/M/L 三线跳台（u≈-15/0/+15）推广为「有独立门线的分支」：分流口 startS 起、汇合口 mergeAt 止，
  // 汇合后共享主道门（mergeAt 后第一个主道门 = #22 s3540）。纯静态 authored、确定性：不读 tdiff/ringdiff/TERR_LV，
  // 不接难度缩放，不参与段生成/RNG（jrng/rng/trng 调用次数顺序不变），不改主道 38 门门位与判定、不改主道长度 6000、不碰窄峰。
  // off=分支中心线相对主道偏移，w=分支走廊半宽，kind=路线性格；branches[].gates 为分支自己的门（绝对 s，u 取 clear 校验后的干净位）；
  // mainGateS 表示该分支沿用主道既有门（M 中线 = J2 落地门 #21 s3400），只引用不复制、不新增第 39 门。
  // island 仅为 authored 分隔描述，本阶段不接地形/渲染（不改 shader/美术）；实际选线/漏门判定/观感需浏览器，见 RG.forkCheck 与提交说明。
  const CAR_FORKS = [
    {
      id: 'J1', seg: 6, startS: 1590, mergeAt: 1800,
      island: { kind: 'openSnowBetweenJumpLanes', between: [['S', 'M'], ['M', 'L']], wired: false, note: 'jumpZones 三线跳台间开阔雪面；岛梁降级为门位+雪面暗示（不改地形/shader/美术），原因见 92_rings.js forkRuntime 注释' },
      branches: [
        { key: 'S', off: -15, w: 5.5, kind: 'rhythmAir', gates: [ { s: 1645, u: -12.5, role: 'branchGate' } ] },
        { key: 'M', off: 0, w: 8.0, kind: 'flow', main: true, gates: [ { mainGateS: 1710, role: 'landing' } ] },
        { key: 'L', off: 15, w: 7.4, kind: 'bigAir', gates: [ { s: 1640, u: 10, role: 'branchGate' } ] },
      ],
    },
    {
      id: 'J2', seg: 12, startS: 3290, mergeAt: 3500,
      island: { kind: 'openSnowBetweenJumpLanes', between: [['S', 'M'], ['M', 'L']], wired: false, note: '既有 jumpZones 三线跳台间的开阔雪面；本阶段只 authored 数据，不做岛/梁地形与美术' },
      branches: [
        { key: 'S', off: -15, w: 5.5, kind: 'rhythmAir', gates: [ { s: 3345, u: -12.5, role: 'branchGate' } ] },
        { key: 'M', off: 0, w: 8.0, kind: 'flow', main: true, gates: [ { mainGateS: 3400, role: 'landing' } ] },
        { key: 'L', off: 15, w: 7.4, kind: 'bigAir', gates: [ { s: 3340, u: 10, role: 'branchGate' } ] },
      ],
    },
    {
      id: 'J3', seg: 18, startS: 4990, mergeAt: 5250,
      island: { kind: 'openSnowBetweenJumpLanes', between: [['S', 'M'], ['M', 'L']], wired: false, note: 'jumpZones 三线跳台间开阔雪面；岛梁降级为门位+雪面暗示（不改地形/shader/美术），原因见 92_rings.js forkRuntime 注释' },
      branches: [
        { key: 'S', off: -15, w: 5.5, kind: 'rhythmAir', gates: [ { s: 5045, u: -12.5, role: 'branchGate' } ] },
        { key: 'M', off: 0, w: 8.0, kind: 'flow', main: true, gates: [ { mainGateS: 5120, role: 'landing' } ] },
        { key: 'L', off: 15, w: 7.4, kind: 'bigAir', gates: [ { s: 5040, u: 10, role: 'branchGate' } ] },
      ],
    },
  ];
  // [car][P2 山2 天脊峰] 分叉—汇合站。该山 len/s0 节拍骨架与寒烟山同，J1/J2/J3 kickers 仍在 idx6/12/18
  // （s1550-1800 / 3250-3500 / 4950-5250，落地 1710/3400/5120），故 startS/mergeAt/mainGateS/分支门 s 按本山
  // kickers 段与落地门重算（骨架同长，数值一致）；S/L 分支 u 由 forkCheck clear() 按 261126 的 jrng/树位吸附校验。
  const FORKS_TIANJI = [
    { id: 'J1', seg: 6, startS: 1590, mergeAt: 1800,
      island: { kind: 'openSnowBetweenJumpLanes', between: [['S', 'M'], ['M', 'L']], wired: false, note: '天脊峰 jumpZones 三线跳台间开阔雪面；岛梁仅门位+雪面暗示，不做地形/shader' },
      branches: [
        { key: 'S', off: -15, w: 5.5, kind: 'rhythmAir', gates: [ { s: 1645, u: -12.5, role: 'branchGate' } ] },
        { key: 'M', off: 0, w: 8.0, kind: 'flow', main: true, gates: [ { mainGateS: 1710, role: 'landing' } ] },
        { key: 'L', off: 15, w: 7.4, kind: 'bigAir', gates: [ { s: 1640, u: 10, role: 'branchGate' } ] },
      ] },
    { id: 'J2', seg: 12, startS: 3290, mergeAt: 3500,
      island: { kind: 'openSnowBetweenJumpLanes', between: [['S', 'M'], ['M', 'L']], wired: false, note: '天脊峰三线跳台间开阔雪面；仅 authored 数据，不做岛/梁地形与美术' },
      branches: [
        { key: 'S', off: -15, w: 5.5, kind: 'rhythmAir', gates: [ { s: 3345, u: -12.5, role: 'branchGate' } ] },
        { key: 'M', off: 0, w: 8.0, kind: 'flow', main: true, gates: [ { mainGateS: 3400, role: 'landing' } ] },
        { key: 'L', off: 15, w: 7.4, kind: 'bigAir', gates: [ { s: 3340, u: 10, role: 'branchGate' } ] },
      ] },
    { id: 'J3', seg: 18, startS: 4990, mergeAt: 5250,
      island: { kind: 'openSnowBetweenJumpLanes', between: [['S', 'M'], ['M', 'L']], wired: false, note: '天脊峰 jumpZones 三线跳台间开阔雪面；岛梁仅门位+雪面暗示' },
      branches: [
        { key: 'S', off: -15, w: 5.5, kind: 'rhythmAir', gates: [ { s: 5045, u: -12.5, role: 'branchGate' } ] },
        { key: 'M', off: 0, w: 8.0, kind: 'flow', main: true, gates: [ { mainGateS: 5120, role: 'landing' } ] },
        { key: 'L', off: 15, w: 7.4, kind: 'bigAir', gates: [ { s: 5040, u: 10, role: 'branchGate' } ] },
      ] },
  ];
  // [car][P2 山3 丹崖谷] 分叉—汇合站。len/s0 骨架同寒烟山，J1/J2/J3 kickers 仍在 idx6/12/18
  // （s1550-1800 / 3250-3500 / 4950-5250，落地 1710/3400/5120），startS/mergeAt/mainGateS/分支门 s 按本山
  // kickers/落地门重算（骨架同长，数值一致）；S/L 分支 u 由 forkCheck clear() 按 261127 jrng/树位吸附校验。
  const FORKS_DANYA = [
    { id: 'J1', seg: 6, startS: 1590, mergeAt: 1800,
      island: { kind: 'openSnowBetweenJumpLanes', between: [['S', 'M'], ['M', 'L']], wired: false, note: '丹崖谷 jumpZones 三线跳台间开阔雪面；岛梁仅门位+雪面暗示，不做地形/shader' },
      branches: [
        { key: 'S', off: -15, w: 5.5, kind: 'rhythmAir', gates: [ { s: 1645, u: -12.5, role: 'branchGate' } ] },
        { key: 'M', off: 0, w: 8.0, kind: 'flow', main: true, gates: [ { mainGateS: 1710, role: 'landing' } ] },
        { key: 'L', off: 15, w: 7.4, kind: 'bigAir', gates: [ { s: 1640, u: 10, role: 'branchGate' } ] },
      ] },
    { id: 'J2', seg: 12, startS: 3290, mergeAt: 3500,
      island: { kind: 'openSnowBetweenJumpLanes', between: [['S', 'M'], ['M', 'L']], wired: false, note: '丹崖谷三线跳台间开阔雪面；仅 authored 数据，不做岛/梁地形与美术' },
      branches: [
        { key: 'S', off: -15, w: 5.5, kind: 'rhythmAir', gates: [ { s: 3345, u: -12.5, role: 'branchGate' } ] },
        { key: 'M', off: 0, w: 8.0, kind: 'flow', main: true, gates: [ { mainGateS: 3400, role: 'landing' } ] },
        { key: 'L', off: 15, w: 7.4, kind: 'bigAir', gates: [ { s: 3340, u: 10, role: 'branchGate' } ] },
      ] },
    { id: 'J3', seg: 18, startS: 4990, mergeAt: 5250,
      island: { kind: 'openSnowBetweenJumpLanes', between: [['S', 'M'], ['M', 'L']], wired: false, note: '丹崖谷 jumpZones 三线跳台间开阔雪面；岛梁仅门位+雪面暗示' },
      branches: [
        { key: 'S', off: -15, w: 5.5, kind: 'rhythmAir', gates: [ { s: 5045, u: -12.5, role: 'branchGate' } ] },
        { key: 'M', off: 0, w: 8.0, kind: 'flow', main: true, gates: [ { mainGateS: 5120, role: 'landing' } ] },
        { key: 'L', off: 15, w: 7.4, kind: 'bigAir', gates: [ { s: 5040, u: 10, role: 'branchGate' } ] },
      ] },
  ];
  let activeForks = CAR_FORKS;
  const FORK_REGISTRY = { hanyan: CAR_FORKS, alpine: FORKS_TIANJI, redrock: FORKS_DANYA };
  C.CAR_FORKS = CAR_FORKS;
  function routeType() { const st = activeRoute[C.segs.length]; dealt.push(st.type); hand = []; return st.type; }
  // which way the run heads at s (rad off straight down the mountain, + toward +x), for the designed mountain: a slow wander of its own, and on
  // a station the S bends / sweepers / hairpin switchbacks it asks for, or the turn toward the city.
  const headFree = s => 0.3 * vnoise1(s / 560 + 3.7, C.seed + 61) + 0.1 * vnoise1(s / 190 + 1.3, C.seed + 62);
  function headSeg(sg, s) {
    const f = headFree(s), st = sg.st; if (!st) return f;
    if (st.aim && !st.wind) return AIM + 0.25 * f;
    if (!st.wind) return f;
    const edge = Math.min(st.lam * 0.25, sg.len * 0.25, 120);
    const env = smoother(sg.s0, sg.s0 + edge, s) * (1 - smoother(sg.s0 + sg.len - edge, sg.s0 + sg.len, s));
    let w = Math.sin(TAU * (s - sg.s0) / st.lam + sg.ph);
    if (st.shape && st.shape > 1) w = Math.tanh(st.shape * w) / Math.tanh(st.shape);
    const fk = st.wind > 0.6 ? 0.10 : 0.35;
    const bias = st.bias ? st.bias * env : 0;
    return bias + fk * f + st.wind * env * w;
  }
  function headAt(s) {
    const sg = segAt(s), a = headSeg(sg, s), d0 = s - sg.s0, d1 = sg.s0 + sg.len - s;
    if (d0 < TR / 2 && sg.idx > 0) { const t = 0.5 - 0.5 * smoother(0, TR / 2, d0); return a + (headSeg(C.segs[sg.idx - 1], s) - a) * t; }
    if (d1 < TR / 2) { if (sg.idx + 1 >= C.segs.length) planTo(s + 3000); const t = 0.5 - 0.5 * smoother(0, TR / 2, d1); return a + (headSeg(C.segs[sg.idx + 1], s) - a) * t; }
    return a;
  }

  // ---- the deal: which kind of run comes next. A deck holds every kind once and the two that bring speed and air, steeps and kickers,
  // twice. It is shuffled and played in that order, each time the first card that keeps the rules, and shuffled again if it will not go out:
  //   never one slow kind (glade, moguls, rollers, powder) straight after another;
  //   no kind again before five others have passed (three for the two that come twice), and those two once in each half of the deck;
  //   the mountain opens with the bowl, and its second or third run is the steeps: the first minute already has speed in it;
  //   and no join of the last deck over again (the one rule that is let go, when sixty shuffles have not kept it).
  // (DECK is written in an order that keeps the first three after any deck: what is played should no shuffle ever go out.)
  // It has a stream of its own (toss): what rng draws after it, the length of each run and its jumps, does not depend on how it deals.
  const DECK = 'steeps,glade,kickers,moguls,gully,rollers,steeps,bowl,powder,kickers,ridge'.split(','), SLOW = { glade: 1, moguls: 1, rollers: 1, powder: 1 }, TWICE = { steeps: 1, kickers: 1 }, TOSS = 57;
  let hand = [], dealt = [], toss = rng;
  function deal() {
    if (!dealt.length) hand = ['bowl'];
    else if (!hand.length) {
      const first = dealt.length === 1, half = first ? 4 : 5, was = dealt.slice(-12).join('>'), at = first && toss() < 0.5 ? 0 : 1;
      for (let n = 0; ; n++) {
        const pool = DECK.filter(t => t !== 'bowl' || !first), a = dealt.slice(-5); hand = [];
        if (n > 600) { hand = pool; break; }
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(toss() * (i + 1)), t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
        const fits = t => {
          const i = hand.length, p = a[a.length - 1];
          return !(SLOW[t] && SLOW[p]) && !a.slice(TWICE[t] ? -3 : -5).includes(t) && !(TWICE[t] && (i < half) === hand.includes(t))
            && !(first && i < 2 && (i === at) !== (t === 'steeps')) && !(n < 60 && was.includes(p + '>' + t));
        };
        for (let k; (k = pool.findIndex(fits)) >= 0;) { const t = pool.splice(k, 1)[0]; hand.push(t); a.push(t); }
        if (!pool.length) break;
      }
    }
    const t = hand.shift(); dealt.push(t); return t;
  }

  function planTo(sEnd) {
    while (planned < sEnd) {
      // every kind of run comes round once before any comes again (a shuffled deck), never before five others have passed, and where
      // there is a choice not straight after the kind it followed last time (so no stretch of the mountain is the last lap over again)
      let type;
      if (C.segs.length === 0) type = 'bowl';
      else {
        if (!deck.length) { deck = Object.keys(SEG_TYPES).filter(t => !SEG_TYPES[t].enc); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)), t = deck[i]; deck[i] = deck[j]; deck[j] = t; } if (C.segs.length === 1) deck.splice(deck.indexOf('bowl'), 1); }
        const prev = lastTypes[lastTypes.length - 1]; let k = -1;
        for (let i = deck.length - 1; i >= 0; i--) { if (lastTypes.includes(deck[i])) continue; if (k < 0) k = i; if (!pairs.includes(prev + '>' + deck[i])) { k = i; break; } }
        if (k < 0) k = deck.length - 1;
        type = deck.splice(k, 1)[0]; pairs.push(prev + '>' + type); if (pairs.length > 18) pairs.shift();
      }
      // (that was the deal of the first mountain. It still runs, so that rng goes on drawing what it drew, but it is played only when
      // C.classic asks for that mountain's own order: the test scripts' way back to the mountain as it was delivered)
      if (!C.classic) type = C.route && C.segs.length < activeRoute.length ? routeType() : deal();
      if (C.forceType) type = C.forceType;
      lastTypes.push(type); if (lastTypes.length > 5) lastTypes.shift();
      const base = SEG_TYPES[type], p = {}, v = () => 0.85 + rng() * 0.3;
      for (const k of SEG_KEYS) p[k] = base[k];
      p.slope *= 0.93 + rng() * 0.14; p.hw *= v(); p.rollL *= v(); p.rollA *= v(); p.gAmp *= v(); p.gul *= v(); p.mean *= v();
      if (LV) { p.slope = Math.min(0.68, p.slope * LV.slope); p.hw *= LV.hw; p.mog *= LV.mog; p.rollA *= Math.min(1, LV.slope); }
      const SK = SLOPE_K[(typeof Variants !== 'undefined' && Variants.val.slope) || 'a'] || SLOPE_K.a;
      if (SK.k !== 1) p.slope *= SK.k;
      let len = C.segs.length === 0 ? 590 : SEG_PACE[type] * (27 + rng() * 6);       // about half a minute each
      if (LV && C.segs.length) len *= LV.pace;
      if (SK.pace !== 1 && C.segs.length) len *= SK.pace;
      const st = C.route && C.segs.length < activeRoute.length ? activeRoute[C.segs.length] : null;
      const freeSt = (C.route && !st) ? (FREE_CURVE[type] || FREE_CURVE.bowl) : null;
      if (st) {
        if (st.sec && C.segs.length) len *= st.sec / 30;
        if (st.enc) p.enc = st.enc;
        if (st.U) { p.gU = 1; p.gul = 6 * (0.92 + 0.16 * rng()); p.gw = st.wind > 0.6 ? 12 : 10; p.gAmp = st.wind > 0.6 ? 2.5 : 8; p.forest = 0.9; p.enc = 0.5; }
        if (st.hwMin) p.hw = Math.max(p.hw, st.hwMin);
        if (st.hwSet != null) p.hw = st.hwSet;   // [car] authored 绝对半宽：在 v()/LV/SK 缩放与 hwMin 下限之后定值；其后 C.jb 三线 31 兜底对 kickers 仍生效
        if (type === 'rollers') { p.rollA *= 0.28; p.rollL *= 2.2; }
        else if (p.rollA > 0) { p.rollA *= 0.65; p.rollL = Math.max(p.rollL, 58); }
      } else if (freeSt) {
        if (freeSt.enc) p.enc = Math.max(p.enc, freeSt.enc);
        if (freeSt.hwMin) p.hw = Math.max(p.hw, freeSt.hwMin);
      }
      if (st && st.len != null) len = st.len;   // [car] 确定性段长覆盖 pace/sec/rng 长度模型（含 seg0 590->设计 len）；:274/:270 的 rng()/v() 已照常抽完，随机流调用次数与顺序不变
      if (C.jb && p.kick > 0) p.hw = Math.max(p.hw, 31);      // (three lanes side by side need the room)
      const seg = { type, s0: planned, len, p, idx: C.segs.length, seed: (rng() * 1e9) | 0 };
      if (st) { seg.st = st; seg.ph = rng() < 0.5 ? 0 : PI; }
      else if (freeSt) { seg.st = freeSt; seg.ph = (seg.seed & 1) ? PI : 0; }
      C.segs.push(seg);
      if (p.kick > 0) {   // a line of jumps down the middle, alternating sides slightly; a pair of young spruce marks each lip (mark)
        const n = Math.floor((len - 160) / 105), old = [];
        for (let i = 0; i < n; i++) old.push({ s: seg.s0 + 90 + i * 105 + rng() * 20, u: (rng() - 0.5) * 14, len: 17 + rng() * 4, wid: 11.5 + rng() * 3, h: 2.0 + rng() * 0.7, kind: 'kicker', mark: true });
        // (drawn either way, so what rng draws after them is the same; with 'jumps' b the three lanes stand there instead)
        if (C.jb) jumpZones(seg, len); else for (const f of old) addFeat(f);
      }
      if (type === 'rollers' || type === 'powder' || type === 'bowl' && C.segs.length > 1) {
        const n = 1 + Math.floor(rng() * 2);
        for (let i = 0; i < n; i++) {
          const rs = seg.s0 + 120 + rng() * (len - 240), ru = (rng() - 0.5) * 30, rh = 1.1 + rng() * 0.6;
          if (!(C.route && seg.idx === 10)) addFeat({ s: rs, u: ru, len: 12, wid: 10, h: rh, kind: 'kicker' });
        }
      }
      if (C.route) carRouteJumps(seg, len);
      if (C.jb && !p.kick && C.segs.length > 1 && !(C.route && seg.idx === 10)) roadside(seg, type, len);
      if (LV) enrich(seg, type);
      planned += len;
    }
  }
  // ---- (Variants 'jumps' b) the sizes, by the air they give a rider going over them at a kicker run's pace (16-20 m/s; measured with
  // tools/jump-air.js): S a row of small humps, 0.4-0.7 s, a shifty or a 180; M a flagged kicker, about a second, grabs, a 360, a flip;
  // L a big flagged kicker with a longer landing, 1.4 s and more with the jump held, for the 540s and 720. sz rides on the feature
  // (Gates puts one pair of flags on an M and three on an L; the rings pick a lane by 光圈难度)
  const JS = {
    S: r => ({ len: 8, wid: 5.5, h: 0.85 + 0.25 * r() }),
    M: r => ({ len: 14 + 2 * r(), wid: 8 + 1.5 * r(), h: 1.5 + 0.3 * r(), mark: true }),
    L: r => ({ len: 22 + 3 * r(), wid: 10 + 2 * r(), h: 2.9 + 0.4 * r(), mark: true, land: 1.6 }),
  };
  let zoneN = 0;
  // (beside the main line of a fast run, 18-21 m/s, a hump of the kicker run's size gave 0.3 s: there they are a fifth longer and higher)
  function jumpS(seg, s, u, r, zone, n) {      // a row of n small humps from s, 11-13 m apart; the last one is where a ring can hang
    const k = zone ? 1 : 1.2;
    for (let i = 0; i < n; i++) {
      const f = JS.S(r), ds = i * (11 + 2 * r()) * k, du = (r() - 0.5) * 1.2;
      f.len *= k; f.h *= k;
      if (!(C.route && !zone)) addRouteFeat(seg, Object.assign({ s: s + ds, u: u + du, kind: 'kicker', sz: 'S', zone, last: i === n - 1 }, f), 12);
    }
  }
  // a kicker run: three flow lanes (14 m apart) built for chaining consecutive jumps (2026-11-26):
  //   S lane: 4-5 rapid rhythm humps;
  //   M lane (middle): continuous flow line of medium kickers ~64 m lip-to-lip (land -> ~1.5 s run-in -> next lip);
  //   L lane (big side): continuous flow line of big kickers ~92 m lip-to-lip (big air -> ~2 s run-in -> next big lip).
  // Staggered down the hill with open snow between lanes so riders can chain a lane non-stop or cruise past cleanly.
  function jumpZones(seg, len) {
    // 数据驱动触发（旧写死 seg.idx===4 在 22 段新表下 idx4=S5 rollers 已失效）：authored ROUTE 行给
    // jumpLayout:'carThreeLane' 才启用赛车标定三线 merge；当前 J1/J2/J3（S7/S13/S19）走下方 type 驱动的通用三线。
    if (C.route && seg.st && seg.st.jumpLayout === 'carThreeLane') {
      // [car] 赛车速度（33–44 m/s）重标定的三线跳台群：全部位于 ±13.5 m 合法走廊内，
      // 采用严格凹面起跳（t^1.5，杜绝提前起飞）+ 抛物线贴合顺坡着陆面（pj，120–155 km/h 全速段法向冲击 < 2.4 m/s），
      // 唇间距 M=104 m / L=134 m，末台唇距 Seg 5 发夹留足 >120 m 缓冲直道
      const endBuf = seg.s0 + len - 115;
      const uM = -2.6, uL = 8.8, uS = -10.2;
      let sM = seg.s0 + 18, sL = seg.s0 + 28;
      for (let i = 0; i < 3 && sM + 19 < endBuf; i++) {
        const zone = ++zoneN;
        addFeat({ s: sM, u: uM, len: 19, wid: 7.4, h: 1.55, mark: true, kind: 'kicker', sz: 'M', zone, land: 2.4, pj: { p: 1.5, gEnd: 16, gDip: -0.35, dH: 0.88, k: 0.00255, q1: 50, q2: 82 } });
        sM += 104;
      }
      for (let i = 0; i < 2 && sL + 24 < endBuf; i++) {
        const zone = ++zoneN;
        addFeat({ s: sL, u: uL, len: 24, wid: 7.4, h: 2.20, mark: true, kind: 'kicker', sz: 'L', zone, land: 2.4, pj: { p: 1.5, gEnd: 20, gDip: -0.5, dH: 0.95, k: 0.00250, q1: 60, q2: 96 } });
        sL += 130;
      }
      for (let k = 0; k < 2; k++) {
        const baseS = seg.s0 + 58 + k * 135;
        if (baseS + 38 < endBuf) {
          addFeat({ s: baseS, u: uS, len: 11, wid: 4.2, h: 0.68, kind: 'kicker', sz: 'S', zone: ++zoneN });
          addFeat({ s: baseS + 24, u: uS, len: 11, wid: 4.2, h: 0.72, kind: 'kicker', sz: 'S', zone: zoneN, last: true });
        }
      }
      return;
    }
    const r = jrng, side = r() < 0.5 ? -1 : 1, end = seg.s0 + len - 60;
    const sg = side, uS = -sg * 15, uM = 0, uL = sg * 15;
    let sM = seg.s0 + 55, sL = seg.s0 + 75, sS = seg.s0 + 60;
    while (sM + 45 < end || sL + 60 < end) {
      const zone = ++zoneN;
      if (sS + 55 < end) {
        jumpS(seg, sS, uS + (r() - 0.5) * 1.6, r, zone, 4 + (r() < 0.5 ? 1 : 0));
        sS += 95 + 15 * r();
      }
      if (sM + 45 < end) {
        const f = JS.M(r);
        addRouteFeat(seg, Object.assign({ s: sM, u: uM + (r() - 0.5) * 2.2, kind: 'kicker', sz: 'M', zone }, f), 12);
        sM += 62 + 8 * r();
      }
      if (sL + 60 < end) {
        const f = JS.L(r);
        addRouteFeat(seg, Object.assign({ s: sL, u: uL + (r() - 0.5) * 2.0, kind: 'kicker', sz: 'L', zone }, f), 12);
        sL += 90 + 12 * r();
      }
    }
  }
  // [car] 作者路线定线跳台（数据驱动、相对 seg.s0、归属校验）。
  // 旧写死绝对 s416（idx0）/s3464（idx6）与 idx10 相对三连波在 22 段新表下已错位（探针实测：
  // 416 落 seg1/ridge、3464 落 S13 kickers、idx10 波落 S11 窄峰 corridor 2666/2776），全部移除。
  // J1/J2/J3 跳台站 S7/S13/S19（idx6/12/18）由 type 驱动的 jumpZones 三线 merge（C.jb、kickers p.kick）
  // 相对 seg.s0 生成并自带 endBuf；这里只保留 authored 钩子：ROUTE 行可给 jumps:[{ds,...}]（相对段首），
  // 逐跳 addRouteFeat 归属校验、越界跳过并 dev 警告；不再有绝对 s 或写死 seg.idx。
  function carRouteJumps(seg, len) {
    const st = seg.st;
    if (st && Array.isArray(st.jumps)) {
      for (const j of st.jumps) {
        const f = Object.assign({ kind: 'kicker', mark: true, land: 2.4 }, j, { s: seg.s0 + j.ds });
        delete f.ds;
        addRouteFeat(seg, f, 24);
      }
    }
  }
  // the other runs: a jump or two beside the main line, never on it. The bowl and the powder: a side hit (a kicker near the edge turned
  // to throw the rider back in toward the middle); the bowl: a medium kicker off to one side; and anywhere else a row of small humps
  // toward an edge (rollers, powder, ridge). Not on the steeps, the moguls, the gully, the glade or the forest lanes
  function roadside(seg, type, len) {
    const r = jrng, p = seg.p, hw = p.hw, from = seg.s0 + 80, span = len - 180; if (span < 60) return;
    const n = { rollers: 1 + (r() < 0.5 ? 1 : 0), bowl: 1 + (r() < 0.6 ? 1 : 0), powder: 1 + (r() < 0.4 ? 1 : 0), ridge: 1 }[type] || 0;
    for (let i = 0; i < n; i++) {
      const s = from + span * (i + 0.15 + 0.7 * r()) / n, sd = r() < 0.5 ? -1 : 1;
      // (a side hit on the rollers was thrown off a crest into the next trough: 2-2.7 s and a hard landing. It stands on the smooth runs)
      const q = r();
      if ((type === 'bowl' || type === 'powder') && q < 0.45) addFeat({ s, u: sd * (hw - 9), len: 9, wid: 6.5, h: 0.9 + 0.2 * r(), yaw: -sd * 0.2, kind: 'kicker', sz: 'side' });
      else if (type === 'bowl' && q < 0.8) { const f = JS.M(r), u0 = sd * Math.min(14, hw * 0.45); addFeat(Object.assign({ s, u: u0, kind: 'kicker', sz: 'M' }, f)); if (s + 85 < seg.s0 + len - 60) { const f2 = JS.M(r); addFeat(Object.assign({ s: s + 64 + 6 * r(), u: u0 + (r() - 0.5) * 2, kind: 'kicker', sz: 'M' }, f2)); } }
      else jumpS(seg, s, sd * Math.min(type === 'ridge' ? 7 : 14, hw * 0.5), r, 0, type === 'ridge' ? 2 : 3);
    }
  }
  // ---- the richer mountain (Variants 'terr' b): what one run gets, all drawn from trng
  function enrich(seg, type) {
    const k = TERR_K[type], p = seg.p, r = trng, s1 = seg.s0 + seg.len, from = seg.idx === 0 ? 240 : seg.s0 + 50, to = s1 - 60;
    // the pitch: easier and steeper stretches one after another, each 60-150 m. Where it steepens the snow rolls over (drawn out over
    // 24-38 m: quicker, it threw a fast skier metres into the air), where it eases it is drawn out too (a bench, no slam into it). The stretches are scaled so the run falls as
    // far as it did; no stretch is steeper than 36 degrees or flat enough to stall on
    const A = LV.pitch * k[0];
    if (A > 0.01) {
      const pk = []; let s = from + r() * 30, up = r() < 0.5 ? 1 : -1;
      while (s < to - 60) { pk.push({ s, m: 1 + up * A * (0.55 + 0.45 * r()), tl: up > 0 ? 24 + r() * 14 : 18 + r() * 16 }); s += 60 + r() * 90; up = -up; }
      if (pk.length) {
        pk.push({ s: Math.min(s, to), m: 1, tl: 24 });
        let a = 0, w = 0; for (let i = 0; i < pk.length - 1; i++) { const L = pk[i + 1].s - pk[i].s; a += pk[i].m * L; w += L; }
        for (let i = 0; i < pk.length - 1; i++) pk[i].m = clamp(pk[i].m * w / a, 0.16 / p.slope, 0.72 / p.slope);
        seg.pk = pk;
      }
    }
    // the sides: stretches of 70-150 m that are plain, lean to one side (off-camber), or have one edge curled up into a wall (a side hit)
    if (k[1] > 0) {
      const xs = []; let s = from + r() * 40;
      while (s < to - 50) {
        const q = r(), a = r() < 0.5 ? -1 : 1, b = r() < 0.5 ? -1 : 1, ta = 0.6 + 0.4 * r(), tb = 0.6 + 0.4 * r();
        xs.push({ s, tilt: q > 0.3 && q < 0.6 || q > 0.9 ? a * LV.tilt * k[1] * ta : 0, bank: q > 0.6 ? b * LV.bank * k[1] * tb : 0 });
        s += 70 + r() * 80;
      }
      if (xs.length) { xs.push({ s: Math.min(s, to), tilt: 0, bank: 0 }); seg.xs = xs; }
    }
    // rock. Drops first: a ledge 8-15 m wide set toward one edge (the rest of the run goes round it), a run-in that rises gently
    // onto it, and below the face a landing that is steeper than the run, so the skis come down along the snow, not onto it
    const R = LV.rocks * k[2];
    if (LV.drops > 0 && k[2] >= 0.6 && p.hw > 20 && !p.kick) {
      const n = Math.floor(LV.drops * k[2] + r());
      for (let i = 0; i < n; i++) {
        const D = LV.dropH[0] + r() * (LV.dropH[1] - LV.dropH[0]), wid = 8 + r() * 7, side = r() < 0.5 ? -1 : 1;
        const u = side * (p.hw - wid * 0.5 - 2 - r() * 5), sl = Math.max(from + 60, 700) + r() * Math.max(1, to - Math.max(from + 60, 700) - 60);
        if (sl > to - 60) continue;
        if (busy(sl - 80, sl + 50, u, wid * 0.5 + 6)) continue;
        addFeat({ s: sl - 40, len: 58, lip: sl, u, wid, h: D, kind: 'drop' });
      }
    }
    // boulders, capped with snow: most along the edges of the run, some out on it (never down its middle). The uphill side is long and
    // rounded, so a skier who rides onto one is lifted off it, not stopped; the sides and the downhill face are steep, and that is where
    // the rock shows.
    // (2026-11-28, owner: Chapter 1 / Mount Cold Smoke replaces all rocks with jumpable snow bumps of varied sizes, plus extra playful bumps)
    const ch1Bumps = C.seed === HOME;
    if (R > 0.01) {
      const n = Math.floor(R * (seg.len / 110) * (0.6 + 0.8 * r()));
      for (let i = 0; i < n; i++) {
        let sc = from + r() * Math.max(1, to - from), edge = r() < 0.7 || p.hw < 24 || C.lv === 'a', side = r() < 0.5 ? -1 : 1;
        const g = r() < 0.3 ? 2 + Math.floor(r() * 2) : 1;
        let u = side * (edge ? p.hw * (0.66 + 0.3 * r()) : p.hw * (0.36 + 0.32 * r()));
        for (let j = 0; j < g; j++) {
          const rad = 1.2 + 1.8 * r(), h = (0.5 + 0.9 * r()) * (C.lv === 'c' ? 1.3 : 1) * Math.min(1, rad / 1.6);
          const keep = edge ? (i & 1) === 0 : C.lv === 'c' && i % 3 === 0;
          if (keep && !busy(sc - rad - 6, sc + rad + 6, u, rad + 3)) {
            if (ch1Bumps) {
              const bLen = clamp(rad * 3.8 + 2.5, 5.5, 13.0), bWid = clamp(rad * 2.6 + 2.2, 4.5, 9.5), bH = clamp(h * 1.15, 0.55, 1.45);
              const bYaw = edge ? -Math.sign(u || 1) * (0.10 + 0.14 * (rad % 1)) : 0;
              if (!(C.route && Math.abs(u) < 16.0)) addFeat({ s: sc - bLen * 0.7, u, len: bLen, wid: bWid, h: bH, yaw: bYaw, kind: 'kicker', sz: 'bump' });
            } else {
              addFeat({ s: sc - 2.2 * rad, len: 3.4 * rad, cs: sc, u, rad, h: edge ? h * 0.75 : h, kind: 'rock', snow: edge });
            }
          }
          sc += (r() - 0.3) * 7; u += (r() - 0.5) * 6;
        }
      }
    }
    // Extra jumpable snow bumps of varied sizes (mini lips, small natural humps, medium snow pillows) across Chapter 1
    if (ch1Bumps && !p.kick && type !== 'moguls') {
      const br = RNG((seg.seed ^ 0x5b0a17) >>> 0);
      const bFrom = seg.idx === 0 ? 85 : seg.s0 + 45, bTo = s1 - 55, bSpan = bTo - bFrom;
      if (bSpan > 60) {
        const density = seg.idx === 0 ? 32 : (type === 'bowl' || type === 'powder' || type === 'rollers' ? 48 : 68);
        const count = Math.floor(bSpan / density);
        for (let i = 0; i < count; i++) {
          const sc = bFrom + bSpan * ((i + 0.15 + 0.7 * br()) / count);
          const sd = br() < 0.5 ? -1 : 1;
          const uFrac = seg.idx === 0 ? (0.12 + 0.74 * br()) : (0.18 + 0.66 * br());
          const u = sd * Math.min(p.hw - 4.5, p.hw * uFrac);
          const tier = br();
          let bLen, bWid, bH;
          if (tier < 0.45) { bLen = 5.2 + 1.8 * br(); bWid = 4.2 + 1.6 * br(); bH = 0.52 + 0.24 * br(); }
          else if (tier < 0.80) { bLen = 7.4 + 2.4 * br(); bWid = 5.8 + 1.8 * br(); bH = 0.82 + 0.32 * br(); }
          else { bLen = 10.2 + 3.2 * br(); bWid = 7.6 + 2.2 * br(); bH = 1.22 + 0.42 * br(); }
          const bYaw = Math.abs(u) > p.hw * 0.55 ? -sd * (0.12 + 0.10 * br()) : (br() - 0.5) * 0.08;
          if (!busy(sc - bLen * 0.8 - 6, sc + bLen * 1.4 + 6, u, bWid * 0.5 + 3.5) && !(C.route && Math.abs(u) < 16.0)) {
            addFeat({ s: sc - bLen * 0.5, u, len: bLen, wid: bWid, h: bH, yaw: bYaw, kind: 'kicker', sz: 'bump' });
          }
        }
      }
    }
    // other ways down: lanes that leave the run, go their own way for a while beside it and come back. Each is a clear way through the
    // forest of the apron (no trees on it, its own floor: the banks climb only beyond its edges), so whatever opening a skier sees, it goes
    // on down. Some are narrow ways among the trees, some are a gully with walls to ride. One or two on each side at a time, never on a ridge
    if (k[1] > 0 && seg.len > 260) {
      // (on each side a chain of lanes, one after another; the harder levels add a second, further out. LV.lanes: how many layers, the
      // fraction the chance that each lane of the last one is there at all)
      const ln = [];
      for (const side of [-1, 1]) for (let layer = 0; layer < Math.ceil(LV.lanes); layer++) {
        const pr = layer + 1 <= LV.lanes ? 1 : LV.lanes - layer;
        let s = seg.s0 + (seg.idx ? 10 : 260) + r() * 60;
        while (s < s1 - 120) {
          const L = 180 + r() * 200, kind = r() < 0.4 ? 'gully' : 'trees', w = kind === 'gully' ? 6 + r() * 3 : 4.5 + r() * 4;
          const off = side * (p.hw + w + 10 + r() * 14 + layer * (26 + r() * 12)), there = r() < pr;
          if (there) ln.push({ s0: s, s1: s + L, off, w, kind, ph: r() * 50, L1: 55 + r() * 30, L2: 60 + r() * 30 });
          s += L + 30 + r() * 90;
        }
      }
      if (ln.length) seg.ln = ln;
    }
  }
  // the lanes beside the run at s (null if none), and for one of them where its middle is, as an offset from the run's centre line
  // (a lane may run on past the end of its own run, into the next: a run's lanes are those it laid out and those of the run before)
  function lanesAt(s) { const sg = segAt(s); if (sg.lnAll === undefined) { const pv = sg.idx ? C.segs[sg.idx - 1].ln || [] : []; const a = (sg.ln || []).concat(pv); sg.lnAll = a.length ? a : null; } return sg.lnAll; }
  const laneU = (l, s) => l.off * smooth(l.s0, l.s0 + l.L1, s) * (1 - smooth(l.s1 - l.L2, l.s1, s)) + 5 * vnoise1(s / 85 + l.ph, 84) * smooth(l.s0, l.s0 + l.L1 * 1.5, s) * (1 - smooth(l.s1 - l.L2 * 1.5, l.s1, s));
  // how far beyond the nearest way down a point is: the edge of the run, or of a lane beside it (metres, negative inside). _lg: how deep in a
  // gully lane the point lies (0..1)
  let _lg = 0, _lb = 0, _lh = 0;
  function edgeE(s, u, e, hw) {
    _lg = 0; _lb = 0; _lh = 0; const e0 = e; const ln = LV ? lanesAt(s) : null; if (!ln) return e;
    for (let i = 0; i < ln.length; i++) {
      const l = ln[i]; if (s < l.s0 || s > l.s1) continue;
      const ul = laneU(l, s), d = Math.abs(u - ul), el = d - l.w;
      // (the island and the gully's trough come and go along the whole of the lane's leaving and its return, never faster: grown only as
      // fast as the lane moved out, they rose a metre or more in a few metres of run, a ramp beside the edge that threw a skier)
      const ks = smooth(l.s0 + 0.2 * l.L1, l.s0 + 1.3 * l.L1, s) * (1 - smooth(l.s1 - 1.3 * l.L2, l.s1 - 0.2 * l.L2, s));
      // (the nearer of the two edges, but rounded where they are about as near: a plain min has a crease along the middle of an island,
      // and everything laid on e (the apron's rise, the banks) would stand up into a sharp crest there, which throws a skier crossing it)
      { const k = 8, q = Math.max(0, k - Math.abs(e - el)) / k; e = Math.min(e, el) - q * q * k * 0.25; }
      // (between the run and a lane that has left it: an island. _lh: its swell, round from one edge to the other, highest in the middle
      // and never steeper than a gentle roll, so crossing it lifts a skier no more than a wave in the snow)
      if (e0 > 0 && el > 0 && u * ul > 0 && Math.abs(u) < Math.abs(ul)) {
        const k = smooth(hw, hw + l.w + 8, Math.abs(ul)) * ks, W = e0 + el; _lb = Math.max(_lb, k);
        _lh = Math.max(_lh, k * (4 * e0 * el / (W * W)) * Math.min(1, W / 36));
      }
      // (a gully lane is a trough only once it is clear of the run: it shallows out as it leaves and as it comes back, never cuts the run)
      if (l.kind === 'gully' && d < l.w * 2.6) { const q = d / (l.w * 1.35); _lg = Math.max(_lg, Math.exp(-q * q) * smooth(l.w * 2.6, l.w * 1.5, d) * smooth(hw + 2, hw + 2 * l.w + 6, Math.abs(ul)) * ks); }
    }
    return e;
  }
  // the ways down at s, as offsets from the run's centre line: the run (0) and each lane that has left it by then (for test pilots)
  // (the same lanes with what each is: { u, kind 'gully' | 'trees', w half-width }, for whoever lays a way through them: 92_rings.js 越野线)
  C.waysK = function (s) { const out = [], ln = LV ? lanesAt(s) : null; if (ln) for (const l of ln) if (s > l.s0 + 20 && s < l.s1 - 20) out.push({ u: laneU(l, s), kind: l.kind, w: l.w }); return out; };
  C.ways = function (s) { const out = [0], ln = LV ? lanesAt(s) : null; if (ln) for (const l of ln) if (s > l.s0 + 20 && s < l.s1 - 20) out.push(laneU(l, s)); return out; };
  // (for the game) how far off any way down the skier is: 0 or less on the run or in a lane
  C.offRun = function (x, z) { const s = -z, c = at(s, _py), u = x - c.cx; return edgeE(s, u, Math.abs(u) - c.hw, c.hw) * (c.cosT || 1); };
  // anything already standing within [sa, sb] down the run and `room` metres of u across it?
  function busy(sa, sb, u, room) {
    for (let b = Math.floor((sa - 30) / 32); b <= Math.floor((sb + 48) / 32); b++) for (const f of FEATS.get(b) || []) {
      const fa = f.s - (f.pj ? 42 : 0), fb2 = f.s + f.len + (f.pj ? f.pj.q2 + 12 : 0), half = f.kind === 'rock' ? f.rad : (f.wid || 10) * 0.5;
      if (fb2 > sa && fa < sb && Math.abs(f.u - u) < room + half) return true;
    }
    return false;
  }
  // the pitch at s, as a factor on the run's own slope (1 where nothing was laid out)
  function pitchAt(s) {
    const pk = segAt(s).pk; if (!pk) return 1;
    let m = 1;
    for (let i = 0; i < pk.length; i++) { const q = pk[i], h = q.tl * 0.5; if (s < q.s - h) break; const m0 = i ? pk[i - 1].m : 1; m = m0 + (q.m - m0) * smooth(q.s - h, q.s + h, s); }
    return m;
  }
  // the sides at s: [lean across the run, height of the wall on one edge (signed: + on the right)], changing over 36 m
  const _sd = [0, 0];
  function sideAt(s) {
    const xs = segAt(s).xs; _sd[0] = 0; _sd[1] = 0; if (!xs) return _sd;
    for (let i = 0; i < xs.length; i++) {
      const q = xs[i]; if (s < q.s - 18) break;
      const w = smooth(q.s - 18, q.s + 18, s), t0 = i ? xs[i - 1].tilt : 0, b0 = i ? xs[i - 1].bank : 0;
      _sd[0] = t0 + (q.tilt - t0) * w; _sd[1] = b0 + (q.bank - b0) * w;
    }
    return _sd;
  }
  const dropLip = (f, du) => 1.6 * vnoise1(du / 3.3 + f.lip * 0.17, 81) + 0.6 * vnoise1(du / 1.1 + f.lip * 0.29, 82);
  // trees keep clear of a drop (its run-in, face and landing) and stand off a boulder
  function clearAt(s, u) {
    const fb = FEATS.get(Math.floor(s / 32)); if (!fb) return 1;
    let k = 1;
    for (let i = 0; i < fb.length; i++) {
      const f = fb[i];
      if (f.kind === 'drop') { if (s > f.s - 6 && s < f.s + f.len + 22) k = Math.min(k, smooth(f.wid * 0.5 + 4, f.wid * 0.5 + 10, Math.abs(u - f.u))); }
      else if (f.kind === 'rock') k = Math.min(k, smooth(f.rad + 0.5, f.rad + 3, Math.hypot(s - f.cs, u - f.u)));
    }
    return k;
  }
  // where a boulder shows bare rock (0..1; the terrain shader bares only what is steep within it). A drop stays snow: a ledge with a
  // rounded, wind-packed lip (bare rock on its face was tried and read as a dark slab)
  C.rockAt = function (x, z) {
    if (!LV) return 0;
    const s = -z, fb = FEATS.get(Math.floor(s / 32)); if (!fb) return 0;
    let u = null, k = 0;
    for (let i = 0; i < fb.length; i++) {
      const f = fb[i]; if (f.kind !== 'rock' || f.snow) continue;
      if (u === null) u = x - at(s, _py).cx;
      k = Math.max(k, smooth(1.2, 0.85, Math.hypot((s - f.cs) * (s < f.cs ? 0.45 : 1), u - f.u) / f.rad));
    }
    return k;
  };
  // (for the game) a boulder is something to go round, not a ramp: the skier's body is told only of a low swell where one stands (C.rockCap,
  // set while the physics asks), and where the drawn rock stands more than ROCK_WALL above the snow it is a wall, as a trunk is. rockHit
  // fills o with the point on that wall's foot nearest the skier and its outward normal, and returns the rock (null where there is none)
  const ROCK_WALL = 0.45;
  function rockQ0(f) {        // the q at which the drawn rock stands ROCK_WALL high (its profile falls from the middle out)
    if (f.q0 === undefined) { let a = 0, b = 1; for (let i = 0; i < 18; i++) { const q = (a + b) * 0.5, hr = f.h * (0.45 * Math.sqrt(1 - q * q) + 0.55 * smooth(1, 0.5, q)); if (hr > ROCK_WALL) a = q; else b = q; } f.q0 = f.h > ROCK_WALL ? a : 0; }
    return f.q0;
  }
  C.rockHit = function (x, z, o) {
    if (!LV) return null;
    const s = -z, fb = FEATS.get(Math.floor(s / 32)); if (!fb) return null;
    const c = at(s, _py), u = x - c.cx;
    for (let i = 0; i < fb.length; i++) {
      const f = fb[i]; if (f.kind !== 'rock' || f.snow) continue;
      const q0 = rockQ0(f); if (q0 <= 0) continue;
      const k = s < f.cs ? 0.45 : 1, ds = (s - f.cs) * k, du = u - f.u, q = Math.hypot(ds, du) / f.rad;
      if (q >= q0) continue;
      const g = q > 1e-4 ? q0 / q : 0, gs = q > 1e-4 ? ds : -1, gu = q > 1e-4 ? du : 0;
      o.x = c.cx + f.u + (q > 1e-4 ? du * g : 0); o.z = -(f.cs + (q > 1e-4 ? ds * g : -q0 * f.rad) / k);
      let nx = gu, nz = -gs * k; const l = Math.hypot(nx, nz) || 1; o.nx = nx / l; o.nz = nz / l; o.h = f.h;
      return f;
    }
    return null;
  };
  let _noFeat = false;
  function addFeat(f) { const lead = f.pj ? f.len * 0.45 + 6 : 4; const tail = f.pj ? f.pj.q2 + 4 : Math.max(30, 20 * (f.land || 1) + 6); const b0 = Math.floor((f.s - lead) / 32), b1 = Math.floor((f.s + f.len + tail) / 32); for (let b = b0; b <= b1; b++) { let a = FEATS.get(b); if (!a) FEATS.set(b, a = []); a.push(f); } }
  // [car] 跳台/路线特征归属校验：起跳点 s 必须落在本段 [s0+margin, s0+len-margin] 内，越界（悬空/埋地/落到邻段）跳过并 dev 警告。
  // 旧写死绝对 s416/s3464 在 22 段新表下分别落到 seg1/ridge 与 S13，即由本校验在对应 seg 处理时拦截。
  function addRouteFeat(seg, f, margin) {
    const m = margin == null ? 12 : margin;
    const lo = seg.s0 + m, hi = seg.s0 + seg.len - m;
    if (!(f.s >= lo && f.s <= hi)) {
      console.warn('[route-jump] skip out-of-segment jump: seg' + seg.idx + ' ' + seg.type + ' s=' + Math.round(f.s) + ' not in [' + Math.round(lo) + ',' + Math.round(hi) + ']');
      return false;
    }
    addFeat(f);
    return true;
  }

  function segAt(s) {
    if (s < 0) return C.segs[0];
    if (s >= planned) planTo(s + 3000);
    let lo = 0, hi = C.segs.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (C.segs[m].s0 <= s) lo = m; else hi = m - 1; }
    return C.segs[lo];
  }
  C.segAt = segAt;
  const TR = 90;   // transition length between segments (m)
  const APRON = 36;      // (the richer mountain) metres of open slope beside the run before its banks climb
  const BANK_TAU = 20, BANK_ALPHA = 1 - Math.exp(-1 / BANK_TAU);   // [car][P0] 外弯雪壁沿 s 一阶低通时间常数（m），把窄峰雪壁骤升抹成渐进鼓起，消除「冰墙从地里出来」
  const _pp = {};
  function paramsAt(s, out) {
    const sg = segAt(s), a = sg.p; let b = null, t = 0;
    const d0 = s - sg.s0, d1 = sg.s0 + sg.len - s;
    if (d0 < TR / 2 && sg.idx > 0) { b = C.segs[sg.idx - 1].p; t = 0.5 - 0.5 * smoother(0, TR / 2, d0); }
    else if (d1 < TR / 2) { if (sg.idx + 1 >= C.segs.length) planTo(s + 3000); b = C.segs[sg.idx + 1].p; t = 0.5 - 0.5 * smoother(0, TR / 2, d1); }
    if (b) for (const k of SEG_KEYS) out[k] = a[k] + (b[k] - a[k]) * t; else for (const k of SEG_KEYS) out[k] = a[k];
    return out;
  }
  C.paramsAt = paramsAt;

  // the valley's walls belong to the mountain, not to the stretch of run below them: they stand at full height everywhere except along a
  // ridge, where they draw back, and that change is spread over the better part of a kilometre (a weighted mean of what the run does)
  function wallAt(s) {
    let a = 0, wt = 0;
    for (let k = -4; k <= 4; k++) { const w = 5 - Math.abs(k); a += w * paramsAt(s + k * 112.5, _pw).ridge; wt += w; }
    return 1 - 0.72 * a / wt;
  }
  const _pw = {};
  // the land well off a ridge (the flank and the side valley below it) does not end where the crest does: it goes on falling away for some
  // nine hundred metres below, rising back to the banks of the run that follows only as fast as the mountain falls. So the side valley
  // drains back toward the run instead of ending in a closed basin, and a skier who has gone down into it is led back by the land
  // (rtail: the ridge as it was up to that far above, fading with the distance)
  function tailAt(s) {
    let r = 0;
    // [car] 山脊前后两侧的远坡谷壁均需长距离平缓过渡：原版仅向后拖尾 900 m、向前 0 m 预过渡，
    // 导致 Seg 5(gully) → Seg 6(ridge, s0=3081.4) 入口处 80 m 内谷壁陡降 140+ m（L4–L6 出现 75°–77° 拔地雪墙）。
    // 经典编排下为远坡 rtail 增加 450 m 向前对称缓入（仅影响 e > 15 m 以外的远山谷壁，不影响主道与 U 型槽）。
    if (C.route) {
      for (let k = -18; k <= 36; k++) {
        const w = k < 0 ? (1 - smooth(0, 450, -k * 25)) : (1 - smooth(0, 900, k * 25));
        r = Math.max(r, paramsAt(s - k * 25, _pw).ridge * w);
      }
      return r;
    }
    for (let k = 0; k <= 36; k++) r = Math.max(r, paramsAt(s - k * 25, _pw).ridge * (1 - smooth(0, 900, k * 25)));
    return r;
  }
  function chunk(ci) {
    let c = chunks.get(ci); if (c) return c;
    // integrate from the previous chunk (build sequentially so running sums stay continuous)
    let st;
    if (ci === 0) st = { baseY: 0, rollPh: 0, gPh: 0, cxI: 0, bankSm: 0 };
    else if (ci < 0) { st = null; }
    else { if (!integ.has(ci)) chunk(ci - 1); st = integ.get(ci); }
    c = new Float32Array((CH + 1) * NF); const base64 = new Float64Array(CH + 1);
    if (ci < 0) {   // above the start: a plain constant slope so there is something behind the camera
      const p = paramsAt(0, _pp);
      for (let i = 0; i <= CH; i++) { const s = ci * CH + i, o = i * NF; base64[i] = -p.slope * s; c[o + F.cx] = C.route ? 0 : centre(0, p.mean); c[o + F.hw] = p.hw; c[o + F.dish] = p.dish; c[o + F.shoulder] = p.shoulder; c[o + F.gw] = p.gw; c[o + F.forest] = p.forest; c[o + F.powder] = p.powder; c[o + F.wall] = wallAt(Math.max(0, s)); c[o + F.rtail] = 0; c[o + F.cosT] = 1; c[o + F.envL] = c[o + F.cx] - p.hw; c[o + F.envR] = c[o + F.cx] + p.hw; }
    } else {
      let y = st.baseY, rph = st.rollPh, gph = st.gPh, cxI = st.cxI, bankSm = st.bankSm || 0;
      // how tall the valley's walls stand: worked out every 32 m, the metres between are filled in below
      const W32 = new Float32Array(CH / 32 + 1); for (let j = 0; j <= CH / 32; j++) W32[j] = wallAt(ci * CH + j * 32);
      for (let i = 0; i <= CH; i++) { const j = Math.min(CH / 32 - 1, i >> 5), f = (i - j * 32) / 32; c[i * NF + F.wall] = W32[j] + (W32[j + 1] - W32[j]) * f; }
      const T32 = new Float32Array(CH / 32 + 1); for (let j = 0; j <= CH / 32; j++) T32[j] = tailAt(ci * CH + j * 32);
      for (let i = 0; i <= CH; i++) { const j = Math.min(CH / 32 - 1, i >> 5), f = (i - j * 32) / 32; c[i * NF + F.rtail] = T32[j] + (T32[j + 1] - T32[j]) * f; }
      for (let i = 0; i <= CH; i++) {
        const s = ci * CH + i, o = i * NF, p = paramsAt(s, _pp);
        // 弯道法向宽度补偿：s > 350 后按 1/cos(θ) 扩展 X 向半宽，确保 ±70° 急弯法向宽度不缩窄；s <= 350 保持 cosT=1 与基线逐位一致
        const thHere = C.route ? clamp(headAt(s), -1.28, 1.28) * smooth(0, 300, s) : 0;
        const cosT = C.route && s > 350 ? 1 + (Math.max(0.28, Math.cos(thHere)) - 1) * smooth(350, 480, s) : 1;
        const sec = 1 / cosT;
        base64[i] = y; c[o + F.cx] = C.route ? cxI : centre(s, p.mean); c[o + F.enc] = p.enc; c[o + F.gU] = p.gU;
        c[o + F.hw] = p.hw * sec; c[o + F.dish] = p.dish; c[o + F.shoulder] = p.shoulder; c[o + F.gul] = p.gul; c[o + F.gw] = p.gw * sec;
        c[o + F.goff] = p.gAmp * Math.sin(gph) * sec; c[o + F.roll] = p.rollA * Math.sin(rph); c[o + F.mog] = p.mog; c[o + F.forest] = p.forest; c[o + F.glade] = p.glade; c[o + F.powder] = p.powder; c[o + F.ridge] = p.ridge; c[o + F.cosT] = cosT;
        if (LV) { const sd = sideAt(s), nr = 1 - p.ridge; c[o + F.tilt] = sd[0] * nr; c[o + F.bank] = sd[1] * nr; }
        // (经典编排) 弯道外弯自动抬升雪壁 + 内倾路拱：利用现成 bank/tilt 场给弯道提供视觉与物理支撑，不新增网格
        if (C.route && s > 380) {
          const sgNow = segAt(s), stNow = sgNow && sgNow.st;
          const bkScale = stNow && stNow.bankK !== undefined ? stNow.bankK : 0.8;
          const dth = (headAt(s + 6) - headAt(s - 6)) / 12;
          const kappaS = dth * cosT;
          const kBank = clamp(kappaS * 55, -1, 1);
          const nr = 1 - 0.35 * p.ridge, bOn = smooth(380, 480, s);
          const bendW = smooth(0.004, 0.012, Math.abs(kappaS)) * bOn * Math.min(1, bkScale);
          // 内倾路拱从 0.08 加强到 0.095（不要太猛：150 km/h 不刹车必须仍冲出去，这是赛道难度底线）
          const tiltCmd = clamp(-(0.095 * kBank * bkScale) * nr * bOn, -0.22, 0.22);
          c[o + F.tilt] = c[o + F.tilt] * (1 - bendW) + tiltCmd;
          // [car][P0 冰墙] 外弯雪壁沿 s 一阶低通（BANK_TAU≈20m）：旧写法把 bank 目标瞬时写满，窄峰发卡弯 κ 在
          // ~10-15m 内冲过 bendW/kBank 低阈值、且 3.6*bankK≈6.6 远超 ±3.8 钳制，雪壁 0.5→3.8m 在车模式 0.2-0.5s
          // 从地里弹出、S 弯左右壁每 ~75m 交替（用户「冰墙从地上出来」）。对最终 bank 沿程平滑，把骤升与侧壁切换抹到
          // ~40m 渐进鼓起；发卡平台段（κ 高位约 90m >> tau）仍到 3.8m，hwSet=15 窄峰压力与边界标记保留。bank 在中心线
          // u≈0 贡献为 0，不碰 headAt/门位/vEst/M1-M3。bankSm 跨 chunk 由 integ 携带；ci>0 的 i=0 已在上一 chunk 末列步进，跳过防重复。
          const rawBank = clamp(c[o + F.bank] * (1 - 0.85 * bendW) - 3.6 * kBank * (1 - p.ridge) * bOn * bkScale, -3.8, 3.8);
          if (!(i === 0 && ci > 0)) bankSm += (rawBank - bankSm) * BANK_ALPHA;
          c[o + F.bank] = bankSm;
        }
        if (i < CH) {
          const p2 = paramsAt(s + 0.5, _pp); if (LV) y -= p2.slope * pitchAt(s + 0.5); else y -= p2.slope; rph += TAU / p2.rollL; gph += TAU / (78 + 42 * p2.gU);
          // (经典编排: the centre line is the heading summed metre by metre, eased in over the first 300 m from straight down; ±73° cap for hairpins)
          if (C.route) cxI += Math.tan(clamp(headAt(s + 0.5), -1.28, 1.28)) * smooth(0, 300, s + 0.5);
        }
      }
      // ---- 宏观谷地包络 envL / envR（Lipschitz ≤ 0.52）：消除发夹弯处 |d(cx)/ds|=2.75 与 au·d(cosT)/ds 共同制造的 85° 垂直冰墙
      {
        const PAD = 450, NN = CH + 2 * PAD + 1, K_ENV = 0.52;
        const L0 = new Float64Array(NN), R0 = new Float64Array(NN);
        for (let i = 0; i <= CH; i++) {
          const o = i * NF;
          L0[PAD + i] = c[o + F.cx] - c[o + F.hw];
          R0[PAD + i] = c[o + F.cx] + c[o + F.hw];
        }
        const hwAtPad = (sP) => {
          const pP = paramsAt(sP, _pp);
          const thP = C.route && sP > 0 ? clamp(headAt(sP), -1.28, 1.28) * smooth(0, 300, sP) : 0;
          const cosP = C.route && sP > 350 ? 1 + (Math.max(0.28, Math.cos(thP)) - 1) * smooth(350, 480, sP) : 1;
          return pP.hw / cosP;
        };
        let cxB = st.cxI;
        for (let k = 1; k <= PAD; k++) {
          const sP = ci * CH - k;
          if (C.route) cxB -= sP + 0.5 > 0 ? Math.tan(clamp(headAt(sP + 0.5), -1.28, 1.28)) * smooth(0, 300, sP + 0.5) : 0;
          const cxVal = C.route ? cxB : centre(Math.max(0, sP), paramsAt(sP, _pp).mean);
          const hwVal = hwAtPad(sP);
          L0[PAD - k] = cxVal - hwVal; R0[PAD - k] = cxVal + hwVal;
        }
        let cxF = cxI;
        for (let k = 1; k <= PAD; k++) {
          const sP = ci * CH + CH + k;
          if (C.route) cxF += Math.tan(clamp(headAt(sP - 0.5), -1.28, 1.28)) * smooth(0, 300, sP - 0.5);
          const cxVal = C.route ? cxF : centre(sP, paramsAt(sP, _pp).mean);
          const hwVal = hwAtPad(sP);
          L0[PAD + CH + k] = cxVal - hwVal; R0[PAD + CH + k] = cxVal + hwVal;
        }
        const envL = new Float64Array(L0), envR = new Float64Array(R0);
        for (let k = 1; k < NN; k++) {
          if (envL[k - 1] + K_ENV < envL[k]) envL[k] = envL[k - 1] + K_ENV;
          if (envR[k - 1] - K_ENV > envR[k]) envR[k] = envR[k - 1] - K_ENV;
        }
        for (let k = NN - 2; k >= 0; k--) {
          if (envL[k + 1] + K_ENV < envL[k]) envL[k] = envL[k + 1] + K_ENV;
          if (envR[k + 1] - K_ENV > envR[k]) envR[k] = envR[k + 1] - K_ENV;
        }
        const RAD = 20, invW = 1 / (2 * RAD + 1);
        let sumL = 0, sumR = 0;
        for (let k = PAD - RAD; k <= PAD + RAD; k++) { sumL += envL[k]; sumR += envR[k]; }
        for (let i = 0; i <= CH; i++) {
          const o = i * NF, k = PAD + i, s = ci * CH + i, wSm = C.route ? smooth(350, 480, s) : 0;
          const aL = Math.min(L0[k], sumL * invW), aR = Math.max(R0[k], sumR * invW);
          c[o + F.envL] = L0[k] + (aL - L0[k]) * wSm;
          c[o + F.envR] = R0[k] + (aR - R0[k]) * wSm;
          if (i < CH) {
            sumL += envL[k + RAD + 1] - envL[k - RAD];
            sumR += envR[k + RAD + 1] - envR[k - RAD];
          }
        }
      }
      integ.set(ci + 1, { baseY: y, rollPh: rph, gPh: gph, cxI, bankSm });
    }
    c.base64 = base64; chunks.set(ci, c);
    if (chunks.size > 12) { const k = chunks.keys().next().value; if (k !== ci) chunks.delete(k); }
    return c;
  }
  // course centreline: the valley winds. Broad bends a kilometre or so long that belong to the mountain (whatever the run is doing), and a
  // quicker wander on top that each kind of run has more or less of. So the view down the valley, and where the sun stands in it, keep changing
  const bend = (s) => 260 * vnoise1(s / 1300 + 3.7, C.seed), wander = (s) => 60 * vnoise1(s / 370 + 11.3, C.seed + 5);
  function centre(s, mean) { return (bend(s) - bend(0) + mean * (wander(s) - wander(0))) * smooth(0, 400, s); }
  // which way the valley runs at s: the angle of its centre line off straight down the mountain (radians, positive toward +x)
  const _py = {};
  C.yawAt = function (s) { const a = at(s - 5, _py).cx; return Math.atan2(at(s + 35, _py).cx - a, 40); };
  C.tanAt = function (s) { const a = at(s - 1, _py).cx; return Math.atan2(at(s + 1, _py).cx - a, 2); };

  const cur = { baseY: 0, cx: 0, hw: 40, dish: 0, shoulder: 0.3, gul: 0, gw: 10, goff: 0, roll: 0, mog: 0, forest: 0, glade: 0, powder: 0, ridge: 0, wall: 1, rtail: 0, tilt: 0, bank: 0, enc: 0, gU: 0, cosT: 1, envL: -40, envR: 40, s: 0 };
  function at(s, out) {
    out = out || cur;
    const ci = Math.floor(s / CH), c = chunk(ci), fs = s - ci * CH, i = Math.min(CH - 1, Math.floor(fs)), f = fs - i, o = i * NF, o2 = o + NF;
    out.baseY = c.base64[i] + (c.base64[i + 1] - c.base64[i]) * f;
    out.cx = c[o + 1] + (c[o2 + 1] - c[o + 1]) * f; out.hw = c[o + 2] + (c[o2 + 2] - c[o + 2]) * f; out.dish = c[o + 3] + (c[o2 + 3] - c[o + 3]) * f;
    out.shoulder = c[o + 4] + (c[o2 + 4] - c[o + 4]) * f; out.gul = c[o + 5] + (c[o2 + 5] - c[o + 5]) * f; out.gw = c[o + 6] + (c[o2 + 6] - c[o + 6]) * f;
    out.goff = c[o + 7] + (c[o2 + 7] - c[o + 7]) * f; out.roll = c[o + 8] + (c[o2 + 8] - c[o + 8]) * f; out.mog = c[o + 9] + (c[o2 + 9] - c[o + 9]) * f;
    out.forest = c[o + 10] + (c[o2 + 10] - c[o + 10]) * f; out.glade = c[o + 11] + (c[o2 + 11] - c[o + 11]) * f; out.powder = c[o + 12] + (c[o2 + 12] - c[o + 12]) * f; out.ridge = c[o + 13] + (c[o2 + 13] - c[o + 13]) * f;
    out.wall = c[o + 14] + (c[o2 + 14] - c[o + 14]) * f; out.rtail = c[o + 15] + (c[o2 + 15] - c[o + 15]) * f;
    out.tilt = c[o + 16] + (c[o2 + 16] - c[o + 16]) * f; out.bank = c[o + 17] + (c[o2 + 17] - c[o + 17]) * f;
    out.enc = c[o + 18] + (c[o2 + 18] - c[o + 18]) * f; out.gU = c[o + 19] + (c[o2 + 19] - c[o + 19]) * f;
    out.cosT = c[o + 20] + (c[o2 + 20] - c[o + 20]) * f;
    out.envL = c[o + 21] + (c[o2 + 21] - c[o + 21]) * f; out.envR = c[o + 22] + (c[o2 + 22] - c[o + 22]) * f;
    out.s = s; return out;
  }
  C.at = at;

  // [perf] 加载/换山时一次性把远处 course 数据预热好。运行时粗级裁剪面（L6/L7，cell 32/64 m）在滑雪头几百米就会滚到前方约
  // 10 km 的新条带，而每个新 s 区间第一次取高度/密度/山形时，at()->chunk(ci) 会在主线程同步构建整个 2048 m chunk（tailAt/wallAt/
  // paramsAt 数千次段查询），segAt 还会触发 planTo(s+3000) 补规划；这些集中在同一帧就是实测 200-750 ms 的尖峰（高速卡顿/worst 帧）。
  // 提前在加载屏后、首滑前把 6000 m 赛道与最远粗级前视边缘（终点 s=6000 时约 15.7 km）所需的规划与 chunk 全部生成：纯提前执行同一段
  // 确定性代码，rng/段/特征/chunk 数值与懒生成逐位一致，不改变赛道、门位、分叉、地形或画面，只是不在游戏帧里补生成。
  C.prefetchFar = function (sFar) {
    try {
      const end = sFar + 3000;
      if (planned < end) planTo(end);
      const lastCi = Math.floor(sFar / CH);
      for (let ci = 0; ci <= lastCi; ci++) chunk(ci);
      return { planned, chunks: chunks.size, lastCi };
    } catch (e) { return { err: String(e && e.message || e) }; }
  };

  // the large shapes of the mountain away from the run: ridges, peaks and the walls of the valley (e = distance beyond the edge of the run)
  function relief(x, z, e, cell) {
    const m = smooth(30, 900, e), mx = x / 1400, mz = z / 1400;
    const n1 = vnoise2(mx, mz, 71), n2 = vnoise2(mx * 2.3 + 5.1, mz * 2.3, 72), n3 = vnoise2(mx * 5.1, mz * 5.1 + 2.2, 73);
    const farEnv = 0.35 + 0.65 * smooth(0, 1500, e + 400 * vnoise2(mz * 0.7, mx * 0.7, 74));
    if (C.route) {
      // [car] 归一化双曲光滑脊（峰值保持 1.0，零尖折痕）：既恢复 v0.5 级雄浑山势与岩石露头陡面，又保留 r3 至 L7 杜绝 L6→L7 跳变与宏观绝壁墙
      const sr = (n, e2) => { const e = Math.sqrt(e2); return Math.max(0, (1 - Math.sqrt(n * n + e2)) / (1 - e)); };
      const r1 = sr(n1, 0.028);
      const r2 = sr(n2, 0.038);
      const r3 = sr(n3, 0.042);
      const raw = m * m * (r1 * r1 * 475 + r2 * r2 * 145 + r3 * r3 * 46) * farEnv;
      return 620 * (1 - Math.exp(-raw / 620));
    }
    const r1 = 1 - Math.abs(n1), r2 = 1 - Math.abs(n2), r3 = 1 - Math.abs(n3);
    return m * m * (r1 * r1 * 520 + r2 * r2 * 170 + (cell < 40 ? r3 * r3 * 60 : 30)) * farEnv;
  }
  // gullies: in every cell of a jittered grid a cosine wave is laid ACROSS the slope (wave vector d = the slope turned a quarter turn)
  // and neighbouring cells are blended, so the crests run straight down the fall line and bend as the mountain turns. Writes
  // _er = [value -1..1, d/dx, d/dz]; feeding those derivatives back into d makes the next, finer set join the first like tributaries.
  const _er = [0, 0, 0];
  function gullies(px, pz, dx, dz, seed) {
    const ix = Math.floor(px), iz = Math.floor(pz), fx = px - ix - 0.5, fz = pz - iz - 0.5;
    let v = 0, gx = 0, gz = 0, wt = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      let n = Math.imul(ix + i, 374761393) ^ Math.imul(iz + j, 668265263) ^ seed ^ KEY; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
      const qx = fx - i - ((n & 0xffff) / 65536 - 0.5) * 0.5, qz = fz - j - ((n >>> 16) / 65536 - 0.5) * 0.5;
      const d = 1 - (qx * qx + qz * qz) / 1.5625; if (d <= 0) continue;
      const wgt = d * d * d, ph = (qx * dx + qz * dz) * TAU, sn = Math.sin(ph);
      v += Math.cos(ph) * wgt; gx -= sn * dx * wgt; gz -= sn * dz * wgt; wt += wgt;
    }
    wt = 1 / wt; _er[0] = v * wt; _er[1] = gx * wt; _er[2] = gz * wt;
  }

  // the U gully (经典编排): a flat floor UF*gw either side of the trough's line, then walls that rise over UW*gw as a half cosine, steepest
  // (about 40 degrees) half way up and level again at the rim, so riding up one and over the top never meets a lip. The wall on the outside of
  // each meander stands taller (the cut bank of a stream) and the inside one lower: that is where the line climbs. Depth 0..1 (times gul)
  // (用户 2026-11-18 22:29 UTC: 现在的雪槽是不是太平了？之前是比较圆滑的，现在像梯形，之前像一个 U 型槽) the flat floor of 0.5 gw either side
  // and 1.25 gw walls read as a trapezoid: a flat strip, a hard bend, a straight-looking wall. Now the floor is all but gone (0.1 gw) and the
  // half cosine runs over 1.6 gw: the bottom is one round curve that turns into the walls (about 9 m radius at the bottom, walls about
  // 30 degrees at their steepest, as the old bell's 27, not 40), still level at the rim, so riding up and over never meets a lip
  const UF = 0.1, UW = 1.6;
  function uWall(ug, c) {
    const a = Math.abs(ug), fw = UF * c.gw, w = UW * c.gw, sd = clamp((ug > 0 ? 1 : -1) * c.goff / 8, -1, 1);
    const prof = a <= fw ? 1 : a >= fw + w ? 0 : 0.5 + 0.5 * Math.cos(PI * (a - fw) / w);
    return prof - 0.22 * sd * smooth(fw, fw + w, a) * (1 - smooth(fw + w + 2, fw + w + 12, a));
  }
  C.uWall = uWall;

  // ---- the height field.  cell = sampling spacing of the caller (m); wavelengths the caller cannot resolve are skipped.
  C.height = function (x, z, cell) {
    const s = -z, c = at(s), u = x - c.cx, au = Math.abs(u), hw = c.hw, cosT = c.cosT || 1;
    let h = c.baseY;
    const eMain = (au - hw) * cosT;
    const eNear = (LV ? edgeE(s, u, au - hw, hw) : au - hw) * cosT, lg = _lg, lh = _lh;
    const wEnv = C.route && s > 350 ? smooth(350, 480, s) : 0;
    const eEnv = x < c.envL ? (c.envL - x) : (x > c.envR ? (x - c.envR) : 0);
    // 弯道远山/谷壁用 Lipschitz-0.52 包络距离 eEnv；主道外侧以 eMain 为连续基座，
    // 消除 side-lane 的 edgeE 过零（eNear 从 ≤0 跳到 >0）在护肩上造成的阶跃冰墙（实测迎面墙 168→0 处）
    const eCap = eMain > 0 ? (18 * eMain) / (18 + eMain) : eMain;
    const e = wEnv > 0 ? (eMain > 0 ? lerp(Math.max(0, eNear), Math.max(eCap, eEnv), wEnv) : eMain) : eNear;
    const eMtn = wEnv > 0 ? lerp(Math.max(0, eNear), eEnv, wEnv) : eNear;
    // (the richer mountain: the dish levels off into the apron gently instead of at a crease, which was a lip just outside the run's edge)
    { const r = au / hw, r1 = r - 1; h += c.dish * (!LV ? Math.min(1.6, (u * u) / (hw * hw)) : r1 < 0 ? r * r : r1 < 0.6 ? 1 + 2 * r1 - r1 * r1 / 0.6 : 1.6); }
    // (the richer mountain) a run that leans to one side, and one edge curled up into a wall: concave at its foot, rounded over at its top
    if (c.tilt !== 0) h += c.tilt * (u * cosT) / Math.sqrt(1 + u * u / (1.44 * hw * hw));
    // (it rises from 0.45 of the half-width and rolls over into a rounded shoulder 0.65 beyond the edge: no crease at its top, where a
    // wall that only rose to the edge and stopped was a lip that threw whoever rode up it. Its curve changes smoothly all the way, so
    // riding up it and over the top takes a lateral speed no skier carries to leave the snow)
    if (c.bank !== 0) { const hwB = C.route && s > 380 ? Math.min(hw, 15.5 / cosT) : hw; const x = sat(((c.bank > 0 ? u : -u) / hwB - 0.40) / 1.15); h += Math.abs(c.bank) * x * x * x * (10 - 15 * x + 6 * x * x); }
    // forested banks either side of the run, each stretch of the run with its own; on a ridge they fall away instead. Farther out they
    // level off into the valley's own walls, which do not care what the run below is doing
    // (from fifteen metres out the land answers less to the ridge here and more to the ridge above: c.rtail)
    const rf = e > 15 ? c.ridge + (c.rtail - c.ridge) * smooth(15, 60, e) : c.ridge;
    if (e > 0) {
      // (the richer mountain: an apron of open, skiable slope first, rising only five centimetres a metre, before the banks begin to climb.
      // Whoever leaves the run keeps going down the mountain instead of traversing a bank that tips them back. Not along a ridge)
      const ap = LV ? APRON * (1 - rf) * (1 - c.enc) : 0, ea = e - ap > 0 ? e - ap : 0;
      if (ap > 0) h += 0.05 * (e < ap ? e : ap);
      const t = ea / 55, rise = 55 * (t * t / (1 + t)), near = 150 * (1 - Math.exp(-rise / 150));
      // a ridge: beside the crest the snow falls away steeply into hollows some twenty metres down, and rises again to a rim a hundred and
      // seventy metres out, still well below the crest (the view goes on over it); beyond the rim the mountainside falls away for good. The
      // hollows lie one below another down the mountain: each one's floor climbs, more slowly than the mountain falls, to a shoulder level
      // with the crest, and the next drops away below it. Whoever leaves the crest goes down into a hollow, as gravity says; the rim holds
      // the skier, and the shoulder at its end, never more than two hundred and forty metres on, carries the skier back up level with the
      // run without a climb. The last hollow runs on past the end of the ridge, growing shallower, until it meets the run below
      // (rh: the ridge, and for three hundred metres below it a fading memory of it; q: where in its hollow, 0 at the shoulder)
      const ph = (s / 240) % 1, q = ph < 0.8 ? 0.5 + 0.5 * Math.cos(PI * ph / 0.8) : 0.5 - 0.5 * Math.cos(PI * (ph - 0.8) / 0.2);
      const rh = Math.max(c.ridge, sat((c.rtail - 0.74) / 0.26)) * q, ef = Math.max(0, e - 170), tf = ef / 55, riseF = 55 * (tf * tf / (1 + tf));
      h += near * c.shoulder * (1 - rf) - rh * (20 * (1 - Math.exp(-e * e / 1300)) - 9 * smooth(100, 170, e)) - rf * (0.62 * Math.exp(-ef / 260) * riseF + 11 * (1 - Math.exp(-ef * ef / 400))) + 0.36 * c.wall * (rise - near);
    }
    // big mountain relief far from the run (side walls, peaks)
    if (eMtn > 30) {
      const m = smooth(30, 900, eMtn);
      let hm = relief(x, z, eMtn, cell);
      const w = smooth(70, 420, eMtn);
      // [car] 远山保护覆盖全赛道（含 s <= 480 起跑段远山 eMtn > 120），消除起跑段 L4/L5 75.7° 盲区；
      // wFar 仅作用于 s > 350 或远山外侧（eMtn > 320 m），根除远山 L4/L5 70°–76.6° strata 孤立断崖与 20 m LOD 隆起跳变，且保持 s <= 350 起跑视域零改动
      const wMtn = C.route ? Math.max(wEnv, smooth(120, 320, eMtn)) : 0;
      const wFar = C.route ? Math.max(wEnv, smooth(320, 440, eMtn)) : 0;
      // gullies and the ribs between them, cut straight down the fall line of the large shapes
      if (w > 0.01) {
        const sg = u > 0 ? 1 : -1;
        // [car] 用宽窗口对称差分（D=120m）计算远山沟谷流向，消除 relief 脊线翻转造成的垂直墙；
        // 各级沟谷采用连续 LOD 衰减（smooth(hi, lo, cell)）替代二值 if(cell<=X)，根除 L5→L6/L6→L7 高度阶跃弹跳
        let gx, gz;
        if (wMtn > 0.01) {
          const D = 120;
          const eP = Math.max(0, eMtn + sg * D), eN = Math.max(0, eMtn - sg * D);
          const gxSm = (relief(x + D, z, eP, cell) - relief(x - D, z, eN, cell)) / (2 * D) + sg * lerp(c.shoulder * (1 - rf), 0.36 * c.wall, smooth(60, 300, eMtn));
          const gzSm = (relief(x, z + D, eMtn, cell) - relief(x, z - D, eMtn, cell)) / (2 * D) + 0.36;
          if (wMtn >= 0.999) { gx = gxSm; gz = gzSm; }
          else {
            const D0 = 24;
            const gx0 = (relief(x + D0, z, eMtn + sg * D0, cell) - hm) / D0 + sg * lerp(c.shoulder * (1 - rf), 0.36 * c.wall, smooth(60, 300, eMtn));
            const gz0 = (relief(x, z + D0, eMtn, cell) - hm) / D0 + 0.36;
            gx = lerp(gx0, gxSm, wMtn); gz = lerp(gz0, gzSm, wMtn);
          }
        } else {
          const D = 24;
          gx = (relief(x + D, z, eMtn + sg * D, cell) - hm) / D + sg * lerp(c.shoulder * (1 - rf), 0.36 * c.wall, smooth(60, 300, eMtn));
          gz = (relief(x, z + D, eMtn, cell) - hm) / D + 0.36;
        }
        const sl = Math.hypot(gx, gz), kG = lerp(1.7, 1.50, wMtn), K = kG * Math.min(1, 1.4 / (sl + 1e-6)), dx = gz * K, dz = -gx * K;
        const eps = 0.058 * wMtn, warpK = lerp(1.4, 1.10, wMtn), ampK = lerp(1.0, 0.88, wMtn);
        const wG2 = C.route ? smooth(52, 8, cell) : (cell <= 40 ? 1 : 0);
        const wG3 = C.route ? lerp(smooth(24, 6, cell), smooth(32, 6, cell), wFar) : (cell <= 16 ? 1 : 0);
        const wG4 = C.route ? smooth(7, 2, cell) : (cell <= 4 ? 1 : 0);
        // four sizes, each bent by the ones before it: buttresses and the great couloirs between them, then gullies, then runnels
        gullies(x / 700 + 3.9, z / 700 + 8.2, dx, dz, 1213);
        let g = 52 * ampK * m * (1.27 - 2 * Math.sqrt(eps + Math.max(0, 0.5 - 0.5 * _er[0]))), ex = _er[1] * 0.5, ez = _er[2] * 0.5;      // sharp ribs, round gully floors
        if (wG2 > 0.005) { gullies(x / 260, z / 260, dx + ez * warpK, dz - ex * warpK, 911); g += 22 * ampK * wG2 * (1.27 - 2 * Math.sqrt(eps + Math.max(0, 0.5 - 0.5 * _er[0]))); ex += _er[1] * wG2; ez += _er[2] * wG2; }
        if (wG3 > 0.005) { const dx3 = dx + ez * warpK, dz3 = dz - ex * warpK, k3 = Math.hypot(dx3, dz3), s3 = wFar > 0.01 && k3 > 1.85 ? lerp(1, 1.85 / k3, wFar) : 1; gullies(x / 124 + 17.3, z / 124 - 5.1, dx3 * s3, dz3 * s3, 577); g += 10 * ampK * wG3 * (1.27 - 2 * Math.sqrt(eps + Math.max(0, 0.5 - 0.5 * _er[0]))); ex += _er[1] * lerp(1.05, 0.85, wFar) * wG3; ez += _er[2] * lerp(1.05, 0.85, wFar) * wG3; }
        if (wG4 > 0.005) { const dx4 = dx + ez * warpK, dz4 = dz - ex * warpK, k4 = Math.hypot(dx4, dz4), s4 = wFar > 0.01 && k4 > 1.85 ? lerp(1, 1.85 / k4, wFar) : 1; gullies(x / 59 - 8.7, z / 59 + 31.9, dx4 * s4, dz4 * s4, 353); g += 4.2 * ampK * wG4 * (1.27 - 2 * Math.sqrt(eps + Math.max(0, 0.5 - 0.5 * _er[0]))); }
        hm += w * smooth(0.2, 0.7, sl) * (0.35 + 0.65 * m) * g;
      }
      const wVn1 = C.route ? lerp(smooth(16, 4, cell), smooth(36, 6, cell), wFar) : (cell < 12 ? 1 : 0);
      const wVn2 = C.route ? smooth(6, 1.5, cell) : (cell < 4 ? 1 : 0);
      if (wVn1 > 0.005 && m > 0.05) hm += m * 14 * wVn1 * vnoise2(x / 90, z / 90, 75) + (wVn2 > 0.005 ? m * 4 * wVn2 * vnoise2(x / 23, z / 23, 76) : 0);
      const wSt = C.route ? lerp(smooth(26, 8, cell), smooth(36, 8, cell), wFar) : (cell <= 20 ? 1 : 0);
      if (w > 0.01 && wSt > 0.005) {
        // rock bands: benches where the snow lies, steep risers between them where it cannot. They are cut along the beds of the rock
        // (C.strata), the same number the terrain shader reads for its ledges and layers, so mesh and shading agree
        const t = C.strata(x, h + hm, z), ft = Math.floor(t), fr = t - ft;
        // every bed makes its own cliff: tall and sheer along one stretch, hardly a step along the next
        const k = w * (0.10 + 0.74 * smooth(-0.3, 0.3, vnoise2((x + z) / 260 + ft * 3.31, (x - z) / 700 + ft * 1.73, 79)));
        const sLo = lerp(lerp(0.22, 0.19, wMtn), 0.04, wFar), sHi = lerp(lerp(0.78, 0.81, wMtn), 0.96, wFar), sAmp = lerp(lerp(64, 44, wMtn), 14, wFar);
        hm += (smooth(sLo, sHi, fr) - fr) * sAmp * k * wSt;
      }
      h += hm;
    }
    if (c.gul > 0.01) { const ug = u - c.goff; h -= c.gul * (c.gU > 0.001 ? lerp(Math.exp(-(ug * ug) / (c.gw * c.gw)), uWall(ug, c), c.gU) : Math.exp(-(ug * ug) / (c.gw * c.gw))); }
    if (lg > 0.001) h -= 2.4 * lg;
    if (lh > 0.001) h += 1.1 * lh;      // (an island between two ways down stands a little proud of both)
    // along a ridge the wind builds a lip of packed snow on either edge of the crest: it catches the low sun, and it turns a ski back
    // (the richer mountain: a low, broad drift instead, a lip a skier can run up and over without being thrown: 0.8 m over some twenty)
    if (c.ridge > 0.01) { const q = LV ? ((au - hw) * cosT - 4) / 10 : ((au - hw) * cosT - 1.5) / 4.2; if (q > -3 && q < 3) h += c.ridge * (LV ? 0.8 : 1.5) * Math.exp(-q * q) * (0.75 + 0.25 * vnoise1(s / 37, 41)); }
    if (c.roll !== 0) h += c.roll * smooth(hw * 1.5, hw * 0.7, au);
    if (c.mog > 0.01 && cell <= 1) {
      // [car] BUG-20 改路不改车：车模式下将 5.6 m 滑雪棋盘蘑菇重塑为 26 m 长波平滑拉力雪浪（压低振幅 0.58->0.14 m），消除 5 Hz 弹簧弹跳
      const M = C.route
        ? { L: 26.0, W: 16.0, H: 0.14, B0: 0.75, B1: 0.45, Q: 0.50, R: 0.25, J: 0.15, I: 1 }
        : (MOGF[Variants.val.mogf] || MOGF.a);
      const row = s / M.L, r0 = Math.floor(row), ph = (r0 & 1) * 0.5 + M.J * vnoise1(r0 * 1.7, 9);
      const col = u / M.W + ph, b0 = 0.5 + 0.5 * Math.cos(col * TAU), q = row - r0;
      const along = q < M.Q ? smooth(0, M.Q, q) : 1 - smooth(M.Q, 1, q), bx = b0 + M.R * (b0 - b0 * b0);
      const big = M.B0 + M.B1 * (hash2U(Math.floor(col + 0.5) + 4096, r0 + 4096) & 0xffff) / 65536;
      h += C.mogK * c.mog * M.H * big * bx * along * mogField(u, s, hw) - c.mog * (C.route ? 0.05 : 0.2);
    }
    // natural undulation（车模式下对主车道 ±11.5 m 内平整压雪，削减 3.1 m / 11.3 m 滑雪搓板微噪，保留大波起伏与道外自然雪面）
    const roadGroom = C.route ? smooth(11.5, 16.5, au * cosT) : 1;
    h += 1.7 * vnoise2(x / 61, z / 61, 3);
    if (cell <= 12) h += 0.75 * (0.35 + 0.65 * roadGroom) * vnoise2(x / 27, z / 27, 4);
    if (cell <= 5) h += 0.32 * (0.12 + 0.88 * roadGroom) * vnoise2(x / 11.3, z / 11.3, 5);
    if (cell <= 1.2) h += 0.09 * (0.10 + 0.90 * roadGroom) * vnoise2(x / 3.1, z / 6.3, 6) * (0.4 + c.powder);
    // kickers and other placed features
    const fb = _noFeat ? null : FEATS.get(Math.floor(s / 32));
    if (fb) for (let i = 0; i < fb.length; i++) {
      const f = fb[i];
      if (f.kind === 'rock') {
        const q = Math.hypot((s - f.cs) * (s < f.cs ? 0.45 : 1), u - f.u) / f.rad;
        if (q < 1) { const hr = f.h * (0.45 * Math.sqrt(1 - q * q) + 0.55 * smooth(1, 0.5, q)); h += C.rockCap > 0 ? C.rockCap * (1 - Math.exp(-hr / C.rockCap)) : hr; }      // (round on top, steep but not sheer at the sides: a sheer one cannot be drawn without teeth)
        continue;
      }
      if (f.kind === 'drop') {
        // run-in rising onto the step, the face (it takes 0.65 of the height in a metre), then a landing that falls away 0.35 more over twelve
        // (the lip is not a ruled line: it wanders a metre or two either way across the step, and so do the step's two ends)
        const du = u - f.u, w2 = f.wid * 0.5 + 1.5 * vnoise1(f.lip * 0.31 + (du > 0 ? 3.1 : 7.7), 83);
        const lat = smooth(w2 + 4, w2 - 1, Math.abs(du)); if (lat <= 0) continue;
        const d = s - f.lip - dropLip(f, du), df = C.route ? 5.8 : 1.4, k = d < 0 ? smooth(f.s - f.lip, -4, d) : d < df ? 1 - 0.65 * smooth(0, df, d) : 0.35 * (1 - smooth(df, 15, d));
        h += f.h * k * lat; continue;
      }
      let dsf = s - f.s, duf = u - f.u;
      if (f.yaw) { const cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), a = dsf * cy + duf * sy; duf = duf * cy - dsf * sy; dsf = a; }      // (a side hit: turned on the snow, its own along and across)
      const tMin = f.pj ? -0.45 : -0.2;
      const tMax = f.pj ? 1 + (f.pj.q2 + 2) / f.len : Math.max(2.6, 1 + (20 * (f.land || 1) + 2) / f.len);
      const t = dsf / f.len; if (t < tMin || t > tMax) continue;
      // (a marked jump is a built wedge, half as wide as the hump it replaces: its sides are shovelled and packed to a batter of about 45-55
      // degrees, rounded over at the shoulder and run out into the snow at the toe, as a park crew shapes them. The sides are what the eye
      // finds from above; for parabolic car landings f.pj, flare side batter to 7.2 m so side slopes stay < 45 deg without touching centerline lane)
      const pjPad = f.pj ? (t > 1 ? lerp(4.0, 7.6, smooth(0, 12, (t - 1) * f.len)) : 4.0) : 3.3;
      const lat = f.mark ? smooth(f.wid * 0.5 + pjPad, f.wid * 0.5 - 0.3, Math.abs(duf)) : smooth(f.wid, f.wid * 0.45, Math.abs(duf)); if (lat <= 0) continue;
      if (f.pj) {
        const pj = f.pj;
        if (f._yS === undefined) {
          // 懒采样跳台起点（f.s）与着陆末端（f.s+f.len+q1）的自然基准雪面：两端精确接缝（零台阶），并屏蔽底坡起伏干扰
          const sStart = f.s, sEnd = f.s + f.len + pj.q1;
          const xStart = at(sStart, _py).cx + f.u, xEnd = at(sEnd, _py).cx + f.u;
          _noFeat = true;
          const yStart = RAW.height(xStart, -sStart, 0.5);
          const yEnd = RAW.height(xEnd, -sEnd, 0.5);
          _noFeat = false;
          f._yS = yStart;
          f._m0 = (yStart - yEnd) / Math.max(1, f.len + pj.q1);
        }
        const q = dsf - f.len;
        const yLine = f._yS - f._m0 * dsf;
        let dh = 0;
        if (t < 1) {
          if (t > 0) dh = f.h * Math.pow(t, pj.p); // 严格凹面起跳坡（dh'' > 0），车轮紧贴雪面直至唇口起飞
        } else {
          const sLip = pj.p * f.h / f.len;
          if (q < pj.gEnd) {
            const mid = pj.gEnd * 0.42;
            const hk = f.h + sLip * pj.gEnd - pj.k * pj.gEnd * pj.gEnd - pj.dH;
            dh = q < mid ? f.h + (pj.gDip - f.h) * smooth(0, mid, q) : pj.gDip + (hk - pj.gDip) * smooth(mid, pj.gEnd, q);
          } else if (q < pj.q1) {
            // 与抛物线族贴合的顺坡着陆面：impactV = cosθ * sqrt(2*dH*(g - 2*k*v²))
            dh = f.h + sLip * q - pj.k * q * q - pj.dH;
          } else if (q < pj.q2) {
            const L = pj.q2 - pj.q1, uq = (q - pj.q1) / L;
            const y1 = f.h + sLip * pj.q1 - pj.k * pj.q1 * pj.q1 - pj.dH;
            const s1 = sLip - 2 * pj.k * pj.q1;
            const u2 = uq * uq, u3 = u2 * uq;
            dh = y1 * (2 * u3 - 3 * u2 + 1) + (s1 * L) * (u3 - 2 * u2 + uq);
          }
        }
        const blend = t < 0.15 ? smooth(-0.20, 0.15, t) : q > pj.q1 ? (1 - smooth(pj.q1, pj.q2, q)) : 1;
        h += ((yLine + dh) - h) * (lat * blend);
        continue;
      }
      let k;
      // run-in ramp. A marked jump is a built takeoff: it steepens all the way to its lip, so that with the sun ahead its face is in shade and
      // its edge is drawn against the lit snow beyond (the others are rounded humps that only unweight the skis)
      if (t < 1) k = t <= 0 ? 0 : f.mark ? Math.pow(t, 1.9) : t * t * (3 - 2 * t) * (0.55 + 0.45 * t);
      else { const q = (t - 1) * f.len, qb = C.route ? 3.4 : (f.mark ? 3.4 : (f.sz === 'bump' ? 3.2 : 1.4)); k = q < qb ? 1 - smooth(0, qb, q) * 1.25 : -0.25 * (1 - smooth(qb, 20 * (f.land || 1), q)); }   // lip, then a dug-out landing (a marked one's back is packed to a slope too, not a wall)
      h += f.h * k * lat;
    }
    // [car] 自然赛道边缘雪埂（软雪路肩：limNorm + 0.5..4.8 m 轻微隆起，配合树线形成清晰自然边界；山脊段略柔和 0.42 m，s <= 75 不加）
    if (C.route && s > 75 && c.kick < 0.2) {
      const limN = Math.min(Math.max(7.5, hw * cosT * 0.75), 13.5);
      const dEdge = au * cosT - limN;
      if (dEdge > 0.3 && dEdge < 7.0) {
        const bW = smooth(75, 130, s) * (1 - 0.24 * smooth(0.15, 0.85, c.ridge));
        const berm = smooth(0.3, 2.2, dEdge) * (1 - smooth(3.8, 7.0, dEdge));
        h += 0.55 * berm * bW;
      }
    }
    return h;
  };
  C.MOGF = MOGF; C.mogShape = () => MOGF[Variants.val.mogf] || MOGF.a;
  // where the bumps of a mogul field stand (0..1): across the run short of its edges, except along one smooth line that winds down
  // through them. That line is the fast way; the bumps either side of it are slow going and throw the skier about
  // (the smooth line's centre across the run, for whoever lays the way through the bumps beside it: 92_rings.js)
  C.mogChan = (s, hw) => 0.5 * hw * vnoise1(s / 105 + 7.3, C.seed + 31);
  function mogField(u, s, hw) { return smooth(hw * 1.1, hw * 0.8, Math.abs(u)) * smooth(2.4, 6.5, Math.abs(u - 0.5 * hw * vnoise1(s / 105 + 7.3, C.seed + 31))); }
  // the snow under a lens: the highest of the fine surface there and 0.6 m either way. What a lens has to keep clear of is not only the
  // point under it: the corners of the picture's near plane reach a few tenths of a metre out from it, and on a gully wall or a mogul the
  // snow beside it stands higher than the snow under it (every camera keeps above this: 07_game.js, 07b_views.js, 19d_photo.js, 20_director.js)
  C.snowTop = function (x, z) { return Math.max(C.height(x, z, 0.5), C.height(x + 0.6, z, 0.5), C.height(x - 0.6, z, 0.5), C.height(x, z + 0.6, 0.5), C.height(x, z - 0.6, 0.5)); };
  // ...and the last word for every lens: how far it has to rise for the near plane of its picture (the rectangle `near` metres in front of
  // it, `fovY` high, `aspect` wide) to stand at least `m` clear of the fine snow at its four corners and its middle, looking the way `f`
  // (a unit vector) does. 0 when it is clear. Rising straight up moves none of those points across the map, so one lift settles it
  const _nl = [0, 0, 0];
  C.nearLift = function (p, f, fovY, aspect, near, m = 0.05, roll = 0) {
    const th = Math.tan(fovY / 2), hh = near * th, hw = hh * aspect, rl = Math.hypot(f[0], f[2]) || 1e-6, rx = -f[2] / rl, rz = f[0] / rl;
    const ux = -rz * f[1], uy = rz * f[0] - rx * f[2], uz = rx * f[1];      // (up = right x forward, with right level)
    const cr = Math.cos(roll), sr = Math.sin(roll); let lift = C.height(p[0], p[2], 0.5) + m - p[1];
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) {
      const ka = hw * a * cr - hh * b * sr, kb = hw * a * sr + hh * b * cr;      // (the corner, turned with the horizon's tilt)
      _nl[0] = p[0] + f[0] * near + rx * ka + ux * kb; _nl[1] = p[1] + f[1] * near + uy * kb; _nl[2] = p[2] + f[2] * near + rz * ka + uz * kb;
      lift = Math.max(lift, C.height(_nl[0], _nl[2], 0.5) + m - _nl[1]);
    }
    return lift > 0 ? lift : 0;
  };
  C.bumps = function (x, z) { const c = at(-z, _py); return c.mog > 0.01 ? c.mog * mogField(x - c.cx, -z, c.hw) : 0; };
  // the lie of the rock: which bed of the mountain a point belongs to. Beds average 64 m but are not stacked plates: one is three or four
  // times the next, and how thick a bed is changes along the wall (the phase ph slides), so beds swell, pinch and nearly end. The warp
  // stays monotonic (its slope runs 0.39..1.61), so beds never cross. The dip is folded twice as hard as the plain y/64 cake had it.
  // Every term repeats over 1024 m in x, y and z (u + 16 per 1024 m of height; the warp's frequencies are whole turns per 16 beds), because
  // the shader only knows positions modulo that (strataAt in 04_terrain.js is the same function, term for term).
  C.strata = function (x, y, z) {
    const k = TAU / 1024;
    const u = y / 64 + 0.84 * Math.sin(k * (x + z) + 1.1 * Math.sin(k * (x - z) + 0.7)) + 0.32 * Math.sin(2 * k * x + 1.7 * Math.sin(k * z)) + 0.20 * Math.sin(3 * k * z + 1.3 * Math.sin(k * x) + 1.1) + 0.09 * Math.sin(4 * k * (x - z) + 2.0 * Math.sin(k * (x + z)));
    const ph = 2.1 * Math.sin(k * (x - z) + 0.4) + 1.3 * Math.sin(2 * k * z + 1.1 * Math.sin(k * x));
    return u + 0.22 * Math.sin(1.9634954 * u + 1.7 + ph) + 0.035 * Math.sin(5.1050881 * u + 0.6 - 0.8 * ph);
  };
  // how far up into the mountain's own country a point lies (0 on the run and its shoulders, 1 high on the walls)
  C.mountain = function (x, z) { const s = -z, c = at(s), u = x - c.cx, eNear = (LV ? edgeE(s, u, Math.abs(u) - c.hw, c.hw) : Math.abs(u) - c.hw) * (c.cosT || 1), wEnv = C.route && s > 350 ? smooth(350, 480, s) : 0, eEnv = x < c.envL ? (c.envL - x) : (x > c.envR ? (x - c.envR) : 0); return smooth(30, 900, wEnv > 0 ? lerp(Math.max(0, eNear), eEnv, wEnv) : eNear); };
  const _g = [0, 0, 0];
  C.normal = function (x, z, d = 0.3) {
    const hx = C.height(x + d, z, 0.5) - C.height(x - d, z, 0.5), hz = C.height(x, z + d, 0.5) - C.height(x, z - d, 0.5);
    const nx = -hx / (2 * d), nz = -hz / (2 * d), l = Math.hypot(nx, 1, nz); _g[0] = nx / l; _g[1] = 1 / l; _g[2] = nz / l; return _g;
  };

  // ---- trees: one candidate per jittered grid cell, fully deterministic
  const _t = { x: 0, z: 0, h: 0, r: 0, variant: 0, rot: 0, ok: false }; let _ridge = 0, _enc = 0, _borderEdge = 0;
  C.treeDensity = function (x, z) {
    const s = -z; if (s < -400) return 0; const c = at(s), u = x - c.cx, au = Math.abs(u), cosT = c.cosT || 1, e = (LV ? edgeE(s, u, au - c.hw, c.hw) : au - c.hw) * cosT;
    // [car] 自然树线边界：赛道走廊法向半宽 limNorm = clamp(hw*cosT*0.75, 7.5..13.5) 内绝对清树（留 1.4 m 软雪缓冲肩），
    // 外侧 limNorm + 1.4 .. +14 m 用原版雪松自然围合成林墙（跳台段稍宽，山脊保留风塑矮松，起跑前 80 m 保留云海视野）
    let auN = au;
    if (cosT < 0.9999) {
      const dxds = (at(s + 1, _py).cx - at(s - 1, _py).cx) * 0.5;
      const sinT = clamp(dxds * cosT, -0.97, 0.97);
      const dsP = clamp(u * sinT * cosT, -28, 28);
      const sP = s + dsP;
      const dProj = Math.hypot(x - at(sP, _py).cx, s - sP);
      auN = Math.min(au * cosT, dProj);
    }
    const limN = Math.min(Math.max(7.5, c.hw * cosT * 0.75), 13.5);
    const clearN = limN + (c.kick > 0.2 ? 3.2 : 1.4);
    if (auN < clearN) return 0;
    const dEdge = auN - clearN;
    let d = 0;
    if (e > 3) {
      const patch = 0.55 + 0.45 * vnoise2(x / 70, z / 70, 21);
      d = c.forest * smooth(3, 26, e) * smooth(-0.25, 0.25, patch - 0.42);
      // (the richer mountain) the apron is open forest: thinner, with lanes running down the fall line between the trees, so there is always a
      // way through (a lane is where a stretched noise crosses zero: a few metres wide, tens of metres long, joining and parting)
      if (LV && e < APRON + 40) {
        const ln = Math.abs(vnoise2(x / 13, z / 70, 28)) + 0.5 * Math.abs(vnoise2(x / 29, z / 140, 29));
        d *= (0.55 + 0.45 * smooth(APRON * 0.7, APRON + 40, e)) * smooth(0.08, 0.22, ln);
      }
      // (an island between the run and a lane is forest, thick enough that the two read as two ways)
      if (LV && _lb > 0) d = Math.max(d, c.forest * 0.9 * _lb * smooth(2, 5, e) * smooth(-0.35, 0.1, patch - 0.42));
      d *= 1 - smooth(260, 620, e + 120 * vnoise2(x / 300, z / 300, 22));       // tree line: bare snow and rock higher up the walls
      d *= 1 - c.ridge * smooth(0, 30, e);
    }
    // (经典编排) a lane through the forest: the trees stand close at its edges, a wall of trunks either side, deep and unbroken (enc)
    if (c.enc > 0.01 && e > 0.8) { const pt = 0.55 + 0.45 * vnoise2(x / 70, z / 70, 21); d = Math.max(d, c.enc * smooth(0.8, 4.5, e) * (0.8 + 0.2 * pt) * (1 - smooth(70, 140, e))); }
    // (and the U gully: a row of trees along each rim, back from the top of the wall, that frames the sky from the floor; out on the run's
    // own snow the clearing below takes them off again, so the row stands where the run ends)
    if (c.gU > 0.01) { const a = Math.abs(u - c.goff), r = (UF + UW) * c.gw; d = Math.max(d, 0.6 * c.gU * smooth(r + 2, r + 5, a) * (1 - smooth(r + 12, r + 20, a)) * smooth(-0.3, 0.2, vnoise2(x / 17, z / 29, 30))); }
    if (c.glade > 0.01) {
      const lane = vnoise2(x / 19, z / 46, 23), cl = vnoise2(x / 55, z / 55, 24);
      const g = c.glade * smooth(0.02, 0.36, lane) * smooth(-0.5, 0.1, cl) * smooth(c.hw + 6, c.hw - 8, au);
      d = Math.max(d, g * 0.46);
    }
    // lone groups standing out on the run itself; a clear lane always winds between them, and the first turns are free of them
    if (au < c.hw && s > 150) {
      const lane = 0.42 * c.hw * vnoise1(s / 150 + 2.3, C.seed + 9), isl = vnoise2(x / 30 + 7.1, z / 46, 26);
      const g = c.forest * smooth(0.50, 0.66, isl) * smooth(6, 11, Math.abs(u - lane)) * smooth(150, 230, s) * (1 - c.ridge);
      d = Math.max(d, g * 0.7 * C.isl * (1 - c.enc));
    }
    // the ridge: wind-stunted spruce, plastered white, in loose groups along both edges of the crest (they are what goes by at speed up there)
    _ridge = c.ridge; _enc = c.enc; _borderEdge = 0;
    if (c.ridge > 0.01) {
      const g = c.ridge * smooth(c.hw - 4.5, c.hw - 1.5, au) * smooth(c.hw + 8, c.hw + 3, au) * smooth(-0.2, 0.4, vnoise2(x / 21, z / 34, 27));
      d = Math.max(d, g * 0.55);
    }
    if (LV && d > 0 && e < 14) d *= clearAt(s, u);
    if (d > 0 && (C.rclear || c.gU > 0.01) && au < c.hw + 6) d *= keepClear(s, u, c);
    // [car] 在 keepClear 之后叠加自然树线边界（避免宽雪道的 keepClear 与 drop 的 clearAt 把边线雪松剃光），
    // 山脊段（Seg 6 ridge）也保持清晰连续的路缘树带（borderStr=0.80）与正常高度，起跑前 85 m 渐变开放
    if (dEdge >= 0 && dEdge < 18 && s > 40) {
      const borderStr = c.ridge > 0.3 ? 0.80 : (c.kick > 0.2 ? 0.68 : 0.86);
      const patchB = 0.82 + 0.18 * vnoise2(x / 18, z / 18, 29);
      const borderD = smooth(0, 1.8, dEdge) * (1 - smooth(11.0, 18.0, dEdge)) * borderStr * patchB * smooth(40, 85, s);
      const clearKeep = LV ? (0.78 + 0.22 * clearAt(s, u)) : 1;
      const bOut = borderD * clearKeep;
      if (bOut > 0.02) _borderEdge = smooth(0, 1.8, dEdge) * (1 - smooth(12.0, 18.0, dEdge));
      d = Math.max(d, bOut);
    }
    if (s < 60) d *= smooth(8, 60, s + au);       // keep the start gate clear
    return d;
  };
  // (Variants 'rclear' b) the lines the run is built round stay clear of trees: the floor and walls of a gully, the mogul field's smooth channel
  // (the same line mogField leaves free of bumps), and a jump's way in, its lip and its landing (from 60 m above a marked one to 35 m past
  // its end). The U gully is always kept clear, whatever rclear says
  function keepClear(s, u, c) {
    let k = 1; const au = Math.abs(u);
    if (c.gul > 0.3) { const a = Math.abs(u - c.goff), r = c.gU > 0.5 ? (UF + UW) * c.gw + 1 : c.gw * 1.3; k *= 1 - smooth(0.3, 1.5, c.gul) * (1 - smooth(r, r + 3, a)); }
    if (!C.rclear) return k;
    // the run itself is bare snow from edge to edge: no lone groups out on it, nothing on a gully's banks between its two rim rows. Only the
    // 树林 glade keeps its trees, because skiing between them is what that stretch is for
    k *= lerp(smooth(c.hw - 1, c.hw + 1.5, au), 1, smooth(0.3, 0.7, c.glade));
    if (c.mog > 0.05) k *= lerp(1, smooth(4.5, 8, Math.abs(u - 0.5 * c.hw * vnoise1(s / 105 + 7.3, C.seed + 31))), smooth(0.05, 0.3, c.mog));
    const b0 = Math.floor(s / 32);
    for (let b = b0 - 1; b <= b0 + 2; b++) { const fb = FEATS.get(b); if (!fb) continue;
      for (let i = 0; i < fb.length; i++) { const f = fb[i]; if (f.kind !== 'kicker') continue;
        if (s > f.s - (f.mark ? 60 : 25) && s < f.s + f.len + (f.mark ? 35 : 15)) k *= smooth(f.wid * 0.5 + (f.mark ? 3 : 2.5), f.wid * 0.5 + (f.mark ? 7 : 5), Math.abs(u - f.u)); } }
    return k;
  }
  C.treeInCell = function (ci, cj, out) {
    out = out || _t; out.ok = false;
    const h0 = hash2U(ci, cj);
    const x = (ci + 0.15 + 0.7 * (h0 & 0xffff) / 65536) * TREE_CELL, z = (cj + 0.15 + 0.7 * (h0 >>> 16) / 65536) * TREE_CELL;
    const d = C.treeDensity(x, z); if (d <= 0.01) return out;
    const h1 = hashU(h0 + 0x51ed27);
    if ((h1 & 0xffff) / 65536 > d * 0.9) return out;
    const r2 = ((h1 >>> 16) & 0xff) / 255, r3 = (h1 >>> 24) / 255;
    // (old, tall forest along a lane: enc; ridge road-border spruce keep ~78% height for unmistakable edge framing while off-crest trees stay wind-stunted)
    out.ok = true; out.x = x; out.z = z; out.h = (6.5 + 9.5 * r2 * r2 + 2.5 * r3) * (1 - 0.6 * _ridge * (1 - 0.68 * _borderEdge)) * (1 + 0.4 * _enc); out.r = out.h * 0.17; out.variant = (h0 >>> 5) % 5; out.rot = r3 * TAU; out.seed = h1;
    return out;
  };
  // closest-trunk query for collisions / AO (checks the 3x3 neighbourhood)
  function nearbyTree(ci, cj) {
    const index = (cj & 63) * 64 + (ci & 63);
    let cell = nearbyCells[index];
    if (!cell || cell.ci !== ci || cell.cj !== cj) {
      if (!cell) nearbyCells[index] = cell = {};
      C.treeInCell(ci, cj, cell);
      cell.ci = ci; cell.cj = cj;
    }
    return cell;
  }
  C.nearTree = function (x, z, out) {
    const ci = Math.floor(x / TREE_CELL), cj = Math.floor(z / TREE_CELL); let best = 1e9; out.ok = false;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const t = nearbyTree(ci + a, cj + b); if (!t.ok) continue;
      const d = Math.hypot(t.x - x, t.z - z); if (d < best) { best = d; out.ok = true; out.x = t.x; out.z = t.z; out.h = t.h; out.r = t.r; out.d = d; out.soft = false; }
    }
    // (the saplings that mark a jump: they bend and shed their snow, they do not stop anyone. soft = brushed, never hit)
    // (once flags stand at those places instead of saplings, there is nothing there to brush: Gates bends its own flags)
    if (!(typeof Gates !== 'undefined' && Gates.enabled)) C.markers(-z - 8, -z + 8, (mx, mz, mh) => { const d = Math.hypot(mx - x, mz - z); if (d < best) { best = d; out.ok = true; out.x = mx; out.z = mz; out.h = mh; out.r = mh * 0.17; out.d = d; out.soft = true; } });
    return out;
  };
  // the spruce saplings that mark a jump, the way a line is marked on a mountain: a pair where the run-in begins and a pair beside the lip,
  // just clear of the wedge, so that from above it is a lane to ski into: fn(x, z, height, turn)
  C.markers = function (s0, s1, fn) {
    if (s1 >= planned) planTo(s1 + 3000);
    for (let b = Math.floor(s0 / 32); b <= Math.floor((s1 + 24) / 32); b++) {
      const fb = FEATS.get(b); if (!fb) continue;
      for (let i = 0; i < fb.length; i++) {
        const f = fb[i]; if (!f.mark) continue;
        const sl = f.s + f.len * 0.94; if (Math.floor(sl / 32) !== b) continue;      // (a jump lies in several buckets: counted in the one that holds its lip)
        if (f.mx === undefined) { f.mx = at(sl, _py).cx + f.u; f.mx0 = at(f.s + 1, _py).cx + f.u; f.mo = f.wid * 0.5 + 3.4; f.mh = 3.5 + 0.7 * ((f.s * 0.37) % 1); }
        fn(f.mx - f.mo, -sl, f.mh, f.s * 1.3, f); fn(f.mx + f.mo, -sl + 0.6, f.mh * 0.9, f.s * 2.9, f);
        fn(f.mx0 - f.mo, -f.s - 1, f.mh * 0.82, f.s * 4.1, f); fn(f.mx0 + f.mo, -f.s - 1.5, f.mh * 0.95, f.s * 5.3, f);
      }
    }
  };

  // ---- 一起滑: the mountain loops (owner, 2026-11-22 22:28 UTC: "这个应该是无缝衔接的…不需要出现雾，然后重新load一下" — reaching the
  // bottom must not cover the picture and load the top again). From B on, the land is the land from A on again, moved as one piece (dX across,
  // dY down, L along): the same snow, trees, jumps and rocks, so a skier who goes on past B is simply skiing the top again, with nothing to cut
  // to. Over the last T metres before B the shapes ease from one into the other; the things that stand on the land (trees, jumps, rocks,
  // stretches of run) change over at the middle of that, Bc. L is a whole number of 32 m feature buckets and of 4.5 m tree cells and dX of
  // tree cells, so every one of those lands exactly on one of its own. Laps go on for ever (lap n: s - nL). C.loop = null: no loop
  C.loop = null;
  const RAW = { at, height: C.height, bumps: C.bumps, mountain: C.mountain, offRun: C.offRun, treeDensity: C.treeDensity, rockAt: C.rockAt, rockHit: C.rockHit,
    treeInCell: C.treeInCell, markers: C.markers, segAt, paramsAt, ways: C.ways, waysK: C.waysK, mogChan: C.mogChan, yawAt: C.yawAt, tanAt: C.tanAt };
  const LK = ['baseY', 'cx', 'hw', 'dish', 'shoulder', 'gul', 'gw', 'goff', 'roll', 'mog', 'forest', 'glade', 'powder', 'ridge', 'wall', 'rtail', 'tilt', 'bank', 'enc', 'gU', 'cosT', 'envL', 'envR'];
  let WR = null; const _wb = {}, segC = new Map(), featC = new Map();
  // lap n at s (s - nL lies in [A, B) from B on), the blend w at s1 = s - nL (above 0 only in [B - T, B)), and k: the lap whose things stand at s
  function lapAt(s) { return s < WR.B ? 0 : Math.floor((s - WR.A) / WR.L); }
  function wOf(s1) { return s1 < WR.b0 ? 0 : smoother(WR.b0, WR.B, s1); }
  function kAt(s) { const n = lapAt(s); return n + (s - n * WR.L >= WR.Bc ? 1 : 0); }
  // a number field of the land at (x, s): lap n there, eased into lap n + 1 over the blend
  function blend2(x, s, f) { const n = lapAt(s), s1 = s - n * WR.L, w = wOf(s1), a = f(x - n * WR.dX, s1, n); return w > 0 ? a + (f(x - (n + 1) * WR.dX, s1 - WR.L, n + 1) - a) * w : a; }
  C.setLoop = function (A, B) {
    C.loop = WR = null; segC.clear(); featC.clear(); C.feats = FEATS;
    Object.assign(C, { at: RAW.at, height: RAW.height, bumps: RAW.bumps, mountain: RAW.mountain, offRun: RAW.offRun, treeDensity: RAW.treeDensity, rockAt: RAW.rockAt, rockHit: RAW.rockHit,
      treeInCell: RAW.treeInCell, markers: RAW.markers, segAt: RAW.segAt, paramsAt: RAW.paramsAt, ways: RAW.ways, waysK: RAW.waysK, mogChan: RAW.mogChan, yawAt: RAW.yawAt, tanAt: RAW.tanAt });
    if (!(B > A + 600)) return null;
    const T = 160, L = Math.max(288, Math.round((B - A) / 288) * 288); B = A + L;
    const Bc = B - T / 2, ca = RAW.at(Bc, {}), cb = RAW.at(Bc - L, {});
    const dX = Math.round((ca.cx - cb.cx) / TREE_CELL) * TREE_CELL, dY = ca.baseY - cb.baseY;
    C.loop = WR = { A, B, L, T, Bc, b0: B - T, dX, dY };
    C.at = function (s, out) {
      if (s < WR.b0) return RAW.at(s, out);
      const n = lapAt(s), s1 = s - n * L, w = wOf(s1), o = RAW.at(s1, out); o.cx += n * dX; o.envL += n * dX; o.envR += n * dX; o.baseY += n * dY;
      if (w > 0) { const b = RAW.at(s1 - L, _wb); b.cx += (n + 1) * dX; b.envL += (n + 1) * dX; b.envR += (n + 1) * dX; b.baseY += (n + 1) * dY; for (const k of LK) o[k] += (b[k] - o[k]) * w; }
      o.s = s; return o;
    };
    C.height = function (x, z, cell) { const s = -z; if (s < WR.b0) return RAW.height(x, z, cell); return blend2(x, s, (x1, s1, n) => RAW.height(x1, -s1, cell) + n * dY); };
    for (const k of ['bumps', 'mountain', 'offRun', 'treeDensity', 'rockAt']) { const f = RAW[k]; C[k] = function (x, z) { const s = -z; if (s < WR.b0) return f(x, z); return blend2(x, s, (x1, s1) => f(x1, -s1)); }; }
    C.rockHit = function (x, z, o) { const s = -z; if (s < WR.Bc) return RAW.rockHit(x, z, o); const k = kAt(s), r = RAW.rockHit(x - k * dX, z + k * L, o); if (r) { o.x += k * dX; o.z -= k * L; } return r; };
    C.treeInCell = function (ci, cj, out) {
      const s = -(cj + 0.5) * TREE_CELL; if (s < WR.Bc) return RAW.treeInCell(ci, cj, out);
      const k = kAt(s), o = RAW.treeInCell(ci - Math.round(k * dX / TREE_CELL), cj + Math.round(k * L / TREE_CELL), out); if (o.ok) { o.x += k * dX; o.z -= k * L; } return o;
    };
    C.markers = function (s0, s1, fn) {
      if (s1 < WR.Bc) return RAW.markers(s0, s1, fn);
      for (let k = s0 < WR.Bc ? 0 : kAt(s0), ke = kAt(s1); k <= ke; k++) {
        const a = k === 0 ? s0 : Math.max(s0, WR.Bc + (k - 1) * L), b = Math.min(s1, WR.Bc + k * L);
        if (b > a) RAW.markers(a - k * L, b - k * L, (x, z, h, r) => fn(x + k * dX, z - k * L, h, r));
      }
    };
    // (a stretch of run, a jump or a rock of a later lap: the same one, its distances moved on by whole laps)
    const segK = (g, k) => { if (!k) return g; const key = g.idx * 4096 + k; let c = segC.get(key); if (!c) segC.set(key, c = Object.assign({}, g, { s0: g.s0 + k * L, lap: k })); return c; };
    C.segAt = function (s) { if (s < WR.Bc) return RAW.segAt(s); const k = kAt(s); return segK(RAW.segAt(s - k * L), k); };
    C.paramsAt = function (s, out) { if (s < WR.Bc) return RAW.paramsAt(s, out); return RAW.paramsAt(s - kAt(s) * L, out); };
    for (const k of ['ways', 'waysK', 'yawAt', 'tanAt']) { const f = RAW[k]; C[k] = function (s) { return s < WR.Bc ? f(s) : f(s - kAt(s) * L); }; }
    C.mogChan = (s, hw) => RAW.mogChan(s < WR.Bc ? s : s - kAt(s) * L, hw);
    const featK = (f, k) => { let m = featC.get(f); if (!m) featC.set(f, m = []); if (!m[k]) { const c = m[k] = Object.assign({}, f, { s: f.s + k * L, lap: k }); if (f.lip !== undefined) c.lip = f.lip + k * L; if (f.cs !== undefined) c.cs = f.cs + k * L; delete c.mx; delete c.mx0; } return m[k]; };
    const NB = L / 32;
    C.feats = { get(b) { const s = b * 32; if (s + 32 <= WR.Bc) return FEATS.get(b); const k = kAt(Math.max(s, WR.Bc)), a = FEATS.get(b - k * NB); return a && k ? a.map(f => featK(f, k)) : a; } };
    return WR;
  };
  // a point of lap k moved back into lap 0, in place (for whoever compares places on the mountain across laps: other skiers, 99b_net.js)
  C.lapShift = function (p, k) { if (!WR || !k) return p; p[0] -= k * WR.dX; p[1] -= k * WR.dY; p[2] += k * WR.L; return p; };
  C.lapOf = s => WR ? lapAt(s) : 0;
  // the loop as asked for (C.wantLoop = { A, segs }: from A to the end of the first `segs` stretches of run), laid again on every new mountain.
  // Whoever changes it makes the land round the lens again (App.swap): what was made before it went on without the loop
  C.wantLoop = null;
  C.loopTo = function (want) {
    C.wantLoop = want || null; if (!want) return C.setLoop(0, 0);
    let s = 14, sg = RAW.segAt(s); const first = sg.idx;
    for (let k = 0; k < 40 && sg.idx < first + want.segs; k++) { s = sg.s0 + sg.len + 0.5; sg = RAW.segAt(s); }
    return C.setLoop(want.A, sg.s0);
  };
  { const set = C.setSeed; C.setSeed = C.reset = function (n) { if (WR) C.setLoop(0, 0); const r = set(n); if (C.wantLoop) C.loopTo(C.wantLoop); return r; }; }
  C.reset(C.seed);
  return C;
})(vnoise1, vnoise2, hash2U);
