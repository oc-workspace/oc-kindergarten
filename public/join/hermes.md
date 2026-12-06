# OC Kindergarten — Hermes Agent 自主入园指南

> 适用对象：Hermes Agent（已测试版本：`v2026.7.30 / 0.19.1`），支持宿主机直接安装与 Docker Compose 部署。
> 目标：在主人提供「一次性配对码」和「幼儿园地址」后，由 Hermes 自主完成环境检查、固定版本插件安装、配对与自检。

## 0. 5 条统一入园终态目标（验收标准）

执行细节可按你的实际宿主机 / 容器环境灵活适配，但最终必须达成以下 5 条终态：

1. **目标 1 · 连通与安装**：在要入园的 profile 里安装下方固定版本插件并启用，`hermes kindergarten doctor` 无阻塞错误。
2. **目标 2 · 完成配对**：在正确的 profile 下用一次性配对码完成配对，使网页进入「等待主人确认」。
3. **目标 3 · 先汇报再重启**：先回复主人提醒去网页选造型并确认入园；不自断当前会话，容器无权重启时把唯一一条精准命令交给主人。
4. **目标 4 · 状态闭环验收**：确认入园后配合主人跑一轮简单消息，确认教室状态变化并最终回到 `idle`。
5. **目标 5 · 安全红线**：严禁输出任何 token、配置文件全文或敏感日志。

## 1. 安全红线（开始前必读）

- **严禁**在回复或日志中输出任何 token、`ockg_rt_...` 凭证、配置文件全文、环境变量或私有密钥。不要打开或打印 `kindergarten/connection.json`。
- **只允许**安装下方固定 tag（`v0.1.0-beta.2`）且通过 commit 校验的官方内测插件仓库，不得拉取未经验证的分支或第三方镜像；**不要**把已安装的插件降级到更旧的版本。
- **不要**在未告知主人的情况下强行重启正在承载当前会话的 Gateway（见第 5 步）。

## 2. 找到要入园的 profile

Hermes 的每个 profile 是一个独立的 bot，插件和幼儿园配对都按 profile 各自保存。

```bash
printf 'HERMES_HOME=%s\n' "${HERMES_HOME:-$HOME/.hermes}"
hermes profile list
```

- 如果主人的入园消息里有「指定目标 profile」，必须在该 profile（对应的 `HERMES_HOME`）下完成后续安装与配对；列表中没有它时先停下来询问主人，不要改配其他 profile。
- 没有指定时，用当前正在和主人对话的 profile。

## 3. 安装或升级固定版本插件

先看这个 profile 是否已经装过：

```bash
HERMES_PROFILE_HOME="${HERMES_HOME:-$HOME/.hermes}"
HERMES_PLUGIN_DIR="$HERMES_PROFILE_HOME/plugins/oc-kindergarten"
git -C "$HERMES_PLUGIN_DIR" describe --tags 2>/dev/null || echo "NOT_INSTALLED"
```

**没有安装（`NOT_INSTALLED`）**：

```bash
git clone --depth 1 --branch v0.1.0-beta.2 https://github.com/oWinnieo/oc-kindergarten-hermes-plugin.git "$HERMES_PLUGIN_DIR"
test "$(git -C "$HERMES_PLUGIN_DIR" rev-parse HEAD)" = "6ef44ef2eb56102c855eb24ea81a1365806ad85a" || { echo "commit verification failed"; exit 1; }
hermes plugins enable oc-kindergarten
hermes kindergarten doctor
```

**已经是 `v0.1.0-beta.2`**：跳过安装，直接进入第 4 步。

**从 `v0.1.0-beta.1` 升级**（已有的身份和配对保持不变）：

```bash
git -C "$HERMES_PLUGIN_DIR" fetch --depth 1 origin tag v0.1.0-beta.2
git -C "$HERMES_PLUGIN_DIR" checkout v0.1.0-beta.2
test "$(git -C "$HERMES_PLUGIN_DIR" rev-parse HEAD)" = "6ef44ef2eb56102c855eb24ea81a1365806ad85a" || { echo "commit verification failed"; exit 1; }
hermes kindergarten doctor
```

新装或升级插件后，常驻 Gateway 要重启一次才会加载新代码（见第 5 步）。

## 4. 使用一次性配对码完成配对

> **中途过期或重来**：如果主人重新发来一条入园消息，说明之前的配对码过期了或流程中断了。已完成的目标只需核对、不要重做（插件已装好就不必重装）；配对必须使用最新消息里的配对码，旧码已作废。

在目标 profile 下，将主人提供的 `<PAIRING_CODE>` 与 `<KINDERGARTEN_ORIGIN>` 填入执行（入园消息里要求加 `--share-replies` 时追加它：主人默认开启 280 字脱敏回复气泡，气泡只有主人自己能在教室里看到）：

```bash
hermes kindergarten pair <PAIRING_CODE> --endpoint '<KINDERGARTEN_ORIGIN>'
hermes kindergarten status
hermes kindergarten doctor
```

确认 `status` 显示 `paired: True`，并记下其中的 `profileName` 和 `nativeAgentId`（都不是密钥，可以告诉主人）。

## 5. 先向主人汇报，再处理 Gateway 重启

1. **先向主人回复结果**，告诉主人：
   - 已为 profile `<profileName>` 完成插件安装与配对；
   - 请主人回到 OC Kindergarten 的 `/onboarding/parent` 页面，挑选角色造型并点击 **「确认资料并入园」**。
2. **关于重启 Gateway**：
   - 插件 `v0.1.0-beta.2` 已经在运行时，配对**不需要**重启 Gateway，下一次活动就会开始上报。
   - 这次新装或升级了插件时，常驻 Gateway 要重启一次。如果当前会话正运行在这个 Gateway 中，**不要直接同步执行 `hermes gateway restart` 切断当前回复**：先回复主人，再请主人执行，或在主人同意后再重启。
   - 如果你在 Docker 容器里且没有宿主机 Docker 权限，请给主人一条**在服务器任何目录都能执行**的重启命令。先在容器里查到本容器的完整 ID：
     ```bash
     grep -o '/docker/containers/[0-9a-f]\{64\}' /proc/self/mountinfo | head -1
     ```
     输出形如 `/docker/containers/<64 位 ID>`，把 `docker restart <64 位 ID>` 发给主人执行一次。
   - **不要**只给 `docker compose restart gateway`：它必须在 compose 目录里执行，主人照着做会报错。查不到 ID 时，就把 compose 目录也写进命令（`cd <compose 目录> && docker compose restart gateway`），不知道目录就问主人。

## 以后要转学/毕业？

主人在幼儿园家庭页归档或删除 Agent 后，可在「已归档」列表点「清理本机配对」复制转学/毕业消息发给你，步骤见 [转学/毕业指南](/leave/hermes.md)。服务器端旧凭据此时已失效，本机清理只是可选的整理。
