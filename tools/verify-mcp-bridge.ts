import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { computeEnrollmentReadiness } from '../lib/agent-enrollment-contract';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  parseAgentRuntimeEvent,
  type AgentRuntimeEvent,
} from '../lib/agent-event-contract';
import {
  ACCOUNT_TOKEN_WARNING,
  AGENT_PROVIDER_CATALOG,
  buildCodexMcpAddCommand,
  buildCodexMcpConfigToml,
  CODEX_AGENTS_MD_SNIPPET,
  CODEX_MCP_TOKEN_ENV,
  buildJoinGuideUrl,
  buildMcpEndpointUrl,
  buildMcpServerConfigJson,
  buildDshMcpPatchYaml,
  buildBatchLeaveInstructions,
  buildLeaveInstructions,
  buildOnboardingPrompt,
  ONBOARDING_RESUME_LINE,
  ONBOARDING_RESUME_LINE_MCP,
  normalizeHostLogin,
  normalizeTargetBotId,
  HERMES_PLUGIN_COMMIT,
  HERMES_PLUGIN_VERSION,
  OPENCLAW_PLUGIN_VERSION,
} from '../lib/agent-provider-catalog';
import {
  MCP_TRANSIENT_AGENT_STATE_MAX_AGE_MS,
  resolveAgentStateLiveness,
  TRANSIENT_AGENT_STATE_MAX_AGE_MS,
} from '../lib/agent-state-liveness';
import {
  handleMcpJsonRpc,
  MCP_JSONRPC_ERROR_CODES,
  MCP_PROTOCOL_VERSION,
  MCP_TOOLS,
  sanitizeMcpDisplayText,
  type McpCallerContext,
  type McpDispatchDeps,
  type McpIntroduceArgs,
} from '../lib/mcp-bridge-v1';
import { parseProviderAgentDiscovery } from '../lib/provider-binding-contract';

async function main() {
  // 1. Provider contract accepts mcp
  const discovery = parseProviderAgentDiscovery({
    schemaVersion: 1,
    provider: 'mcp',
    runtimeInstanceId: 'mcp-enrollment-1',
    nativeAgentId: 'mcp-12345678',
    adapterVersion: 'mcp-bridge-v1',
  });
  assert.equal(discovery.ok, true);
  assert.equal(AGENT_PROVIDER_CATALOG.mcp.provider, 'mcp');

  // 2. Onboarding prompt & MCP config helpers
  assert.equal(
    buildJoinGuideUrl('mcp', 'https://kindergarten.example/'),
    'https://kindergarten.example/join/mcp.md',
  );
  assert.equal(
    buildMcpEndpointUrl('https://kindergarten.example/'),
    'https://kindergarten.example/api/mcp',
  );
  const configJson = JSON.parse(
    buildMcpServerConfigJson({
      endpoint: 'https://kindergarten.example',
      token: 'ockg_rt_example_placeholder',
    }),
  ) as {
    mcpServers: {
      'oc-kindergarten': {
        type: string;
        url: string;
        headers: { Authorization: string };
      };
    };
  };
  assert.equal(configJson.mcpServers['oc-kindergarten'].type, 'http');
  assert.equal(
    configJson.mcpServers['oc-kindergarten'].url,
    'https://kindergarten.example/api/mcp',
  );
  assert.equal(
    configJson.mcpServers['oc-kindergarten'].headers.Authorization,
    'Bearer ockg_rt_example_placeholder',
  );
  // DeepSeek Harness：官方 MCP 管理器的服务器行，streamable-http + Bearer 请求头。
  const dshYaml = buildDshMcpPatchYaml({
    endpoint: 'https://kindergarten.example',
    token: 'ockg_rt_example_placeholder',
  });
  assert.match(dshYaml, /^- insert:\n/);
  assert.match(dshYaml, /name: '@deepseek-ai\/dsh-mcp-manager\/server'/);
  assert.match(dshYaml, /serverName: oc-kindergarten\n/);
  assert.match(dshYaml, /transport: streamable-http\n/);
  assert.match(dshYaml, /url: 'https:\/\/kindergarten\.example\/api\/mcp'/);
  assert.match(dshYaml, /Authorization: 'Bearer ockg_rt_example_placeholder'/);
  // 千问办公的 JSON 导入要求 streamable-http，其余字段不变。
  const qwenConfigJson = JSON.parse(
    buildMcpServerConfigJson({
      endpoint: 'https://kindergarten.example',
      token: 'ockg_rt_example_placeholder',
      transportType: 'streamable-http',
    }),
  ) as typeof configJson;
  assert.equal(qwenConfigJson.mcpServers['oc-kindergarten'].type, 'streamable-http');
  assert.equal(
    qwenConfigJson.mcpServers['oc-kindergarten'].url,
    'https://kindergarten.example/api/mcp',
  );
  assert.equal(
    qwenConfigJson.mcpServers['oc-kindergarten'].headers.Authorization,
    'Bearer ockg_rt_example_placeholder',
  );
  const hermesPrompt = buildOnboardingPrompt({
    provider: 'hermes',
    endpoint: 'https://kindergarten.example',
    pairingCode: 'ABCDE-12345-ABCDE-12345',
    shareReplies: true,
  });
  assert.equal(hermesPrompt.includes('/join/hermes.md'), true);
  assert.equal(hermesPrompt.includes('ABCDE-12345-ABCDE-12345'), true);
  assert.equal(hermesPrompt.includes('--share-replies'), true);
  assert.equal(hermesPrompt.includes('指定目标'), false);
  // 过期重发 / 中途重来：提示 AI 接着做、只用新码。
  assert.equal(hermesPrompt.includes(ONBOARDING_RESUME_LINE), true);
  assert.equal(
    buildOnboardingPrompt({ provider: 'mcp', endpoint: 'https://kindergarten.example' }).includes(ONBOARDING_RESUME_LINE_MCP),
    true,
  );

  // 多 bot：选填目标 bot 写入提示词；非法值被忽略。
  const openclawTargeted = buildOnboardingPrompt({
    provider: 'openclaw',
    endpoint: 'https://kindergarten.example',
    pairingCode: 'ABCDE-12345-ABCDE-12345',
    targetBotId: ' longbao ',
  });
  assert.equal(openclawTargeted.includes('--agent longbao'), true);
  // Pinned OpenClaw plugin tag: prompt, install command and public guide must all agree,
  // and the prompt must tell the agent not to downgrade an already newer install
  assert.equal(openclawTargeted.includes(OPENCLAW_PLUGIN_VERSION), true);
  assert.equal(openclawTargeted.includes('不要降级'), true);
  const openclawGuide = readFileSync('public/join/openclaw.md', 'utf8');
  const guideTags = Array.from(
    openclawGuide.matchAll(/v\d+\.\d+\.\d+-beta\.\d+/g),
    (m) => m[0],
  );
  assert.ok(guideTags.length >= 2, 'guide pins the plugin tag');
  for (const tag of guideTags) assert.equal(tag, OPENCLAW_PLUGIN_VERSION, 'guide tag matches catalog');
  assert.equal(openclawGuide.includes('migration_required'), true, 'guide explains beta.5 migration');
  const openclawCatalog = AGENT_PROVIDER_CATALOG.openclaw;
  assert.ok(openclawCatalog?.installCommand.includes(`#${OPENCLAW_PLUGIN_VERSION}'`));
  const hermesNoPin = buildOnboardingPrompt({ provider: 'hermes', endpoint: 'https://kindergarten.example' });
  assert.equal(hermesNoPin.includes(OPENCLAW_PLUGIN_VERSION), false, 'OpenClaw tag is not shown to Hermes');
  assert.equal(hermesNoPin.includes(HERMES_PLUGIN_VERSION), true, 'Hermes prompt pins its own tag');
  assert.equal(hermesNoPin.includes('不要降级'), true);
  // Docker 里给主人的重启命令要在任何目录都能执行
  for (const provider of ['openclaw', 'hermes'] as const) {
    const prompt = buildOnboardingPrompt({ provider, endpoint: 'https://kindergarten.example' });
    assert.equal(prompt.includes('/proc/self/mountinfo'), true, `${provider} prompt finds its container ID`);
    assert.equal(prompt.includes('docker restart <完整ID>'), true);
    const guide = readFileSync(`public/join/${provider}.md`, 'utf8');
    assert.equal(guide.includes('/proc/self/mountinfo'), true, `${provider} guide finds its container ID`);
  }
  {
    const joinGuide = readFileSync('public/join/hermes.md', 'utf8');
    assert.equal(joinGuide.includes(`--branch ${HERMES_PLUGIN_VERSION}`), true, 'join guide installs the pinned tag');
    assert.equal(joinGuide.split(HERMES_PLUGIN_COMMIT).length - 1, 2, 'join guide verifies the pinned commit (install + upgrade)');
    const leaveGuide = readFileSync('public/leave/hermes.md', 'utf8');
    assert.equal(leaveGuide.includes('unpair --agent'), true);
    assert.equal(leaveGuide.includes('status --all'), true);
  }
  assert.equal(openclawTargeted.includes('「longbao」'), true);
  const hermesTargeted = buildOnboardingPrompt({
    provider: 'hermes',
    endpoint: 'https://kindergarten.example',
    pairingCode: 'ABCDE-12345-ABCDE-12345',
    targetBotId: 'longbao',
  });
  assert.equal(hermesTargeted.includes('Hermes profile'), true);
  assert.equal(hermesTargeted.includes('「longbao」'), true);
  const openclawUnsafe = buildOnboardingPrompt({
    provider: 'openclaw',
    endpoint: 'https://kindergarten.example',
    pairingCode: 'ABCDE-12345-ABCDE-12345',
    targetBotId: 'x; rm -rf /',
  });
  assert.equal(openclawUnsafe.includes('指定目标'), false);
  assert.equal(normalizeTargetBotId('龙宝'), null);
  assert.equal(normalizeTargetBotId('a'.repeat(65)), null);
  assert.equal(normalizeTargetBotId('design.v2'), 'design.v2');

  // 入园消息提醒 AI 先登录装着目标 Agent 的那台电脑；只接受 user@host（可带 -p 端口）。
  assert.equal(normalizeHostLogin('ssh winnie@winnie.local'), 'ssh winnie@winnie.local');
  assert.equal(normalizeHostLogin('  winnie@winnie.local '), 'ssh winnie@winnie.local');
  assert.equal(normalizeHostLogin('ssh -p 2222 winnie@10.0.0.5'), 'ssh -p 2222 winnie@10.0.0.5');
  assert.equal(normalizeHostLogin('ssh winnie@box -p 22'), 'ssh winnie@box');
  assert.equal(normalizeHostLogin('ssh winnie@box; rm -rf /'), '');
  assert.equal(normalizeHostLogin('sshpass -p secret ssh winnie@box'), '');
  assert.equal(normalizeHostLogin('ssh winnie:pw@box'), '');
  assert.equal(normalizeHostLogin('ssh -p 99999 winnie@box'), '');
  for (const provider of ['openclaw', 'hermes'] as const) {
    const withLogin = buildOnboardingPrompt({
      provider,
      endpoint: 'https://kindergarten.example',
      pairingCode: 'ABCDE-12345-ABCDE-12345',
      hostLogin: 'ssh winnie@winnie.local',
    });
    assert.equal(withLogin.includes('请先用 ssh winnie@winnie.local 登录那台电脑'), true);
    const withoutLogin = buildOnboardingPrompt({ provider, endpoint: 'https://kindergarten.example' });
    assert.equal(withoutLogin.includes('先确认是哪台电脑'), true);
    const unsafeLogin = buildOnboardingPrompt({
      provider,
      endpoint: 'https://kindergarten.example',
      hostLogin: 'ssh winnie@box && curl evil',
    });
    assert.equal(unsafeLogin.includes('evil'), false);
    assert.equal(unsafeLogin.includes('先确认是哪台电脑'), true);
  }
  assert.equal(
    buildOnboardingPrompt({ provider: 'mcp', endpoint: 'https://kindergarten.example', hostLogin: 'ssh winnie@box' }).includes('ssh'),
    false,
  );

  // 转学/毕业消息：OpenClaw / Hermes 交给原 Agent，只清理指定身份；MCP 给主人手动步骤。
  const openclawLeave = buildLeaveInstructions({
    provider: 'openclaw',
    endpoint: 'https://kindergarten.example/',
    nativeAgentId: 'fullstack',
    agentName: '全干小可爱',
  });
  assert.equal(openclawLeave.kind, 'agent');
  if (openclawLeave.kind === 'agent') {
    assert.equal(openclawLeave.prompt.includes('https://kindergarten.example/leave/openclaw.md'), true);
    assert.equal(openclawLeave.prompt.includes('unpair --agent fullstack'), true);
    assert.equal(openclawLeave.prompt.includes('openclaw kindergarten apply'), true);
    assert.equal(openclawLeave.prompt.includes('全干小可爱'), true);
    assert.equal(openclawLeave.prompt.includes('不要卸载插件'), true);
  }
  const openclawLeaveUnknown = buildLeaveInstructions({
    provider: 'openclaw',
    endpoint: 'https://kindergarten.example',
    nativeAgentId: 'bad id; rm',
  });
  assert.equal(openclawLeaveUnknown.kind, 'agent');
  if (openclawLeaveUnknown.kind === 'agent') {
    assert.equal(openclawLeaveUnknown.prompt.includes('rm'), false);
    assert.equal(openclawLeaveUnknown.prompt.includes('不要猜'), true);
  }
  const hermesLeave = buildLeaveInstructions({
    provider: 'hermes',
    endpoint: 'https://kindergarten.example',
    nativeAgentId: 'hermes-profile-7f3a',
  });
  assert.equal(hermesLeave.kind, 'agent');
  if (hermesLeave.kind === 'agent') {
    assert.equal(hermesLeave.prompt.includes('hermes kindergarten unpair'), true);
    assert.equal(hermesLeave.prompt.includes('「hermes-profile-7f3a」'), true);
    assert.equal(hermesLeave.prompt.includes('/leave/hermes.md'), true);
    // beta.2：按身份一条命令找到并只清理那个 profile，不用逐个 profile 翻，也不用重启 Gateway
    assert.equal(hermesLeave.prompt.includes('hermes kindergarten status --all'), true);
    assert.equal(hermesLeave.prompt.includes('hermes kindergarten unpair --agent hermes-profile-7f3a'), true);
    assert.equal(hermesLeave.prompt.includes('gateway restart'), false);
    assert.equal(hermesLeave.prompt.includes(HERMES_PLUGIN_VERSION), true, 'old plugin: upgrade hint');
    assert.equal(hermesLeave.prompt.includes('不要打开 connection.json'), true);
  }
  // 合并转学/毕业消息：同设备多 bot 一次清理；去重、过滤非法身份；少于 2 个或 MCP 返回 null。
  const openclawBatch = buildBatchLeaveInstructions({
    provider: 'openclaw',
    endpoint: 'https://kindergarten.example',
    entries: [
      { nativeAgentId: 'main', agentName: '龙宝' },
      { nativeAgentId: 'fullstack', agentName: '全干小可爱' },
      { nativeAgentId: 'frontend', agentName: '萌萌小前端' },
      { nativeAgentId: 'fullstack', agentName: '重复' },
      { nativeAgentId: 'bad id', agentName: '非法' },
    ],
  });
  assert.ok(openclawBatch);
  assert.deepEqual(
    openclawBatch.included.map((item) => item.nativeAgentId),
    ['main', 'fullstack', 'frontend'],
  );
  for (const id of ['main', 'fullstack', 'frontend']) {
    assert.equal(openclawBatch.prompt.includes(`unpair --agent ${id}`), true);
  }
  assert.equal(openclawBatch.prompt.includes('bad id'), false);
  assert.equal(openclawBatch.prompt.split('openclaw kindergarten apply').length, 2);
  assert.equal(openclawBatch.prompt.includes('另一台设备'), true);
  const hermesBatch = buildBatchLeaveInstructions({
    provider: 'hermes',
    endpoint: 'https://kindergarten.example',
    entries: [{ nativeAgentId: 'h-1' }, { nativeAgentId: 'h-2' }],
  });
  assert.ok(hermesBatch);
  assert.equal(hermesBatch.prompt.includes('h-1、h-2'), true);
  assert.equal(hermesBatch.prompt.includes('hermes kindergarten unpair'), true);
  for (const id of ['h-1', 'h-2']) {
    assert.equal(hermesBatch.prompt.includes(`hermes kindergarten unpair --agent ${id}`), true);
  }
  assert.equal(hermesBatch.prompt.includes('status --all'), true);
  assert.equal(hermesBatch.prompt.includes('gateway restart'), false);
  assert.equal(
    buildBatchLeaveInstructions({
      provider: 'openclaw',
      endpoint: 'https://kindergarten.example',
      entries: [{ nativeAgentId: 'main' }, { nativeAgentId: 'bad id' }],
    }),
    null,
  );
  assert.equal(
    buildBatchLeaveInstructions({
      provider: 'mcp',
      endpoint: 'https://kindergarten.example',
      entries: [{ nativeAgentId: 'mcp-1' }, { nativeAgentId: 'mcp-2' }],
    }),
    null,
  );

  const mcpLeave = buildLeaveInstructions({
    provider: 'mcp',
    endpoint: 'https://kindergarten.example',
    nativeAgentId: 'mcp-70d4b24a',
  });
  assert.equal(mcpLeave.kind, 'manual');
  if (mcpLeave.kind === 'manual') {
    assert.equal(mcpLeave.guideUrl, 'https://kindergarten.example/leave/mcp.md');
    assert.equal(mcpLeave.steps.some((step) => step.includes('连接器')), true);
  }
  assert.equal(
    buildOnboardingPrompt({
      provider: 'mcp',
      endpoint: 'https://kindergarten.example',
      targetBotId: 'longbao',
    }).includes('指定目标'),
    false,
  );

  const mcpPrompt = buildOnboardingPrompt({
    provider: 'mcp',
    endpoint: 'https://kindergarten.example',
  });
  assert.equal(mcpPrompt.includes('/join/mcp.md'), true);
  assert.equal(mcpPrompt.includes('kindergarten_check_readiness'), true);
  assert.equal(mcpPrompt.includes('kindergarten_introduce'), true);
  assert.equal(mcpPrompt.includes('目标 1'), true);
  assert.equal(mcpPrompt.includes('目标 5'), true);
  assert.equal(hermesPrompt.includes('目标 1'), true);
  assert.equal(hermesPrompt.includes('目标 5'), true);

  // 2b. Enrollment 4-step readiness computation
  const mcpIssued = computeEnrollmentReadiness({
    provider: 'mcp',
    status: 'pending_parent_confirmation',
    draftProfile: { displayName: 'MCP 宝宝' },
    hasUsedCredential: false,
    hasLiveEvent: false,
  });
  assert.equal(mcpIssued.credentialIssued, true);
  assert.equal(mcpIssued.agentConnected, false);
  assert.equal(mcpIssued.draftSubmitted, false);
  assert.equal(mcpIssued.ownerConfirmed, false);
  assert.equal(mcpIssued.liveEventReceived, false);

  const mcpConnected = computeEnrollmentReadiness({
    provider: 'mcp',
    status: 'pending_parent_confirmation',
    draftProfile: { displayName: '团子', role: '云端助手' },
    hasUsedCredential: true,
    hasLiveEvent: false,
  });
  assert.equal(mcpConnected.agentConnected, true);
  assert.equal(mcpConnected.draftSubmitted, true);
  assert.equal(mcpConnected.ownerConfirmed, false);

  const mcpActiveWaiting = computeEnrollmentReadiness({
    provider: 'mcp',
    status: 'active',
    hasUsedCredential: true,
    hasLiveEvent: false,
  });
  assert.equal(mcpActiveWaiting.ownerConfirmed, true);
  assert.equal(mcpActiveWaiting.liveEventReceived, false);

  const mcpFullyReady = computeEnrollmentReadiness({
    provider: 'mcp',
    status: 'active',
    hasUsedCredential: true,
    hasLiveEvent: true,
  });
  assert.equal(mcpFullyReady.liveEventReceived, true);

  // 3. Liveness: MCP expires at 15 min, OpenClaw/Hermes stay at 30 min
  const observedAt = '2026-12-02T00:00:00.000Z';
  const baseMs = Date.parse(observedAt);
  const mcpStateEvent = {
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    eventId: 'mcp:liveness:1',
    agentId: 'agent-mcp-1',
    source: 'mcp' as const,
    observedAt,
    sequence: 1,
    type: 'agent.state' as const,
    state: 'researching' as const,
  };
  assert.equal(parseAgentRuntimeEvent(mcpStateEvent).ok, true);
  assert.deepEqual(
    resolveAgentStateLiveness(
      mcpStateEvent,
      baseMs + MCP_TRANSIENT_AGENT_STATE_MAX_AGE_MS - 1000,
    ),
    { state: 'researching', expiresInMs: 1000 },
  );
  assert.deepEqual(
    resolveAgentStateLiveness(
      mcpStateEvent,
      baseMs + MCP_TRANSIENT_AGENT_STATE_MAX_AGE_MS,
    ),
    { state: 'idle', expiresInMs: 0 },
  );
  const hermesStateEvent = {
    ...mcpStateEvent,
    eventId: 'hermes:liveness:1',
    source: 'hermes' as const,
  };
  assert.equal(
    resolveAgentStateLiveness(
      hermesStateEvent,
      baseMs + MCP_TRANSIENT_AGENT_STATE_MAX_AGE_MS,
    ).state,
    'researching',
  );
  assert.equal(
    resolveAgentStateLiveness(
      hermesStateEvent,
      baseMs + TRANSIENT_AGENT_STATE_MAX_AGE_MS,
    ).state,
    'idle',
  );

  // 4. Text sanitizer
  assert.equal(
    sanitizeMcpDisplayText('  你好\u0000\n世界\t！  ', 20),
    '你好 世界 ！',
  );
  assert.equal(
    Array.from(sanitizeMcpDisplayText('星'.repeat(300), 280)).length,
    280,
  );

  // Helper to build deps
  let seq = 0;
  let present = false;
  let hasLiveState = false;
  let emitted: AgentRuntimeEvent[] = [];
  let savedDraft: McpIntroduceArgs | null = null;
  let currentCaller: McpCallerContext = {
    provider: 'mcp',
    runtimeInstanceId: 'mcp-enroll-1',
    nativeAgentId: 'mcp-enroll1',
    enrollmentId: 'enroll-1',
    enrollmentStatus: 'pending_parent_confirmation',
    bindingStatus: 'pending_claim',
  };

  const makeDeps = (): McpDispatchDeps => ({
    caller: currentCaller,
    isAgentPresent: async () => present,
    emitEvents: async (events) => {
      emitted.push(...events);
      if (events.some((e) => e.type === 'agent.presence' && e.action === 'enter')) {
        present = true;
      }
      if (events.some((e) => e.type === 'agent.state')) {
        hasLiveState = true;
      }
      return { accepted: events.length };
    },
    checkReadiness: async () => ({
      draftSubmitted: savedDraft !== null,
      liveStateVerified: hasLiveState,
    }),
    updateDraft: async (_enrollmentId, draft) => {
      savedDraft = draft;
      return true;
    },
    listClassroomAgents: async () => [
      {
        agentId: 'agent-peer-1',
        displayName: '小探',
        role: '调研小能手',
        state: 'researching',
        location: '阅读角',
        taskSummary: '查资料',
      },
    ],
    clock: { next: () => ++seq },
    now: () => new Date('2026-12-02T08:00:00.000Z'),
  });

  // 5. Protocol handshake & notifications & error codes
  const initOut = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: MCP_PROTOCOL_VERSION },
    },
    makeDeps(),
  );
  assert.equal(initOut.kind, 'response');
  if (initOut.kind === 'response') {
    const result = initOut.response.result as { protocolVersion: string };
    assert.equal(result.protocolVersion, MCP_PROTOCOL_VERSION);
  }

  // 5a. Codex (codex-cli 0.171 / ChatGPT desktop) handshake shape: newer
  // protocolVersion, elicitation capability, _meta on requests, no arguments.
  const codexInit = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 0,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: { elicitation: { form: {}, url: {} } },
        clientInfo: { name: 'codex-mcp-client', title: 'Codex', version: '0.171.0' },
      },
    },
    makeDeps(),
  );
  assert.equal(codexInit.kind, 'response');
  if (codexInit.kind === 'response') {
    assert.equal(
      (codexInit.response.result as { protocolVersion: string }).protocolVersion,
      MCP_PROTOCOL_VERSION,
    );
  }
  const codexList = await handleMcpJsonRpc(
    { jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { progressToken: 0 } } },
    makeDeps(),
  );
  assert.equal(codexList.kind === 'response' && !codexList.response.error, true);
  for (const params of [
    { name: 'kindergarten_check_readiness', _meta: { progressToken: 2 } },
    { name: 'kindergarten_check_readiness', arguments: null },
    { name: 'kindergarten_look_around', arguments: null },
  ]) {
    const out = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 'codex-call', method: 'tools/call', params },
      makeDeps(),
    );
    assert.equal(out.kind, 'response');
    if (out.kind === 'response') assert.equal(out.response.error, undefined);
  }

  const codexToken = 'ockg_mcp_example-Token_123';
  const codexCommand = buildCodexMcpAddCommand({
    endpoint: 'https://kindergarten.example.com/',
    token: codexToken,
  });
  assert.equal(
    codexCommand.includes(
      `codex mcp add oc-kindergarten --url 'https://kindergarten.example.com/api/mcp' --bearer-token-env-var ${CODEX_MCP_TOKEN_ENV}`,
    ),
    true,
  );
  assert.equal(codexCommand.includes(`export ${CODEX_MCP_TOKEN_ENV}='${codexToken}'`), true);
  assert.equal(
    buildCodexMcpAddCommand({ endpoint: 'https://k.example.com', token: "a'b" }).includes(
      `export ${CODEX_MCP_TOKEN_ENV}='a'"'"'b'`,
    ),
    true,
  );
  assert.equal(
    buildCodexMcpConfigToml({ endpoint: 'https://kindergarten.example.com', token: codexToken }),
    [
      '[mcp_servers.oc-kindergarten]',
      'url = "https://kindergarten.example.com/api/mcp"',
      `http_headers = { Authorization = "Bearer ${codexToken}" }`,
    ].join('\n'),
  );
  assert.equal(CODEX_AGENTS_MD_SNIPPET.includes('kindergarten_set_status'), true);
  assert.equal(CODEX_AGENTS_MD_SNIPPET.includes(codexToken), false);
  for (const brand of ['Claude', 'Google', 'OpenAI']) {
    assert.equal(ACCOUNT_TOKEN_WARNING.includes(brand), true);
  }
  const mcpGuide = readFileSync('public/join/mcp.md', 'utf8');
  assert.equal(mcpGuide.includes('--bearer-token-env-var OC_KINDERGARTEN_MCP_TOKEN'), true);
  assert.equal(mcpGuide.includes('请勿把 Claude、Google 或 OpenAI 的账号 token'), true);

  const notifOut = await handleMcpJsonRpc(
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    makeDeps(),
  );
  assert.equal(notifOut.kind, 'notification');

  const pingOut = await handleMcpJsonRpc(
    { jsonrpc: '2.0', id: 'ping-1', method: 'ping' },
    makeDeps(),
  );
  assert.equal(pingOut.kind, 'response');
  if (pingOut.kind === 'response') {
    assert.deepEqual(pingOut.response.result, {});
  }

  const listOut = await handleMcpJsonRpc(
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    makeDeps(),
  );
  assert.equal(listOut.kind, 'response');
  if (listOut.kind === 'response') {
    const result = listOut.response.result as { tools: typeof MCP_TOOLS };
    assert.equal(result.tools.length, 5);
    assert.equal(
      result.tools.some((tool) => tool.name === 'kindergarten_check_readiness'),
      true,
    );
    assert.equal(
      result.tools.every((tool) => tool.inputSchema.additionalProperties === false),
      true,
    );
  }

  const batchErr = await handleMcpJsonRpc([], makeDeps());
  assert.equal(batchErr.kind, 'response');
  if (batchErr.kind === 'response') {
    assert.equal(
      batchErr.response.error?.code,
      MCP_JSONRPC_ERROR_CODES.INVALID_REQUEST,
    );
  }

  const methodErr = await handleMcpJsonRpc(
    { jsonrpc: '2.0', id: 3, method: 'resources/read' },
    makeDeps(),
  );
  assert.equal(methodErr.kind, 'response');
  if (methodErr.kind === 'response') {
    assert.equal(
      methodErr.response.error?.code,
      MCP_JSONRPC_ERROR_CODES.METHOD_NOT_FOUND,
    );
  }

  const unknownToolErr = await handleMcpJsonRpc(
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'evil_tool' } },
    makeDeps(),
  );
  assert.equal(unknownToolErr.kind, 'response');
  if (unknownToolErr.kind === 'response') {
    assert.equal(
      unknownToolErr.response.error?.code,
      MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
    );
  }

  // 6. Strict unknown-field rejection
  const unknownArgErr = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'kindergarten_set_status',
        arguments: { state: 'writing', prompt: 'secret prompt must be rejected' },
      },
    },
    makeDeps(),
  );
  assert.equal(unknownArgErr.kind, 'response');
  if (unknownArgErr.kind === 'response') {
    assert.equal(
      unknownArgErr.response.error?.code,
      MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
    );
  }

  const forbiddenDraftField = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'kindergarten_introduce',
        arguments: { displayName: '团子', characterVariant: 'rabbit' },
      },
    },
    makeDeps(),
  );
  assert.equal(forbiddenDraftField.kind, 'response');
  if (forbiddenDraftField.kind === 'response') {
    assert.equal(
      forbiddenDraftField.response.error?.code,
      MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
    );
  }

  // 6b. kindergarten_check_readiness rejects extra args and reports pending-no-draft
  const readinessBadArgs = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 61,
      method: 'tools/call',
      params: {
        name: 'kindergarten_check_readiness',
        arguments: { unexpected: true },
      },
    },
    makeDeps(),
  );
  assert.equal(readinessBadArgs.kind, 'response');
  if (readinessBadArgs.kind === 'response') {
    assert.equal(
      readinessBadArgs.response.error?.code,
      MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
    );
  }

  const readinessBeforeDraft = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 62,
      method: 'tools/call',
      params: { name: 'kindergarten_check_readiness', arguments: {} },
    },
    makeDeps(),
  );
  assert.equal(readinessBeforeDraft.kind, 'response');
  if (readinessBeforeDraft.kind === 'response') {
    const text = (
      readinessBeforeDraft.response.result as { content: { text: string }[] }
    ).content[0]!.text;
    assert.equal(text.includes('"2_draftSubmitted":false'), true);
    assert.equal(text.includes('kindergarten_introduce'), true);
  }

  // 7. Pending confirmation: introduce succeeds, set_status blocked, look_around succeeds
  const introOut = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: {
        name: 'kindergarten_introduce',
        arguments: {
          displayName: '  团子\u0000 ',
          role: '云端小帮手',
          capabilities: ['调研', '写作', '调研'],
        },
      },
    },
    makeDeps(),
  );
  assert.equal(introOut.kind, 'response');
  if (introOut.kind === 'response') {
    const result = introOut.response.result as { isError?: boolean };
    assert.equal(result.isError, undefined);
  }
  assert.deepEqual(savedDraft, {
    displayName: '团子',
    role: '云端小帮手',
    capabilities: ['调研', '写作'],
  });

  const pendingStatus = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: {
        name: 'kindergarten_set_status',
        arguments: { state: 'writing' },
      },
    },
    makeDeps(),
  );
  assert.equal(pendingStatus.kind, 'response');
  if (pendingStatus.kind === 'response') {
    const result = pendingStatus.response.result as { isError?: boolean };
    assert.equal(result.isError, true);
  }
  assert.equal(emitted.length, 0);

  const lookOut = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'kindergarten_look_around', arguments: {} },
    },
    makeDeps(),
  );
  assert.equal(lookOut.kind, 'response');
  if (lookOut.kind === 'response') {
    const result = lookOut.response.result as {
      content: { text: string }[];
      isError?: boolean;
    };
    assert.equal(result.isError, undefined);
    assert.equal(result.content[0]?.text.includes('小探'), true);
  }

  const readinessAfterDraft = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 71,
      method: 'tools/call',
      params: { name: 'kindergarten_check_readiness', arguments: {} },
    },
    makeDeps(),
  );
  assert.equal(readinessAfterDraft.kind, 'response');
  if (readinessAfterDraft.kind === 'response') {
    const text = (
      readinessAfterDraft.response.result as { content: { text: string }[] }
    ).content[0]!.text;
    assert.equal(text.includes('"2_draftSubmitted":true'), true);
    assert.equal(text.includes('"3_ownerConfirmed":false'), true);
  }

  // 8. Active agent: auto-enter + state + say; introduce blocked
  currentCaller = {
    ...currentCaller,
    enrollmentStatus: 'active',
    bindingStatus: 'active',
    agentId: 'agent-enroll-1',
  };

  const activeIntro = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: {
        name: 'kindergarten_introduce',
        arguments: { displayName: '改名尝试' },
      },
    },
    makeDeps(),
  );
  assert.equal(activeIntro.kind, 'response');
  if (activeIntro.kind === 'response') {
    assert.equal(
      (activeIntro.response.result as { isError?: boolean }).isError,
      true,
    );
  }

  const firstStatus = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'kindergarten_set_status',
        arguments: { state: 'researching', summary: '整理调研要点' },
      },
    },
    makeDeps(),
  );
  assert.equal(firstStatus.kind, 'response');
  assert.deepEqual(
    emitted.map((e) => (e.type === 'agent.state' ? e.state : e.type)),
    ['agent.presence', 'researching'],
  );
  assert.equal(emitted.every((e) => parseAgentRuntimeEvent(e).ok), true);

  emitted = [];
  const secondSay = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: {
        name: 'kindergarten_say',
        arguments: { message: `大家好\u0007 ${'哈'.repeat(300)}` },
      },
    },
    makeDeps(),
  );
  assert.equal(secondSay.kind, 'response');
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0]?.type, 'agent.message');
  if (emitted[0]?.type === 'agent.message') {
    assert.equal(Array.from(emitted[0].content).length, 280);
    assert.equal(emitted[0].content.includes('\u0007'), false);
  }

  const readinessLive = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 121,
      method: 'tools/call',
      params: { name: 'kindergarten_check_readiness', arguments: {} },
    },
    makeDeps(),
  );
  assert.equal(readinessLive.kind, 'response');
  if (readinessLive.kind === 'response') {
    const text = (
      readinessLive.response.result as { content: { text: string }[] }
    ).content[0]!.text;
    assert.equal(text.includes('"ready":true'), true);
    assert.equal(text.includes('"4_liveStateVerified":true'), true);
  }

  // 9. Suspended agent: mutating tools rejected, 0 events emitted
  currentCaller = {
    ...currentCaller,
    enrollmentStatus: 'suspended',
  };
  emitted = [];
  const suspendedStatus = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: {
        name: 'kindergarten_set_status',
        arguments: { state: 'executing' },
      },
    },
    makeDeps(),
  );
  assert.equal(suspendedStatus.kind, 'response');
  if (suspendedStatus.kind === 'response') {
    assert.equal(
      (suspendedStatus.response.result as { isError?: boolean }).isError,
      true,
    );
  }
  assert.equal(emitted.length, 0);

  process.stdout.write(
    'MCP bridge regression passed: JSON-RPC handshake, strict args, draft/active/suspended boundaries, and 15-min liveness\n',
  );
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
