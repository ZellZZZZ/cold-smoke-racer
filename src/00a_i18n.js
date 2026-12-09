// ---------------------------------------------------------------- the words on screen in Chinese or in English
// The interface is written in Chinese; English is a dictionary laid over it, looked up by the Chinese text itself. So every other module
// keeps naming things in Chinese (runs, views, animals, the Variants rows) and nothing outside this file and the interface has to change:
// the interface passes what it shows through I18N.t. A string missing here simply shows in Chinese.
// Which language: ?lang=zh|en in the address, else the player's own pick in the menu (kept in the browser), else the browser's language:
// any zh* is Chinese, everything else English.
const I18N = (() => {
  const EN = {
    /*native{*/
    '身体动作控制 开': 'Body controls on', '身体动作控制 关': 'Body controls off',
    '按手柄 A 发车': 'Press A to start', '左摇杆转向': 'Left stick to steer',
    'LB / RB 切换镜头 · X 拍照': 'LB / RB: change camera · X: photo mode',
    '转头取景 · 左摇杆移动': 'Look to frame · Move with left stick',
    'X 拍摄 · B 返回驾驶': 'X: take photo · B: resume driving',
    '正在保存': 'Saving…', '请允许添加照片': 'Allow adding photos in Settings',
    '左摇杆移动 · 右摇杆取景 · X 拍摄 · B 返回': 'Left stick: move · Right stick: look · X: take photo · B: return',
    'RT 油门 · LT 刹车 · A 手刹': 'RT throttle · LT brake · A handbrake',
    'Y 校准正前方 · 菜单键退出': 'Y to recenter · Menu to leave',
    '手柄：左摇杆转向 · RT 油门 · LT 刹车 · 菜单键退出': 'Stick: steer · RT: throttle · LT: brake · Menu: exit',
    '选择沉浸模式，或按手柄 Y 进入 · A 发车 · RT 油门': 'Choose Immersive or press Y · A: start · RT: throttle',
    /*}native*/
    // ---- title and loading
    '一台车，一座雪山，全速速降': 'One car, one mountain, flat out downhill',
    '沉浸模式': 'Immersive', '捏一下手指 发车': 'Pinch to start', '左右歪头转向': 'Tilt head to steer',
    '右手捏住 油门 · 左手捏住 刹车': 'Right pinch: throttle · Left pinch: brake', '按数码表冠退出': 'Press the Digital Crown to leave',
    '出发': 'Start', '自由试驾': 'Free Drive', '计时赛': 'Time Trial', '重开本局': 'Restart Race', '场景': 'Scene', '镜头': 'Camera', '联机竞速': 'Online Race', '驾驶说明': 'Controls', '回车': 'Enter', '静音': 'Mute', '全屏': 'Full screen', '退出全屏': 'Exit full screen',
    '雪山地形、光影与音效实时生成，戴上耳机体验更佳。': 'Mountain terrain, lighting, and sound are generated live. Best with headphones.',
    '← → 或 A D 转向 · ↑ 或 W 油门 · ↓ 或 S 刹车 · 空格 手刹': '← → or A D to steer · ↑ or W throttle · ↓ or S brake · Space handbrake',
    '左下 ◀ ▶ 转向 · 右下 油门 / 刹车 / 手刹': 'Bottom left ◀ ▶ steer · Bottom right Throttle / Brake / Handbrake',
    '醒来': 'waking', '磨雪': 'grinding snow', '远山与城市': 'far ranges and the city', '立起天空': 'raising the sky', '林子里有鹿': 'deer in the woods',
    '种树': 'planting trees', '点亮星云': 'lighting the nebula', '调音': 'tuning', '调光': 'setting the light', '铺雪': 'laying the snow', '第一缕光': 'first light', '启动用时': 'Start-up', '声音': 'sound',
    '这台设备的浏览器不支持 WebGL2，画面无法启动。': 'This browser does not support WebGL2, so the picture cannot start.',
    // ---- in a run
    '落差 M': 'DROP M', '落差': 'DROP', '距离 M': 'DISTANCE M', '距离 KM': 'DISTANCE KM', '极速 KM/H': 'TOP KM/H', '飞行 M': 'AIR M', '飞行 ': 'AIR ',
    '日出': 'Sunrise', '日落': 'Sunset', '油门': 'Throttle', '刹车': 'Brake', '手刹': 'Handbrake', '切换镜头': 'Switch camera', '菜单': 'Menu', '声音开关': 'Sound on or off', '暂停': 'Paused',
    '左下 ◀ ▶ 转向 · 右下油门刹车': 'Steer bottom left · Throttle & brake bottom right',
    '入弯提前减速，稳控方向过弯': 'Brake before corners, hold a clean line',
    '长按油门加速 · 刹车减速 · 手刹甩尾': 'Hold throttle to accelerate · Brake to slow · Handbrake to drift',
    '↓ S 刹车减速 · 空格 手刹甩尾': '↓ S brake · Space handbrake drift',
    '← → 或 A D 转向 · ↑ W 油门': '← → or A D to steer · ↑ W throttle',
    '画面断开了': 'THE PICTURE WAS LOST', '点一下重新上山': 'Tap to drive again',
    // ---- 计时赛, its replay and its route card (92_rings.js, 93_replay.js, 94_routecard.js)
    '轻松': 'Easy', '标准': 'Standard', '难': 'Hard', '速降线': 'Downhill Stage', '越野线': 'Backcountry Stage',
    '沿主路，从山顶到山脚': 'Down the main course, summit to valley', '钻树林、走侧道，从山顶到山脚': 'Through trees and side trails, summit to valley',
    '回放': 'Replay', '上一场回放': 'Last replay', '路线卡': 'Route card', '退出回放': 'Leave replay', '播放/暂停': 'Play / pause', '从头': 'From the start',
    '隐藏': 'Hide', '更多': 'More', '侧面': 'Side', '环绕': 'Orbit', '转播': 'Broadcast', '终点': 'Finish',
    '旗门': 'Gates', '光圈': 'Gates', '奖励': 'bonus', '罚时': 'penalty', ' 秒': ' s', '用时': 'Time', '光圈奖励': 'Gate bonus', '最快': 'Top',
    '最快 km/h': 'Top km/h', '里程 km': 'Distance km', '里程': 'Distance', '落差 m': 'Drop m', '腾空 s': 'Air s', '腾空': 'Air', '线宽 = 速度 km/h': 'Line width = speed km/h',
    '漏掉的圈': 'Missed gates', '最快的一站': 'Fastest sector', '一路的速度': 'Speed along the stage',
    '正在画这条线…': 'Drawing your line…', '截图或保存，发给朋友': 'Take a screenshot or save it, and send it to a friend', '这张卡没画出来': 'This card could not be drawn',
    '这里存不了图，截图就好': 'Saving is not possible here: take a screenshot instead', '保存图片': 'Save image', '关闭': 'Close',
    // ---- the runs (Course: SEG_NAMES), the hours, the weather, the views, the animals
    '开阔大坡': 'Open Bowl', '陡坡': 'The Steeps', '树林': 'Glade', '起伏': 'Rollers', '雪槽': 'Gully', '跳台': 'Kickers', '深粉雪': 'Deep Powder', '山脊': 'Ridge', '蘑菇': 'Moguls', '林道': 'Forest Lane',
    '自动': 'Auto', '白天': 'Day', '傍晚': 'Golden hour', '黄昏': 'Dusk', '夜晚': 'Night', '黎明': 'Dawn',
    '晴': 'Clear', '小雪': 'Light snow', '中雪': 'Snow', '大雪': 'Heavy snow', '雷暴雪': 'Thundersnow',
    '上午': 'Morning', '中午': 'Midday', '下午': 'Afternoon', '固定': 'Held',
    '追尾': 'Chase', '驾驶舱': 'Cockpit', '车头': 'Hood', '贴地': 'Low', '俯瞰': 'Overhead', '左侧': 'Left side', '右侧': 'Right side', '正面': 'Front', '远摄': 'Telephoto',
    '鹿': 'Deer', '雪兔': 'Snow hare', '狐狸': 'Fox', '北山羊': 'Ibex', '金雕': 'Golden eagle', '动物': 'Animal', '航班': 'Airliner',
    // ---- what a key changed, said for a moment
    '时间': 'Time', '天气': 'Weather', '路段': 'Sectors', '山': 'Mountain', '偶遇': 'Encounters',
    'say:时间': 'TIME', 'say:延时': 'TIME-LAPSE', '正常': 'Normal', '延时（一天快着走）': 'Time-lapse', 'say:天气': 'WEATHER', 'say:路段': 'SECTOR', 'say:山': 'MOUNTAIN', 'say:偶遇': 'ENCOUNTER', 'say:视角': 'CAMERA', 'say:镜头': 'CAMERA',
    '航班 · 还在天上': 'Airliner · still up there', '航班 · 看左上方': 'Airliner · look up to the left', '航班 · 看右上方': 'Airliner · look up to the right',
    // ---- the menu
    'PAUSED · 暂停': 'PAUSED', 'MENU · 菜单': 'MENU', '继续驾驶': 'Resume',
    // ---- 拍照 (photo mode)
    '拍照': 'Photo', 'PHOTO · 拍照': 'PHOTO', '返回': 'Back', '复位': 'Reset', '隐藏文字': 'Hide text', '升高': 'Up', '降低': 'Down',
    '暂停菜单里点「拍照」：时间全部停住，界面收起，自由移动镜头取景，再按快门存图。': 'Photo, in the pause menu: time stops, the interface goes away, move the lens anywhere and press the shutter to save the picture.',
    '保存到相册': 'Save', '继续拍': 'Keep shooting', '也可以长按图片保存': 'Or press and hold the picture to save it',
    '已保存': 'Saved', '没能拍下来': 'Could not take the picture',
    '右边拖动转视角 · 左边摇杆移动 · 双指缩放': 'Drag on the right to look · stick on the left to move · pinch to zoom',
    '拖动鼠标转视角 · WASD 移动 · Q E 升降 · 滚轮缩放 · Z C 歪斜 · R 复位 · H 隐藏文字': 'Drag to look · WASD to move · Q E down / up · wheel to zoom · Z C tilt · R reset · H hide text',
    '天色与天气': 'Time & weather', '换一座山': 'New mountain', '设置': 'Settings', '回到山顶': 'Back to Summit', '版本对比': 'Versions',
    '分享': 'Share', 'SHARE · 分享': 'SHARE', '发一篇笔记': 'Post a note', '存到相册': 'Save to photos', '关注作者': 'Follow the author', '已关注作者': 'Following the author',
    '已存到相册': 'Saved to photos', '没能存到相册': 'Could not save to photos', '没能打开发笔记': 'Could not open the note editor',
    '已关注，谢谢': 'Following. Thank you', '今天不能再提示关注了': 'No more follow prompts today', '正在截图…': 'Taking the picture…',
    '把此刻的画面带进一篇笔记，速度、落差和这座山会写在正文里，发之前都可以改。': 'Takes the picture as it is now into a new note, with your speed, drop and this mountain in the text. You can change all of it before posting.',
    '喜欢这座山，可以关注做它的人，新的版本会先在主页发。': 'If you like this mountain, follow the person who made it: new versions are posted there first.',
    '成绩榜': 'Leaderboard', 'RANKING · 成绩榜': 'LEADERBOARD', '极速': 'Top speed', '最远飞行': 'Longest jump', '驾驶时长': 'Time driven', '今日': 'Today', '本周': 'This week', '总榜': 'All time',
    '我': 'Me', '车手': 'Driver', '读取中…': 'Loading…', '还没有成绩，跑一趟就会上榜': 'No time yet: finish a run to rank', '今天还没有人上榜': 'Nobody on the board yet today',
    '还没有人上榜': 'Nobody on the board yet', '榜单还在准备，稍后再看': 'The board is getting ready, look again soon', '暂时读不到榜单，稍后再看': 'The board cannot be read right now, look again soon',
    '今日和本周按北京时间重新开始，总榜一直保留。每人只留最好的一次。': 'Today and this week start again on Beijing time; all time is kept. Each driver keeps only their best.', '今日排名': 'Today',
    'TIME · 天色': 'TIME', 'WEATHER · 天气': 'WEATHER', 'CAMERA · 镜头': 'CAMERA', 'RUN · 路段': 'SECTOR', 'ENCOUNTER · 偶遇': 'ENCOUNTER', 'MOUNTAIN · 山': 'MOUNTAIN',
    'CONTROLS · 驾驶说明': 'CONTROLS', 'SETTINGS · 设置': 'SETTINGS', 'VERSIONS · 版本对比': 'VERSIONS',
    '选中立刻生效，后面的画面会跟着变。「自动」让一天自己走下去，琥珀色小点是现在走到的时刻。': 'A pick shows at once in the picture behind. Auto lets the day go on by itself; the amber dot marks the hour it has reached.',
    '驾驶时按 V 依次切换镜头，Shift+V 往回；右键拖动或 I J K L 环顾四周。': 'While driving, press V to cycle cameras and Shift+V to step back; right-drag or I J K L to look around.',
    '驾驶时两指拖动可环顾四周，或在设置里切换跟车镜头。': 'While driving, drag with two fingers to look around, or change camera in Settings.',
    '选一种地形，会跳到前方最近的那一段；亮着的是你现在所在的路段。': 'Pick a kind of terrain to go to the nearest stretch of it ahead; the lit one is where you are now.',
    '选了就回到驾驶：动物会出现在前方不远处，航班从天上飞过。': 'A pick returns to driving: the animal appears a little way ahead, and the airliner passes overhead.',
    '每座山由一个编号生成。地址栏里的 #seed-编号 发给别人，就是同一座山。「今日之山」每天一座，所有人同一座，北京时间零点换；从山顶一口气跑完前三段，会记下你的用时。': 'Every mountain grows from a number. Send someone the #seed-number in the address bar and they get the same mountain. Today\'s mountain is one a day, the same for everyone, and changes at midnight Beijing time; finish its first three sectors in one run from the summit and your time is kept.',
    '寒烟山': 'Mount Cold Smoke', '天脊峰': 'Grand Crest', '丹崖谷': 'Red Rock Crest', '选山': 'Mountains', '天脊远景': 'Grand Crest vista', '3D程序化': '3D procedural', '2.5D深度视差': '2.5D depth parallax', '全景画': 'Panorama painting', 'TRACKS · 选山': 'TRACKS',
    '点一座雪山赛道就换过去。每座山记着你在那儿的最好成绩，存在这台设备上。': 'Pick a mountain course to switch tracks. Each one keeps your bests on this device.',
    '还没跑过': 'Not driven yet', '今日之山': 'Today\'s mountain', 'say:今日之山': 'TODAY\'S MOUNTAIN', '最远': 'Farthest', '你今天在这座山上：': 'Your best here today: ', '今天还没在这座山跑过': 'Not driven here yet today', '今日之山：从山顶一口气跑完前三段的平均速度，北京时间零点换山。每人只留最好的一次。': 'Today\'s mountain: average speed over its first three sectors, driven in one go from the summit. The mountain changes at midnight Beijing time. Each driver keeps only their best.', '前三段': 'First three', '驾驶时长只算总榜，一直累计。': 'Time driven is all time only, and keeps adding up.', '飞行': 'Air', '今日之山 · 前三段': 'TODAY\'S MOUNTAIN · FIRST THREE', '今日之山 · 平均速度': 'Today\'s mountain · average speed',
    '左右转向': 'Steer left / right', '油门加速': 'Throttle', '刹车减速': 'Brake', '空格': 'Space', '手刹（入弯甩尾漂移）': 'Handbrake (drift)', '计时赛重开': 'Restart time trial',
    '左下 ◀ ▶': 'Bottom left ◀ ▶', '左右转向，可与油门刹车同时按住': 'Steer left/right (supports multi-touch with pedals)', '按住持续加速': 'Hold to accelerate', '按住减速稳过弯': 'Hold to brake before turns', '入弯轻点甩尾漂移': 'Tap in turns to drift',
    '右键拖　I J K L': 'Right-drag　I J K L', '环顾四周': 'Look around', '换时间 · 换天气': 'Time · weather', '下一种路段': 'Next sector', '叫出动物 · 航班': 'Animal · airliner',
    '静音 · 全屏': 'Mute · full screen', '菜单 · 这一页': 'Menu · this page', '菜单 · 这一页 · 版本对比': 'Menu · this page · versions',
    '随机天气': 'Random weather', '最短': 'Shortest', '最长': 'Longest', '过渡': 'Fade', '种子': 'Seed', '不连着同一种': 'Never twice in a row', '秒': 's',
    '开场先是小雪，之后按这些数字自己换。改一个，当前这一刻就按新的重算。': 'The opening spell is light snow; after that these numbers take over. Change one and this moment is worked out again.',
    '两指拖动': 'Two-finger drag', 'Shift + 字母 往回切换。': 'Shift + the letter steps back.',
    '声音 开': 'Sound on', '声音 关': 'Sound off', '画质 自动': 'Quality: auto', '画质 高': 'Quality: high', '画质 均衡': 'Quality: balanced', '画质 流畅': 'Quality: smooth', '语言': 'Language',
    '给验收用，不是游戏的一部分 · 小圆点是推荐的版本': 'For review, not part of the game · the dot marks the recommended version', '恢复推荐': 'Reset to recommended', '推荐': 'Recommended',
    // ---- the versions page (dev only)
    '画面': 'Picture', '雪': 'Snow', '场景与天气': 'Scene & weather', '手感': 'Feel', '新加的': 'New',
    '光圈挑战': 'Gate Time Trial', '光圈难度': 'Gate Difficulty',
    '追身镜头': 'Chase camera', '林间镜头': 'Camera in trees', '穿林': 'Through the trees', '树林闪烁': 'Woods flicker', '分段机位': 'Camera per sector', '四角模糊': 'Corner blur',
    '雪面颤动': 'Snow chatter', '风压抖动': 'Wind buffet', '电脑上的蓄力圈': 'Charge ring (keyboard)', '不显示': 'Hidden', '显示': 'Shown',
    '逆光光斑': 'Lens ghosts', '高光': 'Highlights', '夜间雪雾': 'Spray at night', '夜空颜色': 'Night sky colour', '小云': 'Small clouds',
    '雪幕高度': 'Spray height', '闪光': 'Sparkle', '雪团': 'Snow clumps', '镜头上的雪': 'Snow on the lens', '粉雪深度': 'Powder depth', '风吹雪': 'Blowing snow',
    '岩壁': 'Rock walls', '夜里的月亮': 'Moon at night', '极光': 'Aurora', '和星云轮流': 'Takes turns with nebula', '随机': 'Random', '大雪样式': 'Heavy snow style', '山脊树': 'Ridge trees', '跳台旗': 'Jump flags', '风声': 'Wind sound',
    '现在的': 'Current', '修正': 'Corrected', '原来': 'Original', '原样': 'As was', '新的': 'New', '低机位': 'Low', '折中': 'Middle', '贴近': 'Closer', '原位淡树': 'Fade trees', '树会淡出': 'Trees fade out', '树留着': 'Trees stay', '原来（逐帧颗粒）': 'Original (grain every frame)', '稳定': 'Steady',
    '不变': 'Fixed', '按路段大变': 'Big', '轻微变化': 'Subtle',
    '无': 'None', '轻': 'Light', '明显': 'Strong', '关': 'Off', '开': 'On', '有': 'On', '更强': 'Stronger', '没有': 'None', '真实': 'Realistic', '多一些': 'More', '再多一点': 'Even more',
    '没有冰晶群': 'No swarms', '水珠': 'Droplets', '白雪被吹走': 'Blown off', '先白后化': 'Melts', '平整': 'Smooth', '自然': 'Natural', '厚实': 'Thick',
    '渐白': 'Roll to white', '暗蓝头灯': 'Headlamp blue', '月光亮些': 'Moonlit', '收': 'Toned', '更收': 'More toned',
    '碎云': 'Broken', '去掉小云': 'None', '处处都高': 'Tall', '按雪况': 'By the snow', '浮在面上': 'On top',
    '斑块': 'Patches', '岩带': 'Bands', '多岩': 'Rocky', '月牙': 'Crescent', '盈凸': 'Gibbous', '阵雪': 'Showers', '暴风雪': 'Blizzard', '风旗云杉': 'Flag spruce',
    '宽旗': 'Wide flags', '羽毛旗': 'Feather flags', '浅': 'Shallow', '适中': 'Medium', '深': 'Deep', '大一点': 'Louder', '更大': 'Loudest',
    '随雪况': 'By the snow', '两倍延迟': 'Twice the delay',
  };
  const KEY = 'coldsmoke.lang';
  const L = { EN, lang: 'zh', subs: [] };
  const norm = v => v === 'zh' || v === 'en' ? v : null;
  function browser() {
    try { const ls = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']; return /^zh\b/i.test(String(ls[0] || '')) ? 'zh' : 'en'; } catch (e) { return 'zh'; }
  }
  { let q = null, s = null;
    try { q = norm(new URLSearchParams(location.search).get('lang')); } catch (e) { }
    try { s = norm(localStorage.getItem(KEY)); } catch (e) { }
    // (the owner, 2026-11-22 22:15 UTC: "我本地试玩永远默认中文！": a test copy (a local file, or a page that says so: COLD_SMOKE.lang, as the
    // 一起滑 test link does) starts in Chinese whatever the browser's language; the site itself still follows the browser)
    let t = null; try { t = norm(self.COLD_SMOKE && self.COLD_SMOKE.lang) || (location.protocol === 'file:' ? 'zh' : null); } catch (e) { }
    L.lang = q || s || t || browser(); }
  L.en = () => L.lang === 'en';
  // a string as shown: the English for it in English, itself otherwise (and itself when there is no English for it yet)
  L.t = s => { if (L.lang !== 'en' || s == null) return s; const k = String(s), e = EN[k]; if (e != null) return e; const tk = k.trim(); return EN[tk] != null ? k.replace(tk, EN[tk]) : k; };
  // the page's own fixed words: every text node and label under root is noted once with its Chinese, then shown in the language of the moment
  let fixed = null;
  L.capture = function (root) {
    fixed = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const k = n.nodeValue.trim(); if (k && EN[k] != null) fixed.push({ n, zh: n.nodeValue }); }
    for (const e of root.querySelectorAll('[aria-label],[title]')) for (const a of ['aria-label', 'title']) { const v = e.getAttribute(a); if (v && EN[v] != null) fixed.push({ e, a, zh: v }); }
    L.apply();
  };
  L.apply = function () {
    const r = document.documentElement; r.lang = L.lang === 'en' ? 'en' : 'zh-CN';
    const app = document.getElementById('app'); if (app) app.classList.toggle('en', L.lang === 'en');
    for (const f of fixed || []) { if (f.n) f.n.nodeValue = L.t(f.zh); else f.e.setAttribute(f.a, L.t(f.zh)); }
    for (const e of live) if (e.isConnected || e.parentNode) e.textContent = L.t(e.dataset.zh);
  };
  // (用户 2026-11-19 00:52 UTC: 为什么中文模式出现了 challenge？) words put on the page after capture() (the 挑战 buttons, the replay's) are
  // marked here with their Chinese, so a later language change (the menu, or the 小红书 container's saved pick) relabels them too
  const live = [];
  L.live = function (e, zh) { e.dataset.zh = zh; e.textContent = L.t(zh); if (!live.includes(e)) live.push(e); return e; };
  // the player's own pick (kept for next time); whoever shows words is told
  L.set = function (lang) {
    lang = norm(lang); if (!lang || lang === L.lang) return; L.lang = lang;
    try { localStorage.setItem(KEY, lang); } catch (e) { }
    L.apply(); for (const f of L.subs) try { f(lang); } catch (e) { console.warn(e); }
  };
  L.on = f => L.subs.push(f);
  return L;
})();
