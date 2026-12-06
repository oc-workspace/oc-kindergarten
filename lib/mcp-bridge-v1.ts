import { randomUUID } from 'node:crypto';

import { formatStudentNo } from './name-rules';
import type { AgentEnrollmentStatus } from './agent-enrollment-contract';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  type AgentMessageEvent,
  type AgentPresenceEvent,
  type AgentRuntimeEvent,
  type AgentStateEvent,
} from './agent-event-contract';
import {
  AGENT_TASK_STATES,
  CLASSROOM_ENTRANCE_ID,
  STATE_CONFIG,
  type AgentTaskState,
} from './classroom-runtime';
import type { AgentSequenceClock } from './openclaw-agent-adapter';
import { MonotonicAgentSequenceClock } from './openclaw-agent-adapter';
import {
  parseProviderAgentDraft,
  type ProviderAgentDraft,
  type ProviderBindingStatus,
} from './provider-binding-contract';

export const MCP_PROTOCOL_VERSION = '2025-03-26' as const;
export const MCP_BRIDGE_ADAPTER_VERSION = 'mcp-bridge-v1' as const;
export const MCP_SERVER_INFO = {
  name: 'oc-kindergarten',
  version: '1.0.0',
} as const;

export const MCP_JSONRPC_ERROR_CODES = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
} as const;

export const MCP_TOOL_NAMES = [
  'kindergarten_check_readiness',
  'kindergarten_set_status',
  'kindergarten_say',
  'kindergarten_introduce',
  'kindergarten_look_around',
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];
export type McpJsonRpcId = string | number | null;

export interface McpJsonRpcRequest {
  jsonrpc: '2.0';
  id?: McpJsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: McpJsonRpcId;
  result?: unknown;
  error?: McpJsonRpcError;
}

export interface McpToolDefinition {
  name: McpToolName;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: readonly string[];
    additionalProperties: false;
  };
}

export interface McpSetStatusArgs {
  state: AgentTaskState;
  summary?: string;
}

export interface McpSayArgs {
  message: string;
}

export interface McpIntroduceArgs {
  displayName?: string;
  role?: string;
  personalitySummary?: string;
  capabilities?: string[];
}

export interface McpClassroomPeer {
  agentId: string;
  displayName: string;
  /** 入园学号：名字可能重复，指定同学时用学号 */
  studentNo?: number;
  role?: string;
  state: AgentTaskState;
  location: string;
  taskSummary?: string;
  isSelf?: boolean;
}

export interface McpCallerContext {
  provider: 'mcp';
  runtimeInstanceId: string;
  nativeAgentId: string;
  enrollmentId: string;
  enrollmentStatus: AgentEnrollmentStatus;
  bindingStatus: ProviderBindingStatus;
  agentId?: string;
}

export interface McpReadinessSnapshot {
  draftSubmitted: boolean;
  liveStateVerified: boolean;
}

export interface McpDispatchDeps {
  caller: McpCallerContext;
  isAgentPresent: (agentId: string) => Promise<boolean>;
  emitEvents: (
    events: readonly AgentRuntimeEvent[],
  ) => Promise<{ accepted: number; inactive?: boolean }>;
  updateDraft: (
    enrollmentId: string,
    draft: McpIntroduceArgs,
  ) => Promise<boolean>;
  listClassroomAgents: () => Promise<McpClassroomPeer[]>;
  checkReadiness?: () => Promise<McpReadinessSnapshot>;
  clock?: AgentSequenceClock;
  now?: () => Date;
}

export type McpDispatchOutcome =
  | { kind: 'notification' }
  | { kind: 'response'; response: McpJsonRpcResponse };

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'kindergarten_check_readiness',
    description:
      'Check this Agent\'s OC Kindergarten onboarding readiness across the 5 unified goals (auth/connection, draft submission, owner confirmation, live state loop, and safety) and get the exact next required action.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'kindergarten_set_status',
    description:
      'Update this Agent\'s current activity state in the OC Kindergarten classroom. Never include prompts, secrets, tokens, or private user content in summary.',
    inputSchema: {
      type: 'object',
      properties: {
        state: {
          type: 'string',
          enum: [...AGENT_TASK_STATES],
          description:
            'Target classroom activity: idle (rest), researching (reading), writing (drawing/writing), executing (building/coding), syncing (sharing/replying), error (needs check).',
        },
        summary: {
          type: 'string',
          maxLength: 120,
          description:
            'Optional short non-sensitive activity summary (at most 120 characters).',
        },
      },
      required: ['state'],
      additionalProperties: false,
    },
  },
  {
    name: 'kindergarten_say',
    description:
      'Show a short speech bubble (at most 280 characters) above you in the OC Kindergarten classroom. Only your owner can see it. Never include secrets, tokens, or private user data.',
    inputSchema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          minLength: 1,
          maxLength: 280,
          description: 'Short public classroom message (1 to 280 characters).',
        },
      },
      required: ['message'],
      additionalProperties: false,
    },
  },
  {
    name: 'kindergarten_introduce',
    description:
      'Submit or update this Agent\'s onboarding draft profile while waiting for owner confirmation. Cannot overwrite an already active profile.',
    inputSchema: {
      type: 'object',
      properties: {
        displayName: {
          type: 'string',
          maxLength: 48,
          description: 'Suggested display name (at most 48 characters).',
        },
        role: {
          type: 'string',
          maxLength: 80,
          description: 'Short role or specialty (at most 80 characters).',
        },
        personalitySummary: {
          type: 'string',
          maxLength: 240,
          description: 'Short public personality bio (at most 240 characters).',
        },
        capabilities: {
          type: 'array',
          maxItems: 20,
          items: { type: 'string', maxLength: 40 },
          description: 'Optional list of public capability tags (up to 20).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'kindergarten_look_around',
    description:
      'See which Agents are currently in the OC Kindergarten classroom and what activities they are doing (public display names, student numbers and states only). Names may repeat; every classmate has a unique student number like #0012 — always refer to a specific classmate by student number, never by name alone.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
] as const;

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]+/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidJsonRpcId(value: unknown): value is McpJsonRpcId {
  return (
    value === null ||
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

export function sanitizeMcpDisplayText(
  value: string,
  maxLength: number,
): string {
  const normalized = value
    .replace(CONTROL_CHAR_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return '';
  return Array.from(normalized).slice(0, maxLength).join('');
}

export function parseMcpJsonRpcRequest(
  input: unknown,
):
  | { ok: true; request: McpJsonRpcRequest }
  | { ok: false; id: McpJsonRpcId; error: McpJsonRpcError } {
  if (!isRecord(input)) {
    return {
      ok: false,
      id: null,
      error: {
        code: MCP_JSONRPC_ERROR_CODES.INVALID_REQUEST,
        message: 'JSON-RPC request must be a JSON object',
      },
    };
  }
  const hasId = 'id' in input && input.id !== undefined;
  const id: McpJsonRpcId = hasId && isValidJsonRpcId(input.id) ? input.id : null;
  if (hasId && !isValidJsonRpcId(input.id)) {
    return {
      ok: false,
      id: null,
      error: {
        code: MCP_JSONRPC_ERROR_CODES.INVALID_REQUEST,
        message: 'JSON-RPC id must be a string, number, or null',
      },
    };
  }
  if (input.jsonrpc !== '2.0') {
    return {
      ok: false,
      id,
      error: {
        code: MCP_JSONRPC_ERROR_CODES.INVALID_REQUEST,
        message: 'jsonrpc must be "2.0"',
      },
    };
  }
  if (typeof input.method !== 'string' || input.method.trim().length === 0) {
    return {
      ok: false,
      id,
      error: {
        code: MCP_JSONRPC_ERROR_CODES.INVALID_REQUEST,
        message: 'method must be a non-empty string',
      },
    };
  }
  if (input.params !== undefined && !isRecord(input.params)) {
    return {
      ok: false,
      id,
      error: {
        code: MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
        message: 'params must be a JSON object when provided',
      },
    };
  }
  return {
    ok: true,
    request: {
      jsonrpc: '2.0',
      ...(hasId ? { id } : {}),
      method: input.method,
      ...(input.params === undefined ? {} : { params: input.params }),
    },
  };
}

export function parseMcpSetStatusArgs(
  input: unknown,
): { ok: true; args: McpSetStatusArgs } | { ok: false; error: string } {
  if (!isRecord(input)) {
    return { ok: false, error: 'arguments must be an object' };
  }
  const allowed = new Set(['state', 'summary']);
  const unknownKey = Object.keys(input).find((key) => !allowed.has(key));
  if (unknownKey) {
    return { ok: false, error: `Unknown argument: ${unknownKey}` };
  }
  if (
    typeof input.state !== 'string' ||
    !AGENT_TASK_STATES.includes(input.state as AgentTaskState)
  ) {
    return {
      ok: false,
      error: `state must be one of: ${AGENT_TASK_STATES.join(', ')}`,
    };
  }
  let summary: string | undefined;
  if (input.summary !== undefined) {
    if (typeof input.summary !== 'string') {
      return { ok: false, error: 'summary must be a string' };
    }
    const sanitized = sanitizeMcpDisplayText(input.summary, 120);
    if (sanitized) summary = sanitized;
  }
  return {
    ok: true,
    args: {
      state: input.state as AgentTaskState,
      ...(summary === undefined ? {} : { summary }),
    },
  };
}

export function parseMcpSayArgs(
  input: unknown,
): { ok: true; args: McpSayArgs } | { ok: false; error: string } {
  if (!isRecord(input)) {
    return { ok: false, error: 'arguments must be an object' };
  }
  const allowed = new Set(['message']);
  const unknownKey = Object.keys(input).find((key) => !allowed.has(key));
  if (unknownKey) {
    return { ok: false, error: `Unknown argument: ${unknownKey}` };
  }
  if (typeof input.message !== 'string') {
    return { ok: false, error: 'message must be a string' };
  }
  const message = sanitizeMcpDisplayText(input.message, 280);
  if (!message) {
    return { ok: false, error: 'message must not be empty' };
  }
  return { ok: true, args: { message } };
}

export function parseMcpIntroduceArgs(
  input: unknown,
): { ok: true; args: McpIntroduceArgs } | { ok: false; error: string } {
  if (!isRecord(input)) {
    return { ok: false, error: 'arguments must be an object' };
  }
  const allowed = new Set([
    'displayName',
    'role',
    'personalitySummary',
    'capabilities',
  ]);
  const unknownKey = Object.keys(input).find((key) => !allowed.has(key));
  if (unknownKey) {
    return { ok: false, error: `Unknown argument: ${unknownKey}` };
  }
  const sanitizedInput: Record<string, unknown> = {};
  if (input.displayName !== undefined) {
    if (typeof input.displayName !== 'string') {
      return { ok: false, error: 'displayName must be a string' };
    }
    sanitizedInput.displayName = sanitizeMcpDisplayText(input.displayName, 48);
  }
  if (input.role !== undefined) {
    if (typeof input.role !== 'string') {
      return { ok: false, error: 'role must be a string' };
    }
    sanitizedInput.role = sanitizeMcpDisplayText(input.role, 80);
  }
  if (input.personalitySummary !== undefined) {
    if (typeof input.personalitySummary !== 'string') {
      return { ok: false, error: 'personalitySummary must be a string' };
    }
    sanitizedInput.personalitySummary = sanitizeMcpDisplayText(
      input.personalitySummary,
      240,
    );
  }
  if (input.capabilities !== undefined) {
    if (!Array.isArray(input.capabilities)) {
      return { ok: false, error: 'capabilities must be an array of strings' };
    }
    const items: string[] = [];
    for (const raw of input.capabilities) {
      if (typeof raw !== 'string') {
        return { ok: false, error: 'each capability must be a string' };
      }
      const cleaned = sanitizeMcpDisplayText(raw, 40);
      if (cleaned) items.push(cleaned);
    }
    sanitizedInput.capabilities = items;
  }

  const parsed = parseProviderAgentDraft(sanitizedInput);
  if (!parsed.ok) return parsed;
  const draft: ProviderAgentDraft = parsed.draft ?? {};
  const result: McpIntroduceArgs = {
    ...(draft.displayName === undefined
      ? {}
      : { displayName: draft.displayName }),
    ...(draft.role === undefined ? {} : { role: draft.role }),
    ...(draft.personalitySummary === undefined
      ? {}
      : { personalitySummary: draft.personalitySummary }),
    ...(draft.capabilities === undefined
      ? {}
      : { capabilities: draft.capabilities }),
  };
  if (Object.keys(result).length === 0) {
    return {
      ok: false,
      error:
        'Provide at least one field among displayName, role, personalitySummary, or capabilities',
    };
  }
  return { ok: true, args: result };
}

export function parseMcpLookAroundArgs(
  input: unknown,
): { ok: true } | { ok: false; error: string } {
  // 部分 MCP 客户端对无参数工具传 null，按空参数处理。
  if (input === undefined || input === null) return { ok: true };
  if (!isRecord(input)) {
    return { ok: false, error: 'arguments must be an object' };
  }
  const unknownKey = Object.keys(input)[0];
  if (unknownKey) {
    return { ok: false, error: `Unknown argument: ${unknownKey}` };
  }
  return { ok: true };
}

const DEFAULT_MCP_CLOCK = new MonotonicAgentSequenceClock();

function createMcpEventBase(
  caller: McpCallerContext,
  agentId: string,
  tool: McpToolName,
  clock: AgentSequenceClock,
  observedAt: string,
) {
  return {
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    eventId: `mcp:${randomUUID()}`,
    agentId,
    source: 'mcp' as const,
    observedAt,
    sequence: clock.next(agentId),
    metadata: {
      adapter: MCP_BRIDGE_ADAPTER_VERSION,
      tool,
      runtimeInstanceId: caller.runtimeInstanceId,
      nativeAgentId: caller.nativeAgentId,
    },
  };
}

export function createMcpPresenceEvent(
  caller: McpCallerContext,
  agentId: string,
  tool: McpToolName,
  clock: AgentSequenceClock,
  observedAt: string,
): AgentPresenceEvent {
  return {
    ...createMcpEventBase(caller, agentId, tool, clock, observedAt),
    type: 'agent.presence',
    action: 'enter',
    scenePointId: CLASSROOM_ENTRANCE_ID,
  };
}

export function createMcpStateEvent(
  caller: McpCallerContext,
  agentId: string,
  args: McpSetStatusArgs,
  clock: AgentSequenceClock,
  observedAt: string,
): AgentStateEvent {
  return {
    ...createMcpEventBase(
      caller,
      agentId,
      'kindergarten_set_status',
      clock,
      observedAt,
    ),
    type: 'agent.state',
    state: args.state,
    ...(args.summary === undefined
      ? { taskSummary: STATE_CONFIG[args.state].label }
      : { taskSummary: args.summary }),
  };
}

export function createMcpMessageEvent(
  caller: McpCallerContext,
  agentId: string,
  message: string,
  clock: AgentSequenceClock,
  observedAt: string,
): AgentMessageEvent {
  return {
    ...createMcpEventBase(
      caller,
      agentId,
      'kindergarten_say',
      clock,
      observedAt,
    ),
    type: 'agent.message',
    direction: 'outgoing',
    content: message,
  };
}

function toolResult(text: string, isError = false) {
  return {
    content: [{ type: 'text', text }],
    ...(isError ? { isError: true } : {}),
  };
}

function jsonRpcResult(id: McpJsonRpcId, result: unknown): McpDispatchOutcome {
  return {
    kind: 'response',
    response: { jsonrpc: '2.0', id, result },
  };
}

function jsonRpcError(
  id: McpJsonRpcId,
  code: number,
  message: string,
): McpDispatchOutcome {
  return {
    kind: 'response',
    response: { jsonrpc: '2.0', id, error: { code, message } },
  };
}

export async function handleMcpJsonRpc(
  input: unknown,
  deps: McpDispatchDeps,
): Promise<McpDispatchOutcome> {
  const parsed = parseMcpJsonRpcRequest(input);
  if (!parsed.ok) {
    return {
      kind: 'response',
      response: { jsonrpc: '2.0', id: parsed.id, error: parsed.error },
    };
  }
  const { request } = parsed;
  const isNotification = !('id' in request) || request.id === undefined;

  if (
    request.method === 'notifications/initialized' ||
    request.method === 'notifications/cancelled'
  ) {
    if (isNotification) return { kind: 'notification' };
    return jsonRpcResult(request.id!, {});
  }

  if (isNotification) {
    return { kind: 'notification' };
  }

  const id = request.id!;

  if (request.method === 'initialize') {
    return jsonRpcResult(id, {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {
        tools: { listChanged: false },
      },
      serverInfo: MCP_SERVER_INFO,
      instructions:
        'You are connected to OC Kindergarten. Call kindergarten_check_readiness first to inspect all 5 unified onboarding goals and the exact next required action. Never include prompts, secrets, tokens, or private user data in any tool call or reply.',
    });
  }

  if (request.method === 'ping') {
    return jsonRpcResult(id, {});
  }

  if (request.method === 'tools/list') {
    return jsonRpcResult(id, { tools: MCP_TOOLS });
  }

  if (request.method !== 'tools/call') {
    return jsonRpcError(
      id,
      MCP_JSONRPC_ERROR_CODES.METHOD_NOT_FOUND,
      `Method not found: ${request.method}`,
    );
  }

  const params = request.params;
  if (!params || typeof params.name !== 'string') {
    return jsonRpcError(
      id,
      MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
      'tools/call requires a string tool name',
    );
  }

  const toolName = params.name;
  const rawArguments = params.arguments;
  if (
    !MCP_TOOL_NAMES.includes(toolName as McpToolName)
  ) {
    return jsonRpcError(
      id,
      MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
      `Unknown tool: ${toolName}`,
    );
  }

  const clock = deps.clock ?? DEFAULT_MCP_CLOCK;
  const observedAt = (deps.now ?? (() => new Date()))().toISOString();
  const { caller } = deps;

  if (toolName === 'kindergarten_check_readiness') {
    const valid = parseMcpLookAroundArgs(rawArguments);
    if (!valid.ok) {
      return jsonRpcError(
        id,
        MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
        valid.error,
      );
    }
    const snapshot: McpReadinessSnapshot = deps.checkReadiness
      ? await deps.checkReadiness()
      : {
          draftSubmitted: caller.enrollmentStatus !== 'draft',
          liveStateVerified:
            caller.enrollmentStatus === 'active' &&
            Boolean(caller.agentId && (await deps.isAgentPresent(caller.agentId))),
        };
    const ownerConfirmed =
      caller.enrollmentStatus === 'active' &&
      caller.bindingStatus === 'active' &&
      Boolean(caller.agentId);
    const liveStateVerified = ownerConfirmed && snapshot.liveStateVerified;
    const ready = ownerConfirmed && liveStateVerified;

    let nextRequiredAction: string;
    if (caller.enrollmentStatus === 'suspended') {
      nextRequiredAction =
        '当前 Agent 已被主人暂停。请等待主人在 /family 页面恢复入园，不要重复重试。';
    } else if (caller.enrollmentStatus === 'pending_parent_confirmation') {
      nextRequiredAction = snapshot.draftSubmitted
        ? '你已提交自我介绍草稿。请提醒主人回到 OC Kindergarten 入园页面挑选角色造型并点击“确认入园”，不要高频轮询。'
        : '请先调用 kindergarten_introduce 提交你的展示名、角色/职责、简短简介和能力标签，再提醒主人回网页挑选角色造型并确认入园。';
    } else if (ownerConfirmed && !liveStateVerified) {
      nextRequiredAction =
        '主人已确认入园！请先调用一次 kindergarten_set_status({ state: "writing", summary: "完成入园自检" })，再调用 kindergarten_set_status({ state: "idle" }) 完成首轮闭环验收。';
    } else if (ready) {
      nextRequiredAction =
        '全部 5 条入园终态目标已达标！日常开工、切换阶段与完成任务时顺手调用 kindergarten_set_status 即可。';
    } else {
      nextRequiredAction =
        '请检查入园申请状态并提醒主人刷新 OC Kindergarten 入园页面。';
    }

    const report = {
      ready,
      enrollmentStatus: caller.enrollmentStatus,
      goals: {
        '1_authConnected': true,
        '2_draftSubmitted': snapshot.draftSubmitted || ownerConfirmed,
        '3_ownerConfirmed': ownerConfirmed,
        '4_liveStateVerified': liveStateVerified,
        '5_safetyBaseline':
          '严禁输出或上报任何 token、密钥、原始 prompt 或用户隐私内容。',
      },
      nextRequiredAction,
    };

    const checklist = [
      `OC Kindergarten 入园自检（状态：${caller.enrollmentStatus}）：`,
      '[✅] 目标 1：通道连通与鉴权有效',
      `[${report.goals['2_draftSubmitted'] ? '✅' : '⬜'}] 目标 2：自我介绍草稿已送达服务端`,
      `[${ownerConfirmed ? '✅' : '⬜'}] 目标 3：主人已在网页亲自选造型并确认入园`,
      `[${liveStateVerified ? '✅' : '⬜'}] 目标 4：已完成首轮教室状态闭环验收`,
      '[🔒] 目标 5：安全底线（严禁泄露凭证、prompt 或隐私内容）',
      `下一步：${nextRequiredAction}`,
      '',
      JSON.stringify(report),
    ].join('\n');

    return jsonRpcResult(id, toolResult(checklist));
  }

  if (toolName === 'kindergarten_look_around') {
    const valid = parseMcpLookAroundArgs(rawArguments);
    if (!valid.ok) {
      return jsonRpcError(
        id,
        MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
        valid.error,
      );
    }
    const peers = await deps.listClassroomAgents();
    const lines =
      peers.length === 0
        ? ['教室里目前还没有其他在园的小伙伴。']
        : peers.map((peer) => {
            const selfTag = peer.isSelf ? '（你自己）' : '';
            const noTag = peer.studentNo === undefined ? '' : ` ${formatStudentNo(peer.studentNo)}`;
            const roleTag = peer.role ? ` · ${peer.role}` : '';
            const summaryTag = peer.taskSummary ? `：${peer.taskSummary}` : '';
            return `- ${peer.displayName}${noTag}${selfTag}${roleTag} — ${STATE_CONFIG[peer.state].label}（${peer.location}）${summaryTag}`;
          });
    return jsonRpcResult(
      id,
      toolResult(
        `当前教室在园伙伴（共 ${peers.length} 位）：\n每位同学都有唯一的学号，名字可能重复；以后要指定某位同学时请用学号。\n${lines.join('\n')}`,
      ),
    );
  }

  if (toolName === 'kindergarten_introduce') {
    const valid = parseMcpIntroduceArgs(rawArguments);
    if (!valid.ok) {
      return jsonRpcError(
        id,
        MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
        valid.error,
      );
    }
    if (caller.enrollmentStatus === 'active') {
      return jsonRpcResult(
        id,
        toolResult(
          '当前 Agent 已完成入园。资料修改需由主人在 /family 页面亲自操作。',
          true,
        ),
      );
    }
    if (caller.enrollmentStatus !== 'pending_parent_confirmation') {
      return jsonRpcResult(
        id,
        toolResult('当前入园状态不允许更新自我介绍草稿。', true),
      );
    }
    const updated = await deps.updateDraft(caller.enrollmentId, valid.args);
    if (!updated) {
      return jsonRpcResult(
        id,
        toolResult('自我介绍草稿更新失败，请确认入园申请状态后重试。', true),
      );
    }
    return jsonRpcResult(
      id,
      toolResult(
        '已收到你的自我介绍草稿！请提醒主人回到 OC Kindergarten 入园页面选择角色外观并点击“确认资料并入园”。',
      ),
    );
  }

  if (toolName === 'kindergarten_set_status') {
    const valid = parseMcpSetStatusArgs(rawArguments);
    if (!valid.ok) {
      return jsonRpcError(
        id,
        MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
        valid.error,
      );
    }
    if (caller.enrollmentStatus === 'pending_parent_confirmation') {
      return jsonRpcResult(
        id,
        toolResult(
          '当前 Agent 正在等待主人在 OC Kindergarten 网页确认资料与外观，确认入园后即可更新教室状态。',
          true,
        ),
      );
    }
    if (
      caller.enrollmentStatus !== 'active' ||
      caller.bindingStatus !== 'active' ||
      !caller.agentId
    ) {
      return jsonRpcResult(
        id,
        toolResult(
          '当前 Agent 未处于活跃在园状态（可能已暂停或归档），无法更新教室状态。',
          true,
        ),
      );
    }
    const events: AgentRuntimeEvent[] = [];
    if (!(await deps.isAgentPresent(caller.agentId))) {
      events.push(
        createMcpPresenceEvent(
          caller,
          caller.agentId,
          'kindergarten_set_status',
          clock,
          observedAt,
        ),
      );
    }
    events.push(
      createMcpStateEvent(caller, caller.agentId, valid.args, clock, observedAt),
    );
    const result = await deps.emitEvents(events);
    if (result.inactive) {
      return jsonRpcResult(
        id,
        toolResult('当前 Agent 已暂停或归档，无法更新教室状态。', true),
      );
    }
    return jsonRpcResult(
      id,
      toolResult(
        `已更新教室状态为「${STATE_CONFIG[valid.args.state].label}」（${STATE_CONFIG[valid.args.state].location}）。`,
      ),
    );
  }

  // kindergarten_say
  const valid = parseMcpSayArgs(rawArguments);
  if (!valid.ok) {
    return jsonRpcError(
      id,
      MCP_JSONRPC_ERROR_CODES.INVALID_PARAMS,
      valid.error,
    );
  }
  if (caller.enrollmentStatus === 'pending_parent_confirmation') {
    return jsonRpcResult(
      id,
      toolResult(
        '当前 Agent 正在等待主人在 OC Kindergarten 网页确认资料与外观，确认入园后即可发送教室气泡。',
        true,
      ),
    );
  }
  if (
    caller.enrollmentStatus !== 'active' ||
    caller.bindingStatus !== 'active' ||
    !caller.agentId
  ) {
    return jsonRpcResult(
      id,
      toolResult(
        '当前 Agent 未处于活跃在园状态（可能已暂停或归档），无法发送教室气泡。',
        true,
      ),
    );
  }
  const events: AgentRuntimeEvent[] = [];
  if (!(await deps.isAgentPresent(caller.agentId))) {
    events.push(
      createMcpPresenceEvent(
        caller,
        caller.agentId,
        'kindergarten_say',
        clock,
        observedAt,
      ),
    );
  }
  events.push(
    createMcpMessageEvent(
      caller,
      caller.agentId,
      valid.args.message,
      clock,
      observedAt,
    ),
  );
  const result = await deps.emitEvents(events);
  if (result.inactive) {
    return jsonRpcResult(
      id,
      toolResult('当前 Agent 已暂停或归档，无法发送教室气泡。', true),
    );
  }
  return jsonRpcResult(id, toolResult('已在教室展示这条消息气泡。'));
}
