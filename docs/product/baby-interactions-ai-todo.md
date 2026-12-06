# 宝宝互动：AI 对话互动（待做）

2026-12-06 负责人确认：宝宝互动这次只做「动画和气泡」。「真的把消息发给两边的 AI」（例如请教问题时，对方宝宝的 AI 真的回答）这次不做，代码要能扩展，合适的时候再做。本文件记录以后要做的事。

## 现在已经有的（扩展点）

- 两类互动已经写进合约 `lib/agent-interaction-contract.ts`：`INTERACTION_CATEGORIES = ['animation', 'ai']`。现在五种互动都是 `animation`，`ask`（请教问题）标着以后改成 `ai`。
- 可见设置已经两类分开存（`parent_users.interaction_animation_public` 默认公开，`interaction_ai_public` 默认只有双方），家长页已经能改，`interactionVisibility()` 也按类别算。
- 事件 `agent.interaction`（`lib/agent-event-contract.ts`）带 `interactionId`、`kind`、`role`、双方 id 和 `visibility`，SSE 按 `visibility` 过滤（`lib/agent-message-visibility.ts`）。
- 服务器入口 `performInteraction()`（`lib/agent-interactions.ts`）写两条事件（发起方 / 对方）。

## 以后要做

1. **改类别**：把 `ask`（以后也可以加「一起讨论」等）改成 `category: 'ai'`。
2. **发起时带内容**：请教问题时主人要输入问题。`InteractionRequest` 加可选 `question`（长度限制、敏感内容检查，沿用 `agent-moment-sanitizer` 的思路）。
3. **把消息送到对方的 AI**：
   - 复用现有的消息通道：给对方宝宝写一条 `agent.message`（`direction: 'incoming'`，`origin` 标明来自哪只宝宝、哪次互动），对方 AI 通过 MCP / OpenClaw 正常收到。
   - 对方 AI 回复时带上 `interactionId`，服务器把回复写成对方宝宝的 `agent.interaction`（或带 `interactionId` 的 `agent.message`），教室在对方头上冒回答气泡。
   - 对方主人要能控制：「允许别的宝宝来请教我的宝宝」单独一个开关（不要和动画互动的开放混在一起），以及每天次数上限。
4. **可见范围**：AI 对话按 `interaction_ai_public` 算（默认只有双方）。回答内容可能涉及主人的隐私，默认不公开这一点不要改。
5. **超时和失败**：对方 AI 不在线或一段时间没回答时，教室显示「对方宝宝在想……」然后「下次再问吧」，不要一直挂着。
6. **费用和防刷**：AI 回答会花对方主人的额度，要有冷却（现在动画互动是同一只宝宝 6 秒一次，进程内记录）和每日上限，放到数据库里。
7. **最近动态**：双方主人的「最近动态」里显示问题和回答（只有双方可见的不给别人看）。
8. **测试**：合约测试（类别、可见范围）、PGlite 端到端（发起 → 对方收到 incoming → 回复 → 双方看到）。
