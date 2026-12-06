# Hermes 后续事项备忘

> **进展（2026-12-07）**：OpenClaw 已验收，Hermes 插件按 dev → prod 流程重建（dev `oc-workspace/oc-kindergarten-hermes-plugin`，prod `oWinnieo/oc-kindergarten-hermes-plugin`），发布 `v0.1.0-beta.2`，2.1、2.2 和插件 README 已处理，详见 `docs/progress/2026-12-07.md`。剩下真实 Hermes 多 profile 端到端验收。

> 决策（2026-12-03）：**先把 OpenClaw 的入园 → 归档 → 转学/毕业 → 删除 → 重新入园全流程跑通，再照同样做法完成 Hermes。** 本文记录 Hermes 侧已知问题与待办，OpenClaw 验收完成后按此继续。

## 1. 背景与现状

- Hermes 插件仓库：<https://github.com/oWinnieo/oc-kindergarten-hermes-plugin>（公开，`main`；入园指南固定 `v0.1.0-beta.1`）。
- 插件 CLI 子命令：`hermes kindergarten {pair,status,unpair,doctor}`（见 `kindergarten/cli.py`）。
  - `unpair`：只清除**当前 profile** 的连接、待发送队列与投递状态，输出 `Unpaired this Hermes profile locally. Other profiles were not changed.`
  - 一个 Hermes bot 对应一个 profile；`pair` 没有 `--agent` 参数，在哪个 profile（`HERMES_HOME`）下执行就绑定哪个。
- 幼儿园侧已上线（2026-12-03，dev）并对 Hermes 生效的部分：
  - 入园消息选填目标 bot：Hermes 写入「指定目标 profile」（`lib/agent-provider-catalog.ts` `buildOnboardingPrompt` / `normalizeTargetBotId`）；`public/join/hermes.md` 同步说明。
  - 转学/毕业：`public/leave/hermes.md`、`buildLeaveInstructions`、`buildBatchLeaveInstructions`、家庭页「清理本机配对」与「一次清理全部」。
  - 管理员：先归档后删除、管理员归档按钮，与 provider 无关，Hermes 已自动适用。

## 2. 已知问题（必须修）

### 2.1 Hermes 转学/毕业消息按 `nativeAgentId` 匹配 profile，但 `status` 不输出该字段

- 现状：转学/毕业消息与 `public/leave/hermes.md` 让 AI「逐个 profile 运行 `hermes kindergarten status`，找到 nativeAgentId 一致的 profile」。
- 实际：`_safe_status()` 只输出 `provider`、`profile`（profile label）、`paired`、`endpointHost`、`shareReplies`、版本、`pendingOutbox`、`lastSuccessAt`、`blockedReason`，**没有 `nativeAgentId`**，AI 无法据此匹配。
- 候选修法（二选一或组合，Hermes 阶段决定）：
  1. **幼儿园侧改用 profile 名匹配**：配对时插件把 `identity.profile_label` 作为 `profileDraft.displayName` 提交，可确认入园申请里是否稳定保存了该 profile label（`agent_enrollments.draft_profile`），若是则转学/毕业消息改为「找到 profile 名为 X 且 `paired: True` 的 profile」。注意家长确认入园时可能改展示名，需要单独保存原始 profile label，不能直接用档案展示名。
  2. **插件侧在 `status` 增加非敏感的 `nativeAgentId` 输出**：需要发插件新版本并更新入园指南固定 tag。
- 修完后同步：`buildLeaveInstructions` / `buildBatchLeaveInstructions` 的 Hermes 分支、`public/leave/hermes.md`、`tools/verify-mcp-bridge.ts` 的 Hermes 断言。

### 2.2 合并转学/毕业消息里的 Gateway 重启粒度

- 现文案为「为清理过的 profile 执行 `hermes gateway restart`」。需实测 Hermes 的 gateway 是按 profile 还是全局，确认后修正文案（OpenClaw 已确认只需一次 `apply`）。

## 3. 待办

- [x] **插件 README（面向开发者）**（beta.2）：补充 `hermes kindergarten unpair` 与 `doctor` 用法、多 profile 时的配对 / 清理说明（对齐 OpenClaw 插件 README 的 pair / unpair / status 章节）。
- [ ] **面向家长的说明**：两个插件都没有小白可读的说明；计划放在幼儿园 `public/join` / `public/leave` 下，并与插件 README 互相链接。OpenClaw 版先做，Hermes 照搬。
- [x] **仓库改动流程**：按 dev（`oc-workspace`）→ prod（`oWinnieo`）规范重建（2026-12-07）。原文：：插件仓库属 `oWinnieo`，不在 dev 的 `oc-push`（`oc-workspace`）流程内。动手前需用户确认：直接在 `oWinnieo` 仓库开 PR，还是先在服务器准备好再由用户推送。
- [x] **修复 2.1**（插件 beta.2 的 `status --all` / `unpair --agent`，幼儿园消息已改）；端到端验收仍待做：，并用真实 Hermes 多 profile 环境端到端验收：入园（指定目标 profile）→ 家长确认 → 教室出现 → 归档 → 复制转学/毕业消息给原 bot → 只清理该 profile → 管理员彻底删除 → 用新配对码重新入园。
- [x] **2.2**：beta.2 起配对 / 解除配对都不需要重启 Gateway，文案已去掉重启。
- [ ] **MCP 替代接入（可选）**：核实 Hermes 是否支持带 Bearer 令牌的远程 MCP（Streamable HTTP）；若支持，在入园页注明「推荐插件方式（状态自动上报更准）；装不了插件时可选 MCP」。OpenClaw 同样待核实。

## 4. OpenClaw 先行验收清单（完成后再开始本文待办）

- [ ] 龙宝（OpenClaw `main`）按新流程重新入园：家庭页「开始接入」填写目标 bot `main` → 消息发给龙宝 → 确认网页显示的 bot ID → 选造型确认 → 首页教室出现。
- [ ] Bonnie（`encourager`）重新配对恢复实时状态。
- [ ] 归档一个 OpenClaw bot → 家庭页「清理本机配对」复制转学/毕业消息 → bot 只 unpair 该 ID 并 `apply` → 管理员彻底删除。
- [ ] 同设备多个已归档 bot 的「一次清理全部」实测。
- [ ] OpenClaw 面向家长说明定稿（作为 Hermes 版模板）。
