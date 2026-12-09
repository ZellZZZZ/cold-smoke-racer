# 整合规划：22 段节拍赛道 + 动态门线校准 + 分叉—汇合

> 日期：2026-12-09　｜　性质：**整合规划（本任务只读代码，未改任何 `src/`）**
> 输入：`docs/AGY-TRACK-DESIGN.md`（纵向节拍/38 门/走廊/M1–M12，下称**设计稿**）、`docs/AGY-TRACK-BRIEF.md`（硬约束，下称**需求书**）、`docs/TRACK-BREAKTHROUGH-2026-12-09.md`（方向一：分叉—汇合，下称**突破稿**），并逐条核对了 `src/03_course.js`、`src/92_rings.js`、`src/99c_car.js`、`src/99e_race.js`、`src/19_ui.js`、`src/00d_par.js`。
> 行号是当前工作区快照（main `9d89b04`），会漂移；**以函数/符号名为准**。
> 硬边界：不改 shader、不加美术资产；不退化漂移 β20–35° / 腾空评分 / 氮气半槽 / 四档天气 / 38 门漏门 +2s / 出界回中 +2s；**难度系统已删，不复活**（不把新数据接回 `tdiff/ringdiff/TERR_LV` 缩放）。

---

## 1. 阶段划分与顺序论证

总顺序：**阶段 0 探针基线（只读）→ 阶段 1 骨架 → 阶段 2 门线/跳台校准 → 阶段 3 分叉—汇合**。

为什么是这个顺序：

1. **骨架是门线与跳台的空间基准。** 门的 s、跳台的 `ds`、终点 `sE` 全部挂在「每段 `s0/len`」上。冲突 ②（sec 算不准 6000m）、①（wind 单位）、③（hw 下限）、⑥（终点下标）不先解决，设计稿 §4 的 38 门 s 表和 J1/J2/J3 跳台 s 就没有稳定参照，门线校准无从吸附。
2. **门线/跳台校准必须在分叉之前。** 突破稿方向一的「每分支独立门线 + 汇合门组」是在现有单线门系统之上加一层；必须先让单线 `carRoutePlan()` 的 38 门、漏门罚时、可达性（M8/M9）和跳台落地（M6）在新 22 段上正确。分叉复用的三线 merge（`jumpZones`）也依赖阶段 2 把写死跳台改成相对定位。
3. **分叉风险最高、改动量中—大，放最后。** 它改变赛道拓扑（突破稿原话「唯一真正改变空间拓扑」），但只在骨架与门线 M1–M12 全绿后才开工；且第一站选在低 T、宽走廊、已有 merge 基础设施的跳台段（见第 4 节），不碰四个窄峰技术段。
4. **阶段 0 零风险且提供校准基准。** 设计稿 §0 自己标注「未读 src、数值为推算，落地以探针实测为准」；先量现状（旧 12 段 s0/len、`lineEnd()`、`carRoutePlan().rings`、各段 hw、跳台 feat、`carLimNorm`），后续每阶段才有回归对照。

明确**不做**的事：评审稿 `docs/REVIEW-2026-12-09.md` 的 P0-2「合并三套选段状态机」、P1-2「统一 route/非 route 弯道模型」属于架构重构，与本规划的节拍/门/分叉目标无直接依赖，**本次不做**，避免范围蔓延与随机流错位风险。比赛在 `deal()` 随机段生效前已于 6000m 冲线，`routeType()` 回写 `dealt/hand`（`03_course.js:183`）对计时赛无实际影响。

---

## 2. 每阶段改动清单（文件 / 函数 / 新数据结构 / 数值来源）

> 本规划只描述**未来实现**要改什么；本次落盘的只有本文档。

### 阶段 0：只读探针基线（不改 src）

- **手段**：`npm run build` 后用 `?dev` 控制台的只读运行时钩子（`Course.ROUTE`、`Course.segs`、`Course.segAt(s)`、`Course.at(s,pc)`、`Rings.carPlan()`/`Rings.PLAN`（若已导出）、`Game.s`），或在会话 scratchpad 写一次性只读探针加载构建产物；**不在 `src/` 加文件**。注意 `package.json` 引用的 `tools/ring-expert.js`、`ring-reach.js`、`jump-air.js`、`ring-plan.js` 在本工作区不存在（`tools/` 目录缺失），不能依赖。
- **探针转储**：每段 `idx/type/s0/len/st.wind/lam/hwMin/bankK`；`lineEnd()` 的 `sE` 与 `segs[12].s0`；`carRoutePlan().rings` 的 `{s,u,role,r}` 与 `corners` 数；`Course.feats` 中 kicker 的 `{s,u,sz,zone}`；每段 `Course.at(s).hw` 与 `carLimNorm(c)`；按 250m 窗算 `minR/T`、hw p95/max、速度分布。
- **产出**：一份基线表（建议存 scratchpad，不进 src），记录旧 HOME 种子与至少 1 个其它种子的差异，作为冲突 ②⑤ 的实测证据与 M1–M12 回归前值。

### 阶段 1：骨架——22 段、单位、长度、宽度、终点（冲突 ①②③⑥ + bankK 语义）

**主文件 `src/03_course.js`**

- `ROUTE` 常量（`:154-167`，现 12 行）：扩成 **22 行**，数值逐行取自设计稿 §3 表（`AGY-TRACK-DESIGN.md:143-166`）：`type / L / wind(度→弧度) / lam / hw 目标 / bankK / T`，段长 `L` 依次 300,200,300,200,250,300,250,400,150,250,300,350,250,300,250,300,300,300,300,250,250,250（合计 **6000**）。`type` 序列：bowl, ridge, corridor, glade, rollers, steeps, kickers, gully, ridge, rollers, corridor, glade, kickers, gully, ridge, corridor, rollers, glade, kickers, steeps, gully, corridor。
- **新数据结构（ROUTE 行可选字段）**：
  - `len`（米，确定性段长）——解决冲突 ②，见下「长度模型」。
  - `hwSet`（绝对 authored 走廊半宽，米）——解决冲突 ③，见下「宽度机制」。
  - `wind` 仍为**弧度**（沿用现字段，不新增度数字段，避免双单位）；`bankK` 写**绝对值**（见下）。
  - 保留现有 `type/lam/bias/U/enc/shape/kind`；`sec` 在有 `len` 后不再作为长度依据（可留作注释或删除，二选一，不参与计算）。
- `planTo(sEnd)`（`:236-299`）：
  - 长度模型 `:260` 与 `:266`：现状 `len = seg0?590 : SEG_PACE[type]*(27+rng()*6)`，再 `if(st.sec && C.segs.length) len *= st.sec/30`。在 `:275` 之后（`st/freeSt` 两块处理完）加一行**覆盖**：`if (st && st.len != null) len = st.len;`（对 seg0 也生效，以把开场 590 改为设计 S1 的 300）。**保留 `:260` 的 `rng()` 调用与 `:256` 的 `v()` 调用顺序不变**——只覆盖数值、不删随机抽，避免移动后续地形/种子随机流。
  - 宽度机制 `:269` 与 `:274`：现状 `if(st.hwMin) p.hw = Math.max(p.hw, st.hwMin)`（下限）。在其后加 authored 绝对/上限处理，例如 `if (st && st.hwSet != null) p.hw = st.hwSet;`（在 `:256` 的 `p.hw*=v()`、`:257` LV、`:259` SLOPE_K 缩放**之后**执行）。`hwMin` 与 `FREE_CURVE`（`:170-181`）原逻辑保留给无尽自由段。
  - 选段 `:251` `C.segs.length < ROUTE.length ? routeType() : deal()` 与 `routeType()`（`:183`）**天然支持 22 行**，无需改状态机；`FREE_CURVE` 在 `st=null`（第 23 段起）按 type 接管（`:264`）。
- `headSeg(sg,s)`（`:187-198`）：**不改公式**。`wind` 弧度直接进 `:197` `st.wind*env*w`；注意 `:195` 与 `:268` 的阈值 `st.wind > 0.6`（≈34.4°）同时控制 `fk` 噪声混合与 gully 的 `gw/gAmp`（`:268`）。新表中 gully 行 S8/S14/S21 = 46/50/52°（0.80/0.87/0.91 rad）均 >0.6，走大弯 gully 分支；低风跑道行（5–24°）<0.6 走 `fk=0.35` 自然摆动——数据录入时逐行核对，不要误改阈值。
- `bankK` 语义（数值来源：旧 `ROUTE :155-166` + `FREE_CURVE :171-180`）：代码里 `bankK` 已是**绝对系数**，在地形烘焙 `:710`（`bkScale = stNow.bankK!==undefined ? stNow.bankK : 0.8`）、`:717`、`:719` 直接乘到雪壁/倾斜上，**没有运行时「现值」基线字段**。设计稿 §3 的 ×0.6/×1.0/×1.3/×1.6 是相对倍率（设计稿 P5 因未读代码而写「×现值」）。落地时在数据录入处**一次性换算成绝对值**：`bankK_abs = mult × ref`，`ref` 取同 type 旧 ROUTE/FREE_CURVE 的 bankK（corridor≈1.15–1.20、gully≈0.65–0.70、steeps≈0.85–1.05、glade≈1.10–1.15、ridge≈0.75、bowl≈0.80、rollers≈0.45–0.65、kickers≈0.45）；若团队决定把 0.6/1.0/1.3/1.6 直接当绝对值写入也可，但**不要在运行时再乘一次**（会双重作用且无基线）。地形侧已有 clamp（倾斜指令 ±0.22、bank ±3.8，`:717-719`）兜底。

**终点下标（冲突 ⑥）主文件 `src/92_rings.js`**

- `LINES`（`:743`）`{ a:{n:12}, x:{n:12} }` 与 `lineEnd()`（`:778-786`，`L.sEnd=segs[n].s0`、`L.cut=segs.slice(1,n+1).map(g=>g.s0)`、`L.names=segs.slice(0,n)`）、`lineLen()`（`:772-777`）：把 `n` 从写死 12 改为由 ROUTE 长度派生，例如 `const routeN = () => (typeof Course!=='undefined' && Course.ROUTE ? Course.ROUTE.length : 12);`，`LINES.a.n`/`lineEnd`/`lineLen` 统一用它（22 行时 `segs[22].s0` ≈ 6000，即「作者路线结束、自由段开始」边界，与旧 `segs[12].s0` 同语义）。
- `lineEnd()` 缓存 `:779` 现仅按 `L.sEnd + segs 身份` 命中，**不含 line id/n**；a 与 x 的 n 若不同会返回陈旧 sEnd。把 id（与 n）纳入缓存键，或让 a/x 都用 `routeN()`。
- 同步陈旧注释：`src/99e_race.js:3`（`终点圈 Course.segs[12].s0`）、`src/19_ui.js:1210`（`对齐 Course.segs[12].s0`）。`19_ui.js` 全文**无** 6065/6000 字面量，距离由 `sE` 派生，无需改逻辑。
- par/评级：设计稿 §7 第 3 处称阈值在 `99e_race.js` 否则 `19_ui.js`。实测 `99e_race.js` 无 par/评级常量（只有赛况 state 与 `sEnd/missed` 纪录 `:194,:232-243`）；`src/00d_par.js` 是 Worker 线程池（`Par.jobs/run`），**与 par 评级同名无关**。阶段 0 先在 `19b_rank.js`/`19_ui.js`/`94_routecard.js` 定位真正的评级/最佳阈值；M10 的 4:30/3:45 校准值**只在找到现成阈值常量时改一处**，找不到则不新增（不为此造系统）。

### 阶段 2：门线与跳台校准（冲突 ④⑤）

**`src/92_rings.js`（门）**

- 关键事实：静态 `PLAN`（`:58-72`，按 type 的 `how/gap/lv`）只服务**光圈挑战/光圈路线**的非车模式布局——`station()`（`:79-88`）与 `spawn()` 非车分支。**车模式速降线**（`carMode()`、`L.id==='a'`）在 `spawn()` 车分支（`:314-325`）调 `carRoutePlan()`（`:192-294`）→ `RG.carPlan`（`:295`）。所以设计稿 §7「把 `PLAN` 换成 §4 的 38 门」**改错了对象**；车赛门线必须改 `carRoutePlan()` 或其输入数据。`PLAN`/`station()` 保持不动，避免退化光圈模式。
- **新数据结构**：把设计稿 §4 的 38 门表（`AGY-TRACK-DESIGN.md:216-257`：`s/type(Apex|跑道|落地)/所属段/R_local`）作为 authored 提示，二选一落地：
  - `CAR_GATE_CUES` 常量数组（`92_rings.js`，元素 `{s, role:'apex'|'straight'|'landing', seg}`）；或
  - 挂在 ROUTE 行上的 `gates:[...]`（`03_course.js`，与 `len/hwSet` 同层，数据驱动风格一致）。
- `carRoutePlan()`（`:192-294`）改造为「动态检测为几何真源 + authored 提示吸附/补缺」：
  - 现有曲率采样 `kap`（`:197-206`）、峰值排除 `kickers/bowl/rollers`（`:210`）、<135m 合并（`:219`）、最多 17 弯→apex+exit（`:224-257`）、开场 2 门（`:239-240`）、rollers 坡顶门（`:259-275`）、中点补门到 38（`:279-291`）全部保留为兜底。
  - 在 corners 检出后，把每个检出 apex 与同段 cue 做 ±40m（设计稿 §4 规则 6；M8 验收 ±25m）吸附：用**检出的实际 `s/u`**（几何真源），cue 只给目标 s 与 role；cue 中检测器给不出的 `landing`（J1/J2/J3，因 `:210` 排除 kickers）与跑道刹车前门（设计稿 §4 规则 2）由 cue **插入**。
  - 最后强制：总数 38、相邻间距 100–250m、role 统计 30 apex / 5 跑道 / 3 落地（与设计稿 §4 一致）；不满足时回退到现有补门逻辑。
  - `mkGate`（`:229-236`）与 `carGateHalfWAt`（`:151-154`，`limN*0.60`，clamp `[2.4, limN-1.5]`）**不改**：hw15 时 `limN=11.25`→r≈6.75m，hw18 时 13.5→8.1m，已高于设计稿 §4 的 3.4/4.0m 下限。漏门判定在 `update()`（`:490-508`）：车模式 `hitW=halfW+(fin?2.5:0.5)`（`:492`）、`|dAJudge|<=hitW` 为中（`:505`），否则 `RG.missed++`（`:508`）；罚时 `PEN={a:2,b:2,c:2}`（`:748`）、`score=t+missed*2`（注释 `:747`）。M8 只验证不误判，不放宽判定。

**`src/03_course.js`（跳台，冲突 ⑤）**

- `carRouteJumps(seg,len)`（`:373-391`）：删除两个绝对坐标——idx0 的 `s:416`（`:375`）、idx6 的 `s:3464`（`:378`，注释自承「Seg6 s=3464..3528」只对旧长度/HOME 种子成立）；idx10 的相对 `ds 66/176/286` + `ds+100<len` 归属校验（`:379-389`）是正确范式，推广到全部。
- `jumpZones(seg,len)`（`:324-350`）：`:325` `if(C.route && seg.idx===4)` 的写死 idx 与 `:330-348` 的 `seg.s0+...` 相对布点/`endBuf`（`:329`）保留为三线 merge 实现，但触发条件从写死 idx 改为 ROUTE 行数据（如 `st.jumpLayout==='threeLane'` 或 `type==='kickers'` +  authored `jumps`）。
- **新数据结构**：ROUTE 行可选 `jumps:[{ds,u,sz,len,wid,h,pj,zone,lane}]`（相对 `seg.s0`），或 `jumpLayout:'threeLane'|'waves'|'single'` + 段内相对参数。`addFeat` 前统一校验 `s ∈ [seg.s0+margin, seg.s0+len-margin]`（复用 `endBuf`/`ds+100<len` 模式），越界则跳过并在 dev 警告，不悬空/不埋地/不落到邻段。新 22 段的跳台站是 S7/S13/S19（J1/J2/J3，设计稿 §3.1 `:180-184`，起跳 s≈1600/3290/5010），旧 idx 0/4/6/10 与新表 type/索引不再对应，旧常量随阶段 1 长度/索引变化必须移除。`C.jb` 三线并行需宽走廊的 `p.hw=Math.max(p.hw,31)`（`:276`）保留。

### 阶段 3：分叉—汇合（突破稿方向一，最后做）

- 仅在阶段 1/2 的 M1–M12 回归通过后开工。数据结构与运行时按 `TRACK-BREAKTHROUGH-2026-12-09.md` 方向一：
  - authored `fork:{ id, mergeAt, branches:[{key:'high'|'low'|'wild'|'air', off, kind:'ridge'|'gully'|'trees'|'air', w, gates:'wall'|'apex'|'air'|'x'}], island }`；或给 `seg.ln` 侧道喂 authored 数据（`designed:true` + branch id），侧道字段 `{s0,s1,off,w,kind,ph,L1,L2}` 与 `laneU` 平滑离开/并回已存在（`03_course.js` enrich/lanes，约 `:500-548`）。
  - 运行时复用：`C.waysK(s)`/`laneU`/`C.offRun` 判分支；主道把 `carRaceLine`（`92_rings.js:162`）推广为「按当前 way 的中心线」，野雪线复用 `xPlan()`（`:794+`，`L.id='x'` 的 s×u 代价网格）；汇合用 lane 的 `s1/L2` 检测并合并门组；可达/视线复用 `reachOK`（`:297`）/`sightFix`/`clear`（`:45`）。
  - **不接难度缩放**：fork/分支门是确定性 authored 内容，不读 `tdiff/ringdiff/TERR_LV`（`TERR_LV` 仍在 `03_course.js:36-41`，但车赛 `hcOf` 对 carMode 返回 0、难度分档已取消，见 `92_rings.js:762`、`99e_race.js`；不复活）。
- 第一站选址见第 4 节（跳台 merge 段优先），不是窄峰段。

---

## 3. 冲突点逐条排查与解法

| # | 冲突 | 代码实测（文件 / 符号 / 行） | 解法 |
|---|---|---|---|
| ① | 设计稿 wind 是**度**，代码要**弧度** | `headSeg()` 把 `st.wind` 直接当弧度：`03_course.js:197` `... + st.wind*env*w`；旧 ROUTE 值 0.08–1.21 rad（注释 ±52° 等，`:156-166`）。阈值 `st.wind>0.6`（≈34.4°）在 `:195`（fk 噪声混合）与 `:268`（gully `gw/gAmp`）。曲率关系 `R=λ/(2π·wind_rad)=9.12·λ/A_deg` 与设计稿公式一致。 | 数据录入处把设计稿 §3 的度统一 `×π/180` 写成弧度（如 46°→0.803、62°→1.082、65°→1.134、14°→0.244、5°→0.087）；`headSeg` 公式不动。逐行核对 0.6 rad 阈值两侧分支（gully S8/S14/S21 均 >0.6）。M1/M2 探针验证，超标按设计稿 §3.3 **只调 wind**（`wind_new=wind×R实测/R目标`），不动 lam（动 lam 会使 §4 门位整体失效）。 |
| ② | agy 的 `sec` 算不准 6000m | 长度模型 `planTo`：`03_course.js:260` `len = seg0?590 : SEG_PACE[type]*(27+rng()*6)`，`:266` `len *= st.sec/30`。即 `len = pace·sec·jitter`，`SEG_PACE`（`:25`）按 type 从 powder 10.8 到 steeps 28.6 m/s，jitter=`(27+6u)/30∈[0.9,1.1]`，seg0 固定 590 且无 sec，12 段后还有 `FREE_CURVE/deal`。设计稿 `c=6065/Σsec` 单一 m/s 不成立，无法把 22 段边界放到 §3/§4 的精确 s（门、落地、Apex 都依赖精确 s）。 | ROUTE 行加确定性 `len`（米），`planTo` 在 `:275` 后 `if(st.len!=null) len=st.len;` 覆盖（含 seg0 590→300）；**保留 `:260`/`:256` 的 rng 调用次数与顺序**，只改数值，不移动种子随机流。22 行 len 合计 6000，终点 `segs[22].s0=6000`。sec 不再作为长度依据。M10 验 6000±30m。 |
| ③ | `hwMin` 是 `Math.max` 下限，gully 基础 24 压不到 15 | `03_course.js:269` `if(st.hwMin) p.hw=Math.max(p.hw,st.hwMin)`（FREE_CURVE `:274` 同）。段型基础 hw（`:7-17`）：corridor **13**、ridge14、steeps17、moguls22、**gully24**、rollers26、kickers28、bowl30、glade44、powder46；且 `:256` `p.hw*=v()`(0.85–1.15)、`:257` LV、`:259` SLOPE_K。corridor 基 13，`Math.max(13·j,15)=15`（13·1.15=14.95<15）**能**抬到 15；gully 基 24，`Math.max(24·j,15)=24·j`（20.4–27.6）**压不下去**。开阔档 26/30 也压不住 glade44/powder46/bowl 的极宽（设计稿 §5.1 的 113m）。 | 加 authored 绝对字段 `hwSet`，在所有缩放与 `hwMin` 之后赋值 `p.hw=st.hwSet`（仅 ROUTE 行；`hwMin`/FREE_CURVE 保留）。四窄峰 S11/S16/S21/S22 `hwSet:15`（物理边界 `carLimNorm`：hw15→`min(max(7.5,11.25),13.5)=11.25`，树线清到 14.5m，留 3.25m 空雪面，见 `03_course.js:1123` 注释、`92_rings.js:139`）；标准 18–22、开阔 26–30 同字段确定性给定。bowl 113m 另按设计稿 §5.3 靠**改 type**（旧 1800–2100/4600–4850 两 bowl 窗在新表为 S8 gully、S18 glade）+ wind 上限 65°（1.134 rad）压制，验收 hw p95≤45、max≤60。M7 探针；若 gully+hw15 的 U 槽壁/树/边界异常，回退：S21 不 hwSet（保留 gully 基宽）或把 S21 type 改 corridor。 |
| ④ | 38 门来自动态 `carRoutePlan`，不是静态 `PLAN` | `PLAN`（`92_rings.js:58-72`）按 type 给 `how/gap/lv`，只被 `station()`（`:79-88`）与光圈挑战非车 `spawn` 使用。车模式 `L.id==='a'`：`spawn` 车分支 `:314-325` 调 `carRoutePlan()`（`:192-294`），经 `RG.carPlan`（`:295`）；动态检测曲率峰（排除 kickers/bowl/rollers `:210`）、合并 135m、17 弯→apex+exit、补 rollers crest、中点补到 38（`:279-291`）。设计稿 §7「PLAN 换 38 门」会改错地方且不影响车赛。 | 不改 `PLAN`/`station`（保护光圈模式）。在 `carRoutePlan()` 接入 authored `CAR_GATE_CUES`（或 ROUTE 行 `gates`）：检出 apex 与 cue ±40m 吸附、以实际 `s/u` 为准；插入检测器给不出的 3 个落地门（J1/J2/J3，kickers 被 `:210` 排除）与跑道刹车前门；强制 38 门、间距 100–250、30 apex/5 跑道/3 落地。门半宽 `carGateHalfWAt`（`:151-154`）hw15/18 已给 6.75/8.1m，≥设计稿 3.4/4.0 下限，不改判定；漏门仍 `missed++`→+2s（`:508,:748`）。M8。 |
| ⑤ | `carRouteJumps` 写死 `s416/3464` | `03_course.js:373-391`：idx0→绝对 `s:416`（`:375`）、idx6→绝对 `s:3464`（`:378`）、idx10→相对 `ds`+`ds+100<len` 校验（`:379-389`）。`jumpZones` `:325` 写死 `seg.idx===4`。段长随 `27+rng*6`/`st.sec`/LV/SK 抖动（`:260-262`），非 HOME 种子 3464 不一定在 seg6；新 22 段 seg0 改 300 后 416 直接落到 seg1，跳台站也变为 S7/S13/S19（索引 6/12/18）。 | 跳台全部相对化：ROUTE 行 `jumps:[{ds,...}]` 或 `jumpLayout`，`s=seg.s0+ds`，`addFeat` 前 `[s0+margin, s0+len-margin]` 归属校验（沿用 `:329` endBuf 与 `:386` 范式），越界跳过/重定位；删除 416/3464 与 idx===4/6/10 写死守卫（旧 classic 路径在探针验证前可保留分支，验证后删）。三线 merge（`jumpZones` uM/uL/uS、zone/last、pj 落地）保留给 J1/J2/J3 与阶段 3。M6。 |
| ⑥ | 终点写死 `segs[12]` | `LINES={a:{n:12},x:{n:12}}`（`92_rings.js:743`）；`lineEnd()` `:780-782` `n=LINES[L.id].n`、`L.sEnd=segs[n].s0`；`lineLen` `:772-777` 同；注释 `99e_race.js:3`、`19_ui.js:1210`。`carRoutePlan` 的 `sE=lineEnd()`（`:193`），终点圈 `:322-324/:334-336`。ROUTE 扩 22 行后 `segs[12]` 是路线中段而非终点。 | `n` 由 `Course.ROUTE.length` 派生（22→`segs[22].s0`≈6000）；`lineEnd` 缓存键加 id/n（避免 a/x 不同 n 串值）；`L.cut/names` 已按 n slice，自动适配；更新两处陈旧注释。M10：总长 6000±30、92_rings 终点与 19_ui 距离差 0m。par/评级阈值若阶段 0 在 `19b_rank/19_ui/94_routecard` 找到才改一处（`00d_par.js` 是线程池，非评级）。 |

---

## 4. 分叉选址：为什么第一站是跳台 merge 段，而不是窄峰段

结合设计稿 §2/§3 的 T 值（250m 窗，`T=min(10,curv/70)`）与走廊 hw：

| 候选 | 段（新编号） | T / hw | 现有基础设施 | 分叉代价 |
|---|---|---|---|---|
| **跳台 merge（优先）** | S7 / S13 / S19 kickers（J1/J2/J3） | **T=1.6**，hw26（开阔档）；相邻跑道 S1/S5/S10/S17 T=0.9/1.3/0.3/1.3、hw26–30 | `jumpZones` 三线 S/M/L 已并行（uM=-2.6/uL=8.8/uS=-10.2）、`zone/last` 组后 merge、`endBuf` 落地缓冲、`pj` 顺坡落地、`C.jb` 时 `hw≥31`（`:276`）；突破稿明确「把跳台 S/M/L 选道—组后 merge 从段内推广成整段选线」 | 低：低谷 + 宽走廊 + 现成 merge；失败可退回主道/现有 jumpZones |
| 跑道/开阔（次选） | S1/S5/S10/S17 | T0.3–1.3，hw26–30 | 氮气窗口、长直道；无岛/槽 | 低，但缺 merge 地形与门线差异，分支性格弱 |
| 窄峰技术段（**不做**首选） | S11 / S16 / S21 / S22 | **T=8.9 / 9.3 / 8.9 / 10**（四幕峰值 6.5→7.1→7.9/9.3→10 的最高潮），**hw15**（唯一物理收窄到 11.25m） | 单槽/密林墙，无并行 lane；`wallU/zipU` 在车模式被夹回、`tech=false`（突破稿；玩法规划问题 4） | 高：在设计刻意收窄、Apex 门最密、漂移评分核心的发卡弯（R38–44）里再分岔/放岛，会撕裂单线干净走廊，直接冲击 hw15 收窄、§4 Apex 门线与 3.4/0.60 判定，抬高漏门 +2s 与出界回中 +2s 风险（M7/M8/M9） |

结论（与突破稿「如果只做一个：方向一」「先做 3 个招牌站」一致，但**排序调整**）：

1. **第一站 = 跳台 merge**（建议 J2/S13，约 s3290–3400，或新表映射后的 kickers 站）。理由是它同时满足：T=1.6 的节奏谷（设计稿四幕节拍里跳台本就是「跑道+飞坡」释放位，不是刹车/连续弯高压位）、hw26–31 的开阔空间、已验证的三线并行—汇合与落地/空中门、`reachOK/sightFix/clear` 可达与「看到的口子能滑下去并回到主道」的侧道保证。分叉在这里是**推广已有 merge**，不是在最紧的发卡弯里新开拓扑。
2. 窄峰段（S11/S16/S21/S22，T8.9–10、hw15）是整条路线压力与门/漂移评分最集中的地方，设计稿 §5.2 明确窄档目的是「缩短与雪埂距离、标出隐形墙」，**不应**再用分叉/林岛把单走廊劈成两条；突破稿的 U 型雪槽高/低线、林道发夹内/外线（其 Seg5、Seg8/9 两站）性格更好，但分别依赖 `wallU` 雪槽壁骑行与 `xPlan` 野雪网格，且雪槽站与 S21 窄峰决策相邻，放在跳台站验证完 `fork` 数据结构与分支门/汇合之后再做。
3. 每条分支必须有独立中心线与门、可达（`reachOK/sightFix/clear`）、可汇合无死路；分支数据确定性，不接难度缩放。

---

## 5. 验证：M1–M12 与每阶段必跑项

验收指标定义见设计稿 §6（`AGY-TRACK-DESIGN.md:300-315`）。阶段 0 先全量记录基线；下表为各实现阶段的**必跑门**（✅ 必跑 / 🔁 回归 / — 不强制）。

| 指标 | 内容（目标摘要） | 阶段1 骨架 | 阶段2 门/跳台 | 阶段3 分叉 |
|---|---|:---:|:---:|:---:|
| M1 | 各段 R_min 对 §3 偏差 ≤±20%，超标只调 wind | ✅ | 🔁 | 🔁 |
| M2 | 250m 窗 T：均值 4.7±0.5；最大在 5750–6000 且 ≥9；四幕峰 6.5/7.1/7.9/10 严格递增；T≥5 连续 ≤500m（终幕 ≤750）；T≤2.5 窗 ≥6 | ✅ | 🔁 | — |
| M3 | 谷间距：任意 1250m 内至少一个 T≤2.5 窗 | ✅ | — | — |
| M4 | 速度分布：v≥150 占比 ≥25%、v<100 ≤48%；S10 峰速 ≥195、S5/S17 ≥185 km/h | — | ✅ | 🔁 |
| M5 | 刹车事件：S6/S8/S11/S14/S20 Δv≥90、S16≥75、S3≥50；全程 ≥8 次 | — | ✅ | 🔁 |
| M6 | 跳台：3 次腾空评分、起跳 ≥170km/h、滞空 1.0–2.0s、落地门在落地后 ≥10m、落地到下一 Apex ≥150m | 🔁（几何） | ✅ | ✅（merge 分支） |
| M7 | 走廊：四窄段 hw=15±1；全程 hw p95≤45/max≤60；autopilot 出界 0、最小横向余量 ≥2.0m；人为出界一次验证 +2s 与回中 | ✅ | 🔁 | 🔁（若分叉动宽度） |
| M8 | 门：38 门、间距 100–250m、Apex 吸附 ±25m、休闲线漏门 ≤1/竞技线 0、判定半宽 ≥3.4m | — | ✅ | ✅（每分支门/汇合） |
| M9 | 漂移：S3/S6/S8/S11/S12/S14/S16 中 ≥6 次 β∈[20°,35°] 且 ≥1.2s；S12 内 ≥1 次 ≥2.5s | — | ✅ | 🔁 |
| M10 | 总长/终点：`segs[ROUTE.length].s0`=6000±30；92_rings 终点与 19_ui 距离差 0m；理想线 3:10–3:30（推算），休闲/竞技基准 4:30/3:45 仅在找到现成阈值时校准 | ✅ | 🔁 | 🔁 |
| M11 | 坡度：每 250m 落差 60–160m；steeps（S6/S20）≥120m/250m | ✅ | — | — |
| M12 | 四档天气各一次：每档漏门 ≤2、出界 0、总时间相对晴天 ≤+12% | 🔁 冒烟（至少晴天） | ✅ 全量 | ✅ 全量 |

每阶段都必须额外确认六项不退化：漂移 β20–35°、腾空评分、氮气半槽（`nitroMinUse/nitroBurstCost=0.50`、`nitroBurstDur=1.80`，`99c_car.js:65-68`）、四档天气、38 门漏门 +2s（`PEN=2`/`missed++`）、出界回中 +2s（`resetPenaltyS=2.0`、`resetCar` 回中，`99c_car.js:88,:133`）。阶段 3 另加分叉专项：每分支可达（`reachOK/sightFix/clear`）、汇合无死路、分支门数与漏门、merge 后门组不重复不丢失。

---

## 6. 风险与回退

| 风险 | 触发/表现 | 缓解 | 回退 |
|---|---|---|---|
| 索引耦合（12→22） | `carRouteJumps` idx0/4/6/10、`jumpZones` idx===4、`station()` corridor `idx>2`（`92_rings.js:86`）、`LINES.n=12`、`L.cut/names`、FREE_CURVE 衔接、`routeType` 回写 | n 一律由 `ROUTE.length` 派生；跳台相对化；阶段 0 探针列出所有 `seg.idx`/`segs[12]` 假设并逐条核对；不合并选段状态机（评审 P0-2） | 每阶段独立提交；保留旧 12 行 `ROUTE`/旧跳台分支到 M1/M2/M10 绿后再删；失败 `git revert` 对应阶段提交 |
| wind 度/弧度或阈值错 | 弯过急/过缓、R 偏离 ±20%、gully `gw/gAmp` 分支错 | 单一录入转换 ×π/180；核对 0.6 rad 阈值；只调 wind 不动 lam（设计稿 §3.3） | 还原 ROUTE wind/lam 旧值；headSeg 公式未改，回退数据即可 |
| 确定性 `len` 改变 s0/跳台/门 s | 总长非 6000、跳台/门错位 | 保留 rng 调用顺序（只覆盖 len 数值）；len 合计 6000；跳台/门全部相对 `seg.s0` 并做归属校验 | 去掉 `if(st.len!=null) len=...` 覆盖即恢复旧长度模型 |
| hwSet 把 gully 24 压到 15 | U 槽壁/树线/边界异常、autopilot 出界、横向余量 <2.0m | 仅四峰使用；M7 autopilot 0 出界 + 人为出界验证 +2s/回中；树线 14.5m 与边界 11.25m 留 3.25m | S21 不 hwSet（保留 gully 基宽）或改 corridor；`hwMin`/FREE_CURVE 原逻辑未动 |
| authored 门 cue 与动态生成冲突 | 门重复、总数 ≠38、间距越界、漏门 +2s 增多 | cue 仅吸附/补缺，动态检测仍是几何真源；merge 后强制 38 与 100–250m；`carGateHalfWAt`/判定不改 | 关闭 cue 输入即回到现行 `carRoutePlan()` 纯动态门线 |
| 跳台相对化在非 HOME 种子错位 | 跳台悬空/埋地/落邻段 | `[s0+margin, s0+len-margin]` 校验 + 越界跳过；相对 ds；M6 三跳台腾空/落地/门距 | 旧绝对路径在 classic/旧 idx 保留到 M6 与多种子通过；否则 revert 跳台提交 |
| 终点 n 与 a/x 缓存 | 越野线/速降线 sEnd 串值、HUD/分站 cut 错 | `lineEnd` 缓存键含 id/n；a/x 均用 `routeN()`；更新 99e/19_ui 注释；M10 | `LINES`/`lineEnd` n 还原 12 |
| 分叉范围蔓延 / 难度复活 | 拓扑改动拖垮门线/罚时/天气；把 fork 接回 tdiff | 分叉严格排到阶段 3 且 M1–M12 绿后；fork 为确定性 authored，不接 `TERR_LV/ringdiff`；无 fork 数据时维持现行单线 | 移除 fork 数据与 merge 调用即回到单线；不影响阶段 1/2 |
| 六项玩法退化 | 漂移/腾空/氮气/天气/漏门/出界回中任一异常 | 每阶段跑 M7/M8/M9/M12 + 专项；不改氮气半槽、`resetPenaltyS=2.0`、`PEN=2`、`CAR_GATE_W_FRAC=0.60`、边界 `[7.5,13.5]` 等常量 | 该阶段整体 revert；常量级改动单独提交便于回退 |
| 触碰 shader/美术 | 画质/包体（单文件 24.8MB）风险 | 改动限定 `03_course.js`/`92_rings.js`（par 阈值至多 `19b_rank/19_ui/94_routecard` 一处）；不碰 `02_shaderlib.js`、`01_gfx.js`、`assets/` | revert；本就无新增资产 |

---

### 一句话总结

骨架阶段先用「弧度 wind + 确定性 len + hwSet 绝对宽度 + 终点 `ROUTE.length`」把 22 段 6000m 立起来并解决四个数据/下标冲突；门线阶段把设计稿 38 门与 J1/J2/J3 跳台接到**真正生效的动态 `carRoutePlan`/相对跳台**上（而非静态 `PLAN` 与写死 s416/3464）；最后在低 T、宽走廊、已有三线 merge 的跳台段做分叉—汇合，窄峰技术段不碰。全程 M1–M12 分阶段守门，六项玩法与 shader/美术红线不退化，难度系统不复活。
