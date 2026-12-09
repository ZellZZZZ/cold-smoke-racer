# ColdSmoke Racer · 雪山赛车

一个跑在浏览器里的雪山赛车游戏。原生 WebGPU / WebGL2，**没有引擎、没有外部素材依赖**——
整个场景由约两万行 JavaScript 和着色器实时生成，只有一个 12 MB 的单文件 HTML。

> 从 [huiskylabs/cold-smoke](https://github.com/huiskylabs/cold-smoke)（MIT）改造而来。
> 上游是一个滑雪游戏，这里把它改成了驾驶模式。

---

## 直接玩

**在线版**（手机点链接就能玩，不用下载）：

https://zellzzzz.github.io/cold-smoke-racer/

**离线版**：从 [Releases](../../releases) 下载 `雪山赛车.html`，双击用浏览器打开。
手机上把文件传过去，点开时选「浏览器」即可。

> 需要 **WebGL2**（2017 年后的手机基本都支持）。
> 如果设备支持 WebGPU 会自动用 WebGPU，否则退回 WebGL2。

---

## 操作

| 按键 | 作用 |
|---|---|
| `W` / `↑` | 油门 |
| `S` / `↓` | 刹车 |
| `A` `D` / `←` `→` | 转向 |
| `Shift` | 氮气 |
| `Space` | 手刹（漂移） |
| `C` | 切换视角（驾驶舱 / 追尾 / 引擎盖 / 俯瞰…） |
| `Esc` | 暂停 / 菜单 |

触屏设备有屏幕按键。

---

## 特性

- **驾驶舱视角**：方向盘随转向转动，仪表台、A 柱、后视镜完整，挡风玻璃带菲涅尔反光
- **驾驶舱体感**：路面高频颤动、落地悬挂顿挫、纵向 G 加速后坐 / 刹车前冲、横向 G 离心甩头
- **挡风玻璃落雪**：雪点撞击玻璃并随车速向上吹散，落地时前挡下沿有雪浪扑上来
- **赛道光门**：38 道门沿「最小曲率走线」自动生成，门中心跟着最优线走
- **计时赛**：实时进度条（百分比 / 12 赛段刻度 / 剩余距离），冲线结算
- **天气系统**：晴昼 / 黄昏 / 暴雪 / 极光夜四种预设，切换即时生效
- **程序化场景**：雪山地形、松林、云海、极光、旗门全部运行时生成

---

## 自己构建

```bash
npm install
node build.js                     # 产出 dist/index.html（压缩）
node pack_single.mjs out.html     # 把资源内联成单文件
```

`build.js` 会把 `src/*.js` 按文件名顺序拼接，注入 `template.html`。
`pack_single.mjs` 把 `assets/` 下的资源转成 data URI 内联；车模会用 gzip 压缩。

**开发时想看带注释的版本**：`MIN=0 node build.js`，产出 `dist/dev.html`。

**本地跑**：

```bash
cd dist && python -m http.server 8123
# 打开 http://127.0.0.1:8123/
```

---

## 目录结构

```
src/          64 个模块，按文件名数字顺序拼接执行
  ├─ 00_util.js      数学、工具
  ├─ 01_gfx.js       渲染抽象层（WebGPU + WebGL2 双后端）
  ├─ 01b_glb.js      glTF 解析与 PBR 管线
  ├─ 03_course.js    赛道地形
  ├─ 07b_views.js    相机系统（含驾驶舱体感）
  ├─ 08_skier.js     人物 / 车模绘制
  ├─ 92_rings.js     渲染环、光门
  ├─ 99c_car.js      车辆物理
  └─ 99e_race.js     计时赛逻辑
assets/       车模与远景图（见 ASSET_LICENSES.md）
docs/         单文件构建（GitHub Pages 发布用）
```

---

## 许可

- **代码**：[MIT](LICENSE)，基于 ColdSmoke（MIT, © 2026 Huisky）
- **车模**：[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，作者 **vicent091036**
- **远景图**：MIT（来自上游）

详细的署名要求见 **[ASSET_LICENSES.md](ASSET_LICENSES.md)**。
重新分发本项目时请务必保留车模的作者署名。

本项目为非商业的开源演示，与 Ferrari S.p.A. 无关。
