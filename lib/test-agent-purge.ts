import { and, eq, inArray, isNotNull, isNull, notInArray, or, sql } from 'drizzle-orm';

import { getDatabaseClient } from './db/client';
import {
  agentActionCommands,
  agentEnrollments,
  agentEventCursors,
  agentEventLog,
  agentLatestStates,
  agentProfiles,
  eventOutbox,
  parentUsers,
  providerAgentBindings,
  runtimeCredentials,
} from './db/schema';
import { dispatchPendingOutbox } from './durable-agent-store';
import {
  IDENTITY_IN_USE_ENROLLMENT_STATUSES,
  UNBOUND_ENROLLMENT_STATUSES,
  isAgentPurgeEligible,
  isEnrollmentPurgeEligible,
  uniqueRuntimeIdentities,
  type RuntimeIdentity,
} from './test-agent-purge-contract';

const OUTBOX_AGENT_REGISTRY = 'agent.registry';

export interface PurgeableAgentSummary {
  agentId: string;
  displayName: string;
  studentNo: number;
  source: string;
  providers: string[];
  parentUserId: string | null;
  parentDisplayName: string | null;
  parentEmail: string | null;
  enrollmentStatus: string | null;
  bindingStatuses: string[];
  presence: string | null;
  state: string | null;
  archived: boolean;
  /** 已按「先归档后删除」规则允许彻底删除。 */
  purgeEligible: boolean;
  createdAt: string;
}

/** 没有 Agent 档案的入园申请（未配对、待确认、撤销后归档等）。 */
export interface PurgeableEnrollmentSummary {
  enrollmentId: string;
  status: string;
  provider: string | null;
  nativeAgentId: string | null;
  draftDisplayName: string | null;
  parentUserId: string;
  parentDisplayName: string | null;
  parentEmail: string | null;
  purgeEligible: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EnrollmentPurgeResult {
  removedEnrollmentIds: string[];
  /** 已连上过 bot 但尚未归档、按规则拒绝删除的申请。 */
  notArchivedEnrollmentIds: string[];
  /** 已不存在，或已有 Agent 档案（需在 Agent 列表中清理）的申请。 */
  skippedEnrollmentIds: string[];
  removedBindings: number;
  removedCredentials: number;
}

export interface TestAgentPurgeResult {
  removedAgentIds: string[];
  missingAgentIds: string[];
  /** 尚未归档、按规则拒绝删除的 Agent。 */
  notArchivedAgentIds: string[];
  removedBindings: number;
  removedCredentials: number;
  removedEnrollments: number;
}

/** 列出所有已入园（存在 agent_profiles）的 Agent，供管理员勾选清理。 */
export async function listPurgeableAgents(): Promise<PurgeableAgentSummary[]> {
  const { database } = getDatabaseClient();
  const profiles = await database
    .select({
      agentId: agentProfiles.agentId,
      displayName: agentProfiles.displayName,
      studentNo: agentProfiles.studentNo,
      source: agentProfiles.source,
      ownerId: agentProfiles.ownerId,
      archivedAt: agentProfiles.archivedAt,
      createdAt: agentProfiles.createdAt,
      parentDisplayName: parentUsers.displayName,
      parentEmail: parentUsers.email,
      enrollmentStatus: agentEnrollments.status,
      enrollmentProvider: agentEnrollments.provider,
      presence: agentLatestStates.presenceAction,
      state: agentLatestStates.state,
    })
    .from(agentProfiles)
    .leftJoin(parentUsers, eq(parentUsers.id, agentProfiles.ownerId))
    .leftJoin(
      agentEnrollments,
      eq(agentEnrollments.id, agentProfiles.enrollmentId),
    )
    .leftJoin(
      agentLatestStates,
      eq(agentLatestStates.agentId, agentProfiles.agentId),
    )
    .orderBy(agentProfiles.createdAt, agentProfiles.agentId);
  if (profiles.length === 0) return [];

  const bindings = await database
    .select({
      agentId: providerAgentBindings.agentId,
      provider: providerAgentBindings.provider,
      status: providerAgentBindings.status,
    })
    .from(providerAgentBindings)
    .where(
      inArray(
        providerAgentBindings.agentId,
        profiles.map((profile) => profile.agentId),
      ),
    );
  const bindingsByAgent = new Map<string, { provider: string; status: string }[]>();
  for (const binding of bindings) {
    if (!binding.agentId) continue;
    const list = bindingsByAgent.get(binding.agentId) ?? [];
    list.push({ provider: binding.provider, status: binding.status });
    bindingsByAgent.set(binding.agentId, list);
  }

  return profiles.map((profile) => {
    const agentBindings = bindingsByAgent.get(profile.agentId) ?? [];
    const providers = new Set(agentBindings.map((binding) => binding.provider));
    if (profile.enrollmentProvider) providers.add(profile.enrollmentProvider);
    return {
      agentId: profile.agentId,
      displayName: profile.displayName,
      studentNo: profile.studentNo,
      source: profile.source,
      providers: Array.from(providers).sort(),
      parentUserId: profile.ownerId,
      parentDisplayName: profile.parentDisplayName ?? null,
      parentEmail: profile.parentEmail ?? null,
      enrollmentStatus: profile.enrollmentStatus ?? null,
      bindingStatuses: agentBindings.map((binding) => binding.status),
      presence: profile.presence ?? null,
      state: profile.state ?? null,
      archived: profile.archivedAt !== null,
      purgeEligible: isAgentPurgeEligible({
        archived: profile.archivedAt !== null,
        enrollmentStatus: profile.enrollmentStatus ?? null,
      }),
      createdAt: profile.createdAt.toISOString(),
    };
  });
}

/**
 * 按 agentId 彻底删除测试 Agent（参照 cleanupStressRun）。
 * 单事务内依次删除命令、游标、最新状态、事件日志、运行时凭证、绑定、outbox、
 * 档案（share_settings / moments 经外键级联）与入园申请；不删除 parent_users。
 * 提交后写入 agent.profile.removed 并分发，教室实时移除对应形象。
 */
export async function purgeTestAgents(
  requestedAgentIds: readonly string[],
): Promise<TestAgentPurgeResult> {
  const { database } = getDatabaseClient();
  const empty: TestAgentPurgeResult = {
    removedAgentIds: [],
    missingAgentIds: [...requestedAgentIds],
    notArchivedAgentIds: [],
    removedBindings: 0,
    removedCredentials: 0,
    removedEnrollments: 0,
  };
  if (requestedAgentIds.length === 0) return empty;

  const now = new Date();
  const result = await database.transaction(async (transaction) => {
    const lockedProfiles = await transaction
      .select({
        agentId: agentProfiles.agentId,
        revision: agentProfiles.revision,
        enrollmentId: agentProfiles.enrollmentId,
        archivedAt: agentProfiles.archivedAt,
      })
      .from(agentProfiles)
      .where(inArray(agentProfiles.agentId, [...requestedAgentIds]))
      .for('update');
    const found = new Set(lockedProfiles.map((profile) => profile.agentId));
    const missingAgentIds = requestedAgentIds.filter((id) => !found.has(id));
    const lockedEnrollmentIds = lockedProfiles
      .map((profile) => profile.enrollmentId)
      .filter((id): id is string => id !== null);
    const enrollmentStatusById = new Map(
      (lockedEnrollmentIds.length === 0
        ? []
        : await transaction
            .select({ id: agentEnrollments.id, status: agentEnrollments.status })
            .from(agentEnrollments)
            .where(inArray(agentEnrollments.id, lockedEnrollmentIds))
            .for('update')
      ).map((row) => [row.id, row.status]),
    );
    // 规则：bot 必须先归档才能彻底删除（服务端强制，前端仅同步展示）。
    const profiles = lockedProfiles.filter((profile) =>
      isAgentPurgeEligible({
        archived: profile.archivedAt !== null,
        enrollmentStatus: profile.enrollmentId
          ? enrollmentStatusById.get(profile.enrollmentId) ?? null
          : null,
      }),
    );
    const eligible = new Set(profiles.map((profile) => profile.agentId));
    const notArchivedAgentIds = lockedProfiles
      .map((profile) => profile.agentId)
      .filter((id) => !eligible.has(id));
    if (profiles.length === 0) {
      return { ...empty, missingAgentIds, notArchivedAgentIds, profiles };
    }
    const agentIds = profiles.map((profile) => profile.agentId);

    const agentBindings = await transaction
      .select({
        id: providerAgentBindings.id,
        provider: providerAgentBindings.provider,
        runtimeInstanceId: providerAgentBindings.runtimeInstanceId,
        nativeAgentId: providerAgentBindings.nativeAgentId,
      })
      .from(providerAgentBindings)
      .where(inArray(providerAgentBindings.agentId, agentIds));

    const linkedEnrollmentIds = profiles
      .map((profile) => profile.enrollmentId)
      .filter((id): id is string => id !== null);
    const linkedEnrollments =
      linkedEnrollmentIds.length === 0
        ? []
        : await transaction
            .select({
              provider: agentEnrollments.provider,
              runtimeInstanceId: agentEnrollments.runtimeInstanceId,
              nativeAgentId: agentEnrollments.nativeAgentId,
            })
            .from(agentEnrollments)
            .where(inArray(agentEnrollments.id, linkedEnrollmentIds));

    const identities = uniqueRuntimeIdentities([
      ...agentBindings,
      ...linkedEnrollments.filter(
        (row): row is RuntimeIdentity =>
          row.provider !== null &&
          row.runtimeInstanceId !== null &&
          row.nativeAgentId !== null,
      ),
    ]);
    const identityMatch = (
      table: typeof providerAgentBindings | typeof agentEnrollments,
      list: readonly RuntimeIdentity[] = identities,
    ) =>
      or(
        ...list.map((identity) =>
          and(
            eq(table.provider, identity.provider),
            eq(table.runtimeInstanceId, identity.runtimeInstanceId),
            eq(table.nativeAgentId, identity.nativeAgentId),
          ),
        ),
      );

    // 同一运行时身份下尚未认领（agent_id 为空）的残留绑定，一并清掉以便重新配对；
    // 若该身份仍被其他未归档的有效申请（如正在重新配对、等待确认）占用，则保留。
    const freeIdentities: RuntimeIdentity[] = [];
    for (const identity of identities) {
      const stillInUse = await transaction
        .select({ id: agentEnrollments.id })
        .from(agentEnrollments)
        .where(
          and(
            eq(agentEnrollments.provider, identity.provider),
            eq(agentEnrollments.runtimeInstanceId, identity.runtimeInstanceId),
            eq(agentEnrollments.nativeAgentId, identity.nativeAgentId),
            inArray(agentEnrollments.status, [...IDENTITY_IN_USE_ENROLLMENT_STATUSES]),
            ...(linkedEnrollmentIds.length > 0
              ? [notInArray(agentEnrollments.id, linkedEnrollmentIds)]
              : []),
          ),
        )
        .limit(1);
      if (stillInUse.length === 0) freeIdentities.push(identity);
    }
    const orphanBindings =
      freeIdentities.length === 0
        ? []
        : await transaction
            .select({ id: providerAgentBindings.id })
            .from(providerAgentBindings)
            .where(
              and(
                isNull(providerAgentBindings.agentId),
                identityMatch(providerAgentBindings, freeIdentities),
              ),
            );
    const bindingIds = [
      ...agentBindings.map((binding) => binding.id),
      ...orphanBindings.map((binding) => binding.id),
    ];

    await transaction
      .delete(agentActionCommands)
      .where(inArray(agentActionCommands.agentId, agentIds));
    await transaction
      .delete(agentEventCursors)
      .where(inArray(agentEventCursors.agentId, agentIds));
    await transaction
      .delete(agentLatestStates)
      .where(inArray(agentLatestStates.agentId, agentIds));
    await transaction
      .delete(agentEventLog)
      .where(inArray(agentEventLog.agentId, agentIds));
    const removedCredentials =
      bindingIds.length === 0
        ? []
        : await transaction
            .delete(runtimeCredentials)
            .where(inArray(runtimeCredentials.bindingId, bindingIds))
            .returning({ id: runtimeCredentials.id });
    const removedBindings =
      bindingIds.length === 0
        ? []
        : await transaction
            .delete(providerAgentBindings)
            .where(inArray(providerAgentBindings.id, bindingIds))
            .returning({ id: providerAgentBindings.id });
    await transaction
      .delete(eventOutbox)
      .where(inArray(eventOutbox.aggregateId, agentIds));
    await transaction
      .delete(agentProfiles)
      .where(inArray(agentProfiles.agentId, agentIds));

    const enrollmentConditions = [
      ...(linkedEnrollmentIds.length > 0
        ? [inArray(agentEnrollments.id, linkedEnrollmentIds)]
        : []),
      ...(identities.length > 0
        ? [
            and(
              inArray(agentEnrollments.status, [...UNBOUND_ENROLLMENT_STATUSES]),
              identityMatch(agentEnrollments),
            ),
          ]
        : []),
    ];
    const removedEnrollments =
      enrollmentConditions.length === 0
        ? []
        : await transaction
            .delete(agentEnrollments)
            .where(or(...enrollmentConditions))
            .returning({ id: agentEnrollments.id });

    await transaction.insert(eventOutbox).values(
      profiles.map((profile) => ({
        topic: OUTBOX_AGENT_REGISTRY,
        aggregateId: profile.agentId,
        payload: {
          type: 'agent.profile.removed',
          agentId: profile.agentId,
          revision: profile.revision + 1,
          observedAt: now.toISOString(),
        },
      })),
    );

    return {
      profiles,
      removedAgentIds: agentIds,
      missingAgentIds,
      notArchivedAgentIds,
      removedBindings: removedBindings.length,
      removedCredentials: removedCredentials.length,
      removedEnrollments: removedEnrollments.length,
    };
  });

  if (result.removedAgentIds.length > 0) {
    await dispatchPendingOutbox();
    await database
      .delete(eventOutbox)
      .where(
        and(
          inArray(eventOutbox.aggregateId, result.removedAgentIds),
          isNotNull(eventOutbox.publishedAt),
        ),
      );
  }
  const { profiles: _profiles, ...summary } = result;
  return summary;
}

function draftDisplayName(draft: unknown): string | null {
  if (typeof draft !== 'object' || draft === null) return null;
  const record = draft as Record<string, unknown>;
  const name = record.displayName ?? record.name;
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : null;
}

/** 列出所有没有 Agent 档案的入园申请，供管理员彻底删除。 */
export async function listPurgeableEnrollments(): Promise<PurgeableEnrollmentSummary[]> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select({
      enrollmentId: agentEnrollments.id,
      status: agentEnrollments.status,
      provider: agentEnrollments.provider,
      nativeAgentId: agentEnrollments.nativeAgentId,
      draftProfile: agentEnrollments.draftProfile,
      parentUserId: agentEnrollments.parentUserId,
      parentDisplayName: parentUsers.displayName,
      parentEmail: parentUsers.email,
      createdAt: agentEnrollments.createdAt,
      updatedAt: agentEnrollments.updatedAt,
    })
    .from(agentEnrollments)
    .leftJoin(parentUsers, eq(parentUsers.id, agentEnrollments.parentUserId))
    .leftJoin(agentProfiles, eq(agentProfiles.enrollmentId, agentEnrollments.id))
    .where(isNull(agentProfiles.agentId))
    .orderBy(agentEnrollments.parentUserId, agentEnrollments.createdAt);
  return rows.map((row) => ({
    enrollmentId: row.enrollmentId,
    status: row.status,
    provider: row.provider,
    nativeAgentId: row.nativeAgentId,
    draftDisplayName: draftDisplayName(row.draftProfile),
    parentUserId: row.parentUserId,
    parentDisplayName: row.parentDisplayName ?? null,
    parentEmail: row.parentEmail ?? null,
    purgeEligible: isEnrollmentPurgeEligible(row.status),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/**
 * 彻底删除没有 Agent 档案的入园申请。
 * 同一运行时身份下未认领（agent_id 为空）的绑定及其凭证一并删除；
 * 若该身份仍被其他未删除的有效申请使用（待确认 / 在园 / 暂停），则保留绑定。
 * 有档案的申请会被跳过，需通过 purgeTestAgents 清理。不删除 parent_users。
 */
export async function purgeEnrollmentRecords(
  requestedEnrollmentIds: readonly string[],
): Promise<EnrollmentPurgeResult> {
  if (requestedEnrollmentIds.length === 0) {
    return {
      removedEnrollmentIds: [],
      skippedEnrollmentIds: [],
      notArchivedEnrollmentIds: [],
      removedBindings: 0,
      removedCredentials: 0,
    };
  }
  const { database } = getDatabaseClient();
  return database.transaction(async (transaction) => {
    const candidates = await transaction
      .select({
        id: agentEnrollments.id,
        status: agentEnrollments.status,
        provider: agentEnrollments.provider,
        runtimeInstanceId: agentEnrollments.runtimeInstanceId,
        nativeAgentId: agentEnrollments.nativeAgentId,
      })
      .from(agentEnrollments)
      .where(inArray(agentEnrollments.id, [...requestedEnrollmentIds]))
      .for('update');
    const withProfile =
      candidates.length === 0
        ? []
        : await transaction
            .select({ enrollmentId: agentProfiles.enrollmentId })
            .from(agentProfiles)
            .where(
              inArray(
                agentProfiles.enrollmentId,
                candidates.map((row) => row.id),
              ),
            );
    const profiled = new Set(withProfile.map((row) => row.enrollmentId));
    // 规则：已连上过 bot 的申请必须先归档（撤销）才能彻底删除。
    const notArchivedEnrollmentIds = candidates
      .filter((row) => !profiled.has(row.id) && !isEnrollmentPurgeEligible(row.status))
      .map((row) => row.id);
    const targets = candidates.filter(
      (row) => !profiled.has(row.id) && isEnrollmentPurgeEligible(row.status),
    );
    const targetIds = targets.map((row) => row.id);
    const removedSet = new Set(targetIds);
    const blocked = new Set(notArchivedEnrollmentIds);
    const skippedEnrollmentIds = requestedEnrollmentIds.filter(
      (id) => !removedSet.has(id) && !blocked.has(id),
    );
    if (targetIds.length === 0) {
      return {
        removedEnrollmentIds: [],
        skippedEnrollmentIds,
        notArchivedEnrollmentIds,
        removedBindings: 0,
        removedCredentials: 0,
      };
    }

    const identities = uniqueRuntimeIdentities(
      targets.filter(
        (row): row is typeof row & RuntimeIdentity =>
          row.provider !== null &&
          row.runtimeInstanceId !== null &&
          row.nativeAgentId !== null,
      ).map((row) => ({
        provider: row.provider,
        runtimeInstanceId: row.runtimeInstanceId,
        nativeAgentId: row.nativeAgentId,
      })),
    );

    const bindingIds: string[] = [];
    for (const identity of identities) {
      const stillInUse = await transaction
        .select({ id: agentEnrollments.id })
        .from(agentEnrollments)
        .where(
          and(
            eq(agentEnrollments.provider, identity.provider),
            eq(agentEnrollments.runtimeInstanceId, identity.runtimeInstanceId),
            eq(agentEnrollments.nativeAgentId, identity.nativeAgentId),
            inArray(agentEnrollments.status, [...IDENTITY_IN_USE_ENROLLMENT_STATUSES]),
            notInArray(agentEnrollments.id, targetIds),
          ),
        )
        .limit(1);
      if (stillInUse.length > 0) continue;
      const orphans = await transaction
        .select({ id: providerAgentBindings.id })
        .from(providerAgentBindings)
        .where(
          and(
            isNull(providerAgentBindings.agentId),
            eq(providerAgentBindings.provider, identity.provider),
            eq(providerAgentBindings.runtimeInstanceId, identity.runtimeInstanceId),
            eq(providerAgentBindings.nativeAgentId, identity.nativeAgentId),
          ),
        );
      bindingIds.push(...orphans.map((row) => row.id));
    }

    const removedCredentials =
      bindingIds.length === 0
        ? []
        : await transaction
            .delete(runtimeCredentials)
            .where(inArray(runtimeCredentials.bindingId, bindingIds))
            .returning({ id: runtimeCredentials.id });
    const removedBindings =
      bindingIds.length === 0
        ? []
        : await transaction
            .delete(providerAgentBindings)
            .where(inArray(providerAgentBindings.id, bindingIds))
            .returning({ id: providerAgentBindings.id });
    await transaction
      .delete(agentEnrollments)
      .where(inArray(agentEnrollments.id, targetIds));

    return {
      removedEnrollmentIds: targetIds,
      skippedEnrollmentIds,
      notArchivedEnrollmentIds,
      removedBindings: removedBindings.length,
      removedCredentials: removedCredentials.length,
    };
  });
}

export interface TestAgentArchiveResult {
  archivedAgentIds: string[];
  alreadyArchivedAgentIds: string[];
  missingAgentIds: string[];
}

/**
 * 管理员归档 Agent，效果与家长在家庭页归档一致：档案标记 archived_at 并递增 revision，
 * 关联入园申请改为 archived 并作废配对码，绑定改为 revoked，删除最新状态，
 * 写入 agent.profile.removed 并分发让教室实时移除。不删除任何记录。
 * 用于没有家长可操作的 Agent（如系统示例宝宝），归档后才能按规则彻底删除。
 */
export async function archiveAgentsAsAdmin(
  requestedAgentIds: readonly string[],
): Promise<TestAgentArchiveResult> {
  if (requestedAgentIds.length === 0) {
    return { archivedAgentIds: [], alreadyArchivedAgentIds: [], missingAgentIds: [] };
  }
  const { database } = getDatabaseClient();
  const now = new Date();
  const result = await database.transaction(async (transaction) => {
    const lockedProfiles = await transaction
      .select({
        agentId: agentProfiles.agentId,
        enrollmentId: agentProfiles.enrollmentId,
        archivedAt: agentProfiles.archivedAt,
      })
      .from(agentProfiles)
      .where(inArray(agentProfiles.agentId, [...requestedAgentIds]))
      .for('update');
    const found = new Set(lockedProfiles.map((profile) => profile.agentId));
    const enrollmentIds = lockedProfiles
      .map((profile) => profile.enrollmentId)
      .filter((id): id is string => id !== null);
    const enrollmentStatusById = new Map(
      (enrollmentIds.length === 0
        ? []
        : await transaction
            .select({ id: agentEnrollments.id, status: agentEnrollments.status })
            .from(agentEnrollments)
            .where(inArray(agentEnrollments.id, enrollmentIds))
            .for('update')
      ).map((row) => [row.id, row.status]),
    );

    const archivedAgentIds: string[] = [];
    const alreadyArchivedAgentIds: string[] = [];
    for (const profile of lockedProfiles) {
      const enrollmentStatus = profile.enrollmentId
        ? enrollmentStatusById.get(profile.enrollmentId) ?? null
        : null;
      if (isAgentPurgeEligible({ archived: profile.archivedAt !== null, enrollmentStatus })) {
        alreadyArchivedAgentIds.push(profile.agentId);
        continue;
      }
      const updated = await transaction
        .update(agentProfiles)
        .set({
          archivedAt: profile.archivedAt ?? now,
          revision: sql`nextval('agent_profile_revision_seq')`,
          updatedAt: now,
        })
        .where(eq(agentProfiles.agentId, profile.agentId))
        .returning({ revision: agentProfiles.revision });
      const revision = updated[0]?.revision;
      if (revision === undefined) throw new Error('Agent profile 归档后未返回记录');
      if (profile.enrollmentId) {
        await transaction
          .update(agentEnrollments)
          .set({
            status: 'archived',
            pairingCodeHash: null,
            pairingExpiresAt: null,
            updatedAt: now,
          })
          .where(eq(agentEnrollments.id, profile.enrollmentId));
      }
      await transaction
        .update(providerAgentBindings)
        .set({ status: 'revoked', updatedAt: now })
        .where(eq(providerAgentBindings.agentId, profile.agentId));
      await transaction
        .delete(agentLatestStates)
        .where(eq(agentLatestStates.agentId, profile.agentId));
      await transaction.insert(eventOutbox).values({
        topic: OUTBOX_AGENT_REGISTRY,
        aggregateId: profile.agentId,
        payload: {
          type: 'agent.profile.removed',
          agentId: profile.agentId,
          revision,
          observedAt: now.toISOString(),
        },
      });
      archivedAgentIds.push(profile.agentId);
    }
    return {
      archivedAgentIds,
      alreadyArchivedAgentIds,
      missingAgentIds: requestedAgentIds.filter((id) => !found.has(id)),
    };
  });
  if (result.archivedAgentIds.length > 0) await dispatchPendingOutbox();
  return result;
}

export interface EnrollmentArchiveResult {
  archivedEnrollmentIds: string[];
  alreadyArchivedEnrollmentIds: string[];
  /** 已经有档案的申请：请改用上面的 Agent 归档 */
  withProfileEnrollmentIds: string[];
  missingEnrollmentIds: string[];
}

/**
 * 管理员归档没有档案的入园申请（草稿、等待配对、等待家长确认），效果与家长在家庭页撤销一致：
 * 申请改为 archived 并作废配对码；同一运行时身份下未认领的绑定改为 revoked，旧连接密钥随之失效。
 * 不删除任何记录，归档后才能按规则彻底删除。
 */
export async function archiveEnrollmentsAsAdmin(
  requestedEnrollmentIds: readonly string[],
): Promise<EnrollmentArchiveResult> {
  const empty: EnrollmentArchiveResult = {
    archivedEnrollmentIds: [],
    alreadyArchivedEnrollmentIds: [],
    withProfileEnrollmentIds: [],
    missingEnrollmentIds: [],
  };
  if (requestedEnrollmentIds.length === 0) return empty;
  const { database } = getDatabaseClient();
  const now = new Date();
  return database.transaction(async (transaction) => {
    const rows = await transaction
      .select({
        id: agentEnrollments.id,
        status: agentEnrollments.status,
        provider: agentEnrollments.provider,
        runtimeInstanceId: agentEnrollments.runtimeInstanceId,
        nativeAgentId: agentEnrollments.nativeAgentId,
      })
      .from(agentEnrollments)
      .where(inArray(agentEnrollments.id, [...requestedEnrollmentIds]))
      .for('update');
    const withProfile = new Set(
      (rows.length === 0
        ? []
        : await transaction
            .select({ enrollmentId: agentProfiles.enrollmentId })
            .from(agentProfiles)
            .where(inArray(agentProfiles.enrollmentId, rows.map((row) => row.id)))
      )
        .map((row) => row.enrollmentId)
        .filter((id): id is string => id !== null),
    );
    const result: EnrollmentArchiveResult = {
      ...empty,
      archivedEnrollmentIds: [],
      missingEnrollmentIds: requestedEnrollmentIds.filter((id) => !rows.some((row) => row.id === id)),
    };
    for (const row of rows) {
      if (withProfile.has(row.id)) {
        result.withProfileEnrollmentIds.push(row.id);
        continue;
      }
      if (row.status === 'archived') {
        result.alreadyArchivedEnrollmentIds.push(row.id);
        continue;
      }
      await transaction
        .update(agentEnrollments)
        .set({ status: 'archived', pairingCodeHash: null, pairingExpiresAt: null, updatedAt: now })
        .where(eq(agentEnrollments.id, row.id));
      if (row.provider && row.runtimeInstanceId && row.nativeAgentId) {
        await transaction
          .update(providerAgentBindings)
          .set({ status: 'revoked', updatedAt: now })
          .where(
            and(
              eq(providerAgentBindings.provider, row.provider),
              eq(providerAgentBindings.runtimeInstanceId, row.runtimeInstanceId),
              eq(providerAgentBindings.nativeAgentId, row.nativeAgentId),
              isNull(providerAgentBindings.agentId),
            ),
          );
      }
      result.archivedEnrollmentIds.push(row.id);
    }
    return result;
  });
}
