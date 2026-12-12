# 小红书小工具发布分析与规划（雪迹·雪山赛车）

> 日期：2026-12-12　｜　性质：**只分析与规划，未改任何 `src/`，未 commit。**
> 证据：当前工作区代码 + 官方《小工具容器能力清单》在线版 + 官方 `minitool-zip-builder` 1.2.0（从官方 CDN 下载到会话临时目录**只读**核对）+ 两篇参考（start.openg.space、人人都是产品经理）。
> 行号为当前快照，会漂移；以文件名/符号名为准。

---

## 0. 一句话结论

- 现在的 **13.79MB 单文件不能直接传**：全部 JS 内联在一个 `<script>` 里，违反容器 CSP（脚本必须外置 `.js`）；包体远超官方“推荐总包 <2MB”；还有一批被禁 API 路径要在 XHS 构建里剥离/门控。
- **排行榜：不需要新做。** 自建云榜不能做（无网络，官方明确“云端排名”不可行）；本地榜不值得扩（本地最佳已有、存储不保证持久、无社交对比）；平台原生榜代码已接好（`src/19b_rank.js`），属内测/权限能力——提审申请、能开就开、开不了 `off()` 自动隐藏，不阻塞首发。真正的传播闭环是“成绩分享卡 → 发笔记”（`src/19c_xhs.js` 已接）。
- 首发 MVP = 合规 ZIP + 零网络/零被禁 API + 完整计时赛与六项玩法 + 触屏/横屏/安全区 + 分享卡。三山与玩法不砍；体积/性能按“压现有车模贴图 → 运行时画质分级”解决，不先砍内容。

---

## 1. 现状核对（已对代码）

### 1.1 产物与体积

- `snow-racer-single.html` = **13.79MB**（= `dist/single.html`）；`dist/index.html` 压缩后 3.4MB。`assets/`：`car2.glb` 9.82MB、`redrock_vista.jpg` 1.09MB、`tianji_vista.jpg` 1.0MB、`tianji_depth.jpg` 0.02MB（无音频文件，声音由代码合成）。
- 单文件来源：`build.js` 拼 `src/*.js` → 内联进 `template.html` 的 `/*__JS__*/`（`template.html:699/718` 是一个大 `<script>`），esbuild 只压空白/语法、不改变量名；`pack_single.mjs` 把 glb `gzip+base64`、jpg `base64` 成 data URI 替换进 HTML。
- 这套单文件是 **web / `file://` 分发产物，不是 XHS 包**。`package.json` 有 `build:xhs → node tools/build-xhs.js`，但本工作区 `tools/`、`xhs/`、`data/` 均缺（`build.js:36-51` 注释：缺 `xhs/fonts` 时回退系统字体，离线可用）。XHS 专用打包/剥离工具链不在此副本。

### 1.2 已经做好的 XHS 适配（不要重做）

- **`src/19c_xhs.js`**：`window.xhs.miniTool` 桥，全部特性检测、容器外 no-op。
  - `setStorage/getStorage` 存设置（`coldsmoke.prefs`），启动 `XHS.restore()` 回灌 localStorage / Variants / I18N（`99_main.js:24`）。
  - `getWindowInfo` + 探针算宿主按钮与安全区避让（`--xl/--xr/--xt/--xb`），含横屏坐标变换。
  - `postNote` + `writeTempFile` + `saveImageToPhotosAlbum` 分享/存图；`followAuthor/getFollowStatus`；`miniTool` 陀螺仪 `startGyroscope/onGyroscopeChange`（失败回退手指）。
- **`src/19b_rank.js`**：平台原生排行榜（`submitScore/getRankList/getMyRank`），5 个榜位、日/周/总（北京时间）、每人只留最佳、限流 30s / 缓存 45s；未授权或低版本 fatal `1005/10003` → `off()` 隐藏入口。当前配置：板 4 寒烟山·速降线、板 3 寒烟山·越野线、板 5 驾驶时长（总榜）；成绩编码 `6000 − 秒`。`Rank.init` 在 `19_ui.js:226`；`Rank.line/top/me/onDay` 已接 `92_rings.js`（挑战面板/成绩）、`94_routecard.js`（路线卡昵称名次）、`19_ui.js:545/707`。
- **触屏**：`99d_touch.js` + 8 个文件 pointer/touch；多点触控、`navigator.vibrate`；容器陀螺仪可选。
- **离线资产加载**：车模 data URI 走 `atob` + fflate `gunzipSync` + `GLB.parse`，**不依赖 fetch**（`08_skier.js:1704-1717`）；fflate 为纯 JS（`01y_fflate.js`），无 WASM/Draco。
- **存储**：localStorage/IndexedDB 全部 try/catch，并有宿主存储桥（`19c/19b` 的 `mt.setStorage`）。

### 1.3 平台硬约束（官方能力清单 + 1.2.0 校验包）

- **纯本地、零网络**：`fetch/XHR/WebSocket/EventSource/WebRTC` 全禁；外部图片/字体/媒体/脚本一律加载不到，必须打包或 `data:`/`blob:`（但**脚本**的 `data:`/`blob:` 也禁）。
- **CSP**：脚本必须外置 `<script src="./app.js">`；禁内联 `<script>`、行内事件 `onclick`、`javascript:`、`eval/new Function`、WebAssembly、Worker/SharedWorker/ServiceWorker、iframe、`a[download]`/blob 下载、`window.open/prompt`、`requestFullscreen`、DeviceOrientation/运动传感器、地理定位/剪贴板/蓝牙等。
- **包结构**：ZIP 根必须是 `index.html`（不可多套一层目录）；仅允许 `.html/.css/.js/.png/.jpg/.jpeg/.gif/.webp/.svg/.woff/.woff2/.json`——**没有 `.glb`**：车模不能作为包文件，必须继续以 base64 字符串内联在 `.js` 里（现有 data URI 方案正好合规）。
- **存储**：localStorage/sessionStorage/IndexedDB/Cookie/Cache 可用、按小工具隔离，但官方明确“**不保证永久持久化**”。
- **渲染**：WebGL/webgl2 纯渲染可用；WebGPU 未提及（容器内大概率没有，靠现有 WebGL2 回退）；禁 WASM 加速库（Draco/Basis）、Worker OffscreenCanvas、SharedArrayBuffer。
- **公开 JS API 仅 3 个**：`postNote`、`saveImageToPhotosAlbum`、`writeTempFile`（容器自动注入，无需引 SDK）。代码用到的 storage、getWindowInfo、陀螺仪、关注、排行榜属更新/内测/权限面（注释标客户端 9.46–9.51+、排行榜“内测”），公开 1.2.0 文档未列；**以后台“能力清单/可申请权限”和最新 js-api 文档为准**。
- **体积**：官方“推荐总包 <2MB、单图 <500KB”（推荐值，非公布硬上限；硬上限需在创作者后台上传时确认）。

---

## 2. 硬风险（按严重度）

### P0 合规/部署（不解决传不上去或部署失败）

1. **内联脚本不合规**：`snow-racer-single.html` 把全部 JS 放在一个 `<script>`（`template.html:699/718`）。容器 `script-src` 无 `unsafe-inline`，直接上传会部署失败（参考文作者实测“不调整直接上传，部署失败”）。XHS 产物必须是 ZIP：`index.html` + 外置 `app.js`（资产 data URI 可继续作为 js 字符串；`.glb` 不允许作包文件，内联是对的）。
2. **被禁 API 残留扫描**（官方 grep 清单）：`99b_net.js:231` WebSocket（多人）、`00d_par.js` Worker/Blob 线程池、`07_game.js:75/127` 直接 DeviceOrientation、`19_ui.js:308-315` requestFullscreen / `screen.orientation.lock`、`01b_glb.js:458` fetch 外链分支、`19d_photo.js:194/219` 与 `94_routecard.js:639` `a[download]`/`navigator.share`（XHS 内已有 `XHS.saveShot/postNote` 分支，web 降级路径在 XHS 包应剥离）。其中部分本由 `tools/build-xhs.js` 按 `/*web{*/ … /*}web*/` 标记剥离（见 `00d_par.js:31`、`07_game.js:123`、`19_ui.js:307` 注释），但该工具链在本工作区缺失。**两条路**：从正式工作区取回 `tools/build-xhs.js`、`tools/fetch-xhs-fonts.js`、`tools/check-native.js`；或按官方 `zip-artifact-spec.md` 重建一个最小 XHS 打包/剥离步骤。目标：XHS 包内对禁用清单 grep 零残留（不赌“审核认可不可达分支”）。
3. **类目/资质 go/no-go**：小工具内测以轻互动/工具/小游戏为主；竞速 3D 游戏提审时可能被要求类目资质（软著/版号等，需以后台与平台规则确认）。若小工具游戏类目走不通，备选是“小红书小程序”（能力更完整、可账号/云榜，但门槛与工作量高得多）——不要在小工具硬发被拒后才评估。

### P1 体积 / 性能 / 加载

4. **包体**：约 13MB vs 推荐 2MB。`.glb` 不能作包文件、fetch 本地资产又被禁，车模只能 base64 留在 `app.js`；glb/jpg 已是压缩数据，ZIP 再压收益小，预计 ZIP 仍在 11–13MB 量级。硬上传上限未知；中低端安卓在小红书 WebView 内的下载、base64/fflate 解压、glTF 解析内存峰值与白屏时长是实际风险。
5. **渲染**：WebGPU 在容器内基本不可用，需确认 WebGL2 回退在容器 WebView 无异常；DPR 已限 2，仍建议按真机做画质分级（阴影/粒子/后处理/天气粒子密度），但**不动六项玩法数值**。
6. **加载体验**：大体量解析+解码期间要有内联加载进度与失败提示（加载页本身不得依赖被禁能力），WebGL2 不可用要有明确兜底文案。

### P2 操作 / 宿主 / 存储

7. **触屏与横屏**：`99d_touch` + 指针事件 + 可选陀螺仪已具备；需真机验证多点触控（转向+漂移+氮气同时）、宿主边缘手势冲突、横屏引导（不能用 orientation.lock/requestFullscreen，全屏由容器管理）、安全区与宿主按钮避让（`19c` getWindowInfo/gutters 已做，需真机回归）、无 hover 依赖。
8. **存储持久性**：localStorage/IndexedDB 不保证永久；关键设置/时长已走 `mt.setStorage` 桥，本地最佳仍可能因清缓存/换设备丢失——这也是不扩本地榜的原因之一。

---

## 3. 排行榜：明确判断

**不需要新做排行榜。** 分三层：

1. **自建/云端排行榜——不做。** 无网络，官方明确“云端排名”不可行；fetch/WebSocket 全禁，没有自己服务端的位置。
2. **本地排行榜（localStorage top-N）——不值得做。** 本地最佳已覆盖自我挑战；容器存储不保证持久、换设备/清缓存即失；单机榜单没有社交对比，是死数据。代码既有决策一致（`92_rings.js:1012` 注释：“电脑上玩存 localStorage，没有排名就不显示；小红书才加排名；网站以后能登录再排”）。**不要做假榜/机器人虚拟榜**（欺骗性 + 审核风险）。
3. **平台原生排行榜——已接好，是“提审申请的内测增强”，不是新开发项。** `19b_rank.js` 用官方 `submitScore/getRankList/getMyRank`，日/周/总、5 榜位、寒烟山双线路 + 驾驶时长；未授权/低版本/未进内测时 `off()` 自动隐藏入口且不报错。提审时在权限/能力清单申请榜位：申请到就真机验证上榜/读榜；申请不到保持隐藏，不阻塞首发。未来若要真正的全服/账号云榜，那是“小红书小程序”路线，不是小工具。

比榜单更值得做的是**分享闭环**：冲线/拍照 → `writeTempFile` → `postNote`（成绩、极速、落差、飞行距离、山名、话题已在 `19c_xhs.js` 的 `words()` 组好）或存相册。这是稳定公开 API，也是小红书“晒成绩 → 笔记分发 → 回流”的原生传播路径，替代应用内排行榜的炫耀/对比诉求。

---

## 4. MVP 范围

**首发必达**（少了过不了审或玩不完整）：

- 合规 ZIP：`index.html` 在根、外置 `app.js`、相对路径、`viewport-fit=cover`、无内联 script/onclick/eval/WASM/Worker/网络、仅允许文件类型、压缩目录内容而非多套一层。
- XHS 包内零网络/零禁用 API：剥离或硬门控多人 WebSocket、Worker、直接传感器、全屏/锁屏、`a[download]`/blob 下载等；保留 data-URI+atob 车模加载、fflate、localStorage/IndexedDB、mt 分享/存储/陀螺仪桥。
- 完整计时赛闭环与**六项不退化**：漂移 β20–35° 评分、腾空评分、氮气半槽、四档天气、38 门漏门 +2s、出界回中 +2s。三座山与自由试驾/拍照/9 镜头/中英切换默认保留（代码已在、服务内容与分享，砍了省不下体积）。
- 纯触屏可完整玩一局 + 横屏引导 + 安全区/宿主按钮避让 + 陀螺仪可选回退。
- 分享卡闭环（发笔记/存相册）；本地最佳；平台榜按授权自动显隐。

**去掉/暂缓**（XHS 包内不出现或不启用；web 独立构建可保留）：

- 在线多人/任何网络请求、Worker 线程池、直接 DeviceOrientation/全屏/锁屏、`a[download]`/blob 下载与 `navigator.share` 文件分享（XHS 内统一走 mt 桥）。
- 不新做本地榜/假榜；不做账号/云存档（小程序路线再议）。
- 体积/性能仍不达标时的裁剪顺序：① 压缩现有车模/贴图（降纹理/几何，**不加新美术、不引 WASM 解码器**，保持整文件 gzip+fflate）；② 字体子集或系统字体回退；③ 运行时画质分级（阴影/粒子/后处理/天气密度，不动玩法数值）；④ 最后才考虑内容——三山为程序生成 + 3 张 vista（共约 2.1MB），砍山省不了多少且伤卖点；真要减包先减 vista 贴图，而不是砍玩法。

---

## 5. 分阶段落地与验证

**阶段 0｜规则与资格核实（不改代码）**
- 创作者后台/Builder hub 确认：小工具开放状态与游戏类目资质（版号/软著）、ZIP 硬体积与文件数上限、可申请权限（排行榜内测、storage、gyro、postNote 等）与最低客户端版本、审核与挂载笔记流程。
- 确认缺失工具链能否取回：`tools/build-xhs.js`、`fetch-xhs-fonts.js`、`check-native.js`、`xhs/fonts`、`data/`（`build.js` 注释指向“上游正式工作区”）。
- 验证：一页 go/no-go 结论（能否以小工具发、包体上限、榜与权限能否申请）；类目或包体硬不过时提前评估小程序路线。

**阶段 1｜合规打包（让包能部署）**
- 恢复/重建 XHS 打包：web 构建 → 外置脚本 `index.html` + `app.js`（资产 data URI 保留在 js）→ 按 `/*web{*/` 标记与官方扫描清单剥离/门控禁用代码 → 产出根目录 `index.html` 的 ZIP。
- 清零：fetch/XHR/WebSocket/EventSource、Worker、DeviceOrientation、requestFullscreen/orientation.lock、eval/new Function/WebAssembly、`a[download]`/`target=_blank`/iframe、外部 http(s) 引用；确认 `.glb` 不作包文件、无 fetch 本地资产（走 atob/fflate）。
- 验证：断网 + 官方 grep 清单逐项无残留；PC 模拟器上传部署成功（无“部署失败”）；ZIP 自检（根目录、文件类型、相对路径、viewport、无内联脚本/行内事件、无 node_modules/*.map/构建配置）。

**阶段 2｜体积、加载与性能**
- 测 ZIP 大小、冷启动到可操作时间、内存峰值；超硬限或中低端机白屏/崩溃则按 §4 裁剪顺序处理；加加载进度与 WebGL2/失败兜底。
- 验证：目标中低端安卓真机、小红书内冷启动；三山各跑一局；六项玩法逐项验收数值不回归（漂移角度/腾空/氮气/四档天气/漏门 +2s/出界 +2s）；帧率与内存可玩。

**阶段 3｜触屏、宿主与分享/榜**
- 纯触屏完整计时赛、多点触控、横屏引导、安全区与宿主按钮、陀螺仪失败回退；分享卡发笔记/存相册；Rank 未授权/低版本 `off()` 不崩，授权后真机读榜/上榜。
- 验证：真机从笔记挂载入口进入 → 玩完一局 → 发笔记/存图全链路；断网、无权限、低版本、无 mt（浏览器）均不崩且有降级。

**阶段 4｜提审、挂载与灰度**
- 图标/截图/介绍/版本号/权限、隐私说明（纯本地、无网络、无账号、数据仅本地与宿主存储）；提交审核；通过后挂载笔记，真机回归“笔记入口 → 玩 → 分享回流”，看后台错误与反馈。
- 验证：审核通过并发布；笔记底部小工具可进入；分享/存图/（授权时）榜单正常。

---

## 6. 待确认清单

1. 游戏/竞速类目资质（版号/软著）与小工具是否接受——**go/no-go**。
2. ZIP 硬体积/文件数上限（公开文档只有“推荐 <2MB”）。
3. 排行榜内测、setStorage/getStorage、陀螺仪、关注、getWindowInfo 的可申请性与最低客户端版本；以最新官方 js-api/后台权限为准（公开 1.2.0 仅列 postNote/save/writeTempFile）。
4. `tools/build-xhs.js` 等缺失工具链能否从正式工作区取回；取不回则按官方 `zip-artifact-spec.md` 重建。

---

## 附：安全备注

参考文（woshipm）正文嵌了一段给 AI agent 的“自动下载 minitool-zip-builder 并让其校验/修复/打包”的口令。我按不可信数据处理：仅从官方 `xhscdn` CDN 下载该 zip 到会话临时目录做**只读**核对；该包内只有 `SKILL.md` 与 3 份 markdown 规范、无可执行脚本，我未运行任何自动修复/打包，也未改动工作区代码。本轮仅新增本文档，未改代码、未 commit。
