import 'server-only';

import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { AgentInteractionEvent } from './agent-event-contract';
import {
  DEFAULT_INTERACTION_SETTINGS,
  INTERACTION_COOLDOWN_MS,
  INTERACTION_KIND_SPECS,
  type InteractionRequest,
  type InteractionSettings,
  type OwnerInteractionPrefs,
  fillInteractionText,
  interactionOpenBlockedReason,
  interactionVisibility,
  sanitizeInteractionSettings,
} from './agent-interaction-contract';
import { getDatabaseClient } from './db/client';
import {
  agentEnrollments,
  agentEventLog,
  agentProfiles,
  classroomSettings,
  eventOutbox,
  parentUsers,
} from './db/schema';
import type { DurableAgentEvent } from './durable-live-events';

// 宝宝互动的服务器端：全站开关（园长在后台改）、主人的可见设置、每只宝宝是否开放、发起一次互动。
// 一次互动写两条 agent.interaction 事件（发起方 / 对方），走和行为指令一样的事件日志 + outbox，
// 教室通过 SSE 收到发起方那条就播放「走过去 + 两边冒气泡」。以后的 AI 对话互动（docs/todo）也从这里扩展。

const SETTINGS_KEY = 'interactions';
const OUTBOX_AGENT_EVENT = 'agent.event';

export async function getInteractionSettings(): Promise<InteractionSettings> {
  const { database } = getDatabaseClient();
  const [row] = await database
    .select({ value: classroomSettings.value })
    .from(classroomSettings)
    .where(eq(classroomSettings.key, SETTINGS_KEY))
    .limit(1);
  return row ? sanitizeInteractionSettings(row.value) : { ...DEFAULT_INTERACTION_SETTINGS };
}

/** 只给管理员接口调用 */
export async function updateInteractionSettings(patch: Partial<InteractionSettings>): Promise<InteractionSettings> {
  const next = sanitizeInteractionSettings({ ...(await getInteractionSettings()), ...patch });
  const { database } = getDatabaseClient();
  await database
    .insert(classroomSettings)
    .values({ key: SETTINGS_KEY, value: next })
    .onConflictDoUpdate({ target: classroomSettings.key, set: { value: next, updatedAt: new Date() } });
  return next;
}

export async function getOwnerInteractionPrefs(parentUserId: string): Promise<OwnerInteractionPrefs | null> {
  const { database } = getDatabaseClient();
  const [row] = await database
    .select({ animationPublic: parentUsers.interactionAnimationPublic, aiPublic: parentUsers.interactionAiPublic })
    .from(parentUsers)
    .where(eq(parentUsers.id, parentUserId))
    .limit(1);
  return row ?? null;
}

export async function updateOwnerInteractionPrefs(
  parentUserId: string,
  patch: Partial<OwnerInteractionPrefs>,
): Promise<OwnerInteractionPrefs | null> {
  const set: Partial<typeof parentUsers.$inferInsert> = { updatedAt: new Date() };
  if (patch.animationPublic !== undefined) set.interactionAnimationPublic = patch.animationPublic;
  if (patch.aiPublic !== undefined) set.interactionAiPublic = patch.aiPublic;
  const { database } = getDatabaseClient();
  const rows = await database
    .update(parentUsers)
    .set(set)
    .where(eq(parentUsers.id, parentUserId))
    .returning({ animationPublic: parentUsers.interactionAnimationPublic, aiPublic: parentUsers.interactionAiPublic });
  return rows[0] ?? null;
}

/** 家长页用：功能开没开、我能不能开放宝宝（不能时的原因）、我的可见设置 */
export interface MyInteractionState {
  settings: InteractionSettings;
  prefs: OwnerInteractionPrefs;
  openBlockedReason: string | null;
}

export async function getMyInteractionState(parentUserId: string): Promise<MyInteractionState | null> {
  const { database } = getDatabaseClient();
  const [row] = await database
    .select({
      group: parentUsers.memberGroup,
      animationPublic: parentUsers.interactionAnimationPublic,
      aiPublic: parentUsers.interactionAiPublic,
    })
    .from(parentUsers)
    .where(eq(parentUsers.id, parentUserId))
    .limit(1);
  if (!row) return null;
  const settings = await getInteractionSettings();
  return {
    settings,
    prefs: { animationPublic: row.animationPublic, aiPublic: row.aiPublic },
    openBlockedReason: interactionOpenBlockedReason(row.group, settings),
  };
}

export class InteractionError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** 主人设置自己的某只宝宝是否开放互动（按入园记录） */
export async function setBabyInteractionOpen(
  parentUserId: string,
  enrollmentId: string,
  open: boolean,
): Promise<{ agentId: string; interactionOpen: boolean }> {
  const { database } = getDatabaseClient();
  const [profile] = await database
    .select({ agentId: agentProfiles.agentId, group: parentUsers.memberGroup })
    .from(agentProfiles)
    .innerJoin(parentUsers, eq(parentUsers.id, agentProfiles.ownerId))
    .where(
      and(
        eq(agentProfiles.enrollmentId, enrollmentId),
        eq(agentProfiles.ownerId, parentUserId),
        isNull(agentProfiles.archivedAt),
      ),
    )
    .limit(1);
  if (!profile) throw new InteractionError(404, '找不到这只宝宝');
  if (open) {
    const reason = interactionOpenBlockedReason(profile.group, await getInteractionSettings());
    if (reason) throw new InteractionError(403, reason);
  }
  await database
    .update(agentProfiles)
    .set({ interactionOpen: open })
    .where(eq(agentProfiles.agentId, profile.agentId));
  return { agentId: profile.agentId, interactionOpen: open };
}

/**
 * 教室里现在可以被互动的宝宝：功能开着、宝宝开放了互动、主人现在仍然有资格（例如老师被园长收回权限后自动失效）。
 * 功能没开时返回空列表。
 */
export async function listInteractiveAgentIds(): Promise<string[]> {
  const settings = await getInteractionSettings();
  if (!settings.enabled) return [];
  const { database } = getDatabaseClient();
  const rows = await database
    .select({ agentId: agentProfiles.agentId, group: parentUsers.memberGroup })
    .from(agentProfiles)
    .innerJoin(parentUsers, eq(parentUsers.id, agentProfiles.ownerId))
    .where(and(eq(agentProfiles.interactionOpen, true), isNull(agentProfiles.archivedAt)));
  return rows.filter((row) => interactionOpenBlockedReason(row.group, settings) === null).map((row) => row.agentId);
}

interface InteractionParty {
  agentId: string;
  displayName: string;
  ownerId: string | null;
  ownerGroup: string | null;
  interactionOpen: boolean;
  prefs: OwnerInteractionPrefs;
  enrollmentStatus: string | null;
  enrollmentId: string | null;
}

async function loadParties(agentIds: string[]): Promise<Map<string, InteractionParty>> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select({
      agentId: agentProfiles.agentId,
      displayName: agentProfiles.displayName,
      ownerId: agentProfiles.ownerId,
      ownerGroup: parentUsers.memberGroup,
      interactionOpen: agentProfiles.interactionOpen,
      animationPublic: parentUsers.interactionAnimationPublic,
      aiPublic: parentUsers.interactionAiPublic,
      enrollmentId: agentProfiles.enrollmentId,
      enrollmentStatus: agentEnrollments.status,
    })
    .from(agentProfiles)
    .leftJoin(parentUsers, eq(parentUsers.id, agentProfiles.ownerId))
    .leftJoin(agentEnrollments, eq(agentEnrollments.id, agentProfiles.enrollmentId))
    .where(and(inArray(agentProfiles.agentId, agentIds), isNull(agentProfiles.archivedAt)));
  return new Map(
    rows.map((row) => [
      row.agentId,
      {
        agentId: row.agentId,
        displayName: row.displayName,
        ownerId: row.ownerId,
        ownerGroup: row.ownerGroup,
        interactionOpen: row.interactionOpen,
        prefs: { animationPublic: row.animationPublic ?? true, aiPublic: row.aiPublic ?? false },
        enrollmentId: row.enrollmentId,
        enrollmentStatus: row.enrollmentStatus,
      },
    ]),
  );
}

function isActive(party: InteractionParty): boolean {
  return party.enrollmentId === null || party.enrollmentStatus === 'active';
}

/** 同一只宝宝上次发起互动的时间（进程内记录就够了：只是防刷屏） */
const lastInteractionAt = new Map<string, number>();

export interface InteractionResult {
  interactionId: string;
  visibility: AgentInteractionEvent['visibility'];
  stored: DurableAgentEvent[];
}

/**
 * 主人让自己的宝宝去和别的宝宝互动。条件：功能开着；发起的宝宝是自己的、在园；
 * 对方在园、开放了互动、主人仍有资格；同一只宝宝两次互动间隔够长。
 */
export async function performInteraction(
  parentUserId: string,
  request: InteractionRequest,
  now: Date = new Date(),
): Promise<InteractionResult> {
  const settings = await getInteractionSettings();
  if (!settings.enabled) throw new InteractionError(403, '互动功能还没开启，需要先找园长或老师来开启。');

  const parties = await loadParties([request.actorAgentId, request.targetAgentId]);
  const actor = parties.get(request.actorAgentId);
  const target = parties.get(request.targetAgentId);
  if (!actor || actor.ownerId !== parentUserId) throw new InteractionError(403, '只能让你自己的宝宝去互动');
  if (!isActive(actor)) throw new InteractionError(409, '你的宝宝现在不在园里');
  if (!target || !isActive(target)) throw new InteractionError(404, '对方宝宝现在不在园里');
  if (!target.interactionOpen || interactionOpenBlockedReason(target.ownerGroup, settings) !== null) {
    throw new InteractionError(403, '这只宝宝暂时没有开放互动');
  }

  const last = lastInteractionAt.get(actor.agentId);
  if (last !== undefined && now.getTime() - last < INTERACTION_COOLDOWN_MS) {
    throw new InteractionError(429, '宝宝刚互动完，歇一会儿再来吧');
  }
  lastInteractionAt.set(actor.agentId, now.getTime());

  const spec = INTERACTION_KIND_SPECS[request.kind];
  const visibility = interactionVisibility(spec.category, actor.prefs, target.prefs);
  const interactionId = randomUUID();
  const base = {
    schemaVersion: 1 as const,
    source: 'command' as const,
    observedAt: now.toISOString(),
    interactionId,
    kind: request.kind,
    actorAgentId: actor.agentId,
    targetAgentId: target.agentId,
    actorLine: fillInteractionText(spec.actorLine, actor.displayName, target.displayName),
    targetLine: fillInteractionText(spec.targetLine, actor.displayName, target.displayName),
    notice: fillInteractionText(spec.notice, actor.displayName, target.displayName),
    visibility,
  };

  const { database } = getDatabaseClient();
  const stored = await database.transaction(async (transaction) => {
    const out: DurableAgentEvent[] = [];
    for (const role of ['actor', 'target'] as const) {
      const agentId = role === 'actor' ? actor.agentId : target.agentId;
      // 和行为指令共用 command 序号，保证同一只宝宝的事件序号一直往上走
      const sequenceRows = await transaction.execute<{ last_sequence: string }>(sql`
        insert into agent_event_cursors (source, agent_id, last_sequence, updated_at)
        values ('command', ${agentId}, 1, now())
        on conflict (source, agent_id) do update
        set last_sequence = agent_event_cursors.last_sequence + 1,
            updated_at = now()
        returning last_sequence
      `);
      // postgres-js 返回数组；其他驱动（测试用的 PGlite）返回 { rows }
      const sequenceList = Array.isArray(sequenceRows) ? sequenceRows : (sequenceRows as unknown as { rows: Array<{ last_sequence: string }> }).rows;
      const sequence = Number(sequenceList[0]?.last_sequence);
      if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error('互动无法取得有效事件序号');
      const event: AgentInteractionEvent = {
        ...base,
        type: 'agent.interaction',
        eventId: `interaction:${interactionId}:${role}`,
        agentId,
        sequence,
        role,
      };
      const [row] = await transaction
        .insert(agentEventLog)
        .values({
          eventId: event.eventId,
          agentId,
          source: event.source,
          sourceSequence: sequence,
          eventType: event.type,
          payload: event,
          observedAt: now,
        })
        .returning({ id: agentEventLog.id });
      if (!row) throw new Error('互动事件写入后未返回记录');
      const item: DurableAgentEvent = { cursor: row.id, event };
      await transaction.insert(eventOutbox).values({ topic: OUTBOX_AGENT_EVENT, aggregateId: agentId, payload: item });
      out.push(item);
    }
    return out;
  });
  return { interactionId, visibility, stored };
}

/** 测试用：清掉防刷屏记录 */
export function resetInteractionCooldownsForTest(): void {
  lastInteractionAt.clear();
}
