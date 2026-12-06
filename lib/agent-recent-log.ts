import { and, desc, eq, gte, isNull, lt, type SQL } from 'drizzle-orm';

import {
  AGENT_RECENT_LOG_WINDOW_HOURS,
  agentRecentLogWindowStart,
  mapAgentRecentLogRecord,
  type AgentRecentLogItem,
  type AgentRecentLogPage,
} from './agent-recent-log-contract';
import { getDatabaseClient } from './db/client';
import { agentEventLog, agentProfiles } from './db/schema';

export interface ListAgentRecentLogOptions {
  cursor?: number;
  limit: number;
  now?: Date;
}

/**
 * 主人看自己宝宝最近 24 小时的动态（含仅主人可见的对话）。
 * 不是这位主人的宝宝、或宝宝已归档时返回 null，路由据此回 404，不泄露宝宝是否存在。
 */
export async function listAgentRecentLog(
  parentUserId: string,
  agentId: string,
  options: ListAgentRecentLogOptions,
): Promise<AgentRecentLogPage | null> {
  const { database } = getDatabaseClient();
  const owned = await database
    .select({ agentId: agentProfiles.agentId })
    .from(agentProfiles)
    .where(
      and(
        eq(agentProfiles.agentId, agentId),
        eq(agentProfiles.ownerId, parentUserId),
        isNull(agentProfiles.archivedAt),
      ),
    )
    .limit(1);
  if (owned.length === 0) return null;

  const conditions: SQL[] = [
    eq(agentEventLog.agentId, agentId),
    gte(agentEventLog.observedAt, agentRecentLogWindowStart(options.now ?? new Date())),
  ];
  if (options.cursor !== undefined) conditions.push(lt(agentEventLog.id, options.cursor));

  const rows = await database
    .select({
      id: agentEventLog.id,
      eventType: agentEventLog.eventType,
      payload: agentEventLog.payload,
      observedAt: agentEventLog.observedAt,
    })
    .from(agentEventLog)
    .where(and(...conditions))
    .orderBy(desc(agentEventLog.id))
    .limit(options.limit + 1);

  const hasMore = rows.length > options.limit;
  const pageRows = rows.slice(0, options.limit);
  return {
    items: pageRows
      .map((row) => mapAgentRecentLogRecord(row))
      .filter((item): item is AgentRecentLogItem => item !== null),
    nextCursor:
      hasMore && pageRows.length > 0 ? String(pageRows[pageRows.length - 1]!.id) : null,
    windowHours: AGENT_RECENT_LOG_WINDOW_HOURS,
  };
}
