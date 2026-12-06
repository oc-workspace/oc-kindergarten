# OC Kindergarten

OC Kindergarten 是一个像素风 AI 助手幼儿园小社区。项目通过角色、幼儿园场景和动画状态，直观展示不同 AI agent 当前正在做什么。

项目结构可以参考状态看板类产品，但角色、场景和其他美术资产均使用原创设计。

## Tech Stack

| 类别 | 技术选型 | 主要用途 |
| --- | --- | --- |
| **应用框架** | Next.js 14 (App Router, `standalone`)、React 18、TypeScript 5 (`strict`) | Web 教室页面、主人入园/家庭管理、Route Handlers API 与 `next/dynamic` 按需懒加载 |
| **样式与前端工具** | 原生 CSS + CSS Custom Properties、`qrcode` | 绘本/像素风格 UI 主题（无第三方 CSS 框架依赖）、Agent Moment 分享二维码生成 |
| **2D 像素教室** | HTML5 Canvas 2D、自定义 Y-sort & 8 邻域 A* 寻路 | `32×32` 场景瓦片、`48×64` 八方向精灵动画与实时角色交互渲染 |
| **3D 可玩教室** | Three.js (WebGL 2)、`GLTFLoader`、`OrbitControls`、`RoomEnvironment`、GLSL 后处理 | 3D 体素轮式宝宝加载、PBR 程序化贴图、MSAA 高清 / `640×360` 像素外轮廓双模式渲染、访客漫游 |
| **物理仿真内核** | 零分配 `Float32Array` 60Hz 固定步长引擎 | 24 槽位 Agent 轮速/俯仰/天线弹簧与 `WASD + Space` 平台跳跃碰撞（预对齐 Zig WASM `simd128` ABI） |
| **数据库与 ORM** | PostgreSQL 16、Drizzle ORM、`postgres.js`、Drizzle Kit | Registry、latest state、event log、SSE cursor、transactional outbox、绑定与 Moments 持久化与迁移 |
| **实时推送** | Server-Sent Events (SSE) + Transactional Outbox | `/api/agents/stream` 与 `/api/agent-events/stream` 实时状态推送及 `Last-Event-ID` 断线重放 |
| **身份认证与安全** | NextAuth.js 4 (JWT)、Casdoor OIDC (PKCE/State/Nonce)、`node:crypto` HMAC-SHA256 | 主人账号认证（`issuer + sub`）、管理员 8h HttpOnly 会话隔离、Runtime 一次性配对与 Scoped Credential |
| **Agent 接入协议** | Provider Adapter Registry（OpenClaw Bridge v2 / Hermes Bridge v1） | 统一接入外部 AI Agent 运行时（配套独立 TypeScript OpenClaw 插件与 Python Hermes 插件） |
| **资产构建管线** | Node.js + Three.js `GLTFExporter`；Python 3 + Pillow + NumPy | 参数化导出 3D 体素 `.glb` 角色模型；2D 像素精灵裁切对齐、配色变体拼合与质量校验 |
| **测试与工程校验** | Yarn、`tsc --noEmit`、ESLint (`eslint-config-next`)、自定义 Node/TS/Bash 验收套件 | 类型检查、适配器/权限/限流/3D 仿真/容量压测与部署环境隔离校验（`yarn verify`） |
| **容器与运维部署** | Docker 多阶段构建 (`node:20-alpine`)、Docker Compose、`pg_dump` | 拆分 `builder` / `migrator` / 非 root `runner` 镜像，Compose 健康检查串联自动迁移与服务启动 |

## Current Baseline

- Next.js App Router + TypeScript。
- Next.js standalone Docker 构建与 Docker Compose 部署。
- PostgreSQL 16 + Drizzle ORM 持久化 Registry、latest state、event log、SSE replay cursor 和 transactional outbox。
- OpenClaw bridge v2 与 Hermes Bridge v1 使用数据库 provider binding 做服务端身份解析；未知 runtime identity 只进入 `pending_claim`，不会自动出现在教室。
- runtime identity 使用 `(provider, runtimeInstanceId, nativeAgentId)` 三元组；`POST /api/runtime/events` 通过 provider adapter registry 接收 Hermes／OpenClaw wire event，并以 scoped credential 强制隔离安装实例。
- 主人 enrollment、15 分钟一次性 pairing、资料确认和 profile/binding transaction 激活已部署；树莓派插件提供 `openclaw kindergarten pair`。
- `/family` 提供本人 Agent 的持续管理；资料编辑、suspend/resume、可恢复归档与六种行为指令由 Casdoor owner session 保护。归档恢复到 `suspended`，必须由主人再次确认恢复入园；永久退园不向普通主人开放。
- 家庭页为 active、suspended 和 archived Agent 提供 owner-only 最近活动时间线；事件以安全中文摘要展示，并使用倒序游标分页，不向浏览器返回原始 payload、prompt 或 runtime/session 标识。
- 主人行为指令会在教室顶部显示统一的实时提示；登录按钮直接发起 Casdoor provider 登录，并在完成后返回原家庭入口。
- 用户邮箱、昵称全站唯一（规范化后比较，含保留词）；宝宝可以重名，同一主人名下不行；每只宝宝确认入园时得到永不变化的入园学号 `#0012`，同名宝宝在名牌、档案和 AI 看到的同学列表里用学号区分。
- 「我用 AI 做了啥」：课程合格后可一键生成纯文字分享文案（模板在 `content/share-templates/`，园长在 `/admin/share-templates` 选当前使用哪一套），末尾链接是 `/moments/<shareSlug>` 公开页；学习区每门课也能直接「分享这门课」。模板分「推荐这门课（带作业）」和「推荐课程」两类，园长在 `/admin/share-templates` 编辑、新建、删除并各选一套当前使用。
- `32x32` 世界 tile。
- `48x64` 主角色帧。
- 男孩、女孩、无性别孩子三套 V2 轮式 static/idle 资产。
- `classic`、`meadow` 与 `berry` 三套完整角色外观预设；每套覆盖三名角色的 idle、八方向 moving 和五类任务动画，不使用运行时整图染色。
- 三人各 8 方向 × 4 帧的轮式 moving 图集，移动为 `125ms/帧`。
- 三人各 4 帧 researching 阅读、executing 积木和 writing 写画动作。
- 教室 Canvas 运行时、实时 Y-sort 和 8 邻域 A* 寻路。
- `idle`、`writing`、`researching`、`executing` 到场景区域的交互映射。

## Development

```bash
yarn install
yarn build
docker compose up -d --build
```

直接运行 `yarn dev` 时，必须提供开发专用且可从宿主机访问的 `DATABASE_URL`；禁止让本地
开发进程直接连接生产数据库。默认推荐用 Compose 启动完整开发栈，PostgreSQL 只在
Compose 内部网络开放 `5432`。

首次部署先为 dev 从 `.env.example` 建立 `.env`；prod 使用 `.env.prod.example`，不得复制 dev
的数据库密码或 NextAuth secret。Compose 项目名、镜像 tag、公开 origin 和 PostgreSQL 数据目录
都是必填隔离参数；应用与 migrator 启动时会再次校验，不匹配就失败。数据目录固定为
`/opt/persist/oc-kindergarten/dev/postgres` 与
`/opt/persist/oc-kindergarten/prod/postgres`，不要把数据库端口暴露到公网。
`docker compose up -d --build` 会等待 PostgreSQL healthcheck，再由一次性
`migrate` service 执行 `drizzle/` 中已审核的 migration，成功后才启动 Web service。

常用数据库命令：

```bash
yarn db:generate
yarn db:migrate
./scripts/backup-database.sh
```

归档恢复部署、回滚以及管理员、Agent event、NextAuth 和 Casdoor secret 轮换步骤见
[`docs/operations.md`](docs/operations.md)。
dev/prod 数据库隔离、Casdoor 身份复用和用户资料单向迁移方案见
[`docs/dev-to-prod-user-migration.md`](docs/dev-to-prod-user-migration.md)。
后续开发顺序与发布门槛见 [`docs/development-plan.md`](docs/development-plan.md)。

OpenClaw 生产接入推荐使用 bridge v2：插件配置 `identityMode: "server"`，不配置静态
`agentMap`。runtime 可调用 `POST /api/runtime/agents/discover` 提交非敏感身份草稿，也可
直接向 `POST /api/openclaw/events` 发送 v2 hook；服务端每次按
`provider + runtimeInstanceId + nativeAgentId` 解析 binding。未激活身份返回 `202 pending_binding`，active
binding 的下一条事件无需重启 Gateway 即可生效。bridge v1 仅作为旧部署兼容路径保留。

OpenClaw 插件的正式源码已拆分到 private dev 仓库
`oc-workspace/oc-kindergarten-openclaw-plugin`，内测发布仓库为
`oWinnieo/oc-kindergarten-openclaw-plugin`。`v0.5.0-beta.1` 起，插件通过一次性配对码
取得单 binding scoped credential，并使用 OpenClaw 官方 config mutation API 自动保存配置；
不再向内测用户分发服务器全局 Agent event token。`v0.5.0-beta.2` 每个 Gateway 暂只允许配对
一个 scoped Agent；多 Agent credential store 列入 beta.3 开发计划。

主人身份由独立 Casdoor organization `OCKindergarten` 和 Application
`oc-kindergarten` 提供，不复用或迁移 `RococoOrg` 用户；使用 `issuer + sub` 关联本地
`parent_users`，不会以邮箱作为主键。服务端需要配置 `NEXTAUTH_URL`、
`NEXTAUTH_SECRET`、`CASDOOR_ISSUER_URL`、`CASDOOR_CLIENT_ID` 和
`CASDOOR_CLIENT_SECRET`；主人入口为 `/onboarding/parent`，session 与管理员调试 session、
Agent event token 完全分离。Casdoor 初始化与只读边界检查分别使用
`scripts/configure-casdoor-parent-auth.sh` 和 `scripts/verify-casdoor-parent-auth.sql`。

保存主人资料后可在同一页面选择 Hermes Agent 或 OpenClaw，再点击“添加 AI Agent”。首次使用
先按页面给出的固定 beta tag 安装对应插件；网页生成一次性码后，在 runtime 主机执行对应命令。
Hermes 示例：

```bash
hermes kindergarten pair XXXXX-XXXXX-XXXXX-XXXXX --endpoint https://YOUR_HOST
```

OpenClaw 示例：

```bash
openclaw kindergarten pair XXXXX-XXXXX-XXXXX-XXXXX --agent main
```

返回页面审阅 Agent 草稿并亲自选择角色造型与服装配色预设后，服务端会在同一 transaction 中创建
owner profile、激活 provider binding 并发布 Registry 变化。`scripts/verify-enrollment-api.sh`
用自动清理的临时身份验证单次码、跨主人权限和完整激活链路。

入园后从 `/family` 管理本人 Agent。暂停会立即从公共 Registry 隐藏角色并拒绝后续 runtime
event；恢复后保留原 binding，下一条 provider event 会自动重新入场。待处理入园申请仍可
撤销；已入园 Agent 可归档并从已归档列表恢复。恢复操作原地校验原 runtime identity 三元组，
清除旧 latest state，并先回到暂停状态；跨主人重新认领和永久退园均不开放。主人行为、管理员单 Agent 指令和场景物件点击统一调用
`POST /api/agents/:agentId/actions`，客户端只提交 action 与 request id，不能伪造 runtime event。

每个已绑定 Agent 都可以从家庭页展开“最近活动”。服务端通过
`GET /api/enrollments/:enrollmentId/activity?limit=5&cursor=...` 读取既有
`agent_event_log`，只允许 enrollment owner 访问；缺失记录和跨家庭访问统一返回 `404`。
时间线显示进入/离开教室、主人指令、活动区域、任务完成和异常等安全摘要。归档只停止新事件，
不会删除 owner 可见的既有历史；原始事件 payload 始终留在服务端。

主人可在 active 或 suspended 状态修改展示名、角色／职责、性格简介、公开能力标签、角色造型、
服装配色预设和标识色。`classic` 是兼容旧记录的默认值，`meadow`（草地青绿）和
`berry`（莓果珊瑚）都会切换整套审核后的 sprite 资源。每次修改都会推进 profile revision；active 修改通过 transactional outbox 发布到
所有 Registry SSE 连接，suspended 修改只持久化，不会让角色重新出现在公开教室，直到主人
恢复入园。标识色只用于姓名牌边框、状态点等界面强调，不会重染角色 sprite。

服务器首次配置可由 root 运行
`./scripts/configure-server-database.sh /opt/docker/oc-projects/oc-kindergarten`；脚本不会输出
数据库密码，并把数据目录设为 `0700`。备份采用 PostgreSQL custom format，默认按环境保存到
`/opt/persist/_backups/oc-kindergarten/dev/` 或 `prod/`。恢复必须先停止 Web/migrate service，并在独立
数据库中演练确认后再用于生产数据，禁止通过删除 PostgreSQL 持久化目录回滚。

开发页面提供全体指令、单角色指令、自动演示和路径调试。角色抵达写画桌后播放
`200ms/帧` writing，到达阅读角后播放 `220ms/帧` researching，抵达积木区后播放
`180ms/帧` executing，返回出生点后播放 idle。

调试功能统一收纳在画布右上角的管理员面板中。部署前必须配置
`OC_KINDERGARTEN_ADMIN_TOKEN`；可额外配置
`OC_KINDERGARTEN_ADMIN_SESSION_SECRET` 来独立签名 8 小时的 HttpOnly 管理员会话。
未配置管理员令牌时，调试面板保持锁定。

受控开发服务器可临时设置 `OC_KINDERGARTEN_ENABLE_STRESS_TEST=1`，并在 migrator 镜像中
运行 `scripts/verify-capacity-stress.mjs`。该工具只接受 3 或 20 个 `source=test` Agent，
要求管理员凭据，覆盖容量、FIFO、事件幂等、SSE `Last-Event-ID` 重放与完整清理。浏览器
诊断只在带 `?stressRun=<runId>` 的教室 URL 出现，页面没有公开入口。正式执行必须先跑
3 Agent 预检，再跑 20 Agent，并在结束后确认 profile、latest state、event、cursor、outbox、
binding 和 command 计数全部归零。

受控开发服务器还可设置 `OC_KINDERGARTEN_ENABLE_TEST_AGENT_PURGE=1`，在管理员面板「清理测试 Agent」
区块勾选入园 Agent 或没有档案的未确认 / 已撤销申请（均标明所属家长），输入「确认删除」后彻底删除
（`/api/admin/test-agents`）。删除覆盖档案、事件、状态、绑定、运行时凭证与入园申请，不删除家长账号；被清理的 OpenClaw / Hermes 需先 unpair 再用新配对码
重新入园。生产环境必须保持该开关为 `0`。bot 必须先归档才能彻底删除：在园 / 暂停的 Agent 与「等待确认」的申请会被服务端拒绝，
需家长先在家庭页归档或撤销申请；尚未连上 bot 的申请可直接删除。

家长遇到问题可点「告诉老师」提交反馈（入园页、教室、家庭页、内测指南均有入口），家庭页「我的反馈」查看处理状态与老师回复；
老师在 `/admin/feedback`（管理员会话）处理反馈、写回复 / 内部备注，并配置问题类型。截图支持上传到私有 Cloudflare R2
（`R2_ENDPOINT` / `R2_BUCKET` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY`，未配置时只能粘贴截图链接），配置步骤见
[docs/r2-feedback-screenshots-setup.md](docs/r2-feedback-screenshots-setup.md)。

## Repository Layout

- `app/`：Web 应用。
- `components/ClassroomSimulation.tsx`：教室 Canvas、动画循环和交互控制。
- `lib/classroom-runtime.ts`：状态目标、walkability、A* 和方向选择。
- `assets/design/concepts/`：已确认的角色和场景概念图。
- `assets/design/specs/`：视觉规范与生产约束。
- `assets/design/sprites/characters/`：仓库内可复用的角色静态图、动画帧、sheet 和 GIF。

本仓库是项目的正式来源。上级目录中的 `design/` 仅保留历史制作过程与实验文件，确认后的资产必须进入本仓库。
