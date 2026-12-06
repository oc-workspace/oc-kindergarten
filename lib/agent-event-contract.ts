import {
  INTERACTION_VISIBILITIES,
  isInteractionKind,
  type InteractionKind,
  type InteractionVisibility,
} from './agent-interaction-contract';
import {
  AGENT_TASK_STATES,
  AgentTaskState,
  CLASSROOM_ENTRANCE_ID,
} from './classroom-runtime';

export const AGENT_EVENT_SCHEMA_VERSION = 1 as const;

export const AGENT_EVENT_SOURCES = [
  'openclaw',
  'hermes',
  'mcp',
  'command',
  'mock',
  'replay',
] as const;

export const AGENT_PRESENCE_ACTIONS = ['enter', 'leave'] as const;
export const AGENT_MESSAGE_DIRECTIONS = ['incoming', 'outgoing'] as const;
export const AGENT_MESSAGE_CHANNELS = ['telegram'] as const;
export const AGENT_MESSAGE_CONVERSATION_TYPES = ['direct', 'group'] as const;
export const AGENT_MESSAGE_SENDER_ROLES = [
  'owner',
  'participant',
  'unknown',
] as const;
export const CLASSROOM_SCENE_POINT_IDS = [CLASSROOM_ENTRANCE_ID] as const;
/**
 * 消息气泡的可见范围。
 * - private（默认）：主人和自家 Agent 之间的对话，只推给这个 Agent 的主人。
 * - public：预留给以后不同主人的 Agent 之间的对话，教室里所有人都能看到。
 * Runtime 适配器（OpenClaw / Hermes / MCP）只产生 private 消息。
 */
export const AGENT_MESSAGE_VISIBILITIES = ['private', 'public'] as const;

export type AgentEventSource = (typeof AGENT_EVENT_SOURCES)[number];
export type AgentPresenceAction = (typeof AGENT_PRESENCE_ACTIONS)[number];
export type AgentMessageDirection = (typeof AGENT_MESSAGE_DIRECTIONS)[number];
export type AgentMessageChannel = (typeof AGENT_MESSAGE_CHANNELS)[number];
export type AgentMessageConversationType =
  (typeof AGENT_MESSAGE_CONVERSATION_TYPES)[number];
export type AgentMessageSenderRole =
  (typeof AGENT_MESSAGE_SENDER_ROLES)[number];
export type ClassroomScenePointId = (typeof CLASSROOM_SCENE_POINT_IDS)[number];
export type AgentMessageVisibility = (typeof AGENT_MESSAGE_VISIBILITIES)[number];

export interface AgentMessageOrigin {
  channel: AgentMessageChannel;
  conversationType: AgentMessageConversationType;
  senderRole: AgentMessageSenderRole;
  senderName?: string;
}

interface AgentEventBase {
  schemaVersion: typeof AGENT_EVENT_SCHEMA_VERSION;
  eventId: string;
  agentId: string;
  source: AgentEventSource;
  observedAt: string;
  sequence: number;
  metadata?: Record<string, unknown>;
}

export interface AgentStateEvent extends AgentEventBase {
  type: 'agent.state';
  state: AgentTaskState;
  taskSummary?: string;
}

export interface AgentPresenceEvent extends AgentEventBase {
  type: 'agent.presence';
  action: AgentPresenceAction;
  scenePointId: ClassroomScenePointId;
}

export interface AgentMessageEvent extends AgentEventBase {
  type: 'agent.message';
  direction: AgentMessageDirection;
  content: string;
  origin?: AgentMessageOrigin;
  /** 不写时按 private 处理 */
  visibility?: AgentMessageVisibility;
}

/**
 * 宝宝互动（只由服务器在主人发起互动时写入，Runtime 不能上报）：
 * role=actor 是发起的宝宝（教室按这条播放「走过去 + 两边冒气泡」），role=target 是对方宝宝的同一次互动（记进它的最近动态）。
 */
export interface AgentInteractionEvent extends AgentEventBase {
  type: 'agent.interaction';
  interactionId: string;
  role: 'actor' | 'target';
  kind: InteractionKind;
  actorAgentId: string;
  targetAgentId: string;
  actorLine: string;
  targetLine: string;
  notice: string;
  visibility: InteractionVisibility;
}

/**
 * 系统趣味事件（不是宝宝自己说的话）：目前只有「同名宝宝碰面打招呼」。
 * 由服务器在宝宝进教室时生成，公开；教室气泡带 ✨ 角标，最近动态记成灰色系统行，
 * 不计入宝宝发言，不能做成长瞬间。Runtime 不能上报这类事件。
 */
export interface AgentFlavorEvent extends AgentEventBase {
  type: 'agent.flavor';
  flavor: 'same_name_greeting';
  /** newcomer：刚进教室的那只；resident：原来就在教室的那只 */
  role: 'newcomer' | 'resident';
  peerAgentId: string;
  /** 气泡里的话 */
  line: string;
  /** 最近动态里的一行，例如「遇到了同名小伙伴 小橘 #0012」 */
  note: string;
}

export type AgentRuntimeEvent =
  | AgentStateEvent
  | AgentPresenceEvent
  | AgentMessageEvent
  | AgentInteractionEvent
  | AgentFlavorEvent;

export type AgentEventParseResult =
  | { ok: true; event: AgentRuntimeEvent }
  | { ok: false; error: string };

export interface AgentEventAdapter {
  readonly source: AgentEventSource;
  createStateEvent(
    agentId: string,
    state: AgentTaskState,
    taskSummary?: string,
  ): AgentStateEvent;
  createPresenceEvent(
    agentId: string,
    action: AgentPresenceAction,
    scenePointId?: ClassroomScenePointId,
  ): AgentPresenceEvent;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function includesValue<T extends string>(
  values: readonly T[],
  value: unknown,
): value is T {
  return typeof value === 'string' && values.includes(value as T);
}

export function parseAgentRuntimeEvent(input: unknown): AgentEventParseResult {
  if (!isRecord(input)) return { ok: false, error: '事件必须是对象' };
  if (input.schemaVersion !== AGENT_EVENT_SCHEMA_VERSION) {
    return { ok: false, error: '不支持的事件契约版本' };
  }
  if (!isNonEmptyString(input.eventId)) {
    return { ok: false, error: 'eventId 不能为空' };
  }
  if (!isNonEmptyString(input.agentId)) {
    return { ok: false, error: 'agentId 不能为空' };
  }
  if (!includesValue(AGENT_EVENT_SOURCES, input.source)) {
    return { ok: false, error: 'source 不受支持' };
  }
  if (
    !isNonEmptyString(input.observedAt) ||
    Number.isNaN(Date.parse(input.observedAt))
  ) {
    return { ok: false, error: 'observedAt 必须是有效的 ISO 时间' };
  }
  if (!Number.isSafeInteger(input.sequence) || Number(input.sequence) < 1) {
    return { ok: false, error: 'sequence 必须是大于 0 的安全整数' };
  }
  if (input.metadata !== undefined && !isRecord(input.metadata)) {
    return { ok: false, error: 'metadata 必须是对象' };
  }

  if (input.type === 'agent.state') {
    if (!includesValue(AGENT_TASK_STATES, input.state)) {
      return { ok: false, error: 'state 不受支持' };
    }
    if (input.taskSummary !== undefined && typeof input.taskSummary !== 'string') {
      return { ok: false, error: 'taskSummary 必须是字符串' };
    }
    return { ok: true, event: input as unknown as AgentStateEvent };
  }

  if (input.type === 'agent.presence') {
    if (!includesValue(AGENT_PRESENCE_ACTIONS, input.action)) {
      return { ok: false, error: 'presence action 不受支持' };
    }
    if (!includesValue(CLASSROOM_SCENE_POINT_IDS, input.scenePointId)) {
      return { ok: false, error: 'scenePointId 不受支持' };
    }
    return { ok: true, event: input as unknown as AgentPresenceEvent };
  }

  if (input.type === 'agent.message') {
    if (!includesValue(AGENT_MESSAGE_DIRECTIONS, input.direction)) {
      return { ok: false, error: 'message direction 不受支持' };
    }
    if (!isNonEmptyString(input.content)) {
      return { ok: false, error: 'message content 不能为空' };
    }
    if (Array.from(input.content).length > 280) {
      return { ok: false, error: 'message content 不能超过 280 个字符' };
    }
    if (
      input.visibility !== undefined &&
      !includesValue(AGENT_MESSAGE_VISIBILITIES, input.visibility)
    ) {
      return { ok: false, error: 'message visibility 只能是 private 或 public' };
    }
    if (input.origin !== undefined) {
      if (!isRecord(input.origin)) {
        return { ok: false, error: 'message origin 必须是对象' };
      }
      if (!includesValue(AGENT_MESSAGE_CHANNELS, input.origin.channel)) {
        return { ok: false, error: 'message origin channel 不受支持' };
      }
      if (
        !includesValue(
          AGENT_MESSAGE_CONVERSATION_TYPES,
          input.origin.conversationType,
        )
      ) {
        return {
          ok: false,
          error: 'message origin conversationType 不受支持',
        };
      }
      if (
        !includesValue(
          AGENT_MESSAGE_SENDER_ROLES,
          input.origin.senderRole,
        )
      ) {
        return { ok: false, error: 'message origin senderRole 不受支持' };
      }
      if (
        input.origin.senderName !== undefined &&
        (typeof input.origin.senderName !== 'string' ||
          input.origin.senderName.trim().length === 0 ||
          Array.from(input.origin.senderName).length > 80)
      ) {
        return {
          ok: false,
          error: 'message origin senderName 必须是 1 到 80 个字符',
        };
      }
    }
    return { ok: true, event: input as unknown as AgentMessageEvent };
  }

  if (input.type === 'agent.interaction') {
    if (!isNonEmptyString(input.interactionId)) return { ok: false, error: 'interactionId 不能为空' };
    if (input.role !== 'actor' && input.role !== 'target') return { ok: false, error: 'interaction role 不受支持' };
    if (!isInteractionKind(input.kind)) return { ok: false, error: 'interaction kind 不受支持' };
    if (!isNonEmptyString(input.actorAgentId) || !isNonEmptyString(input.targetAgentId)) {
      return { ok: false, error: 'interaction 双方不能为空' };
    }
    if ((input.role === 'actor' ? input.actorAgentId : input.targetAgentId) !== input.agentId) {
      return { ok: false, error: 'interaction agentId 和 role 不一致' };
    }
    for (const field of ['actorLine', 'targetLine', 'notice'] as const) {
      const value = input[field];
      if (!isNonEmptyString(value) || Array.from(value).length > 120) {
        return { ok: false, error: `interaction ${field} 必须是 1 到 120 个字符` };
      }
    }
    if (!includesValue(INTERACTION_VISIBILITIES, input.visibility)) {
      return { ok: false, error: 'interaction visibility 只能是 public 或 participants' };
    }
    return { ok: true, event: input as unknown as AgentInteractionEvent };
  }

  if (input.type === 'agent.flavor') {
    if (input.flavor !== 'same_name_greeting') return { ok: false, error: 'flavor 不受支持' };
    if (input.role !== 'newcomer' && input.role !== 'resident') return { ok: false, error: 'flavor role 不受支持' };
    if (!isNonEmptyString(input.peerAgentId) || input.peerAgentId === input.agentId) {
      return { ok: false, error: 'flavor peerAgentId 无效' };
    }
    for (const field of ['line', 'note'] as const) {
      const value = input[field];
      if (!isNonEmptyString(value) || Array.from(value).length > 120) {
        return { ok: false, error: `flavor ${field} 必须是 1 到 120 个字符` };
      }
    }
    return { ok: true, event: input as unknown as AgentFlavorEvent };
  }

  return { ok: false, error: '事件 type 不受支持' };
}

interface MockAdapterOptions {
  now?: () => Date;
}

export function createMockAgentEventAdapter(
  options: MockAdapterOptions = {},
): AgentEventAdapter {
  let sequence = 0;
  const now = options.now ?? (() => new Date());

  const createBase = (agentId: string) => {
    sequence += 1;
    return {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      eventId: `mock:${sequence}:${agentId}`,
      agentId,
      source: 'mock' as const,
      observedAt: now().toISOString(),
      sequence,
    };
  };

  return {
    source: 'mock',
    createStateEvent(agentId, state, taskSummary) {
      return {
        ...createBase(agentId),
        type: 'agent.state',
        state,
        ...(taskSummary === undefined ? {} : { taskSummary }),
      };
    },
    createPresenceEvent(
      agentId,
      action,
      scenePointId = CLASSROOM_ENTRANCE_ID,
    ) {
      return {
        ...createBase(agentId),
        type: 'agent.presence',
        action,
        scenePointId,
      };
    },
  };
}
