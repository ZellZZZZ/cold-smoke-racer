# 第三方素材与许可 / Third-Party Assets

本文件记录本项目使用的所有非原创素材及其许可。
**重新分发本项目（包括 `docs/index.html` 这个单文件构建）时必须保留这些署名。**

---

## 车模：Ferrari 458 Italia

| 项目 | 内容 |
|---|---|
| 文件 | `assets/car2.glb`（以及内联进 `docs/index.html` 的那一份） |
| 原始文件 | three.js 官方示例 `examples/models/gltf/ferrari.glb` |
| **作者** | **vicent091036** |
| 原始出处 | Sketchfab，模型 ID `57bf6cc56931426e87494f554df1dab6` |
| **许可** | **CC BY 4.0** |
| 许可全文 | https://creativecommons.org/licenses/by/4.0/ |
| 许可凭证 | three.js 官方 media-license 清单：`mrdoob/three.js#23089` 将 `gltf/ferrari.glb` 记为 CC-BY 4.0 |

### 本项目对该模型所做的修改

1. 从 Draco 压缩版解压为未压缩 glTF（1.68 MB → 12.41 MB）
2. 经 `glTF-Transform v4.5.1` 重新封装
3. **剥离全部 `TEXCOORD_0`（UV）数据**——该模型 17 个材质均为纯色 `baseColorFactor`，
   零贴图，UV 无任何消费者（12.41 MB → 9.82 MB）。位置、法线、索引**逐字节未变**。
4. 单文件构建中再经 gzip 压缩存储（9.82 MB → 5.68 MB），运行时解压后与上面完全一致

> **关于法拉利商标**
> CC BY 4.0 是**模型作者**对模型文件本身的授权，不涉及 Ferrari S.p.A. 的商标权或外观设计权。
> 本项目是非商业的开源演示，与 Ferrari 官方无任何关系，也未获得其授权或背书。
> 如果你的用途是商业性的，请自行评估商标风险。

---

## 远景图

| 文件 | 来源 | 许可 |
|---|---|---|
| `assets/tianji_vista.jpg` | `huiskylabs/cold-smoke` 的 `data/` 目录（commit `9077f2e`，2026-11-29） | MIT |
| `assets/redrock_vista.jpg` | 同上 | MIT |
| `assets/tianji_depth.jpg` | 同上 | MIT |

这三张图由上游作者 Huisky 作为"2.5D 视差远景"功能提交，随上游仓库以 MIT 发布。

---

## 代码基础

本项目是从 [huiskylabs/cold-smoke](https://github.com/huiskylabs/cold-smoke) 改造而来：

- 上游仓库：https://github.com/huiskylabs/cold-smoke
- 上游许可：MIT，Copyright (c) 2026 Huisky
- 本项目的改造：把滑雪玩法改为驾驶模式（车辆物理、赛道光门、计时赛、驾驶舱视角、
  挡风玻璃着色、方向盘转向、驾驶舱震动等）

---

## 运行时依赖

| 依赖 | 版本 | 许可 | 用途 |
|---|---|---|---|
| [fflate](https://github.com/101arrowz/fflate) | ^0.8 | MIT | 车模 gzip 解压的兜底路径（`src/01y_fflate.js`，UMD 版内联） |

## 构建时依赖

| 依赖 | 版本 | 许可 | 用途 |
|---|---|---|---|
| [esbuild](https://esbuild.github.io/) | 0.24.2 | MIT | 压缩 JS（只压空白与语法，不改变量名） |

---

## 字体

上游 `xhs/fonts/` 中的字体（Jost、Cormorant Garamond、Noto Serif SC）使用
**SIL Open Font License**。本项目未使用这些字体。
