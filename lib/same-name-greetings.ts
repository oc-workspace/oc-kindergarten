import { randomInt } from 'node:crypto';
import { and, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';

import type { AgentFlavorEvent } from './agent-event-contract';
import { nextCommandSequence } from './command-sequence';
import type { getDatabaseClient } from './db/client';
import {
  agentEnrollments,
  agentEventLog,
  agentFlavorGreetings,
  agentLatestStates,
  agentProfiles,
  eventOutbox,
} from './db/schema';
import type { DurableAgentEvent } from './durable-live-events';
import {
  SAME_NAME_GREETINGS,
  SAME_NAME_GREETING_CLASSROOM_PER_MINUTE,
  fillGreeting,
  formatStudentNo,
  formatStudentNoShort,
} from './name-rules';

// 同名宝宝碰面打招呼（宝宝重名与入园学号方案 3.3）：一只宝宝进教室时，教室里已经有和它同名的宝宝，
// 两只头上各冒一个公开气泡。由服务器在处理「进入教室」事件时生成，存进事件日志，所有观众看到的一样。
// 限频：同一对宝宝每天最多一次（按北京时间的日期）；整个教室每分钟最多 3 次。

const OUTBOX_AGENT_EVENT = 'agent.event';
const NAME_KEY_SQL = (column: typeof agentProfiles.displayName) =>
  sql`lower(regexp_replace(btrim(normalize(${column}, NFKC)), '[[:space:]]+', ' ', 'g'))`;

/** 北京时间的日期，例如 2026-12-06 */
export function greetingDay(now: Date): string {
  return new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
}

type Database = ReturnType<typeof getDatabaseClient>['database'];
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * 在「进入教室」事件的同一个事务里调用。返回写进去的趣味事件（已经放进 outbox）。
 * pick：测试用，固定挑哪组文案。
 */
export async function maybeGreetSameNamePeer(
  transaction: Transaction,
  newcomerAgentId: string,
  now: Date = new Date(),
  pick: (count: number) => number = (count) => randomInt(0, count),
): Promise<DurableAgentEvent[]> {
  const [newcomer] = await transaction
    .select({ agentId: agentProfiles.agentId, displayName: agentProfiles.displayName, studentNo: agentProfiles.studentNo })
    .from(agentProfiles)
    .where(and(eq(agentProfiles.agentId, newcomerAgentId), isNull(agentProfiles.archivedAt)))
    .limit(1);
  if (!newcomer) return [];

  // 教室里（最近一次是「进入」）、在园、同名的其他宝宝，学号小的优先
  const peers = await transaction
    .select({ agentId: agentProfiles.agentId, displayName: agentProfiles.displayName, studentNo: agentProfiles.studentNo })
    .from(agentProfiles)
    .innerJoin(agentLatestStates, eq(agentLatestStates.agentId, agentProfiles.agentId))
    .leftJoin(agentEnrollments, eq(agentEnrollments.id, agentProfiles.enrollmentId))
    .where(
      and(
        ne(agentProfiles.agentId, newcomer.agentId),
        isNull(agentProfiles.archivedAt),
        eq(agentLatestStates.presenceAction, 'enter'),
        or(isNull(agentProfiles.enrollmentId), eq(agentEnrollments.status, 'active')),
        sql`${NAME_KEY_SQL(agentProfiles.displayName)} = lower(regexp_replace(btrim(normalize(${newcomer.displayName}::text, NFKC)), '[[:space:]]+', ' ', 'g'))`,
      ),
    )
    .orderBy(agentProfiles.studentNo)
    .limit(5);
  if (peers.length === 0) return [];

  // 整个教室每分钟上限
  const [{ recent }] = await transaction
    .select({ recent: sql<number>`count(*)::int` })
    .from(agentFlavorGreetings)
    .where(gt(agentFlavorGreetings.createdAt, new Date(now.getTime() - 60_000)));
  if (recent >= SAME_NAME_GREETING_CLASSROOM_PER_MINUTE) return [];

  const day = greetingDay(now);
  for (const peer of peers) {
    const [agentA, agentB] = [newcomer.agentId, peer.agentId].sort();
    const inserted = await transaction
      .insert(agentFlavorGreetings)
      .values({ agentA: agentA!, agentB: agentB!, day, createdAt: now })
      .onConflictDoNothing()
      .returning({ day: agentFlavorGreetings.day });
    if (inserted.length === 0) continue; // 这一对今天已经打过招呼

    const lines = SAME_NAME_GREETINGS[pick(SAME_NAME_GREETINGS.length) % SAME_NAME_GREETINGS.length]!;
    const greetingId = `${day}:${agentA}:${agentB}`;
    const parties = [
      {
        role: 'newcomer' as const,
        self: newcomer,
        other: peer,
        line: fillGreeting(lines.newcomer, newcomer.displayName, formatStudentNoShort(peer.studentNo)),
      },
      {
        role: 'resident' as const,
        self: peer,
        other: newcomer,
        line: fillGreeting(lines.resident, peer.displayName, formatStudentNoShort(newcomer.studentNo)),
      },
    ];
    const stored: DurableAgentEvent[] = [];
    for (const party of parties) {
      const sequence = await nextCommandSequence(transaction, party.self.agentId);
      const event: AgentFlavorEvent = {
        schemaVersion: 1,
        eventId: `flavor:same-name:${greetingId}:${party.role}`,
        type: 'agent.flavor',
        agentId: party.self.agentId,
        source: 'command',
        observedAt: now.toISOString(),
        sequence,
        flavor: 'same_name_greeting',
        role: party.role,
        peerAgentId: party.other.agentId,
        line: Array.from(party.line).slice(0, 120).join(''),
        note: Array.from(`遇到了同名小伙伴 ${party.other.displayName} ${formatStudentNo(party.other.studentNo)}`).slice(0, 120).join(''),
      };
      const [row] = await transaction
        .insert(agentEventLog)
        .values({
          eventId: event.eventId,
          agentId: event.agentId,
          source: event.source,
          sourceSequence: sequence,
          eventType: event.type,
          payload: event,
          observedAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: agentEventLog.id });
      if (!row) continue;
      const item: DurableAgentEvent = { cursor: row.id, event };
      await transaction.insert(eventOutbox).values({ topic: OUTBOX_AGENT_EVENT, aggregateId: event.agentId, payload: item });
      stored.push(item);
    }
    return stored; // 一次进教室只和一只同名宝宝打招呼
  }
  return [];
}
