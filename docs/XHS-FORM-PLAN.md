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
