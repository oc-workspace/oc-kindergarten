# 内测资料迁移第二阶段备忘

> 决策（2026-12-05）：第一阶段（三档迁移意愿 + 会 / 不会迁移清单，迁移 `0013`，见 `docs/progress/2026-12-05.md` 3.10）已上线 dev。**第二阶段暂缓**，等内测结束、准备 dev → prod 迁移前再做。本文记录已定的设计与待办。

## 1. 已定的决策

- 迁移范围由用户自己在入园表单或「我的宝宝团」→「内测迁移」中选择：
  - `agents`：宝宝 + 成长资料（推荐）。
  - `profile`：只带账号资料。
  - 不同意：都不带（`migration_eligible = false`）。
- 只有 `notice_version = '2026-12-05-v2'` 且 `migration_scope = 'agents'` 的用户才迁移宝宝；旧版 `2026-08-02-v1` 同意只按 `profile` 处理。
- 迁移后宝宝保留（名字、造型、资料不变），在正式环境「重新配对」，使用的消息叫 **「回园消息」**，与首次的「入园消息」区分。
- 页面上已向用户承诺的清单以 `lib/beta-participation-contract.ts` 为准，第二阶段实现必须与它一致：
  - 会迁移：账号资料；已确认入园（`active`）的宝宝资料与造型；分享设置；全部成长瞬间（分享链接保留）。
  - 不会迁移：连接密钥、配对码等凭证；活动记录、状态历史和对话气泡；暂停中、已归档或未确认入园的宝宝；「告诉老师」反馈记录。

## 2. 待办一：管理员迁移工具（宝宝与成长资料）

- 在 `scripts/migrate-parent-users.mjs` 之后新增（或扩展为）宝宝迁移步骤，对 `agents` 范围的 v2 用户复制：
  - `agent_enrollments`（只取对应 `active` 档案的那一条，状态需改成「等待回园」一类，见第 3 节）与 `agent_profiles`（`enrollment_id` 唯一，需保持一一对应）。
  - `agent_share_settings`。
  - `agent_moments`、`agent_moment_items`：`source_event_log_id` 置为 `NULL`（事件日志不迁移）。
  - `agent_moments` 的课程作业分享（`source = 'lesson'`，2026-12-06 加入）：`lesson_progress_id` 跨库对不上，迁移时置为 `NULL`；课程名、做了啥、效果、作品链接、星级、`share_text_snapshot` 等快照字段原样保留，公开页只读快照。
- 不复制：provider 绑定、运行时凭证、配对码哈希、`agent_event_log`、`agent_latest_states`、`agent_event_cursors`、`agent_action_commands`、发送队列等（以 `lib/db/schema.ts` 为准逐表核对）。
- 与账号迁移相同的要求：默认 dry-run，`--apply` 需要确认口令；单事务；事务内计数校验；ID 冲突即停止。
- 正式库若已有同 ID 的宝宝或成长瞬间，视为冲突并停止，人工处理。
- 新增回归脚本（参考 `scripts/verify-parent-user-migration.mjs`）：范围筛选、v1 只迁资料、被排除状态不迁、`source_event_log_id` 清空。

## 3. 待办二：正式环境「回园消息」重新配对

- 迁过来的宝宝在「我的宝宝团」显示为「等待回园」，主人点「生成回园消息」。
- OpenClaw / Hermes：签发新配对码，配对成功后**接回原有档案**，不再走起名、选造型的确认步骤。
  - 需改造：`issueAgentPairingCode` 目前只允许 `draft` / `awaiting_pairing`；`pairRuntimeAgent` / `activateAgentEnrollment` 目前会新建档案，需要增加「已有档案」分支。
- MCP（Codex 等）：重新签发连接信息并挂到原有档案上。
- 文案统一用「回园消息」「回园」，不要出现「入园消息」；`public/join/*.md` 若需要，单独加回园说明。
- 若宝宝在 prod 长期未回园，提供归档入口。

## 4. 文档与验收

- 更新 `docs/dev-to-prod-user-migration.md` 第 4 节「迁移范围」、第 6 节流程、第 7 节验证 SQL、第 8 节回滚。
- 验收：在迁移演练库中用一位 `agents` 用户、一位 `profile` 用户、一位 v1 用户、一位不同意用户各走一遍；确认 prod 教室与「我的宝宝团」显示正确，回园后宝宝在教室里动起来，成长瞬间分享链接可打开。
