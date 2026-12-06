import {
  mapAgentActivityRecord,
  type AgentActivityRecord,
  type AgentActivityTone,
} from './agent-activity-contract';
import {
  parseAgentRuntimeEvent,
  type AgentMessageOrigin,
} from './agent-event-contract';
import { agentMessageVisibility } from './agent-message-visibility';

/** 教室里「最近动态」显示多久以内的记录。记录本身仍长期保存，这里只决定面板显示的范围。 */
export const AGENT_RECENT_LOG_WINDOW_HOURS = 24;
export const DEFAULT_AGENT_RECENT_LOG_PAGE_SIZE = 40;
export const MAX_AGENT_RECENT_LOG_PAGE_SIZE = 100;
/** 与事件入口的 280 字上限一致，这里只做兜底 */
export const AGENT_RECENT_LOG_TEXT_MAX = 280;

/** said：宝宝说的话；heard：主人或群聊成员对宝宝说的话；system：换活动、进出教室等 */
export type AgentRecentLogKind = 'said' | 'heard' | 'system';
/** 面板顶部的筛选：对话（主人和宝宝，仅主人可见）、宝宝互动（公开消息）、活动 */
export type AgentRecentLogCategory = 'chat' | 'peer' | 'activity';
export type AgentRecentLogVisibility = 'private' | 'public';

export interface AgentRecentLogItem {
  cursor: string;
  at: string;
  kind: AgentRecentLogKind;
  category: AgentRecentLogCategory;
  /** 只有对话类有值：private 显示虚线，public 显示实线 */
  visibility: AgentRecentLogVisibility | null;
  title: string;
  text: string;
  tone: AgentActivityTone;
}

export interface AgentRecentLogPage {
  items: AgentRecentLogItem[];
  nextCursor: string | null;
  windowHours: number;
}

export type AgentRecentLogQuery =
  | { ok: true; cursor?: number; limit: number }
  | { ok: false; error: string };

export function agentRecentLogWindowStart(
  now: Date,
  hours = AGENT_RECENT_LOG_WINDOW_HOURS,
): Date {
  return new Date(now.getTime() - hours * 60 * 60 * 1000);
}

/** undefined：没传；null：格式不对 */
function positiveInteger(raw: string | null, maximum: number): number | null | undefined {
  if (raw === null) return undefined;
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value <= maximum ? value : null;
}

export function parseAgentRecentLogQuery(searchParams: URLSearchParams): AgentRecentLogQuery {
  const cursor = positiveInteger(searchParams.get('cursor'), Number.MAX_SAFE_INTEGER);
  if (cursor === null) return { ok: false, error: 'cursor 必须是正整数' };
  const limit = positiveInteger(searchParams.get('limit'), MAX_AGENT_RECENT_LOG_PAGE_SIZE);
  if (limit === null) {
    return { ok: false, error: `limit 必须是 1-${MAX_AGENT_RECENT_LOG_PAGE_SIZE} 的整数` };
  }
  return {
    ok: true,
    ...(cursor === undefined ? {} : { cursor }),
    limit: limit ?? DEFAULT_AGENT_RECENT_LOG_PAGE_SIZE,
  };
}

function clipText(value: string): string {
  const characters = Array.from(value.trim());
  return characters.length > AGENT_RECENT_LOG_TEXT_MAX
    ? `${characters.slice(0, AGENT_RECENT_LOG_TEXT_MAX).join('')}…`
    : characters.join('');
}

function normalizedAt(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
}

/** 和教室提示「XX 收到主人的消息」用同一套称呼。 */
export function agentRecentLogHeardTitle(origin?: AgentMessageOrigin): string {
  const sender =
    !origin || origin.senderRole === 'owner'
      ? '主人'
      : origin.senderName?.trim() || '一位群聊成员';
  return origin?.conversationType === 'group' ? `群聊里${sender}对它说` : `${sender}对它说`;
}

/** 把一条事件日志转成「最近动态」里的一行；读不懂或没有内容的记录返回 null，不显示。 */
export function mapAgentRecentLogRecord(record: AgentActivityRecord): AgentRecentLogItem | null {
  const parsed = parseAgentRuntimeEvent(record.payload);
  if (!parsed.ok || parsed.event.type !== record.eventType) return null;
  const cursor = String(record.id);
  const at = normalizedAt(record.observedAt);
  const event = parsed.event;

  if (event.type === 'agent.message') {
    const text = clipText(event.content);
    if (!text) return null;
    const visibility = agentMessageVisibility(event);
    const category: AgentRecentLogCategory = visibility === 'public' ? 'peer' : 'chat';
    if (event.direction === 'incoming') {
      return {
        cursor,
        at,
        kind: 'heard',
        category,
        visibility,
        title: agentRecentLogHeardTitle(event.origin),
        text,
        tone: 'attention',
      };
    }
    return {
      cursor,
      at,
      kind: 'said',
      category,
      visibility,
      title: visibility === 'public' ? '在教室里说' : '对你说',
      text,
      tone: 'positive',
    };
  }

  if (event.type === 'agent.flavor') {
    // 灰色系统行，不算宝宝自己说的话
    return {
      cursor,
      at,
      kind: 'system',
      category: 'activity',
      visibility: null,
      title: '✨ 小插曲',
      text: `✨ ${event.note}`,
      tone: 'neutral',
    };
  }

  if (event.type === 'agent.interaction') {
    return {
      cursor,
      at,
      kind: 'system',
      category: 'peer',
      visibility: event.visibility === 'public' ? 'public' : 'private',
      title: event.visibility === 'public' ? '和别的宝宝互动' : '和别的宝宝互动（只有双方主人能看到）',
      text: event.notice,
      tone: 'positive',
    };
  }

  const activity = mapAgentActivityRecord(record);
  return {
    cursor,
    at,
    kind: 'system',
    category: 'activity',
    visibility: null,
    title: activity.title,
    text: activity.detail,
    tone: activity.tone,
  };
}

/** 名牌上的未读数只算宝宝说的话，主人自己发的不算。 */
export function isAgentRecentLogUnreadCandidate(item: AgentRecentLogItem): boolean {
  return item.kind === 'said';
}
