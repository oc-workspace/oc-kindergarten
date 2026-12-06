# Design Assets

这里存放 AI 助手幼儿园小社区已经确认、可进入项目使用的设计资产。

## Structure

- `concepts/kindergarten-ai-agent-trio/`：三名 AI agent 小朋友的定妆概念图。
- `concepts/kindergarten-ai-agent-rabbit/`：新角色「纯毛绒小兔子（`rabbit`）」定妆概念图。
- `3d-references/`：各角色 2K 四视图参考（含 `boy`、`girl`、`genderless`、`rabbit`）。
- [`branding/gitee-logo/`](./branding/gitee-logo/)：Gitee 项目标识，含 `v1/`（初版通用白兔）和 `v2/`（项目兔子宝宝），每版包含 SVG 和 512、1024 像素的方形 PNG。
- `maps/`：场景布局草图、地图 metadata 和后续地图美术。
- `specs/`：角色尺寸、配色、Polygon 绒毛与动画规则。
- `sprites/characters/v2/ai-agent-child-boy/`：男孩静态图、idle、moving 与任务动作。
- `sprites/characters/v2/ai-agent-child-girl/`：女孩静态图、idle、moving 与任务动作。
- `sprites/characters/v2/ai-agent-child-genderless/`：无性别孩子静态图、idle、moving 与任务动作。
- `sprites/characters/v2/ai-agent-child-rabbit/`：纯毛绒小兔子完整 56 帧（`static`、`idle`、8 方向 `moving`、5 类任务动作），配合 `lib/rabbit-appearance.ts` 统一配置在 2D/3D 运行时实时染为温和肉粉红（`classic`）。
- `sprites/characters/v2/trio/`：三人同框静态图和同步 idle 预览。

## Sprite Conventions

- 世界网格：`32x32` tile。
- 主角色帧：`48x64`。
- 紧凑无性别角色帧：`36x48`，仅作为早期比例参考保留。
- 三名主角色当前整体可见宽度均为 `38px`（`rabbit` 可见宽 `34px`、高 `57px`、底线 `y=62`）。
- planted idle：4 帧，每帧 `220ms`（v2 标准）。
- planted idle 中身体和脚底必须逐像素固定。
- 透明生产文件优先使用 PNG 帧与 PNG sheet；GIF 用于预览和简单运行时验证。

## Production Rule

本目录只接收已经确认的资产。草稿、生成原图、抠图实验和被否决版本不进入仓库。
