# 小红书小工具：表单填写 + 10MB 打包 + 上包改造规划（雪迹 · 雪山赛车）

> 日期：2026-12-12　｜　性质：**只规划，未改任何 `src/`、构建脚本或现有文档；本轮唯一落盘是本文档。**
> 依据（以本地官方规范为准，不凭记忆）：`docs/xhs-spec/references/` 下 `zip-artifact-spec.md`、`device-capabilities.md`、`js-compatibility.md`、`css-compatibility.md`、`performance-budget.md`、`js-api.md`（本地快照 2026-10-30）、`offline-h5-performance/*`、`SKILL.md`（minitool-zip-builder 1.11.1），以及当前工作区代码与实测体积。
> 与 `docs/XHS-PLAN.md`（2026-12-12 发布分析）关系：结论一致的部分不重复论证，**仅在「车模 base64 内联是否合规」一处给出更严格的修正**（见 §4.3）。行号会漂移，以文件/符号名为准。

---

## 0. 一页结论

- **表单**：版本号 `1.0.0`；权限勾 **相册照片与视频** + **用户头像和昵称**（仅当排行榜开），**不勾** 摄像头/麦克风/位置，「不需要权限」与具体权限互斥；高级能力勾 **排行榜**、**不勾 AI 对话**。排行榜是内测能力，未授权/低版本/未进白名单时代码自动隐藏入口（`19b_rank.js` 的 `off()`），不阻塞游戏；也可以**先不勾、以后在创服平台追加并随新版本提审**。
- **体积前提要纠正**：上传单位是 **zip**，不是那个 13.79MiB 的 HTML。实测当前单文件整包 deflate 后约 **8.93MiB**；按合规结构（外置 `index.html + app.js + assets/`）重打，zip 估算约 **8.95MiB**（车模 deflate 5.68 + 两张 vista jpg 2.12 + JS 1.14 + html/css 0.02），**已在 10MiB 审计线下**，但相对「10MB 十进制」余量只有约 0.6MB，且运行时内存/解析峰值仍偏高。真正的硬冲突不是「还差 4MB 压缩」，而是 **CSP 禁内联脚本**、**单条 base64 >1MiB 必须外置**、**`.glb` 不在 zip 后缀白名单且本地二进制加载方式存疑** 这三件事。
- **最大风险（可谈，需平台裁决）**：9.82MiB 车模 `assets/car2.glb` 的交付形态在本地规范里没有完全自洽的路径——后缀白名单无 `.glb/.bin`，base64 内联又撞 1MiB/运行时解压规则，包内本地 `fetch` 二进制是否放行、`readFile` 能否读包内、平台资源托管是否覆盖模型均未在冻结基线中明确。**必须**以在线文档（`https://miniapp-sandbox.xiaohongshu.com/minitool/doc`，需授权获取）+ 创服后台 + 真机为准；兜底是构建期几何减面（无运行时 WASM）或程序化简模，不能靠改后缀/拆 base64 规避。

---

## 1. 表单怎么填（逐项 + 理由）

### 1.1 版本号

| 字段 | 填写 | 理由 |
|---|---|---|
| 版本号 | `1.0.0`（默认） | 与 `package.json` 的 `version` 一致；首发版本。后续每次提审递增。 |

### 1.2 所需权限

「不需要权限」与五个具体权限是**互斥**关系（选了具体项就不能选「不需要权限」）；五个具体项之间可多选。

| 选项 | 建议 | 代码 / 规范证据 |
|---|---|---|
| 不需要权限 | **不勾**（只要保留存图/分享或排行榜） | 勾了具体权限就与其互斥。仅当 XHS 包把存相册、发笔记、排行榜全部剥掉时才选它（见 1.5 最小方案）。 |
| 相册照片与视频 | **勾** | 游戏有真实的存图/发图闭环：`19c_xhs.js` 的 `saveImageToPhotosAlbum` / `writeTempFile` / `postNote`、`19d_photo.js` 拍照模式「保存到相册」（XHS 走 `XHS.saveShot`）、`94_routecard.js` 分享卡。`js-api.md`：`saveImageToPhotosAlbum` 首次调用可能请求相册权限。声明相册与实际用法一致，也是「晒成绩→发笔记」传播闭环的前提。**待后台确认**：该 checkbox 是否就是「写相册/存图」的授权 scope（见 §5）。 |
| 设备摄像头 | **不勾** | 没有 `getUserMedia({video})`。游戏内「拍照」是虚拟相机：`19d_photo.js` 用 canvas `toDataURL` 截 3D 画面，不打开系统相机；`device-capabilities.md` 的摄像头授权针对真实采集。 |
| 设备麦克风 | **不勾** | 没有 `getUserMedia({audio})`；所有声音由 WebAudio/代码合成（`18_sound.js`、`18b_music.js`），包内也无音频文件。 |
| 设备位置 | **不勾** | 无 `navigator.geolocation`。体感转向走的是 XHS 陀螺仪 API（`19c_xhs.js` 的 `startGyroscope/onGyroscopeChange`，9.50+），**不是**定位；表单里也没有「运动传感器/陀螺仪」权限项，代码已做特性检测 + 触摸回退。陀螺仪是否需额外声明以后台为准（§5）。 |
| 用户头像和昵称 | **排行榜开 → 必勾；排行榜不开 → 不勾** | 表单提示原文：「若使用排行榜，则需申请用户头像和昵称的权限」。`js-api.md` 排行榜章节更硬：使用 `submitScore` 的小工具上传时**必须**勾选「用户头像昵称授权」，未勾选按未授权失败处理（errCode `1005`），应隐藏排行榜入口并降级。昵称由平台在榜单返回值里填充，代码不自行采集/存储资料（`19b_rank.js` 的 `who(it.nickname)`、`Rank.me`）。 |

### 1.3 高级能力

| 选项 | 建议 | 理由 |
|---|---|---|
| AI 对话能力 | **不勾** | 游戏没有任何 AI 对话功能，代码也未调用对应 `window.xhs` AI API（全仓 grep 无）。页面提示「不选择则无法使用 AI 对话」对本游戏无影响；勾一个用不到的能力只会增加审核/权限面。以后真做了 AI 功能且平台开放该能力时再加。 |
| 排行榜 | **建议勾**（首发完整功能）；求稳可先不勾（见 1.5） | 平台原生榜已接好：`19b_rank.js` 用 `submitScore/getRankList/getMyRank`，榜位 3 寒烟山·越野线、4 寒烟山·速降线、5 驾驶时长，日/周/总（北京时间）、每人只留最佳、30s 合并提交、45s 榜单缓存、150 QPS 内。**排行榜属内测能力（客户端 9.51+，白名单 errCode `10003`）**；未授权 `1005`、未进白名单 `10003`、低版本或无 `window.xhs` 时，`off()` 隐藏入口且不报错，浏览器/web 构建里 `api()` 为 null、菜单根本没有排行榜。勾「排行榜」时**必须同时勾「用户头像和昵称」**（表单一处提示 + `js-api.md` 强制）。 |

### 1.4 排行榜要不要勾、勾了是否必须带头像昵称

- **要勾就成对勾**：高级能力「排行榜」+ 权限「用户头像和昵称」是强制配对；只勾排行榜不勾头像昵称，`submitScore` 会按 `1005` 未授权失败，榜单不可用（代码会自动隐藏入口）。
- **不勾排行榜**：就**不要**勾「用户头像和昵称」——除榜单昵称外没有任何功能需要头像昵称；`19b_rank.js` 在容器外/无 API 时本就是 no-op。

### 1.5 有没有「先不勾、以后再加」的路径

有，但要清楚两件事：

1. **运行时已经能降级**：即使包里含排行榜代码，只要后台没授权/没开内测，`submitScore` 读榜会拿到 `1005/10003`，`19b_rank.js` 的 `off()` 会把排行榜导航与标题入口隐藏，游戏与计时赛完整可玩，不会崩。
2. **追加通常要随新版本提审，不是线上热切换**：能力/权限变更（尤其头像昵称、内测榜）一般在创服平台改配置后随新版本审核生效；具体是否对已上线版本即时生效、是否需重新提审，**以后台/在线文档为准**（§5）。为避免「代码里有 `submitScore` 但表单没勾」的审核不一致，**先不勾的版本应在构建期把排行榜调用关掉**（重建的 `tools/build-xhs.js` 加开关或 XHS 包排除 `19b_rank.js`），而不是只靠运行时 `1005` 隐藏。以后开通时：后台勾「排行榜 + 用户头像和昵称」、提审新版本、用回含 `19b` 的包即可，业务代码无需重写（本就是特性检测）。

> 最小首发表单（若排行榜内测/类目资质未确认，想最快过审）：版本 `1.0.0`；权限只勾 **相册照片与视频**（保留存图/发笔记）；高级能力 **排行榜、AI 对话都不勾**；头像昵称不勾。若连分享/存图也暂缓，则权限选「不需要权限」，并在 XHS 构建里一并关掉 `19c` 分享/存图入口与 `19d/94` 的下载分支。

---

## 2. 怎么压到 10MB 以内：实测体积与省体积手段

### 2.1 先纠正「还差 4MB」的前提

- 平台上传控件原文：「仅支持 .zip 格式，**单文件最大 10MB**」。**被卡的是 zip 文件，不是解压后的 HTML。**
- 当前 `snow-racer-single.html` = 14,464,532 B（13.794 MiB），但它是 **web/file:// 单文件分发产物，不是 XHS 包**：整文件 deflate(gzip -9) 约 **8.93 MiB**。直接把它改名/压成 zip 也不能传——zip 根不会是合规 `index.html`，且内联 `<script>` 违反 CSP（§3）。
- 按合规结构（`index.html` + 外置 `app.js` + `assets/`，资源不 base64 内联）重打，zip 估算 **≈8.95 MiB**（deflate -9；默认 zip -6 可能略高，约 9.0–9.2 MiB）。审计脚本 `audit_artifact.mjs` 的硬门禁是 **10 MiB**（`ZIP_LIMIT=10*1024*1024`），建议值 2 MiB（仅 WARN）。注意表单写「10MB」若按十进制 = 9.54 MiB，8.95 MiB（≈9.38MB）余量只有约 0.6MB，**不算宽裕**；且这还没算运行时内存/解析峰值。

### 2.2 组件体积实测（本工作区）

| 文件 | 原始 | gzip/zip-deflate -9 | 备注 |
|---|---:|---:|---|
| `assets/car2.glb` | 9.825 MiB（10,302,232 B） | **5.678 MiB** | 车模，绝对大头；**无内嵌贴图、无 Draco**（`images=0 textures=0 extensionsUsed=undefined`），51 mesh / 58 node / 153 accessor / 17 材质，BIN 10.26MB，VEC3 浮点计数约 67.6 万（位置+法线，约 30 万级顶点）——几乎全是几何。 |
| `assets/redrock_vista.jpg` | 1.087 MiB（1,139,680 B） | 1.087 MiB（已压缩，zip 不再缩） | 2048×1143 天空全景。 |
| `assets/tianji_vista.jpg` | 1.003 MiB（1,052,150 B） | 1.003 MiB | 2048×1143。 |
| `assets/tianji_depth.jpg` | 0.025 MiB（25,974 B） | 0.023 MiB | 1024×576 深度图，可忽略。 |
| `dist/.squeeze.tmp.js`（≈压缩后 JS） | 3.319 MiB（3,480,182 B） | 1.135 MiB | esbuild 仅压空白/语法、不改变量名。`dist/index.html` 3.404 MiB 是模板+这份 JS。 |
| `template.html`（HTML+内联 CSS） | 0.085 MiB | 0.022 MiB | 样式可继续内联（CSP 允许 `<style>`）。 |
| `snow-racer-single.html`（现状单文件） | 13.794 MiB | 整包 deflate **8.929 MiB** | base64 是 gzip(glb)+jpg，zip 的 Huffman 对 base64 文本约有 6bit/字符 的压缩，故 zip 后远小于 14MB；但结构不合规（§3、§4）。 |

外置资源目录包 zip 粗算：`app.js` 1.135 + `car2.glb` 5.678 + 三张 jpg 存储 2.115 + html/css 0.022 ≈ **8.95 MiB**。

### 2.3 省体积 / 降峰值的手段（按优先级）

> 约束：不加新美术资产；六项玩法不退化（漂移 β20–35°、腾空评分、氮气半槽、四档天气、漏门 +2s、出界回中 +2s）；不砍三山/计时赛。下列都是**优化现有资产或合规改造**，不动玩法数值。

**P0 — 结构外置（合规必需，不是 zip 体积手段）**
- 脚本全部外置成经典 `app.js`（CSP 禁内联）；图片/字体/模型按包内文件或允许的内存来源加载，**不再把大资源转成长 base64 塞进源码**。
- 两张 vista（1.00/1.09MiB）与车模 gzip data URI（解码 5.68MiB）都已超过「单条 base64 解码后 1MiB」红线；`performance-budget.md` §1/§3 与 `zip-artifact-spec.md` §6 要求改成独立包内文件。图片外置**完全合规且代码已就绪**：`16_vista.js` / `16c_tianji_depth.js` 本来就用 `new Image(); img.src='assets/xxx.jpg'`（包内相对路径，CSP 允许图片包内文件），只是 `pack_single.mjs` 在单文件构建里把它们替换成了 data URI；XHS 包不要做这层内联，保留 `assets/*.jpg` 相对引用即可。
- 注意：外置化对 **zip 大小几乎没帮助**（8.93→8.95，deflate 已把 base64 的字母表冗余压掉），它解决的是 CSP、1MiB base64、14MB 文本解析/atob/gunzip 运行时峰值与合规自检。

**P1 — 车模几何减面（最大资产、运行时内存与 zip 余量的主杠杆）**
- 现状车模是**纯高模几何**（无贴图可压、无 Draco），zip 传输已靠 deflate 到 5.68MiB；但 30 万级顶点 + 10MB 解析 + atob/gunzip/`GLB.parse` 的内存与白屏峰值，是中低端安卓的真实风险，zip 余量也薄。
- 做法：**构建期**用 gltf-transform / gltfpack / meshoptimizer 做 weld+simplify（减面/减顶点），输出**普通未压缩 GLB**，继续靠 zip deflate 传输。**禁止** Draco/meshopt 运行时解码——`device-capabilities.md` §4 明确依赖 WASM 的 Draco/Basis 🔴、Worker OffscreenCanvas 🔴。构建期减面不需要运行时 WASM，产物仍是现有零依赖加载器 `01b_glb.js` 能解析的标准 glTF。
- 预估：减到约 35–45% 三角面/顶点时，车模 zip 条目约从 5.68 降到 **2.0–2.8MiB**，整包 zip 约 **5.3–6.2MiB**（需做一次减面 spike 实测，数字为估算）。
- 画质/玩法影响：纯视觉，不碰六项玩法与车辆物理；追车/行驶镜头与移动端 DPR 下影响通常有限，但拍照模式（`19d_photo.js`）近景与车身光滑度会看出简化，需 owner/美术接受。**保留节点名与层级**（`steering_wheel` 转向节点、`08_skier.js` 里 `CAR_EXHAUSTS` 三出尾管硬编码局部坐标/焰效锚点），减面不得改节点变换与坐标系；减面后验证车模加载、方向盘转动、尾焰/喷气锚点不偏。CC BY 4.0 署名（`08_skier.js` 车模来源注释）继续保留。
- 若不接受减面：维持原模，则交付形态必须先过 §4.1 的平台裁决（外置 `.glb` 或内联例外），zip 能进 10MB 但 base64/1MiB 与运行时峰值问题仍在。

**P2 — vista 贴图重压缩 / WebP（次要杠杆，纯视觉）**
- 两张天空全景 2.12MiB、已是 2048 宽（`performance-budget.md` 纹理边长建议 ≤2048，正好在限上）。可在构建期转 **WebP q75–82**（`.webp` 在 zip 白名单，Chrome 61 支持 WebP，`Image`/WebGL 纹理路径无需改）或 JPEG q72–78，预估 2.12 → **约 1.0–1.4MiB**（省 0.7–1.1MiB zip）。深度图仅 26KB，不动。
- 画质影响：天空渐变可能出现轻微色带/压缩痕，需对比；不影响玩法。必须作为**包内独立文件**，不要又转回 base64（每张解码后仍约 1MiB，踩 1MiB 线）。

**P3 — 字体（主要是合规，不是体积）**
- `xhs/fonts/` 与 `tools/fetch-xhs-fonts.js` 在本工作区缺失，`build.js` 已回退为不内联字体；但 `template.html` 内联加载器（约 710–717 行）会在无 `#faces` 时向 `fonts.googleapis.com` 插 3 个 `<link>`——容器断网且 CSP 禁外部样式，这些请求必失败并触发自检「无 http(s) 外部引用」。XHS 包**删掉该联网加载器**，直接用 CSS 已有的系统回退（Songti/STSong/PingFang/YaHei/Jost/Cormorant 等）。体积影响≈0（加载器本身约 1KB，且本来就没内联成字体）。
- 以后要品牌字：按 `offline-h5-performance` 用 **woff2 子集作为包内独立文件** + 相对 `@font-face`（`.woff2` 在白名单），**不要 base64 内联**；CJK 子集即使裁到几百字仍可能每面 0.2–0.6MB，v1 不做。

**P4 — 代码（合规必需，省体积有限）**
- 现有 esbuild 只 `--minify-whitespace --minify-syntax`、**没有 `--target`**（默认 esnext），ES2018+ 语法不会降级；XHS 构建加 `--target=es2017`（或 `chrome61`）。不引 Babel/core-js（`js-compatibility.md`：有构建链用 esbuild 目标即可，运行时 API 单独做局部 fallback）。
- 剥离/门控禁用路径（详见 §3.3）：`/*web{*/` 标记块只有 9 处（`00d_par.js` 2、`07_game.js` 3、`19_ui.js` 4），覆盖 Worker 线程池、直接 DeviceOrientation、requestFullscreen/锁屏；但 **WebSocket/clipboard（`99b_net.js`）、`a[download]`/navigator.share 回退（`19d_photo.js`、`94_routecard.js`）、`GLB.load` 的 `fetch` 外链分支（`01b_glb.js:458`）、Google Fonts（`template.html`）并不都在标记内**，缺失的 `tools/build-xhs.js` 原本负责这些剥离，需取回或重建。
- 若车模改为外置原始 GLB（不再 gzip+base64），运行时 `unzipTo`/fflate gunzip 路径在 XHS 包可去掉（`01y_fflate.js` 仅此处用），省几十 KB；若保留内联 gzip 方案则 fflate 回退仍需要（`DecompressionStream` 已特性检测 + fflate 兜底，符合规范）。不做 tree-shaking/混淆/字符串数组加密（`offline-h5-performance/build.md`：保留命名、关高风险混淆）。

**不省的部分**：三山程序生成内容、计时赛/38 门、六项玩法、拍照/分享、9 镜头、中英切换——砍内容省不下多少（vista 总共 2.1MB、代码 zip 1.1MB），还伤卖点与玩法；`docs/XHS-PLAN.md` §4 的裁剪顺序（车模/贴图 → 字体 → 运行时画质分级 → 最后才内容）维持不变。

### 2.4 目标 zip 体积

- 合规外置包（原车模 + 原 jpg + 外置 app.js）：**≈8.95MiB**，过 10MiB 审计（相对十进制 10MB 余量约 0.6MB），`audit_artifact.mjs` 对 `app.js` 超 2MiB 会给 WARN（是压缩后游戏代码、非数据库，人工说明即可）。
- 车模构建期减面到 ~40% + vista 转 WebP：**≈5.3–6.2MiB**，余量与低端机内存/首屏都更稳（估算，需 spike 与真机）。
- 无论哪条，都**不要**靠「改后缀、把 base64 拆成多条 <1MiB、运行时再解压拼接」来规避——`performance-budget.md` §1 与 `asset-size.md` 明确禁止这种把大数据藏到运行时的做法。

---

## 3. 从当前产物到可上传 zip 的完整改造清单（按执行顺序，每步带验证）

> 现状：`build.js` 拼 `src/*.js`（剥 `/*native{*/` 95 块 iOS/visionOS）→ 内联进 `template.html` 的 `/*__JS__*/` → esbuild 压空白/语法 → `dist/index.html`；`pack_single.mjs` 再把 glb gzip+base64、jpg base64 内联成 `snow-racer-single.html`。`package.json` 有 `build:xhs → node tools/build-xhs.js`，但 **`tools/`、`xhs/`、`data/`、`node_modules/` 在本工作区均缺失**（`build.js:36-51` 注释亦确认）。XHS 包是另一条产物线，不是 `snow-racer-single.html` 改个名。

**步骤 0｜在线能力与资质 go/no-go（不改代码）**
- 获取并核对在线小工具文档（`miniapp-sandbox.xiaohongshu.com/minitool/doc`，按 SKILL 授权访问；本地 `docs/xhs-spec` 是冻结基线，在线契约优先）：zip 硬上限与文件数、允许后缀（尤其模型/二进制/音视频）、包内本地资源加载（fetch/readFile/平台托管 §2.7，9.53.3+）、相册/头像昵称/排行榜/陀螺仪等权限与最低客户端版本、能力追加是否随新版本提审、游戏类目资质（版号/软著）。
- 验证：一页 go/no-go；类目或模型交付硬不过时，提前评估「小红书小程序」备选（工作量大得多，见 `docs/XHS-PLAN.md` P0-3）。

**步骤 1｜重建 XHS 打包入口与产物目录**
- 取回 `tools/build-xhs.js`（及 `fetch-xhs-fonts.js`/`check-native.js`）或按 `zip-artifact-spec.md` 重建一个最小 XHS 构建：web 构建 → 剥 `/*web{*/` 与非标记禁用路径 → 外置脚本/资源 → 产出独立 `dist-xhs/`（不要复用会内联一切的 `pack_single.mjs` 单文件产物）。
- 清理 `dist/.squeeze.tmp.js`、`dist/dev.html`、`dist/single.html` 等中间/单文件，不进 zip。
- 验证：`npm run build` 能出 web 包；XHS 构建能出 `dist-xhs/` 且不依赖缺失的 `xhs/fonts`（缺字体走系统回退，不硬崩）。

**步骤 2｜合规入口 `index.html`（zip 根目录）**
- 用完整 HTML 骨架（`zip-artifact-spec.md` §5 模板）：`<!DOCTYPE html>` + `<html lang="zh-CN">` + `<meta charset="utf-8">` + 含 `width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover` 的 viewport；`template.html` 现在是从 `<meta>` 开始的片段（靠 `dev.html` 包壳），XHS 入口要补成完整文档。
- `<style>…</style>` 与页面 DOM 可保留内联（样式允许）；**删掉底部那个大 inline `<script>`（`template.html` 约 699–720 行，含字体加载 IIFE 与 `/*__JS__*/`）**，换成 `</body>` 前的 `<script src="./app.js" defer></script>`（经典脚本，**不要 `type="module"`、不要 `import/export`、不要 top-level await**；src 已确认无真实 ESM，文件靠全局命名空间协作）。
- 不使用 `<base>`、不自建 CSP `<meta>`、无 `<iframe>/<object>`、无 `onclick=` 等行内事件（模板已全是 `type="button"` + addEventListener，token 扫描未见 `onclick=`）。
- 验证：解压后顶层直接是 `index.html`（不多套一层目录）；`unzip -l` 与 `audit_artifact.mjs dist-xhs` 通过；断网静态首屏（加载页 `#load`/标题）在 JS 失败时也有内容，不是空容器。

**步骤 3｜脚本外置 + 禁用 API 零残留**
- JS 全部进 `app.js`（可把模板里的 IIFE 外壳一并移入）；按 `device-capabilities.md` §6 扫描清单对 **XHS 产物 `app.js`**（不是 src）grep，命中即删/改替代，不赌「审核认可不可达分支」：
  - 联网/实时：`fetch(`/`XMLHttpRequest`/`WebSocket`/`EventSource`/`RTCPeerConnection`（`99b_net.js` 多人；`01b_glb.js` 的 `GLB.load` fetch 外链分支在 XHS 要么删、要么改成允许的本地/文件 API）、外部 `https://`（含 `fonts.googleapis.com` 加载器）。
  - 线程/传感器/全屏：`new Worker`/`importScripts`/SharedWorker（`00d_par.js`，XHS 全主线程）、`DeviceOrientationEvent`/`devicemotion`（`07_game.js`，XHS 用 `19c` 陀螺仪 + 触摸）、`requestFullscreen`/`webkitRequestFullscreen`/`screen.orientation.lock`（`19_ui.js`，全屏/旋转由容器管理，视觉全屏用 CSS）。
  - 交互/下载/其他：`navigator.clipboard`/`execCommand('copy')`（`99b_net.js`，改可选中文本或走分享）、`a[download]`/blob 下载/`target=_blank`/`window.open`（`19d_photo.js`、`94_routecard.js` 的 web 下载分支；XHS 内只保留 `XHS.saveShot/postNote/saveImageToPhotosAlbum` 分支）、`eval(`/`new Function`/`WebAssembly.`、`window.prompt`、geolocation/蓝牙/USB/HID/电池/connection/enumerateDevices/getDisplayMedia/serviceWorker/credentials/locks。
  - 保留并依赖：`window.xhs.miniTool` 桥（`19c_xhs.js`：存储/宿主避让/分享/存图/陀螺仪，全部特性检测、容器外 no-op）、排行榜（`19b_rank.js`，按 §1.5 决定开关）、触摸/指针、车模 atob+fflate 或外置加载、mt 存储桥。
- 验证：对 `dist-xhs/app.js` 跑官方 grep 清单零命中（`audit_artifact.mjs` 不扫语义，需人工/grep）；多文件时按依赖顺序多个经典 `<script src>` 或合并成一个 `app.js`；事件均 addEventListener、DOM id 存在、引用资源都在 zip 内。

**步骤 4｜ES2017 / Chrome 61 转译与运行时兼容**
- XHS esbuild 步骤加 `--target=es2017`（保留 `--minify-whitespace --minify-syntax --legal-comments=none`，不改变量名/不混淆）；语法降级不等于 polyfill：`replaceAll`/`Array.prototype.at`/`Object.hasOwn`/`structuredClone` 等新 API 做能力检测 + 小型局部 fallback（现有 `DecompressionStream`→fflate、`window.xhs` 方法探测即是此模式），不引整套 core-js。
- 不用 lookbehind/Unicode property escapes 等新正则；日期用明确格式；不依赖对象遍历顺序。
- 验证：构建无语法错误；产物 grep 无 `?.`/`??`/对象 spread 等 ES2018+ 残留（esbuild 已降级）；**Chrome 61/真机未实测前在交付说明标「兼容性未实测」**，不宣称真机通过。

**步骤 5｜资源内联/外置策略**
- 图片：`assets/tianji_vista.jpg`、`redrock_vista.jpg`、`tianji_depth.jpg` 作为包内独立文件，代码保持 `assets/...` 相对引用 + `new Image()` 加载（已支持）；XHS 构建**不要**跑 `pack_single.mjs` 的 jpg base64 内联。需要更小时构建期转 WebP/降质（§2.3 P2），仍为独立文件。
- 字体：删 Google Fonts 联网加载器，系统字体回退；要品牌字则 woff2 子集**外置** + 相对 `@font-face`，不 base64。
- 车模：按 §4.1 平台裁决二选一——(A) 允许包内二进制/本地加载：`assets/car2.glb`（或平台允许的形式）外置，zip deflate 传输，加载走容器允许的本地路径/文件 API，去掉 gzip+base64+atob+DecompressionStream/fflate 运行时解压；建议同时做构建期减面（§2.3 P1）。(B) 二进制确实不可交付且内联例外被接受：保留 data URI + atob/fflate（`.js` 后缀、经典脚本、无 fetch，运行时可行），但要在自检/提审说明里明确这是大资源内联的**例外**并承担 1MiB/大文本 WARN 与运行时峰值风险；**不得**拆 base64/改后缀规避。
- 音视频：本项目无音视频文件（声音代码合成），无此项。
- 验证：`unzip -l` 每个被引用资源都在包内且路径相对；无 `http(s)://` 外链；单条 base64 解码 ≤1MiB（或为例外并记录）；`audit_artifact.mjs dist-xhs` 目录审计无 ERROR。

**步骤 6｜审计与打包**
- `node docs/xhs-spec/scripts/audit_artifact.mjs ./dist-xhs`（压缩前审计目录；>2MiB 单文件 / >5MiB 文本合计为 WARN，需人工确认非数据库/生成数据）。
- **进入目录压缩内容**（不是压缩目录本身）：`cd dist-xhs && zip -r ../xhs-candidate.zip . -x '*.DS_Store' -x '*.map'`；确保 zip 根直接是 `index.html`，无 `node_modules/`、`.git/`、`*.map`、`vite/webpack` 配置、`dev.html`、`single.html`、`.squeeze.tmp.js`。
- `node docs/xhs-spec/scripts/audit_artifact.mjs ./xhs-candidate.zip`：zip ≤10MiB（ERROR 门禁）；`unzip -l xhs-candidate.zip` 核对根结构与文件类型白名单（`.html/.css/.js/.png/.jpg/.jpeg/.gif/.webp/.svg/.woff/.woff2/.json`；`.glb` 仅在 §4.1 平台确认后保留）。

**步骤 7｜功能与真机验证（交付前必做，浏览器直跑不算验收）**
- 创服平台模拟器上传同一 zip：部署成功（无「部署失败」）、完整功能走查。
- **Android 真机与 iOS 真机分别扫码验证同一产物**（`SKILL.md` 强制提醒）：冷启动/加载与失败兜底、WebGL2 渲染与降级、纯触屏多点触控（转向+漂移+手刹/氮气同时）、横屏引导与安全区/宿主按钮避让（`19c_xhs.js` getWindowInfo/gutters）、陀螺仪失败回退触摸、三山各一局、**六项玩法逐项不回归**、拍照→存相册/发笔记、（授权时）排行榜上榜/读榜与未授权 `1005`/未内测 `10003`/低版本/无 `window.xhs` 的降级、断网核心可玩、存储不保证持久下的设置/时长表现。
- 记录构建命令、目标、zip 哈希与体积、未测项；无真机数据时标「性能/兼容性未实测」，不宣称帧率或真机合格。

---

## 4. 风险与不可行项

### 4.1 硬卡死（本地规范明确、包内无合规绕过）

1. **内联 `<script>` 单文件不能直接部署**：容器 `script-src` 无 `unsafe-inline`，`snow-racer-single.html` 整个游戏在一个 inline `<script>`（`template.html` 约 699–720 行）。直接当 zip 根 `index.html` 会「页面渲染但 JS 不执行」/部署失败。必须外置经典 `app.js`、事件 addEventListener、相对路径、无 module。
2. **禁用 API 不得有调用/残留**：当前产物实测含 `new Worker`、`new WebSocket`、`navigator.clipboard`、`requestFullscreen`、`DeviceOrientationEvent`、`fetch(`、`importScripts`、`fonts.googleapis.com`、`/*web{*/` 标记（见 §3.3 token 扫描）。`device-capabilities.md` §6 要求删除或改替代；缺失的 `tools/build-xhs.js` 需取回或重建。eval/new Function/WebAssembly/iframe/`window.open`/`a[download]`/target=_blank/geolocation 等同理。
3. **zip 硬门禁与结构**：zip ≤10MB（审计 10MiB）、`index.html` 在 zip 根且不多套目录、仅白名单后缀、无 node_modules/map/构建配置、无任何外部 `http(s)` 资源、脚本经典外置。
4. **大 base64 / 运行时解压藏数据**：单条 base64 解码 >1MiB 必须改独立包内文件，且不得用改后缀/运行时解压字符串规避。现车模 data URI 解码 5.68MiB、两张 vista 各约 1MiB，`pack_single.mjs` 的 gzip+base64+atob+fflate 正是 `performance-budget.md`/`asset-size.md` 点名的反模式。

### 4.2 可以谈 / 需在线文档 + 创服后台 + 真机裁决（冻结基线未最终明确）

1. **车模交付形态（最大不确定项）**：`zip-artifact-spec.md` §2 后缀白名单**没有 `.glb/.bin/模型/音视频`**（但 `device-capabilities.md`/`js-api.md` 又允许打包音视频与媒体文件，`asset-size.md` 让「先核对容器允许的来源及后缀」，`asset-delivery.md` 提到平台资源托管 §2.7/9.53.3+ 但明确「不扩大后缀、联网或 CSP 权限」）。三条可能路径都需平台/真机确认：(A) zip 实际接受 `.glb` 或二进制、包内同源本地 `fetch`/文件 API 可读；(B) `window.xhs.miniTool.readFile` 能读包内资源（现文档只写 `userDataPath` 持久目录，未明确安装包根）；(C) 平台托管覆盖大资源。若都不成立，完全离线合规的兜底只有**构建期大幅减面后仍需解决后缀**，或**程序化简模/去车模**（视觉取舍，owner 拍板）；不能靠改后缀或拆 base64 规避。
2. **排行榜内测 + 头像昵称**：排行榜内测 9.51+、白名单 `10003`、`submitScore` 强制头像昵称授权（`1005`）；能力/权限能否申请、追加是否随新版本提审以后台/在线文档为准。代码 `off()` 已能隐藏降级，不是运行时硬阻塞，但表单、代码、审核三者要一致。
3. **相册 scope 与存图/发笔记**：`saveImageToPhotosAlbum`/`postNote`/`writeTempFile` 是公开 JS API；表单「相册照片与视频」是否即写相册授权、不勾时存图是否失败，以后台权限说明/在线文档为准（代码已有「没能存到相册」降级文案）。
4. **陀螺仪**：`startGyroscope/onGyroscopeChange`（9.50+）在表单无对应传感器/运动权限项；代码特性检测 + 触摸回退，是否需补声明以后台为准。
5. **游戏类目资质 go/no-go**：竞速 3D 小工具提审可能要类目资质（软著/版号等），若小工具游戏类目走不通，备选是「小红书小程序」（能力更完整但账号/云榜/工作量显著更大），见 `docs/XHS-PLAN.md` P0-3。这不是改代码或填表能解决的。
6. **存储持久性**：`setStorage/getStorage` 需 9.46+，小工具数据按工具隔离且不保证永久；`js-api.md` 规定 localStorage/IndexedDB/Cookie/Cache 仅允许一次性迁移到 XHS Storage，不能当持久替代。本地最佳/设置/时长在清缓存或换设备后可能丢（时长榜已用平台 `getMyRank` 做下限兜底，`19b_rank.js` `load()`）。

### 4.3 对 `docs/XHS-PLAN.md` 的一处修正

`docs/XHS-PLAN.md` §1.3/§2-P0-1 称「`.glb` 不能作包文件……必须继续以 base64 字符串内联在 `.js` 里（现有 data URI 方案正好合规）」。按本次细读的 `performance-budget.md` §1/§3（单条 base64 解码 >1MiB **必须改成独立包内文件**、>100KiB 即提示）、`zip-artifact-spec.md` §3/§6（静态资源不得转成长 base64 塞进源码、自检要求）、`offline-h5-performance/asset-size.md`（不要用运行时解压/改后缀把大数据成本挪到启动阶段），**「5.68MiB gzip 车模 base64 内联 + 运行时 atob/gunzip」不能称为「正好合规」**：它同时踩大 base64 与运行时解压两条。它在「`.glb` 不在后缀白名单 + 本地二进制加载未明确」的现实下是**可运行的权宜方案**（`.js` 后缀合法、经典脚本、无 fetch、fflate 纯 JS 无 WASM），zip 也能压到 ~8.95MiB，但属于需要平台确认/提审说明的**例外**，而非规范推荐路径。规范推荐的「独立包内文件」对图片（`.jpg`）已明确可行且代码已就绪；对车模这个二进制模型，独立文件的后缀与加载方式正是 §4.2-1 要平台裁决的缺口。

---

## 5. 待在线核验清单（本地冻结基线回答不了的）

1. 在线文档（授权获取 `miniapp-sandbox.xiaohongshu.com/minitool/doc`）当前版本 vs 本地 `js-api.md`（2026-10-30）/`SKILL.md`（1.11.1）：新增/变更的 API、权限、后缀、包体与托管规则。
2. zip 实际上传硬上限（10MB 十进制 vs 10MiB）、文件数、是否服务端强校验后缀白名单（`.glb/.bin/模型/音视频`）。
3. 包内本地资源加载：同源 `fetch('./assets/...')`/XHR 是否被 `connect-src` 允许（尤其二进制模型）；`miniTool.readFile` 能否读安装包目录；平台资源托管（§2.7，9.53.3+）覆盖范围与是否改变上传包校验。
4. 表单权限映射：「相册照片与视频」是否覆盖 `saveImageToPhotosAlbum` 写相册与 `postNote` 配图；陀螺仪 `startGyroscope` 是否需要单独权限/能力；排行榜内测申请、头像昵称授权、能力/权限追加是否随新版本提审。
5. 游戏/竞速类目资质（版号/软著）与小工具是否接受该类目。
6. 缺失工具链 `tools/build-xhs.js`、`tools/fetch-xhs-fonts.js`、`tools/check-native.js`、`xhs/fonts`、`data/` 能否从上游正式工作区取回；取不回则按 `zip-artifact-spec.md` + 本规划 §3 重建最小 XHS 构建。

> 交付提醒（`SKILL.md` 强制）：任何候选 zip 都需先在**创服平台模拟器**完整验证，再分别用 **Android 真机与 iOS 真机**扫码验证同一产物；普通浏览器直接打开的结果不作为小工具功能/兼容性/验收依据。本轮仅规划与新增本文档，未改代码、未打包、未 commit。

---

## 6. 对「先做最小合规包试部署」提议的裁决与门控顺序（2026-12-12 同日追加）

> 本节针对另一位执行者提出的下一步——「先按 zip-artifact-spec 重建 `tools/build-xhs.js`，做一个只满足 ①index.html+外置经典 app.js 满足 CSP、②禁用 API grep 清零、③zip 根结构正确 的最小包；体积先不压、车模按现状内联；拿这个包去创服后台传一次看能否过部署，过了再谈减面和画质」——给出书面裁决。**本节为追加规划，仍未改任何 `src/`、构建脚本或代码，未打包、未 commit。** 与 §3 步骤 0–7、§4.2/§4.3、§5 结论一致，只记录同意/反对、门控判定与失败去向，不重复全部论证。

### 6.1 裁决：方向对一半；「三件事 + 车模内联 + 过部署再谈」这个具体做法反对

**同意的直觉**：尽早用一次真实上传 / 在线文档换本地给不了的外部答案（U1 车模交付、U2 类目资质、U3 体积口径）；在 go/no-go 未明前不投几何减面、WebP、字体子集等优化。①CSP 外置经典脚本、③zip 根结构、以及大部分 ②禁用 API 清理（Worker/WebSocket/clipboard/fullscreen/DeviceOrientation/外链字体等）本就是任何 XHS 包都要做的，做了不浪费（见 §6.4）。`tools/` 整个缺失（`package.json` 的 `build:xhs`/`check`/`start`/`motion` 分别指向不存在的 `tools/build-xhs.js`、`check-native.js`、`serve.js`、`motion/run.js`；`xhs/`、`data/`、`node_modules/` 也缺），重建独立 XHS 产物线本就是 §3 步骤 1 的既定项。

**反对把「只满足三件事、车模按现状内联、传一次看能不能过部署、过了再谈减面画质」当成合规探针**，三条理由：

1. **它不是「最小合规包」，车模内联是已知违规，不是可暂存的中性选择。** 现状由 `pack_single.mjs` 把 `assets/car2.glb` gzip-9 后转成单条 `data:model/gltf-binary;base64,...`（base64 文本约 7.6MiB、base64 解码为 5.68MiB gzip、运行时 atob→`DecompressionStream`/fflate gunzip→`GLB.parse`，最终还原 9.82MiB GLB）。这同时踩 `zip-artifact-spec.md` §3「静态资源不得转成长 Base64 塞进源码」、§6 自检「单条 Base64 解码后 ≤1MiB」、`performance-budget.md` 与 `offline-h5-performance/asset-size.md`「不要用运行时解压、大 Base64 或全量同步解析把成本挪到启动阶段」。§4.3 已修正 `XHS-PLAN.md` §1.3/§2「内联正好合规」的乐观判断：它是**可运行的权宜/例外**，不是规范推荐路径，更不能称「合规」。

2. **这个实验混了变量，而且恰好不验最大的未知 U1；②grep 清零与车模交付是同一个决定，不能「车模先不管」。** 车模有两条互斥加载路径（`src/08_skier.js` `carTry()`，约 1690–1719 行）：`CAR.url` 是 `data:` URI 时走正则取 base64→`atob`（1706）→按 gzip 魔数 `0x1f8b`（1710）`unzipTo`（`DecompressionStream`→fflate，1676–1688）→`GLB.parse`，**不调用 fetch**；否则 `GLB.load`（1716）→ 全仓唯一的网络 `fetch(`（`src/01b_glb.js:458`）加载外置 `assets/car2.glb`。于是：
   - 车模按现状内联时运行时确实无 fetch，grep 清零可靠删掉/门控 `01b_glb.js:458` 外置分支做到——但这既保留违规大 base64，又**完全没测** `.glb` 后缀 / 包内本地 fetch / `miniTool.readFile` / 平台托管（U1，§4.2-1）哪条通。「部署过了」只说明服务端体积门与可能的 CSP 接受了内联包，不证明合规外置车模可行，反而容易把例外当放行、带着 1MiB 违规与低端机 atob+gunzip+9.82MiB 解析的启动/内存峰值发版。
   - 若要验合规外置车模（U1 的 A 路径），就必须**保留**一条包内二进制加载（同源本地 `fetch('./assets/car2.glb')` 或 `miniTool.readFile`），而通用「fetch grep 清零」会把它当网络请求误删；本地同源 fetch 是否被容器 `connect-src` 允许、`readFile` 能否读安装包根（现文档只写 `userDataPath`），正是 U1 未裁决项。所以「先把②绝对清零、车模以后再说」不是车模中立的稳定目标。
   - 注意 grep 要按**调用模式**（`fetch(`、`new Worker` 等）扫产物：裸 `fetch` 在 `src` 里还有约 30 处是 WebGPU 纹理采样类型字符串（`textures:{ tH:'fetch', ... }`、`sampleType`），不是网络调用，朴素 `grep fetch` 会误伤渲染器、违反六项玩法/渲染不退化约束。

3. **「过部署」是最弱的一道门，「过了再谈减面和画质」认错了触发信号。** 创服后台/模拟器「部署成功」主要证明上传校验与容器能加载，**不等于** Android+iOS 真机同包可玩、六项玩法不退化、车模解码/内存/冷启动可接受（§3 步骤 7、`SKILL.md` 强制：普通浏览器直跑不算验收），也**不等于过审或类目资质通过**——版号/软著等资质常在**提审/发布**环节才卡，开发版部署可能根本不触发（§4.2-5、`XHS-PLAN.md` P0-3）。几何减面也不只是「画质」：它是低端安卓运行时内存/解析白屏峰值与 zip 十进制余量的主杠杆（§2.3 P1）；但其投入时机应由 **U1 裁决 + U2 资质 go + 真机冷启动/内存数据**共同触发，而不是服务端一句「部署成功」就默认不需要、或盲目提前做。

**本地 audit 的 PASS 不能给该提议背书。** `docs/xhs-spec/scripts/audit_artifact.mjs` 对 zip **只查文件大小**（`ZIP_LIMIT=10*1024*1024` 硬 ERROR、2MiB 推荐 WARN），对解压目录只查 HTML/CSS/JS/JSON 单文件 >2MiB、合计 >5MiB 的 WARN；**不查** index.html 是否在 zip 根、后缀白名单、内联 `<script>`、base64 体积或禁用 API（脚本末尾 NOTE 自述 "checks zip size only; artifact contents must be audited before packaging"）。实测 9,397,627 字节（8.96MiB）那个 zip 的「PASS + 一条 2MiB WARN」仅表示体积落在 2–10MiB；若它是直接把 `snow-racer-single.html` 压进去，根目录是 `snow-racer-single.html` 而非 `index.html`、且整游戏在一个 inline `<script>` 里，audit 照样 PASS，真实容器却会「页面渲染但 JS 不执行」。这条 PASS 与「三件事是否完成 / 是否可部署」无关。

### 6.2 建议的执行顺序：门控 0–4，每步写清通过 / 失败 / 去向

> 总原则：外部能回答的 go/no-go（U1/U2/U3）用最便宜的探针先换，不要先重建完整工具链再一次性上传混变量的 9MB 包；「做了不浪费」的结构改造可与探针并行，但车模最终交付、减面、提审分别等对应裁决。区分两类上传：**开发版/模拟器上传是低风险可逆探针；正式提审/发布是外部可见、较难撤销的动作，必须 owner 明确放行，不在「传一次看部署」范围内。**

- **门控 0｜在线文档 + 授权会话的书面 go/no-go（不改代码，最先做；令牌有时效）。** 用已打通的 redapp CLI 1.0.6（scope=`base_info,skill_publish`；访问令牌 2026-12-12 13:00 到期、刷新令牌到 2027-06）先刷新/重新授权，拉取在线小工具文档（`miniapp-sandbox.xiaohongshu.com/minitool/doc`，在线契约优先于本地 2026-10-30 冻结基线），逐项核对 §5 清单：后缀白名单是否含模型/二进制/音视频；包内同源本地 fetch 与 `miniTool.readFile`（能否读安装包根还是仅 `userDataPath`）；平台资源托管 §2.7/9.53.3+；zip 真实口径（10MB 十进制 vs 10MiB）与服务端是否强校验根 index.html/内联/base64；游戏/竞速类目资质（版号/软著）与小工具是否开放该类目；能力/权限追加是否随新版本提审。
  - **通过**：一页带文档出处的 go/no-go；文档沉默项明确标「必须探针」。
  - **失败/分支**：若 U2 类目资质是当前无法满足的硬阻断 → **停止 XHS-zip 产品线投入**，评估「小红书小程序」或 web 备选（`XHS-PLAN.md` P0-3，工作量显著更大）；zip 专属打包改造会作废（但 `src/` 玩法、web 构建、禁用 API/ES2017 清理作为通用 web 卫生仍可留），所以 U2 必须在重建 `tools/build-xhs.js` 之前先有结论。仅 U1 车模未定则继续，车模保持「探针/开发回退」，不做发布赌。

- **门控 1｜最小合法空壳包探部署、校验器与资质阶段（极便宜，隔离流水线 + U2/U3）。** 做一个 <100KB 的合法 zip：根 `index.html`（完整骨架、viewport-fit、`lang="zh-CN"`、charset）+ 一个外置经典 `app.js`（无 inline/module/import、零禁用 token、无大资源），上传到创服后台/模拟器的**开发版**（**不提审**）。观察服务端真实返回：是否要求根 index.html、报不报后缀/CSP/体积、类目资质在开发上传还是提审才要求、体积口径。
  - **通过**：开发版部署到模拟器、无结构/CSP 报错，类目/资质路径与所需材料和阶段明确（开发不要求，或提审要求已知）。
  - **失败/去向**：按服务端原始错误分流——结构/CSP 错 → 直接喂给门控 3 的模板/构建修复；资质硬卡 → U2 no-go，走门控 0 分支；体积/口径提示 → 实证 U3。**不得把「开发部署成功」解读为可提审或资质通过。**

- **门控 2｜车模交付定向探针（U1，单变量；原提议跳过的关键实验）。** 第二个极小 zip，唯一变量是二进制交付：放一个很小的合法 `test.glb`（或 `.bin`），`app.js` 在屏幕上依次尝试并渲染成败：(a) 同源包内 `fetch('./assets/test.glb')→arrayBuffer`（**该探针故意含本地 `fetch(` token，是诊断包、不是可发布的 grep 零包**——目的正是区分「联网 fetch 禁止」与「包内同源本地读取」，测容器 CSP 是否放行）；(b) 若被拦，`window.xhs.miniTool.readFile` 读包内路径（确认其根是安装目录还是仅 `userDataPath`）；(c) 平台托管 §2.7 若适用。同时看上传校验是**服务端后缀拒绝**还是仅运行时拦截。
  - **通过/裁决**：上传接受后缀 **且** 模拟器/真机至少一端能加载字节，三条交付形态中恰好一条被端到端确认。据此定车模：走该外部形态，构建期减面（§2.3 P1，保留节点名/层级、`steering_wheel` 与 `CAR_EXHAUSTS` 尾焰锚点、CC BY 4.0 署名），去掉 gzip+base64+atob+gunzip 与不再需要的 fflate。
  - **失败/去向**：后缀被拒且本地 fetch/readFile/托管都不通——**不改后缀、不拆 base64、不运行时拼接**（规范明确禁止）。完全离线合规的剩余路径只有：平台**明确书面接受**的白名单文本/数据形态（`.json`/`.js` 受「小型数据、非大型数据库」与 2MiB/5MiB 文本 WARN 约束，大体积几何文本化通常更大更慢，需平台确认而非自行改名），或**程序化简模/去掉精细车模**（视觉与 owner 拍板；六项玩法、车辆物理、三山/计时赛不退化）。减面**不解决 `.glb` 不在白名单**，只在外部二进制形态已允许时同时降体积/内存。裁决回写 §4.2-1/§4.3。

- **门控 3｜重建 XHS 构建与合规产物（「不浪费」的核心工程，可与门控 0–2 并行；仅车模最终分支等门控 2）。** 从上游 `huiskylabs/cold-smoke` 正式工作区取回 `tools/build-xhs.js`（及 `fetch-xhs-fonts.js`/`check-native.js`，若上游有），或按 §3 步骤 1–6 新建**独立 XHS 产物线** `dist-xhs/`；**不动**现有可用的 `build.js`/`pack_single.mjs` web/单文件线。内容：完整根 `index.html`；把 `template.html` 底部 inline 游戏脚本与字体 IIFE 移到外置经典 `app.js`（无 module/import/export/top-level await），删除 `template.html:713/715` 等 Google Fonts 联网加载器、走系统字体回退；三张 vista jpg 以 `assets/` 相对路径外置（`16_vista.js`/`16c_tianji_depth.js` 本就 `new Image(); img.src='assets/...'`，只是 XHS 构建不要跑 `pack_single` 的 base64 内联）；esbuild 加 `--target=es2017`（或 chrome61）+ 少量局部 API fallback；按 `device-capabilities.md` §6 对**产物 `app.js`** 清理/门控 Worker/importScripts、直接 DeviceOrientation、requestFullscreen/锁屏、WebSocket/EventSource/WebRTC、clipboard/execCommand、`a[download]`/blob/`target=_blank`/window.open、eval/new Function/WebAssembly、geolocation 等，以及 `01b_glb.js:458` 的**外部 URL fetch 分支**——但**保留** `08_skier.js` `carTry()` 的 data-URI atob+`DecompressionStream`/fflate 解码作为门控 2 裁决前的开发/回退，不盲删共享加载器、不改任何玩法数值。排行榜按 §1.5 决定构建期包含或排除 `19b_rank.js`（未授权/未内测运行时本就 `off()` 降级），表单、代码、审核保持一致。
  - **通过（全部针对 `dist-xhs`，不是 src）**：(1) `unzip -l` 顶层直接是 `index.html`、不多套目录、仅白名单后缀、无 node_modules/map/dev.html/single.html/`.squeeze.tmp.js`；(2) `audit_artifact.mjs` 对目录与最终 zip 均无 ERROR（zip ≤10MiB；>2MiB WARN 记录为「游戏代码、非数据库」，并清楚 audit 不证明 CSP/base64/API 合规）；(3) 对 `dist-xhs/app.js` 跑官方禁用清单（按调用模式，避开 WebGPU `'fetch'` 字符串误报）grep **零命中**，且无 http(s) 外链、无 inline script/onclick/javascript:、全经典脚本、引用资源都在包内；(4) 创服模拟器 + **Android 与 iOS 真机同一 zip**：冷启动/失败兜底、WebGL2 与降级、纯触屏多点触控、安全区/宿主避让、陀螺仪失败回退触摸、三山各一局、**六项玩法逐项不回归**、拍照→存相册/发笔记、（若含）排行榜 1005/10003/低版本/无 `window.xhs` 降级、断网核心可玩。
  - **失败/去向**：grep 零命中必须以删坏车模解码或玩法为代价 → 停下，区分「网络/禁用 fetch」与「包内本地读取」，只门控外部 URL 分支、保留 atob/平台允许的本地形态；真机「渲染但 JS 不执行」→ 经典脚本/相对路径/CSP 问题，修入口与 `<script src>`；车模解码失败或低端机冷启动/内存/白屏不达标 → 用真机数据触发 P1 减面 + P2 WebP + 资源外置（而非提前盲做），重打包重验；服务端体积口径与本地 MiB 不同 → 以门控 1/在线文档的 U3 实证为准，响应是减面/外置而非加资源。

- **门控 4｜提审/发布（外部可见，需明确放行）。** U2 资质路径明确、门控 2 车模形态落地、门控 3 模拟器与双真机全绿、表单/代码/审核一致（排行榜+头像昵称成对勾选或构建期排除 `19b`；相册 scope；不勾 AI）后才进入提审。正式提审/发布是较难撤销、他人可见的动作，不在「传一次看部署」授权范围内，需 owner 单独确认。

### 6.3 车模「规范自相矛盾」缺口怎么处理（回答原问题 3）

**先验证，不拿内联赌发布，也不改交付形式去规避。** 所谓矛盾本质是**冻结基线不完整**而非逻辑死结：§2 后缀白名单无 `.glb/.bin/模型/音视频`，但 §3 CSP 表、`device-capabilities.md`、`asset-size.md`、`asset-delivery.md` 又承认媒体/模型并要求「先核对容器允许的来源及后缀」「托管不扩大后缀、联网或 CSP 权限」，规范自身把裁决指向在线文档 + 创服后台 + 真机（zip §6「获取在线文档」、§4.2-1）。因此：

- **不用内联赌发布**：现状 gzip+base64+atob+fflate 是可运行的开发/回退（`.js` 后缀合法、经典脚本、无 fetch/WASM、fflate 纯 JS），但不是「正好合规」（§4.3），带 1MiB 红线、运行时 gunzip 与低端机峰值；若要作为提审例外，必须是平台明确接受 / 提审说明在案的**例外**，不是静默赌审核扫不出来。
- **不改成规避形态**：不改后缀（`.glb→.json/.js`）、不把一条大 base64 拆成多条 <1MiB 运行时拼接、不把几何大数组塞进 `.json/.js` 冒充小型数据——这些被 `performance-budget.md`、`asset-size.md`、zip §6 明确禁止，且文本化几何通常更大更慢。
- **先做门控 2 小探针拿干净裁决**；外部二进制（包内本地 fetch / readFile / 托管）都不通时，合规兜底只有平台书面认可的形态，或程序化简模/去精细车模（owner/视觉拍板，玩法与物理不动）。减面解决体积/内存，不解决后缀白名单，别把两件事混成「减面就合规」。

### 6.4 三件未定前哪些先做、哪些必须等（回答原问题 4）

**可先做、做了不浪费**（任何 XHS 包都需要，且多为可复用 web 卫生；唯一作废场景是门控 0 的 U2 no-go 后整体转原生小程序，故 U2 要最先裁）：

- 重建 `tools/build-xhs.js` 与独立 `dist-xhs/` 产物线，不碰可用的 `build.js`/`pack_single.mjs`；
- 根 `index.html` 完整骨架 + 外置经典 `app.js` + 删除 Google Fonts 联网加载器（系统字体回退）；
- 三张 vista jpg 作为包内 `assets/` 独立文件（代码已支持，仅 XHS 构建跳过 base64 内联）；
- esbuild `--target=es2017`/chrome61 与局部 API fallback；
- 与车模无关的禁用 API 清理（Worker/WebSocket/clipboard/fullscreen/DeviceOrientation/外链等）；车模保留 atob/fflate 回退，外部 fetch 分支留待门控 2；
- zip 根结构/白名单/排除垃圾的打包纪律，以及「audit（仅体积）+ 对产物 grep 零 + 资源引用核对」的可重复本地自检。

**必须等裁决**：

- 车模最终交付形态、几何减面、vista WebP、字体子集等重优化——等门控 2（U1）与门控 3 真机内存/冷启动数据；减面不解决后缀。
- 排行榜/头像昵称勾选与 `19b_rank.js` 构建期去留、相册/陀螺仪 scope 声明——等内测/资质与后台映射答复（运行时 `off()`/特性检测降级已就位，不阻塞包体）。
- 正式提审/发布——等 U2 资质 + 车模裁决 + 双真机通过，且需 owner 明确放行。

**U3（10MB 十进制 vs 10MiB）其实不阻塞**：当前实测 zip 9,397,627 B = 8.96 MiB = 9.40 十进制 MB，既小于审计硬门禁 10 MiB（10,485,760 B，余量约 1.09 MiB），也小于上传控件字面 10MB（10,000,000 B，十进制余量约 0.57–0.6MB）。audit 脚本硬编码 MiB 且只查体积；服务端真实口径仍以门控 1/在线文档为准，但拿到反证前现有包两种解释都过，工程不必停等，只需在车模/减面落地前不新增大资源、保留约 0.6MB 十进制余量。

---

## 7. 官方原文（2026-12-11 在线版）+ 随包 Skill 1.11.1 逐条核对，S2/U1 重排（2026-12-12 追加）

> 证据源：`docs/xhs-official/minitool-doc.txt`（去标签纯文本，行号以该文件为准；表格已与 `minitool-doc.html` 1170–1210 核对一致）、`docs/xhs-spec/`（minitool-zip-builder **1.11.1**，`skill-package.json`；冻结快照 2026-10-30，见文首）。本节只追加、不改前文；若 §4.2/§6.2/§6.3 的「待平台裁决」措辞与本节引用的 2026-12-11 原文有出入，以原文为准并在此直接修正。

### 7.1 五个缺口：逐条原文 + 结论

**1) 包内文件类型是闭合白名单，没有模型/二进制容器后缀。**
- 在线 420：「小工具包内**仅支持**以下文件类型：」；425–444 行仅 `.html` / `.css` / `.js` / `.png .jpg .jpeg .gif .webp .svg` / `.mp3 .m4a .aac .wav .mp4` / `.woff .woff2` / `.json`（HTML 1181–1208 同表）。**无 `.glb/.gltf/.bin/.ktx2/.wasm/.gz`。**
- 在线白名单**含音视频**（437–438「音视频资源，可随小工具 ZIP 包上传，通过包内路径引用」）。Skill `zip-artifact-spec.md` §2 表（73–80）漏列音视频行（只有 html/css/js/图/字体/json 六行），但其 CSP 表（`:94`）、自检（`:184`）、`device-capabilities.md:32` 仍允许媒体打包。**以在线原文为准：音视频允许；两版都没有模型后缀。** 这修正 §4.2-1「白名单没有…音视频」可能被读成音视频也禁——在线原文明确允许 `.mp3/.mp4` 等，缺的只是模型/二进制容器。
- Skill `offline-h5-performance/graphics.md:3`：「小工具 ZIP 白名单**未开放常见模型和纹理压缩容器后缀，也不开放 WASM**。」`asset-delivery.md:10`：「托管策略**不扩大后缀、联网或 CSP 权限**。」在线 480：「资源文件类型仍须符合 §2.6，页面仍不能直接访问外部服务或 CDN。」§2.7 的 `assets/` 外移只面向白名单图片/字体/媒体（488、2558）；把 `.glb` 放进 `assets/` 既不合法也不会被平台外移（`oss.md:11` 同义）。
- 审计脚本**不强制后缀白名单**：`audit_artifact.mjs:12,39` 只对 `.html/.css/.js/.json` 计体积，非文本（含 `.glb`）在目录审计被静默跳过；`:57-59` zip 审计只查 zip 字节，`:59` NOTE 自述「checks zip size only; artifact contents must be audited before packaging」。`audit_artifact.py:15,26,53-60,94` 同。audit PASS ≠ 后缀/CSP/base64 合规（与 §6.1-3 一致，补行号）。
- 改后缀/内容伪装被点名：`performance-budget.md:43`「不要通过**改后缀**或运行时解压字符串来隐藏大数据」；在线 2296「文件类型按实际内容检查，不只看扩展名或声明的 MIME，不自动修改 type」（保存图片语境，表明按内容校验姿态）。

**2) fetch / XHR：在线禁的是「对外联网」，同源包内 fetch 既未明文许可也未明文禁止；Skill 取最严「不使用 fetch」。**
- 在线 2388–2392（§4.2 网络请求行）：「fetch / XMLHttpRequest、加载外部图片/字体/媒体等网页**对外联网请求**。资源须完整放入上传包；§2.7 的资源外移与取回由平台和容器处理，**不开放页面直连 CDN**」；FAQ 2478–2480：「网页不能通过 fetch、XMLHttpRequest 等方式请求**外部服务**，线上资源也不能直接加载。页面、脚本、图片、字体和静态数据必须完整放入上传包……页面仍使用**同源路径**，不能直连 CDN。」；§2.6 361–364：「小工具页面不能直接访问外网……所有静态资源须完整放入上传包；下表"包内资源"按小工具**同源路径**引用……另按类型额外允许 `data:` / `blob:` 等内存来源。」表内同源加载示例都是 `<script>/<img>/<audio>/@font-face` 标签（370–412），**没有 fetch 数据行**；2441/2452 纹理「以同源路径加载」指 Image/纹理路径。
- Skill 更保守且**不区分同源**：`asset-size.md:14`「小工具方案**不使用 `fetch` / `XMLHttpRequest`**」；`device-capabilities.md:70` 把 fetch/XHR 整体列入不可用行为（替代：「所有资源打包在内，改本地相对引用」），`:119` 扫描清单 `fetch(` 必删；`zip-artifact-spec.md:105`「外部 CDN 一律加载不到，所有资源全部打包进小工具」。
- 唯一真实文本沉默点：白名单 `.json`（443–444「部分小工具需要读取本地配置数据」）除 fetch/XHR 外没有明显的运行时读取机制，而实际 CSP `connect-src` 未公开（CSP 由容器统管，`zip-artifact-spec.md:161` 禁自建 `<meta>`）。但**它不解锁车模**：`.glb/.bin` 非白名单，没有合法的同源二进制 URL；GLTFLoader/`GLB.load` 的 arraybuffer fetch（`src/01b_glb.js:458`）正是 Skill 要求删除的 token。结论：不能把车模建立在「同源 fetch 二进制可用」上；不依赖 fetch 的字节入口是内存数据（JS 字符串 / ArrayBuffer / `data:`）→ 已有 `GLB.parse`。

**3) readFile 作用域：持久工作区 `userDataPath`，不是安装包目录；包路径从不返回。**
- 在线 1135–1137：「文件和二进制数据使用文件系统保存。持久目录根路径由 `launchOptions.miniToolEnv.userDataPath` 提供；**请只在该路径后拼接相对路径，不要硬编码、解析或改写端上返回的文件句柄**。」；readFile 1155–1157「读取一个文件分片，返回 `{ data, bytesRead, eof }`」；1199「需要文件字节时才使用 readFile」；1201 usr 是本地工作区，卸载/清数据/包清理后可能丢。`js-api.md:61,240,247,272-273` 同义；文件系统 9.49+（在线 1131–1133）。
- 原文**没有**「readFile 禁止读安装目录」的否定句，但可寻址根唯一是 `userDataPath`，只读安装目录的绝对路径从不提供，也没有「包 → usr」拷贝 API。进入 usr 的字节只能来自 `writeFile/appendFile`（JS 已持有数据）、`saveFile`（临时文件移入）、`writeTempFile`（base64→临时路径，FAQ 2493–2495）或用户选择器——而选择器**仅图片/视频**（在线 2467「文件选择仅支持图片和视频，无论 accept 如何设置，此限制不可更改」；`device-capabilities.md:31`），选不到 `.glb`。故 readFile 不是包内车模交付通道；猜安装路径去 readFile 正是 1137 禁止的硬编码/解析句柄。文档未列能力不受支持（在线 2515–2517）。

**4) 运行时解压（fflate/gunzip）：在线能力清单无明文许可、也无明文禁止；Skill 有明文性能反对。**
- 在线全文无 fflate/gzip/inflate 运行时 API 或许可；「解压」仅见于 Skill 下载/安装（184）与构建期/解压后体积检查（2552、2562）。容器硬禁的是 `eval/new Function`（2394–2395）、WASM（2397–2398；Draco/Basis/KTX2 等 WASM 解码库 2443–2444、`graphics.md:3`）、外网与受限 Worker。纯 JS、无 eval/WASM 的内存解压在 CSP 层面未被点名禁止。
- 但随包 Skill（口令要求 AI 遵循的执行/审计规范，在线 183–185、2523）明文不鼓励：`asset-size.md:14`「**不要用运行时解压、大 Base64 或全量同步解析把成本挪到启动阶段**」；`performance-budget.md:43`「不要通过改后缀或**运行时解压字符串来隐藏大数据**，这只会把开销推迟到运行时」；`:25` 单条 Base64 解码 >1MiB「必须改成独立包内文件」、>100KiB 提示风险；`zip-artifact-spec.md:104,205` 同义。现有 gzip+base64+atob+`DecompressionStream`/fflate（`08_skier.js:1704-1714`）是**可运行开发/回退，不是「正好合规」**（维持 §4.3 修正；并补一层：在线清单本身未禁运行时解压，禁令来自 Skill 性能规范，两者层级不同）。

**5) Worker：在线 2026-12-11 已条件开放 classic Dedicated Worker（9.53+）；Skill 1.11.1 仍一概移除，存在版本差。**
- 在线 §2.8 538–539：「最低支持客户端 9.53。**仅支持 Dedicated Worker（`new Worker()`），不支持 SharedWorker 和 Service Worker**。」；544/385「仅支持上传包内的 **classic `.js`** 脚本。module Worker、外部 URL、`blob:`/`data:` 和运行时生成的临时脚本不可用」；547 每页最多 1 个、超出抛 QuotaExceededError、`terminate()` 释放；550 CSP 同容器、禁网络/动态执行/WASM、依赖预打包、禁追加脚本或子 Worker；553 隐藏 30s 回收、到期仍隐藏时新建抛 SecurityError、返回需重建；2446–2447 OffscreenCanvas+Worker 离屏渲染需 9.53+ 且目标内核支持，Android 产物仍须兼容 Chrome/WebView 61 + ES2017；2449–2450 SharedArrayBuffer 🔴；2361–2362 同。
- Skill 1.11.1（2026-10-30 冻结）仍写 `device-capabilities.md:55`「Web Worker、SharedWorker、Service Worker……移除，逻辑放主线程」、`:92` OffscreenCanvas+Worker 🔴、`:126` 扫描 `new Worker(`、`zip-artifact-spec.md:189` 自检「未使用……Worker」；Skill 内 9.53.3 只对应赞赏/关闭挽留/§2.7 托管（`js-api.md:37-38,411`、`asset-delivery.md:3`），未含 §2.8 Worker。按 Skill 自身优先级条款 `device-capabilities.md:6`「文档明确支持时必须优先使用」，在线明文条件开放应优先；但本地 grep/audit 在 Skill 更新前仍会标 `new Worker(`。**对车模：Worker 非交付必需**；离屏渲染在 Chrome61/内核门槛下不现实，纯解压/解析 Worker 也不消除 `asset-size.md:14` 反对的解压成本与 30s 回收/重建复杂度，不建议为车模引入。

### 7.2 S2（极小 test.glb 探针）裁决：取消

- 原门控 2（§6.2）想用一个极小 `test.glb/.bin` 探针包一次验 (a) 同源包内 fetch、(b) readFile 包内路径、(c) §2.7 托管、(d) 服务端后缀校验。2026-12-11 原文 + Skill 已把**规范层**结论定死：后缀不开放（420、`graphics.md:3`）、托管不扩权（480、`asset-delivery.md:10`）、readFile 根仅 `userDataPath` 且无包路径/拷贝/选择器（1135–1137、2467）、fetch 对外禁用且 Skill 口径不使用（2388–2392、`asset-size.md:14`、`device-capabilities.md:70,119`）。
- 再传故意携带 `.glb`（非白名单后缀）+ 本地 `fetch(` token 的诊断包，验的是「上传校验/运行时有没有漏拦」，**不是「是否允许」**；即使某客户端绿了，也是未文档化的实现容忍路径，不能作为可发布/可依赖形态，还会在官方上传管线留下故意违规记录；readFile 臂没有合法路径可试（猜路径违反 1137）。**故 S2 作为 U1 门控取消。** 门控 1 的合法空壳部署探针可保留（验 U2/U3/校验器），但不夹带已知违规文件。
- 唯一残留真实模糊是「同源 fetch 白名单 `.json` 是否被 `connect-src` 放行」（7.1-2），它不解锁车模、Skill 又要求不使用 fetch；若要用**完全合规**的极小包（白名单 `.json` + 同源 fetch/XHR，无违规后缀）满足经验确认可以做，但对 U1 结论无影响、优先级低。车模真实验证改为合规内存路径在门控 3/双真机做（§3 步骤 7），不是 S2。

### 7.3 U1 车模交付重排：原文约束下的可行形态、代价、推荐

**资产复核**（`assets/car2.glb` 与 `dist/assets/car2.glb` 一致）：10,302,232 B = **9.825 MiB**；glTF 2.0、generator glTF-Transform v4.5.1；51 mesh / 58 node / 153 accessor / 52 bufferView / 17 材质 / 1 个无 uri 内嵌 BIN（10,260,748 B）；**无 images/textures 键、无 Draco/KTX2/meshopt/extensions**（首次解析报 `images=1` 是 PowerShell `@($null).Count` 把 null 包成 1 的误报，已用 JSON `Contains` 复核为 False；§2.2「无内嵌贴图、无 Draco」正确）。材质为 Leather_red / Taillight_Glass / plastic_gray / metal_gray / Projector_Glass / Turn_Signal_LED 等因子/PBR 材质，**无贴图可抽**，体积几乎全是几何（约 30 万级顶点）。现有零依赖加载器 `src/01b_glb.js` 已有内存入口 `GLB.parse(arrayBuffer)`（`:6` 注释、`:341-455`），网络 fetch 仅 `GLB.load` 一处（`:457-461`，fetch 在 `:458`）；`08_skier.js` `carTry()`（1690–1719）已有 data: base64→atob→（gzip 魔数 `0x1f8b` 时 `unzipTo`/DecompressionStream/fflate，否则直接）`GLB.parse` 的**无 fetch 分支**。

**形态 A（推荐目标）：构建期瘦身 + 经典分片内嵌 + 内存 parse；不 fetch / readFile / 运行时解压 / WASM / Worker。**
- 做法：Node 构建期用 glTF-Transform/gltfpack/meshoptimizer 减面/weld/量化，输出**普通未压缩 GLB**（禁用 Draco/meshopt/KTX2 运行时解码——WASM 禁，2397–2398、2443–2444、`graphics.md:3`；若用 `KHR_mesh_quantization` 纯整数属性 + decode matrix，需在自研 `01b_glb.js` 补反量化，或构建期直接输出精简未量化 GLB）；删未用 UV/节点/材质，目标二进制 **base64 解码后 ≤1MiB**（`performance-budget.md:25` 硬线；现 9.825MiB 约 10 倍差距，§2.3 P1 的 35–45% 估计仍有 2–3MB，需更激进减面/量化，并以一次构建 spike 实测可达体积）。保留节点名/层级、`steering_wheel` 与 `CAR_EXHAUSTS` 锚点坐标系、CC BY 4.0 署名（`08_skier.js:1447-1450,1721-1729`）。精简 GLB 以 base64 放**延迟加载的经典 `.js` 分片**（非入口；官方 §7.3 2583–2604 给了包内经典异步分片 / webpack jsonp 模式，同源外链 classic script 允许，370–373；不得 module/blob/data 脚本或 eval），运行时 atob→`GLB.parse`（走 1712–1713 非 gzip 分支），首屏后/进比赛时再加载。
- 代价：体积——车模 zip 条目从 deflate 5.68MiB 降到目标 <1MiB，整包远离 10MiB、靠近 2MiB 建议线；画质——减面/量化/去 UV 有可见损失，近景拍照与光滑车身、尾管/方向盘锚点需真机对比验收；工作量——中高（构建优化脚本、可能的解析器量化支持、延迟分片接线、重建缺失的 `tools/build-xhs.js` XHS 产物线，§3 步骤 1/门控 3）。风险——①≤1MiB 与可接受画质可能冲突，而 >1MiB 时规范给的「必须改成独立包内文件」（`performance-budget.md:25`）对模型**无合法后缀可落**，这是规范未闭合的真缺口，只能靠进一步瘦身/简模或平台书面例外；②base64-in-.js 仍在 >100KiB 风险与 `asset-size.md:14`「大 Base64、启动成本」边缘，用延迟分片 + 非首屏解析回应并在提审说明记录，**不能称其为规范推荐的独立文件路径**；③动态分片必须同源经典脚本，不碰 blob/data/module；④真机 WebGL2/性能未实测（引擎是 WebGPU+WebGL2 双后端，`01_gfx.js:1-2,140,316`，容器走 WebGL2，Chrome/WebView 61 含 WebGL2；车模 parse 与后端无关）。

**形态 B（现状，仅开发回退 / 书面例外）：gzip+base64+atob+fflate/DecompressionStream**（`08_skier.js:1704-1714`）。在线清单未明文禁运行时解压，但 Skill `asset-size.md:14`、`performance-budget.md:43,25` 明确反对大 base64 + 运行时解压/藏体积；现解码 gzip 5.68MiB 远超 1MiB。Worker 解压受 §2.8 有条件允许但 Skill 1.11.1 仍扫 `new Worker(`（版本差），且不消除解压成本/后缀问题，OffscreenCanvas 渲染在 Chrome61 不现实。**不作 U1 目标**；A 落地与双真机验证前保留为开发回退，不盲删共享加载器。

**形态 C（外部二进制通道：包内同源 fetch / readFile / §2.7 托管 / 改后缀）**：按 7.1-2/3/4 与在线 480、2296、`asset-delivery.md:10`、`performance-budget.md:43`，当前原文下均非合规交付形态；S2 取消（7.2）。同源 fetch 白名单 `.json` 的 CSP 沉默不解锁模型。若未来平台**书面**开放模型后缀/同源二进制读取或给例外再重启，属门控 0/4 平台裁决，不自行探针或改名。

**形态 D（合规兜底，owner/美术拍板）：程序化简模**（代码生成几何、无二进制）**或白名单图片精灵 / Canvas 2D**（`performance-budget.md:121`：核心不依赖 3D 时默认 DOM/CSS/Canvas2D）；玩法/物理/三山/计时赛不退化，替换 `08_skier` 车模装配与尾焰/方向盘锚点；若仍派生自法拉利资产保留 CC BY 署名。体积/风险最低，视觉与装配工作量变化最大；A 的体积/画质或例外谈不拢时启用（§6.2 门控 2 失败去向、§6.3 已列）。

**推荐**：以 **A** 为目标，但先做一次构建期减面/量化 spike，证明能到 ≤1MiB 且锚点/画质可接受；**B** 仅作开发回退保留；不做 C 与 S2 二进制探针；**D** 为兜底。减面解决体积/内存，**不解决后缀白名单**——不要混成「减面就合规」（维持 §6.3）。

### 7.4 改写口令是否影响方案

- 在线 12：「创作或改写小工具时，请先复制小工具上传页提供的完整改写口令，交给 AI 助手按口令执行。」；182–185：「完整复制当前口令并发送给工作区内的 AI 助手。AI 助手须按口令下载对应版本 Skill、解压到指定目录、读取 SKILL.md，再对当前产物进行校验、修复和打包……**本能力清单用于解释容器边界，不能代替上传页口令，也不要沿用手工保存的旧口令**。」；FAQ 2461–2463「不要只把本页能力清单当作改写提示词」；2523「出码和打包时使用上传页口令加载当前版本 Skill」。
- 口令是**流程/版本钉住机制**，不扩大后缀、不开放 fetch/readFile/托管或改变 Worker 条件，故**不改变 7.1–7.3 的技术结论与 U1 形态排序**。但它是官方规定的出包/提审前置：本地 Skill 为 1.11.1 / 2026-10-30，在线原文更新 2026-12-11，已见至少两处版本差（Worker：Skill 一概移除 vs 在线 §2.8 9.53+ 条件开放；音视频：Skill `zip-artifact-spec.md` §2 表漏列 vs 在线 437–438 明确允许）。实际打包/提审前，需由有上传页登录态的人去创服上传页「第一步」复制**当前**口令（我无法代取），跑一遍当前 Skill 拉新审计/检查清单；旧口令与旧 Skill 快照不要沿用。在那之前，技术裁决以本节引用的 2026-12-11 在线原文 + 本地 22 份规范为准，Skill 更严或滞后处已逐条标注。
