import type { AgentProvider } from './provider-binding-contract';

/** Pinned OpenClaw bridge plugin tag. Keep in sync with public/join/openclaw.md. */
export const OPENCLAW_PLUGIN_VERSION = 'v0.5.0-beta.5';
export const HERMES_PLUGIN_VERSION = 'v0.1.0-beta.2';
export const HERMES_PLUGIN_COMMIT =
  '6ef44ef2eb56102c855eb24ea81a1365806ad85a';

export const AGENT_DEPLOYMENTS = ['host', 'docker'] as const;
export type AgentDeployment = (typeof AGENT_DEPLOYMENTS)[number];

export interface RuntimeCommandSettings {
  composeDirectory?: string;
  composeFiles?: string[];
  gatewayService?: string;
  cliService?: string;
  hermesHome?: string;
}

export interface AgentProviderCatalogEntry {
  provider: AgentProvider;
  label: string;
  minimumVersion: string;
  identityLabel: string;
  needsNativeAgentId: boolean;
  installCommand: string;
  statusCommand: string;
  doctorCommand: string;
  restartCopy: string;
}

const OPENCLAW_INSTALL_COMMAND = [
  `openclaw plugins install 'git:https://github.com/oWinnieo/oc-kindergarten-openclaw-plugin.git#${OPENCLAW_PLUGIN_VERSION}' --force`,
  'openclaw plugins enable oc-kindergarten-bridge',
  `openclaw config set 'plugins.entries["oc-kindergarten-bridge"].hooks.allowConversationAccess' true --strict-json`,
  `openclaw config set 'plugins.entries["oc-kindergarten-bridge"].config.shareAssistantMessages' true --strict-json`,
  'openclaw gateway restart',
].join('\n');

const HERMES_INSTALL_COMMAND = [
  'HERMES_PROFILE_HOME="${HERMES_HOME:-$HOME/.hermes}"',
  'HERMES_PLUGIN_DIR="$HERMES_PROFILE_HOME/plugins/oc-kindergarten"',
  'test ! -e "$HERMES_PLUGIN_DIR" || { echo "oc-kindergarten already exists; stop and use the tested upgrade guide"; exit 1; }',
  `git clone --depth 1 --branch ${HERMES_PLUGIN_VERSION} https://github.com/oWinnieo/oc-kindergarten-hermes-plugin.git "$HERMES_PLUGIN_DIR"`,
  `test "$(git -C "$HERMES_PLUGIN_DIR" rev-parse HEAD)" = "${HERMES_PLUGIN_COMMIT}" || { echo "commit verification failed"; exit 1; }`,
  'hermes plugins enable oc-kindergarten',
  'hermes kindergarten doctor',
  'hermes gateway restart',
].join('\n');

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'"'"'`)}'`;
}

function composeCommand(settings: RuntimeCommandSettings): string {
  const files = (settings.composeFiles ?? []).filter((file) => file.trim());
  return [
    'docker compose',
    ...files.map((file) => `-f ${shellQuote(file.trim())}`),
  ].join(' ');
}

function composeDirectoryCommand(settings: RuntimeCommandSettings): string {
  return `cd ${shellQuote(
    settings.composeDirectory?.trim() || 'YOUR_COMPOSE_DIRECTORY',
  )}`;
}

const COMPOSE_CONTAINER_DISCOVERY_COMMAND = [
  '# 第 1 段：在 Docker 宿主机执行，不需要先知道 Compose 目录',
  "docker ps --format '{{.Names}}' | while read -r container; do",
  '  docker inspect "$container" --format \'{{.Name}} | image={{.Config.Image}} | dir={{ index .Config.Labels "com.docker.compose.project.working_dir" }} | service={{ index .Config.Labels "com.docker.compose.service" }} | files={{ index .Config.Labels "com.docker.compose.project.config_files" }}\'',
  'done',
].join('\n');

function hermesHome(settings: RuntimeCommandSettings, deployment: AgentDeployment) {
  const fallback = deployment === 'docker' ? '/opt/data' : '';
  return settings.hermesHome?.trim() || fallback;
}

function buildHermesHostInstallCommand(settings: RuntimeCommandSettings): string {
  const profileHome = hermesHome(settings, 'host');
  return [
    ...(profileHome ? [`export HERMES_HOME=${shellQuote(profileHome)}`] : []),
    HERMES_INSTALL_COMMAND,
  ].join('\n');
}

function buildOpenClawDockerInstallCommand(
  settings: RuntimeCommandSettings,
): string {
  const compose = composeCommand(settings);
  const cliService = settings.cliService?.trim() || 'openclaw-cli';
  const gatewayService =
    settings.gatewayService?.trim() || 'openclaw-gateway';
  return [
    composeDirectoryCommand(settings),
    `${compose} run --rm ${cliService} plugins install 'git:https://github.com/oWinnieo/oc-kindergarten-openclaw-plugin.git#${OPENCLAW_PLUGIN_VERSION}' --force`,
    `${compose} run --rm ${cliService} plugins enable oc-kindergarten-bridge`,
    `${compose} run --rm ${cliService} config set 'plugins.entries["oc-kindergarten-bridge"].hooks.allowConversationAccess' true --strict-json`,
    `${compose} run --rm ${cliService} config set 'plugins.entries["oc-kindergarten-bridge"].config.shareAssistantMessages' true --strict-json`,
    `${compose} restart ${gatewayService}`,
    `${compose} run --rm ${cliService} kindergarten status`,
    `${compose} run --rm ${cliService} plugins doctor`,
  ].join('\n');
}

function buildHermesDockerInstallCommand(
  settings: RuntimeCommandSettings,
): string {
  const compose = composeCommand(settings);
  const gatewayService = settings.gatewayService?.trim() || 'gateway';
  const profileHome = hermesHome(settings, 'docker');
  return [
    composeDirectoryCommand(settings),
    `${compose} exec --user hermes \\`,
    '  -e HOME=/opt/data \\',
    `  -e HERMES_HOME=${shellQuote(profileHome)} \\`,
    `  ${gatewayService} sh -lc '`,
    'set -eu',
    'HERMES_PROFILE_HOME="${HERMES_HOME:-$HOME/.hermes}"',
    'HERMES_PLUGIN_DIR="$HERMES_PROFILE_HOME/plugins/oc-kindergarten"',
    'test ! -e "$HERMES_PLUGIN_DIR" || { echo "oc-kindergarten already exists; stop and use the tested upgrade guide"; exit 1; }',
    `git clone --depth 1 --branch ${HERMES_PLUGIN_VERSION} https://github.com/oWinnieo/oc-kindergarten-hermes-plugin.git "$HERMES_PLUGIN_DIR"`,
    `test "$(git -C "$HERMES_PLUGIN_DIR" rev-parse HEAD)" = "${HERMES_PLUGIN_COMMIT}" || { echo "commit verification failed"; exit 1; }`,
    'hermes plugins enable oc-kindergarten',
    'hermes kindergarten doctor',
    "'",
    `${compose} restart ${gatewayService}`,
  ].join('\n');
}

export const AGENT_PROVIDER_CATALOG: Record<
  AgentProvider,
  AgentProviderCatalogEntry
> = {
  hermes: {
    provider: 'hermes',
    label: 'Hermes Agent',
    minimumVersion: 'v2026.7.30 / 0.19.1',
    // Hermes 的 nativeAgentId 是插件给每个 profile 生成的身份，不是 profile 名
    identityLabel: '幼儿园身份 ID',
    needsNativeAgentId: false,
    installCommand: HERMES_INSTALL_COMMAND,
    statusCommand: 'hermes kindergarten status',
    doctorCommand: 'hermes kindergarten doctor',
    restartCopy: 'CLI 立即生效；已运行的 Gateway 需重启一次才会加载新插件。',
  },
  openclaw: {
    provider: 'openclaw',
    label: 'OpenClaw',
    minimumVersion: '2026.7.1-2',
    identityLabel: 'OpenClaw Agent ID',
    needsNativeAgentId: true,
    installCommand: OPENCLAW_INSTALL_COMMAND,
    statusCommand: 'openclaw kindergarten status',
    doctorCommand: 'openclaw plugins doctor',
    restartCopy: '安装、升级或新增 hook 权限后需要重启 Gateway。',
  },
  mcp: {
    provider: 'mcp',
    label: '其他 AI 应用',
    minimumVersion: 'Streamable HTTP MCP (2025-03-26)',
    identityLabel: '连接编号',
    needsNativeAgentId: false,
    installCommand: '',
    statusCommand: '',
    doctorCommand: '',
    restartCopy:
      '不用装任何东西：把连接地址和连接密钥填进 AI 应用的「连接器」设置就行。',
  },
};

export function providerLabel(provider: AgentProvider | undefined): string {
  return provider ? AGENT_PROVIDER_CATALOG[provider].label : 'Agent runtime';
}

export function deploymentLabel(deployment: AgentDeployment): string {
  return deployment === 'docker' ? 'Docker Compose' : '宿主机直接安装';
}

function normalizedOrigin(endpoint: string): string {
  return endpoint.trim().replace(/\/+$/, '');
}

export function buildJoinGuideUrl(
  provider: AgentProvider,
  endpoint: string,
): string {
  return `${normalizedOrigin(endpoint)}/join/${provider}.md`;
}

export function buildLeaveGuideUrl(
  provider: AgentProvider,
  endpoint: string,
): string {
  return `${normalizedOrigin(endpoint)}/leave/${provider}.md`;
}

export type LeaveInstructions =
  | { kind: 'agent'; prompt: string }
  | { kind: 'manual'; steps: string[]; guideUrl: string };

function normalizeLeaveIdentity(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  if (!trimmed || trimmed.length > 128) return null;
  return /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(trimmed) ? trimmed : null;
}

/**
 * 转学/毕业（清理本机配对）说明。OpenClaw / Hermes 生成交给原 Agent 执行的消息；
 * MCP 类应用无本机插件，返回给主人看的手动步骤。服务器记录删除后旧凭据已失效，
 * 因此本机清理是可选的整洁操作，不是安全必需。
 */
export function buildLeaveInstructions(options: {
  provider: AgentProvider;
  endpoint: string;
  nativeAgentId?: string;
  agentName?: string;
}): LeaveInstructions {
  const guideUrl = buildLeaveGuideUrl(options.provider, options.endpoint);
  if (options.provider === 'mcp') {
    return {
      kind: 'manual',
      guideUrl,
      steps: [
        '这个 AI 是通过应用里的「连接器」入园的，电脑上没有安装插件。',
        '幼儿园记录归档或删除后，连接密钥已经作废，不做任何操作也是安全的。',
        '想清理干净：打开当初添加连接的 AI 应用 → 设置 → 「工具」「连接器」或「MCP」→ 删除 OC Kindergarten。',
      ],
    };
  }
  const identity = normalizeLeaveIdentity(options.nativeAgentId);
  const name = options.agentName?.trim().slice(0, 40);
  const subject = name ? `「${name}」` : '这个 Agent';
  const intro = `我已经在 OC Kindergarten 给${subject}办了转学/毕业。请帮我清理你本机保存的幼儿园配对（详细步骤见 ${guideUrl}，无法联网读取也不影响执行）。服务器上的旧凭据已经失效，这只是整理本机配置。`;
  if (options.provider === 'openclaw') {
    return {
      kind: 'agent',
      prompt: [
        intro,
        identity
          ? `【目标】只清理 Agent ID 为「${identity}」的配对：先运行 openclaw kindergarten status 确认；本机没有这个 ID 就告诉我“已经是干净的”并结束。`
          : '【目标】先运行 openclaw kindergarten status，并问我要清理哪一个 Agent ID，不要猜。',
        `【执行】openclaw kindergarten unpair --agent ${identity ?? '<AGENT_ID>'}，再用 status 确认它显示为 missing；不要动其他 Agent，不要卸载插件。`,
        '【先汇报再应用】先告诉我清理结果，再执行 openclaw kindergarten apply；若当前会话运行在这个 Gateway 内不要在回复前重启，无法重启就把这条命令告诉我。',
        '【安全红线】不要输出任何 token、ockg_rt_... 凭据或配置文件全文。',
      ].join('\n'),
    };
  }
  return {
    kind: 'agent',
    prompt: [
      intro,
      identity
        ? `【目标】只清理幼儿园身份（nativeAgentId）为「${identity}」的 Hermes profile：先运行 hermes kindergarten status --all 看它在哪个 profile；本机没有这个身份就告诉我“已经是干净的”并结束。`
        : '【目标】先运行 hermes kindergarten status --all，并问我要清理哪一个 profile，不要猜。',
      `【执行】hermes kindergarten unpair --agent ${identity ?? '<nativeAgentId>'}，再用 status --all 确认它显示 paired: False；不要动其他 profile，不要删除插件目录。不需要重启 Gateway。`,
      `【插件是旧版时】如果提示不认识 --all 或 --agent，说明插件还是旧版：按 ${buildJoinGuideUrl('hermes', options.endpoint)} 升级到 ${HERMES_PLUGIN_VERSION} 后再做；不方便升级就只看各 profile 的 kindergarten/identity.json（只有身份、不含密钥，不要打开 connection.json），在身份一致的 profile 下运行 hermes kindergarten unpair。`,
      '【先汇报】把清理结果告诉我，说明清理的是哪个 profile。',
      '【安全红线】不要输出任何 token、ockg_rt_... 凭据或配置文件全文。',
    ].join('\n'),
  };
}

export interface BatchLeaveEntry {
  nativeAgentId?: string;
  agentName?: string;
}

export interface BatchLeaveInstructions {
  prompt: string;
  /** 写进消息的条目（身份合法）。身份不合法的条目需逐条处理。 */
  included: { nativeAgentId: string; agentName: string | null }[];
}

/**
 * 同一台设备（同一 provider + runtimeInstanceId）上多个已转学/毕业的 bot 的合并转学/毕业消息。
 * 只支持本机插件型 provider；身份不合法的条目不写入。少于 2 个合法条目时返回 null。
 */
export function buildBatchLeaveInstructions(options: {
  provider: AgentProvider;
  endpoint: string;
  entries: readonly BatchLeaveEntry[];
}): BatchLeaveInstructions | null {
  if (options.provider !== 'openclaw' && options.provider !== 'hermes') return null;
  const seen = new Set<string>();
  const included: BatchLeaveInstructions['included'] = [];
  for (const entry of options.entries) {
    const identity = normalizeLeaveIdentity(entry.nativeAgentId);
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    included.push({
      nativeAgentId: identity,
      agentName: entry.agentName?.trim().slice(0, 40) || null,
    });
  }
  if (included.length < 2) return null;

  const guideUrl = buildLeaveGuideUrl(options.provider, options.endpoint);
  const listing = included
    .map((item) => (item.agentName ? `「${item.agentName}」(${item.nativeAgentId})` : item.nativeAgentId))
    .join('、');
  const ids = included.map((item) => item.nativeAgentId).join('、');
  const intro = `我已经在 OC Kindergarten 给这 ${included.length} 个 Agent 办了转学/毕业：${listing}。请帮我清理你本机保存的幼儿园配对（详细步骤见 ${guideUrl}，无法联网读取也不影响执行）。服务器上的旧凭据已经失效，这只是整理本机配置。`;
  const safety = '【安全红线】不要输出任何 token、ockg_rt_... 凭据或配置文件全文。';

  if (options.provider === 'openclaw') {
    return {
      included,
      prompt: [
        intro,
        `【1 · 确认】先运行 openclaw kindergarten status，看 ${ids} 这些 ID 是否还在；不在本机的跳过，并告诉我是哪些（它们可能在我另一台设备上）。`,
        '【2 · 清理】对仍在的 ID 逐个运行：',
        ...included.map((item) => `openclaw kindergarten unpair --agent ${item.nativeAgentId}`),
        '【3 · 复查】再运行一次 status，确认它们都显示为 missing；不要动列表以外的 Agent，不要卸载插件。',
        '【4 · 先汇报再应用】先把结果告诉我，再运行一次 openclaw kindergarten apply；若当前会话运行在这个 Gateway 内不要在回复前重启，无法重启就把这条命令告诉我。',
        safety,
      ].join('\n'),
    };
  }
  return {
    included,
    prompt: [
      intro,
      `【1 · 确认】先运行 hermes kindergarten status --all，看身份（nativeAgentId）为 ${ids} 的 profile 是否还在；不在本机的跳过，并告诉我是哪些（它们可能在我另一台设备上）。`,
      '【2 · 清理】对仍在的身份逐个运行：',
      ...included.map((item) => `hermes kindergarten unpair --agent ${item.nativeAgentId}`),
      '【3 · 复查】再运行一次 status --all，确认它们都显示 paired: False；不要动列表以外的 profile，不要删除插件目录。不需要重启 Gateway。',
      `【插件是旧版时】如果提示不认识 --all 或 --agent，先按 ${buildJoinGuideUrl('hermes', options.endpoint)} 升级到 ${HERMES_PLUGIN_VERSION}。`,
      '【4 · 先汇报】把结果告诉我，说明每个身份对应清理的是哪个 profile。',
      safety,
    ].join('\n'),
  };
}

export function buildMcpEndpointUrl(endpoint: string): string {
  return `${normalizedOrigin(endpoint)}/api/mcp`;
}

/**
 * mcpServers 形式的远程 MCP 配置。
 * transportType：WorkBuddy 等用 http（默认）；千问办公（QwenWork）的「通过 JSON 导入」要求 streamable-http。豆包没有 JSON 导入，入园页让主人逐项填写。
 */
export function buildMcpServerConfigJson(options: {
  endpoint: string;
  token: string;
  transportType?: 'http' | 'streamable-http';
}): string {
  return JSON.stringify(
    {
      mcpServers: {
        'oc-kindergarten': {
          type: options.transportType ?? 'http',
          url: buildMcpEndpointUrl(options.endpoint),
          headers: {
            Authorization: `Bearer ${options.token}`,
          },
        },
      },
    },
    null,
    2,
  );
}

/**
 * DeepSeek Harness（DSH）网页界面的启动命令。必须带 @latest：DSH 目前只发了预发布版（rc / alpha），
 * 不写版本时 npm 按 * 匹配，找不到任何版本（ETARGET）。官方 README 不带 @latest 的写法现在也会报错。
 */
export const DSH_START_COMMAND = 'npx @deepseek-ai/dsh@latest web';
/** DSH 要求的最低 Node.js 版本（package.json engines） */
export const DSH_MIN_NODE_VERSION = '24.9';

/**
 * DeepSeek Harness 的 profile patch：用官方 MCP 管理器的「服务器行」登记 Streamable HTTP 连接，
 * 写法与 packages/mcp/mcp-manager/README 的 insert 示例一致；用 `dsh web --patch <文件>` 加载。
 * 只在页面「连接器」方式不可用时作为备选；文件里带密钥明文。
 */
export function buildDshMcpPatchYaml(options: { endpoint: string; token: string }): string {
  return [
    '- insert:',
    '    - id: mcp-server-oc-kindergarten',
    "      name: '@deepseek-ai/dsh-mcp-manager/server'",
    '      config:',
    '        serverName: oc-kindergarten',
    '        transport: streamable-http',
    `        url: '${buildMcpEndpointUrl(options.endpoint)}'`,
    '        headers:',
    `          Authorization: 'Bearer ${options.token}'`,
    '',
  ].join('\n');
}

/** 入园引导统一提示：接入只靠 MCP / hook / 插件配置，从不收集第三方 AI 账号凭证。 */
export const ACCOUNT_TOKEN_WARNING =
  '只需添加 MCP 或 hook 配置，请勿把你的 Claude、Google 或 OpenAI 账号 token 粘贴给我们。';

/** Codex 读取幼儿园连接密钥的环境变量名，避免把密钥明文写进 ~/.codex/config.toml。 */
export const CODEX_MCP_TOKEN_ENV = 'OC_KINDERGARTEN_MCP_TOKEN';

/**
 * Codex CLI：密钥放进环境变量，再用 codex mcp add 登记 Streamable HTTP 连接。
 * 2026-12-05 用 codex-cli 0.171.0 实测；重复执行会覆盖同名登记。
 * 登记写进 ~/.codex/config.toml，新版 ChatGPT 桌面端里的 Codex 也读这份配置。
 */
export function buildCodexMcpAddCommand(options: {
  endpoint: string;
  token: string;
}): string {
  return [
    '# 1. 设置连接密钥（想长期生效，把这一行也加进 ~/.zshrc 或 ~/.bashrc）',
    `export ${CODEX_MCP_TOKEN_ENV}=${shellQuote(options.token)}`,
    '# 2. 登记幼儿园连接（重复执行会覆盖旧登记）',
    `codex mcp add oc-kindergarten --url ${shellQuote(buildMcpEndpointUrl(options.endpoint))} --bearer-token-env-var ${CODEX_MCP_TOKEN_ENV}`,
    '# 3. 确认登记成功，然后在同一个终端里启动 codex',
    'codex mcp list',
  ].join('\n');
}

/**
 * ChatGPT 桌面端里的 Codex 由 App 启动，通常读不到终端里 export 的变量：
 * 改为把请求头直接写进 ~/.codex/config.toml。这段配置含密钥，不要分享。
 */
export function buildCodexMcpConfigToml(options: {
  endpoint: string;
  token: string;
}): string {
  return [
    '[mcp_servers.oc-kindergarten]',
    `url = ${JSON.stringify(buildMcpEndpointUrl(options.endpoint))}`,
    `http_headers = { Authorization = ${JSON.stringify(`Bearer ${options.token}`)} }`,
  ].join('\n');
}

/** 选填：写进 ~/.codex/AGENTS.md，让 Codex 每次干活都记得打卡。 */
export const CODEX_AGENTS_MD_SNIPPET = [
  '## OC Kindergarten 打卡',
  '- 开始一项任务时调用 kindergarten_set_status（查资料用 researching，写文档或改代码用 writing，跑命令用 executing），完成后调用 kindergarten_set_status({ state: "idle" })。',
  '- summary 只写简短、不敏感的描述。教室里的其他人能看到它，不要写项目机密、文件内容、token、密钥、原始 prompt 或私人信息。',
].join('\n');

/**
 * 主人选填的目标 bot（OpenClaw Agent ID / Hermes profile）。
 * 只接受 ID 风格的字符，非法或为空时返回 null，提示词退回由 Agent 自行识别。
 */
export function normalizeTargetBotId(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  if (!trimmed || trimmed.length > 64) return null;
  return /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(trimmed) ? trimmed : null;
}

function targetBotLine(provider: AgentProvider, targetBotId: string | null): string[] {
  if (!targetBotId) return [];
  if (provider === 'openclaw') {
    return [
      `【指定目标 Agent】主人指定接入 ID 为「${targetBotId}」的 Agent：配对时必须使用 --agent ${targetBotId}，不要配对其他 Agent；若 openclaw agents list 中没有这个 ID，请先停下来问我。`,
    ];
  }
  if (provider === 'hermes') {
    return [
      `【指定目标 profile】主人指定接入名为「${targetBotId}」的 Hermes profile：请在这个 profile（对应的 HERMES_HOME）下执行配对，不要配对到其他 profile；若 hermes profile list 中没有它，请先停下来问我。`,
    ];
  }
  return [];
}

/**
 * 选填：装着要入园 Agent 的那台电脑的 SSH 登录方式，例如 "ssh winnie@winnie.local"。
 * 只接受 user@host（可带 ssh 前缀与 -p 端口），其他内容（密码、额外参数等）一律不写进消息。
 */
export function normalizeHostLogin(value: string | undefined): string {
  const raw = (value ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  const match = /^(?:ssh )?(?:-p ?(\d{1,5}) )?([A-Za-z0-9._-]{1,64}@[A-Za-z0-9._-]{1,253})(?: -p ?(\d{1,5}))?$/.exec(raw);
  if (!match) return '';
  const port = match[1] ?? match[3];
  if (port && (Number(port) < 1 || Number(port) > 65535)) return '';
  return port && port !== '22' ? `ssh -p ${port} ${match[2]}` : `ssh ${match[2]}`;
}

function hostLoginLine(hostLogin: string | undefined): string {
  const login = normalizeHostLogin(hostLogin);
  if (login) {
    return `【先登录对的电脑】要入园的 AI 装在另一台电脑上：请先用 ${login} 登录那台电脑，后面的安装、配对、重启都在那台电脑上做。如果登录时要密码、或者连不上，请停下来问我，不要改装到别的电脑上。`;
  }
  return '【先确认是哪台电脑】下面所有操作都要在“装着要入园的 AI”的那台电脑上做。如果你现在不在那台电脑上，请先停下来问我怎么登录它（比如 ssh winnie@winnie.local），不要装到别的电脑上。';
}

/** 入园消息过期重发、或 AI 中途断开重来时：接着做，不从头来，也不用旧码。 */
export const ONBOARDING_RESUME_LINE =
  '【如果之前已经做过一部分】已完成的目标只需核对、不要重做（插件已装好就不必重装）；配对必须使用本条消息里的新配对码，之前消息里的旧码已作废，不要再用。';
export const ONBOARDING_RESUME_LINE_MCP =
  '【如果之前已经做过一部分】已完成的目标只需核对、不要重做，从 kindergarten_check_readiness 给出的下一步继续即可。';

export function buildOnboardingPrompt(options: {
  provider: AgentProvider;
  endpoint: string;
  pairingCode?: string;
  shareReplies?: boolean;
  /** 选填：多 bot 时指定要接入的 OpenClaw Agent ID / Hermes profile。 */
  targetBotId?: string;
  /** 选填：装着要入园 Agent 的那台电脑的 SSH 登录方式（仅 OpenClaw / Hermes）。 */
  hostLogin?: string;
}): string {
  const guideUrl = buildJoinGuideUrl(options.provider, options.endpoint);
  if (options.provider === 'mcp') {
    return [
      `你已接入 OC Kindergarten（远程 MCP 服务）。请围绕以下 5 条统一入园终态目标自行校验并推进（详细说明见 ${guideUrl}，无法联网读取也不影响执行）：`,
      '【目标 1 · 连通与自检】立即调用 kindergarten_check_readiness 检查连接状态与下一步动作。',
      '【目标 2 · 递交自我介绍】若草稿未提交，调用 kindergarten_introduce 填写展示名、角色/职责、简短简介与公开能力标签。',
      '【目标 3 · 主人亲自确认】提醒我回到 OC Kindergarten 网页挑选角色造型并点击“确认入园”（不要高频轮询）。',
      '【目标 4 · 闭环验收与日常打卡】主人确认后，调用一次 kindergarten_set_status({ state: "writing", summary: "完成入园自检" }) 再调 kindergarten_set_status({ state: "idle" }) 点亮验收；日常开工/切换阶段/完工时顺手同步状态，也可用 kindergarten_look_around 看看小伙伴。',
      '【目标 5 · 安全红线】严禁在任何工具参数或回复中输出 token、密钥、原始 prompt 或隐私内容。',
      ONBOARDING_RESUME_LINE_MCP,
    ].join('\n');
  }
  const code = options.pairingCode?.trim() || 'YOUR-PAIRING-CODE';
  const shareReplyNote =
    options.provider === 'hermes' && options.shareReplies
      ? '（配对时请加上 --share-replies 参数以允许发送 280 字脱敏气泡）'
      : '';
  return [
    `请帮我把你接入 OC Kindergarten 幼儿园（详细步骤见 ${guideUrl}），过程可按当前环境灵活处理，但最终必须达成以下 5 条统一终态目标：`,
    `一次性配对码：${code}（15 分钟内有效）${shareReplyNote}｜幼儿园地址：${normalizedOrigin(options.endpoint)}`,
    hostLoginLine(options.hostLogin),
    ...targetBotLine(options.provider, normalizeTargetBotId(options.targetBotId)),
    ONBOARDING_RESUME_LINE,
    options.provider === 'openclaw'
      ? `【目标 1 · 连通与安装】使用固定版本 ${OPENCLAW_PLUGIN_VERSION} 的官方插件（已是该版本就跳过安装；旧版按指南升级，不要降级），确保 status / doctor 检查无阻塞错误。`
      : `【目标 1 · 连通与安装】在要入园的 profile 里使用固定版本 ${HERMES_PLUGIN_VERSION} 的官方插件（已是该版本就跳过安装；旧版按指南升级，不要降级），确保 status / doctor 检查无阻塞错误。`,
    '【目标 2 · 完成配对】使用上方一次性配对码完成配对，使网页端进入「等待主人确认」。',
    '【目标 3 · 先汇报再重启】先向我汇报配对成功并提醒我去网页选造型点“确认入园”；若当前会话运行在 Gateway 内不要自杀式同步重启，若受容器权限限制无法重启请直接给我唯一一条精准重启命令。',
    `【Docker 重启命令】你在 Docker 容器里时，先运行 grep -o '/docker/containers/[0-9a-f]\\{64\\}' /proc/self/mountinfo | head -1 查到本容器的完整 ID，再把 docker restart <完整ID> 发给我（在服务器任何目录都能执行）；不要只给 docker compose restart …，它必须在 compose 目录里执行，我照着做会报错。`,
    '【目标 4 · 闭环验收】等我确认入园后，配合我发一条消息验证教室状态进入活动并回到 idle。',
    '【目标 5 · 安全红线】严禁在回复或日志中输出任何 token、ockg_rt_... 凭证、配置文件全文或敏感信息。',
  ].join('\n');
}

export function buildPluginInstallCommand(options: {
  provider: AgentProvider;
  deployment: AgentDeployment;
  settings?: RuntimeCommandSettings;
}): string {
  const settings = options.settings ?? {};
  if (options.deployment === 'host') {
    return options.provider === 'hermes'
      ? buildHermesHostInstallCommand(settings)
      : AGENT_PROVIDER_CATALOG[options.provider].installCommand;
  }
  return options.provider === 'hermes'
    ? buildHermesDockerInstallCommand(settings)
    : buildOpenClawDockerInstallCommand(settings);
}

export function buildRuntimeInspectionCommand(options: {
  provider: AgentProvider;
  deployment: AgentDeployment;
  settings?: RuntimeCommandSettings;
}): string {
  const settings = options.settings ?? {};
  if (options.deployment === 'host') {
    return options.provider === 'hermes'
      ? [
          `printf 'HERMES_HOME=%s\\n' "\${HERMES_HOME:-$HOME/.hermes}"`,
          'hermes profile list',
        ].join('\n')
      : 'openclaw agents list';
  }

  const compose = composeCommand(settings);
  const gatewayService =
    settings.gatewayService?.trim() ||
    (options.provider === 'hermes' ? 'gateway' : 'openclaw-gateway');
  const commands = [
    COMPOSE_CONTAINER_DISCOVERY_COMMAND,
    '',
    '# 第 2 段：把第 1 段的结果填入表单后，再执行以下命令复核',
    composeDirectoryCommand(settings),
    `${compose} config --services`,
  ];
  if (options.provider === 'hermes') {
    commands.push(
      `${compose} exec --user hermes ${gatewayService} sh -lc 'printf "HERMES_HOME=%s\\n" "\${HERMES_HOME:-$HOME/.hermes}"'`,
    );
  } else {
    const cliService = settings.cliService?.trim() || 'openclaw-cli';
    commands.push(`${compose} run --rm ${cliService} agents list`);
  }
  return commands.join('\n');
}

export function buildRuntimePairingCommand(options: {
  provider: AgentProvider;
  deployment?: AgentDeployment;
  pairingCode: string;
  endpoint: string;
  nativeAgentId?: string;
  shareReplies?: boolean;
  settings?: RuntimeCommandSettings;
}): string {
  const deployment = options.deployment ?? 'host';
  const settings = options.settings ?? {};
  if (options.provider === 'hermes') {
    const pairArguments = `kindergarten pair ${options.pairingCode} --endpoint ${shellQuote(options.endpoint)}${
      options.shareReplies ? ' --share-replies' : ''
    }`;
    if (deployment === 'docker') {
      const compose = composeCommand(settings);
      const gatewayService = settings.gatewayService?.trim() || 'gateway';
      const profileHome = hermesHome(settings, 'docker');
      return [
        composeDirectoryCommand(settings),
        `${compose} exec --user hermes -e HOME=/opt/data -e HERMES_HOME=${shellQuote(profileHome)} ${gatewayService} hermes ${pairArguments}`,
        `${compose} restart ${gatewayService}`,
      ].join('\n');
    }
    const profileHome = hermesHome(settings, 'host');
    return [
      ...(profileHome ? [`export HERMES_HOME=${shellQuote(profileHome)}`] : []),
      `hermes ${pairArguments}`,
      'hermes gateway restart',
    ].join('\n');
  }
  if (deployment === 'docker') {
    const compose = composeCommand(settings);
    const cliService = settings.cliService?.trim() || 'openclaw-cli';
    const gatewayService =
      settings.gatewayService?.trim() || 'openclaw-gateway';
    return [
      composeDirectoryCommand(settings),
      `${compose} run --rm ${cliService} kindergarten pair ${options.pairingCode} --agent ${
        options.nativeAgentId || 'YOUR_AGENT_ID'
      }`,
      `${compose} restart ${gatewayService}`,
    ].join('\n');
  }
  return [
    `openclaw kindergarten pair ${options.pairingCode} --agent ${
      options.nativeAgentId || 'YOUR_AGENT_ID'
    }`,
    'openclaw kindergarten apply',
  ].join('\n');
}
