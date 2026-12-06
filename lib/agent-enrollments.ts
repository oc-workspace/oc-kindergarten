import { and, count, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';

import type {
  AgentActivationInput,
  AgentEnrollmentLifecycleAction,
  AgentEnrollmentStatus,
  AgentEnrollmentView,
  RuntimeEnrollmentPairingInput,
} from './agent-enrollment-contract';
import {
  canParentArchiveEnrollment,
  canParentEditAgentProfile,
  computeEnrollmentReadiness,
  generatePairingCode,
  hasCustomizedMcpDraft,
  hashPairingCode,
  nextAgentEnrollmentStatus,
} from './agent-enrollment-contract';
import type { AgentProfile } from './agent-registry-contract';
import {
  AGENT_REGISTRY_SCHEMA_VERSION,
  DEFAULT_AGENT_APPEARANCE_PRESET,
} from './agent-registry-contract';
import { checkBabyName, ownerBabyNameKeys } from './baby-names';
import { getDatabaseClient } from './db/client';
import { durableLiveEvents, type EnrollmentUpdate } from './durable-live-events';
import {
  agentEnrollments,
  agentEventLog,
  agentLatestStates,
  agentProfiles,
  eventOutbox,
  providerAgentBindings,
  runtimeCredentials,
} from './db/schema';
import { parseProviderAgentDraft } from './provider-binding-contract';
import type {
  AgentProvider,
  ProviderAgentDraft,
} from './provider-binding-contract';
import { generateRuntimeCredential } from './runtime-credential-contract';

const OPEN_ENROLLMENT_STATUSES: AgentEnrollmentStatus[] = [
  'draft',
  'awaiting_pairing',
  'pending_parent_confirmation',
  'active',
  'suspended',
];
const CLAIMED_ENROLLMENT_STATUSES: AgentEnrollmentStatus[] = [
  'pending_parent_confirmation',
  'active',
  'suspended',
];
const MAX_OPEN_ENROLLMENTS_PER_PARENT = 20;
const PAIRING_CODE_LIFETIME_MS = 15 * 60 * 1000;
const OUTBOX_AGENT_REGISTRY = 'agent.registry';

export type AgentEnrollmentErrorCode =
  | 'not_found'
  | 'invalid_state'
  | 'pairing_code_invalid'
  | 'pairing_code_expired'
  | 'native_agent_claimed'
  | 'too_many_open_enrollments'
  | 'name_taken'
  | 'name_reserved';

export class AgentEnrollmentError extends Error {
  constructor(
    readonly code: AgentEnrollmentErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function agentEnrollmentErrorStatus(error: AgentEnrollmentError): number {
  if (error.code === 'not_found' || error.code === 'pairing_code_invalid') {
    return 404;
  }
  if (error.code === 'pairing_code_expired') return 410;
  if (error.code === 'name_reserved') return 400;
  return 409;
}

type EnrollmentViewRow = {
  id: string;
  status: string;
  draftProfile: unknown;
  provider: string | null;
  runtimeInstanceId: string | null;
  nativeAgentId: string | null;
  pairingExpiresAt: Date | null;
  pairedAt: Date | null;
  confirmedAt: Date | null;
  ownerVisible: boolean;
  clientApp: string | null;
  createdAt: Date;
  updatedAt: Date;
  profileAgentId: string | null;
  profileDisplayName: string | null;
  profileStudentNo: number | null;
  profileCharacterVariant: string | null;
  profileAppearancePreset: string | null;
  profileRole: string | null;
  profilePersonalitySummary: string | null;
  profileCapabilities: unknown;
  profileColor: string | null;
  profileRevision: number | null;
  profileUpdatedAt: Date | null;
  latestStateObservedAt: Date | null;
  latestPresenceObservedAt: Date | null;
};

type AgentProfileRow = typeof agentProfiles.$inferSelect;

const enrollmentViewSelection = {
  id: agentEnrollments.id,
  status: agentEnrollments.status,
  draftProfile: agentEnrollments.draftProfile,
  provider: agentEnrollments.provider,
  runtimeInstanceId: agentEnrollments.runtimeInstanceId,
  nativeAgentId: agentEnrollments.nativeAgentId,
  pairingExpiresAt: agentEnrollments.pairingExpiresAt,
  pairedAt: agentEnrollments.pairedAt,
  confirmedAt: agentEnrollments.confirmedAt,
  ownerVisible: agentEnrollments.ownerVisible,
  clientApp: agentEnrollments.clientApp,
  createdAt: agentEnrollments.createdAt,
  updatedAt: agentEnrollments.updatedAt,
  profileAgentId: agentProfiles.agentId,
  profileDisplayName: agentProfiles.displayName,
  profileStudentNo: agentProfiles.studentNo,
  profileCharacterVariant: agentProfiles.characterVariant,
  profileAppearancePreset: agentProfiles.appearancePreset,
  profileRole: agentProfiles.role,
  profilePersonalitySummary: agentProfiles.personalitySummary,
  profileCapabilities: agentProfiles.capabilities,
  profileColor: agentProfiles.color,
  profileRevision: agentProfiles.revision,
  profileUpdatedAt: agentProfiles.updatedAt,
  latestStateObservedAt: agentLatestStates.stateObservedAt,
  latestPresenceObservedAt: agentLatestStates.presenceObservedAt,
};

function normalizedDraft(value: unknown) {
  const parsed = parseProviderAgentDraft(value);
  return parsed.ok ? parsed.draft : undefined;
}

function profileRowToPublicProfile(row: AgentProfileRow): AgentProfile {
  return {
    schemaVersion: AGENT_REGISTRY_SCHEMA_VERSION,
    agentId: row.agentId,
    displayName: row.displayName,
    characterVariant: row.characterVariant as AgentProfile['characterVariant'],
    appearancePreset:
      row.appearancePreset as AgentProfile['appearancePreset'],
    registeredBy: row.registeredBy as AgentProfile['registeredBy'],
    ...(row.ownerId === null ? {} : { ownerId: row.ownerId }),
    ...(row.role === null ? {} : { role: row.role }),
    ...(row.color === null ? {} : { color: row.color }),
    revision: row.revision,
    updatedAt: row.updatedAt.toISOString(),
    studentNo: row.studentNo,
  };
}

async function appendRegistryUpsert(
  transaction: Parameters<
    Parameters<ReturnType<typeof getDatabaseClient>['database']['transaction']>[0]
  >[0],
  row: AgentProfileRow,
) {
  const profile = profileRowToPublicProfile(row);
  await transaction.insert(eventOutbox).values({
    topic: OUTBOX_AGENT_REGISTRY,
    aggregateId: profile.agentId,
    payload: {
      type: 'agent.profile.upserted',
      agentId: profile.agentId,
      profile,
      revision: profile.revision,
      observedAt: profile.updatedAt,
    },
  });
}

async function appendRegistryRemove(
  transaction: Parameters<
    Parameters<ReturnType<typeof getDatabaseClient>['database']['transaction']>[0]
  >[0],
  agentId: string,
  revision: number,
  observedAt: Date,
) {
  await transaction.insert(eventOutbox).values({
    topic: OUTBOX_AGENT_REGISTRY,
    aggregateId: agentId,
    payload: {
      type: 'agent.profile.removed',
      agentId,
      revision,
      observedAt: observedAt.toISOString(),
    },
  });
}

function rowToEnrollmentView(
  row: EnrollmentViewRow,
  now = new Date(),
  hasUsedCredential = false,
): AgentEnrollmentView {
  const draftProfile = normalizedDraft(row.draftProfile);
  const capabilities = Array.isArray(row.profileCapabilities)
    ? row.profileCapabilities.filter(
        (item): item is string => typeof item === 'string',
      )
    : undefined;
  const pairingExpired =
    row.status === 'awaiting_pairing' &&
    row.pairingExpiresAt !== null &&
    row.pairingExpiresAt.getTime() <= now.getTime();
  const hasAgent =
    row.profileAgentId !== null &&
    row.profileDisplayName !== null &&
    row.profileCharacterVariant !== null &&
    row.profileRevision !== null &&
    row.profileUpdatedAt !== null;
  const agent = hasAgent
    ? {
        agentId: row.profileAgentId!,
        displayName: row.profileDisplayName!,
        ...(row.profileStudentNo === null ? {} : { studentNo: row.profileStudentNo }),
        characterVariant:
          row.profileCharacterVariant as NonNullable<
            AgentEnrollmentView['agent']
          >['characterVariant'],
        appearancePreset:
          (row.profileAppearancePreset ??
            DEFAULT_AGENT_APPEARANCE_PRESET) as NonNullable<
            AgentEnrollmentView['agent']
          >['appearancePreset'],
        ...(row.profileRole === null ? {} : { role: row.profileRole }),
        ...(row.profilePersonalitySummary === null
          ? {}
          : { personalitySummary: row.profilePersonalitySummary }),
        ...(capabilities === undefined ? {} : { capabilities }),
        ...(row.profileColor === null ? {} : { color: row.profileColor }),
        revision: row.profileRevision!,
        updatedAt: row.profileUpdatedAt!.toISOString(),
      }
    : undefined;
  return {
    id: row.id,
    status: row.status as AgentEnrollmentStatus,
    ...(draftProfile === undefined ? {} : { draftProfile }),
    ...(row.provider === null
      ? {}
      : { provider: row.provider as AgentEnrollmentView['provider'] }),
    ...(row.runtimeInstanceId === null
      ? {}
      : { runtimeInstanceId: row.runtimeInstanceId }),
    ...(row.nativeAgentId === null
      ? {}
      : { nativeAgentId: row.nativeAgentId }),
    ...(row.pairingExpiresAt === null
      ? {}
      : { pairingExpiresAt: row.pairingExpiresAt.toISOString() }),
    ...(row.status === 'awaiting_pairing' ? { pairingExpired } : {}),
    ...(row.pairedAt === null ? {} : { pairedAt: row.pairedAt.toISOString() }),
    ...(row.confirmedAt === null
      ? {}
      : { confirmedAt: row.confirmedAt.toISOString() }),
    ownerVisible: row.ownerVisible,
    ...(row.clientApp === null ? {} : { clientApp: row.clientApp }),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(agent === undefined ? {} : { agent }),
    readiness: computeEnrollmentReadiness({
      provider:
        row.provider === null
          ? undefined
          : (row.provider as AgentEnrollmentView['provider']),
      status: row.status as AgentEnrollmentStatus,
      draftProfile,
      hasUsedCredential,
      hasLiveEvent:
        row.latestStateObservedAt !== null ||
        row.latestPresenceObservedAt !== null,
    }),
  };
}

async function loadUsedCredentialKeys(
  rows: readonly EnrollmentViewRow[],
): Promise<Set<string>> {
  const runtimeInstanceIds = Array.from(
    new Set(
      rows
        .map((row) => row.runtimeInstanceId)
        .filter((value): value is string => Boolean(value)),
    ),
  );
  if (runtimeInstanceIds.length === 0) return new Set();
  const { database } = getDatabaseClient();
  const credRows = await database
    .select({
      provider: providerAgentBindings.provider,
      runtimeInstanceId: providerAgentBindings.runtimeInstanceId,
      nativeAgentId: providerAgentBindings.nativeAgentId,
      lastUsedAt: runtimeCredentials.lastUsedAt,
    })
    .from(providerAgentBindings)
    .innerJoin(
      runtimeCredentials,
      eq(runtimeCredentials.bindingId, providerAgentBindings.id),
    )
    .where(inArray(providerAgentBindings.runtimeInstanceId, runtimeInstanceIds));
  const used = new Set<string>();
  for (const row of credRows) {
    if (row.lastUsedAt !== null) {
      used.add(
        JSON.stringify([
          row.provider,
          row.runtimeInstanceId,
          row.nativeAgentId,
        ]),
      );
    }
  }
  return used;
}

async function enrollmentViewById(
  parentUserId: string,
  enrollmentId: string,
): Promise<AgentEnrollmentView | null> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select(enrollmentViewSelection)
    .from(agentEnrollments)
    .leftJoin(
      agentProfiles,
      eq(agentProfiles.enrollmentId, agentEnrollments.id),
    )
    .leftJoin(
      agentLatestStates,
      eq(agentLatestStates.agentId, agentProfiles.agentId),
    )
    .where(
      and(
        eq(agentEnrollments.id, enrollmentId),
        eq(agentEnrollments.parentUserId, parentUserId),
      ),
    )
    .limit(1);
  const typedRows = rows as EnrollmentViewRow[];
  if (!typedRows[0]) return null;
  const usedKeys = await loadUsedCredentialKeys(typedRows);
  const row = typedRows[0];
  const key =
    row.provider && row.runtimeInstanceId && row.nativeAgentId
      ? JSON.stringify([row.provider, row.runtimeInstanceId, row.nativeAgentId])
      : '';
  return rowToEnrollmentView(row, new Date(), usedKeys.has(key));
}

export async function listAgentEnrollments(
  parentUserId: string,
): Promise<AgentEnrollmentView[]> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select(enrollmentViewSelection)
    .from(agentEnrollments)
    .leftJoin(
      agentProfiles,
      eq(agentProfiles.enrollmentId, agentEnrollments.id),
    )
    .leftJoin(
      agentLatestStates,
      eq(agentLatestStates.agentId, agentProfiles.agentId),
    )
    .where(eq(agentEnrollments.parentUserId, parentUserId))
    .orderBy(desc(agentEnrollments.createdAt));
  const typedRows = rows as EnrollmentViewRow[];
  const usedKeys = await loadUsedCredentialKeys(typedRows);
  const now = new Date();
  return typedRows.map((row) => {
    const key =
      row.provider && row.runtimeInstanceId && row.nativeAgentId
        ? JSON.stringify([row.provider, row.runtimeInstanceId, row.nativeAgentId])
        : '';
    return rowToEnrollmentView(row, now, usedKeys.has(key));
  });
}

/** 告诉这个主人开着的入园页：这条申请有变化，重拉一次（轮询性能优化方案第二步）。 */
export function notifyEnrollmentUpdated(
  parentUserId: string,
  enrollmentId: string,
  reason: EnrollmentUpdate['reason'],
): void {
  if (!parentUserId || !enrollmentId) return;
  durableLiveEvents.publishEnrollmentUpdate({ parentUserId, enrollmentId, reason });
}

export async function deleteAgentEnrollment(
  parentUserId: string,
  enrollmentId: string,
): Promise<void> {
  const { database } = getDatabaseClient();
  const rows = await database
    .delete(agentEnrollments)
    .where(
      and(
        eq(agentEnrollments.id, enrollmentId),
        eq(agentEnrollments.parentUserId, parentUserId),
        inArray(agentEnrollments.status, ['draft', 'awaiting_pairing']),
      ),
    )
    .returning({ id: agentEnrollments.id });
  if (rows[0]) {
    notifyEnrollmentUpdated(parentUserId, enrollmentId, 'deleted');
    return;
  }

  const existing = await enrollmentViewById(parentUserId, enrollmentId);
  throw new AgentEnrollmentError(
    existing ? 'invalid_state' : 'not_found',
    existing
      ? '已经完成配对的 Agent 不能从入园列表直接删除'
      : 'Agent 入园申请不存在',
  );
}

export async function createAgentEnrollment(
  parentUserId: string,
  provider: AgentProvider = 'openclaw',
): Promise<AgentEnrollmentView> {
  const { database } = getDatabaseClient();
  const countRows = await database
    .select({ value: count() })
    .from(agentEnrollments)
    .where(
      and(
        eq(agentEnrollments.parentUserId, parentUserId),
        inArray(agentEnrollments.status, OPEN_ENROLLMENT_STATUSES),
      ),
    );
  if ((countRows[0]?.value ?? 0) >= MAX_OPEN_ENROLLMENTS_PER_PARENT) {
    throw new AgentEnrollmentError(
      'too_many_open_enrollments',
      '当前未归档的 Agent 入园申请过多',
    );
  }
  const rows = await database
    .insert(agentEnrollments)
    .values({ parentUserId, status: 'draft', provider })
    .returning({ id: agentEnrollments.id });
  const id = rows[0]?.id;
  if (!id) throw new Error('Agent enrollment 写入后未返回记录');
  const view = await enrollmentViewById(parentUserId, id);
  if (!view) throw new Error('Agent enrollment 写入后无法读取');
  return view;
}

export async function issueAgentPairingCode(
  parentUserId: string,
  enrollmentId: string,
): Promise<{
  enrollment: AgentEnrollmentView;
  pairingCode: string;
  pairingExpiresAt: string;
}> {
  const { database } = getDatabaseClient();
  const pairingCode = generatePairingCode();
  const pairingCodeHash = hashPairingCode(pairingCode);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + PAIRING_CODE_LIFETIME_MS);
  const rows = await database
    .update(agentEnrollments)
    .set({
      status: 'awaiting_pairing',
      draftProfile: null,
      runtimeInstanceId: null,
      nativeAgentId: null,
      pairingCodeHash,
      pairingExpiresAt: expiresAt,
      pairedAt: null,
      confirmedAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(agentEnrollments.id, enrollmentId),
        eq(agentEnrollments.parentUserId, parentUserId),
        inArray(agentEnrollments.status, ['draft', 'awaiting_pairing']),
        ne(agentEnrollments.provider, 'mcp'),
      ),
    )
    .returning({ id: agentEnrollments.id });
  if (!rows[0]) {
    const existing = await enrollmentViewById(parentUserId, enrollmentId);
    throw new AgentEnrollmentError(
      existing ? 'invalid_state' : 'not_found',
      existing?.provider === 'mcp'
        ? '「其他 AI 应用」不需要入园消息，请直接点「准备连接信息」'
        : existing
          ? '当前入园申请不能生成新的配对码'
          : 'Agent 入园申请不存在',
    );
  }
  const enrollment = await enrollmentViewById(parentUserId, enrollmentId);
  if (!enrollment) throw new Error('配对码生成后无法读取 enrollment');
  return {
    enrollment,
    pairingCode,
    pairingExpiresAt: expiresAt.toISOString(),
  };
}

export async function pairRuntimeAgent(
  input: RuntimeEnrollmentPairingInput,
): Promise<{
  enrollmentId: string;
  status: 'pending_parent_confirmation';
  provider: string;
  runtimeInstanceId: string;
  nativeAgentId: string;
  credential: {
    token: string;
    tokenType: 'Bearer';
  };
}> {
  const { database } = getDatabaseClient();
  const pairingCodeHash = hashPairingCode(input.pairingCode);
  const issuedCredential = generateRuntimeCredential();
  const now = new Date();
  let pairedParentUserId = '';
  const paired = await database.transaction(async (transaction) => {
    const enrollmentRows = await transaction
      .select()
      .from(agentEnrollments)
      .where(eq(agentEnrollments.pairingCodeHash, pairingCodeHash))
      .limit(1)
      .for('update');
    const enrollment = enrollmentRows[0];
    if (!enrollment || enrollment.status !== 'awaiting_pairing') {
      throw new AgentEnrollmentError(
        'pairing_code_invalid',
        '配对码不存在或已经使用',
      );
    }
    if (
      !enrollment.pairingExpiresAt ||
      enrollment.pairingExpiresAt.getTime() <= now.getTime()
    ) {
      throw new AgentEnrollmentError('pairing_code_expired', '配对码已过期');
    }
    pairedParentUserId = enrollment.parentUserId;

    const discovery = input.discovery;
    if (enrollment.provider && enrollment.provider !== discovery.provider) {
      throw new AgentEnrollmentError(
        'invalid_state',
        '配对 runtime 与入园申请选择的 provider 不一致',
      );
    }
    const conflictingEnrollments = await transaction
      .select({ id: agentEnrollments.id })
      .from(agentEnrollments)
      .where(
        and(
          eq(agentEnrollments.provider, discovery.provider),
          eq(
            agentEnrollments.runtimeInstanceId,
            discovery.runtimeInstanceId,
          ),
          eq(agentEnrollments.nativeAgentId, discovery.nativeAgentId),
          ne(agentEnrollments.id, enrollment.id),
          inArray(agentEnrollments.status, CLAIMED_ENROLLMENT_STATUSES),
        ),
      )
      .limit(1);
    if (conflictingEnrollments[0]) {
      throw new AgentEnrollmentError(
        'native_agent_claimed',
        '这个 runtime Agent 已被其他入园申请认领',
      );
    }

    const bindingRows = await transaction
      .select()
      .from(providerAgentBindings)
      .where(
        and(
          eq(providerAgentBindings.provider, discovery.provider),
          eq(
            providerAgentBindings.runtimeInstanceId,
            discovery.runtimeInstanceId,
          ),
          eq(providerAgentBindings.nativeAgentId, discovery.nativeAgentId),
        ),
      )
      .limit(1)
      .for('update');
    const binding = bindingRows[0];
    let preserveTechnicalBinding = false;
    if (binding?.agentId) {
      const linkedProfiles = await transaction
        .select({
          ownerId: agentProfiles.ownerId,
          enrollmentId: agentProfiles.enrollmentId,
          registeredBy: agentProfiles.registeredBy,
        })
        .from(agentProfiles)
        .where(eq(agentProfiles.agentId, binding.agentId))
        .limit(1);
      const linkedProfile = linkedProfiles[0];
      preserveTechnicalBinding = Boolean(
        linkedProfile &&
          linkedProfile.ownerId === null &&
          linkedProfile.enrollmentId === null &&
          linkedProfile.registeredBy === 'system',
      );
      if (!preserveTechnicalBinding) {
        throw new AgentEnrollmentError(
          'native_agent_claimed',
          '这个 runtime Agent 已经绑定到正式家庭',
        );
      }
    }

    const storedBindingDraft = normalizedDraft(binding?.discoveryDraft);
    const draftProfile = discovery.profileDraft ??
      storedBindingDraft ?? { displayName: discovery.nativeAgentId };
    let bindingId: string;
    if (binding) {
      await transaction
        .update(providerAgentBindings)
        .set({
          adapterVersion: discovery.adapterVersion ?? binding.adapterVersion,
          discoveryDraft: draftProfile,
          status: preserveTechnicalBinding ? 'active' : 'pending_claim',
          agentId: preserveTechnicalBinding ? binding.agentId : null,
          lastSeenAt: now,
          updatedAt: now,
        })
        .where(eq(providerAgentBindings.id, binding.id));
      bindingId = binding.id;
    } else {
      const insertedBindings = await transaction
        .insert(providerAgentBindings)
        .values({
          provider: discovery.provider,
          nativeAgentId: discovery.nativeAgentId,
          runtimeInstanceId: discovery.runtimeInstanceId,
          adapterVersion: discovery.adapterVersion,
          discoveryDraft: draftProfile,
          status: 'pending_claim',
          lastSeenAt: now,
          updatedAt: now,
        })
        .returning({ id: providerAgentBindings.id });
      bindingId = insertedBindings[0]?.id ?? '';
      if (!bindingId) {
        throw new Error('runtime binding 写入后未返回记录');
      }
    }

    await transaction
      .update(runtimeCredentials)
      .set({
        status: 'revoked',
        revokedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(runtimeCredentials.bindingId, bindingId),
          eq(runtimeCredentials.status, 'active'),
        ),
      );
    await transaction.insert(runtimeCredentials).values({
      bindingId,
      tokenHash: issuedCredential.tokenHash,
      status: 'active',
      runtimeInstanceId: discovery.runtimeInstanceId,
      updatedAt: now,
    });

    await transaction
      .update(agentEnrollments)
      .set({
        status: 'pending_parent_confirmation',
        draftProfile,
        provider: discovery.provider,
        runtimeInstanceId: discovery.runtimeInstanceId,
        nativeAgentId: discovery.nativeAgentId,
        pairingCodeHash: null,
        pairingExpiresAt: null,
        pairedAt: now,
        updatedAt: now,
      })
      .where(eq(agentEnrollments.id, enrollment.id));

    return {
      enrollmentId: enrollment.id,
      status: 'pending_parent_confirmation' as const,
      provider: discovery.provider,
      runtimeInstanceId: discovery.runtimeInstanceId,
      nativeAgentId: discovery.nativeAgentId,
      credential: {
        token: issuedCredential.token,
        tokenType: 'Bearer' as const,
      },
    };
  });
  notifyEnrollmentUpdated(pairedParentUserId, paired.enrollmentId, 'paired');
  return paired;
}

export async function activateAgentEnrollment(
  parentUserId: string,
  enrollmentId: string,
  activationInput: AgentActivationInput,
): Promise<AgentEnrollmentView> {
  // ownerVisible 存在入园记录的独立字段里，不放进资料草稿
  const { ownerVisible = false, ...activation } = activationInput;
  const { database } = getDatabaseClient();
  await database.transaction(async (transaction) => {
    const enrollmentRows = await transaction
      .select()
      .from(agentEnrollments)
      .where(
        and(
          eq(agentEnrollments.id, enrollmentId),
          eq(agentEnrollments.parentUserId, parentUserId),
        ),
      )
      .limit(1)
      .for('update');
    const enrollment = enrollmentRows[0];
    if (!enrollment) {
      throw new AgentEnrollmentError('not_found', 'Agent 入园申请不存在');
    }
    if (enrollment.status === 'active') return;
    if (
      enrollment.status !== 'pending_parent_confirmation' ||
      !enrollment.provider ||
      !enrollment.runtimeInstanceId ||
      !enrollment.nativeAgentId
    ) {
      throw new AgentEnrollmentError(
        'invalid_state',
        'Agent 尚未完成 runtime 配对，不能确认入园',
      );
    }

    const bindingRows = await transaction
      .select()
      .from(providerAgentBindings)
      .where(
        and(
          eq(providerAgentBindings.provider, enrollment.provider),
          eq(
            providerAgentBindings.runtimeInstanceId,
            enrollment.runtimeInstanceId,
          ),
          eq(providerAgentBindings.nativeAgentId, enrollment.nativeAgentId),
        ),
      )
      .limit(1)
      .for('update');
    const binding = bindingRows[0];
    if (!binding) {
      throw new AgentEnrollmentError(
        'invalid_state',
        'runtime binding 不存在，请重新配对',
      );
    }

    let previousTechnicalAgentId: string | null = null;
    if (binding.agentId) {
      const linkedProfiles = await transaction
        .select({
          ownerId: agentProfiles.ownerId,
          enrollmentId: agentProfiles.enrollmentId,
          registeredBy: agentProfiles.registeredBy,
        })
        .from(agentProfiles)
        .where(eq(agentProfiles.agentId, binding.agentId))
        .limit(1);
      const linkedProfile = linkedProfiles[0];
      if (
        linkedProfile?.enrollmentId === enrollment.id &&
        linkedProfile.ownerId === parentUserId
      ) {
        return;
      }
      if (
        linkedProfile?.ownerId === null &&
        linkedProfile.enrollmentId === null &&
        linkedProfile.registeredBy === 'system'
      ) {
        previousTechnicalAgentId = binding.agentId;
      } else {
        throw new AgentEnrollmentError(
          'native_agent_claimed',
          '这个 runtime Agent 已经绑定到正式家庭',
        );
      }
    }

    const now = new Date();
    const agentId = `agent-${enrollment.id}`;
    // 同一个家长名下没归档的宝宝不能重名；默认名「MCP 宝宝」撞了自动编号；保留词不能用
    const nameCheck = checkBabyName(
      activation.displayName,
      await ownerBabyNameKeys(transaction, parentUserId, agentId),
    );
    if (!nameCheck.ok) {
      throw new AgentEnrollmentError(nameCheck.code === 'reserved' ? 'name_reserved' : 'name_taken', nameCheck.error);
    }
    const profileRows = await transaction
      .insert(agentProfiles)
      .values({
        agentId,
        schemaVersion: AGENT_REGISTRY_SCHEMA_VERSION,
        enrollmentId: enrollment.id,
        ownerId: parentUserId,
        displayName: nameCheck.name,
        characterVariant: activation.characterVariant,
        appearancePreset:
          activation.appearancePreset ?? DEFAULT_AGENT_APPEARANCE_PRESET,
        registeredBy: 'owner',
        role: activation.role,
        personalitySummary: activation.personalitySummary,
        capabilities: activation.capabilities,
        color: activation.color,
        updatedAt: now,
        archivedAt: null,
      })
      .onConflictDoNothing()
      .returning();
    const profile = profileRows[0];
    if (!profile) {
      throw new AgentEnrollmentError(
        'invalid_state',
        'Agent profile 已存在但不属于当前入园申请',
      );
    }

    await transaction
      .update(providerAgentBindings)
      .set({
        agentId,
        status: 'active',
        discoveryDraft: activation,
        updatedAt: now,
      })
      .where(eq(providerAgentBindings.id, binding.id));

    if (previousTechnicalAgentId && previousTechnicalAgentId !== agentId) {
      await transaction
        .delete(agentLatestStates)
        .where(eq(agentLatestStates.agentId, previousTechnicalAgentId));
    }

    await transaction
      .update(agentEnrollments)
      .set({
        status: 'active',
        draftProfile: activation,
        ownerVisible,
        pairingCodeHash: null,
        pairingExpiresAt: null,
        confirmedAt: now,
        updatedAt: now,
      })
      .where(eq(agentEnrollments.id, enrollment.id));

    await appendRegistryUpsert(transaction, profile);
  });

  notifyEnrollmentUpdated(parentUserId, enrollmentId, 'confirmed');
  const view = await enrollmentViewById(parentUserId, enrollmentId);
  if (!view) throw new Error('Agent 激活后无法读取 enrollment');
  return view;
}

export async function updateAgentEnrollmentProfile(
  parentUserId: string,
  enrollmentId: string,
  profileWithVisibility: AgentActivationInput,
): Promise<AgentEnrollmentView> {
  // ownerVisible 不传就保持原样
  const { ownerVisible, ...profileInput } = profileWithVisibility;
  const { database } = getDatabaseClient();
  await database.transaction(async (transaction) => {
    const enrollmentRows = await transaction
      .select()
      .from(agentEnrollments)
      .where(
        and(
          eq(agentEnrollments.id, enrollmentId),
          eq(agentEnrollments.parentUserId, parentUserId),
        ),
      )
      .limit(1)
      .for('update');
    const enrollment = enrollmentRows[0];
    if (!enrollment) {
      throw new AgentEnrollmentError('not_found', 'Agent 入园记录不存在');
    }
    if (
      !canParentEditAgentProfile(
        enrollment.status as AgentEnrollmentStatus,
      )
    ) {
      throw new AgentEnrollmentError(
        'invalid_state',
        '当前入园状态不能修改 Agent 资料',
      );
    }

    const now = new Date();
    const currentProfile = (
      await transaction
        .select({ agentId: agentProfiles.agentId })
        .from(agentProfiles)
        .where(and(eq(agentProfiles.enrollmentId, enrollmentId), eq(agentProfiles.ownerId, parentUserId)))
        .limit(1)
    )[0];
    const nameCheck = checkBabyName(
      profileInput.displayName,
      await ownerBabyNameKeys(transaction, parentUserId, currentProfile?.agentId),
    );
    if (!nameCheck.ok) {
      throw new AgentEnrollmentError(nameCheck.code === 'reserved' ? 'name_reserved' : 'name_taken', nameCheck.error);
    }
    const profileRows = await transaction
      .update(agentProfiles)
      .set({
        displayName: nameCheck.name,
        characterVariant: profileInput.characterVariant,
        appearancePreset:
          profileInput.appearancePreset ?? DEFAULT_AGENT_APPEARANCE_PRESET,
        role: profileInput.role ?? null,
        personalitySummary: profileInput.personalitySummary ?? null,
        capabilities: profileInput.capabilities ?? null,
        color: profileInput.color ?? null,
        revision: sql`nextval('agent_profile_revision_seq')`,
        updatedAt: now,
      })
      .where(
        and(
          eq(agentProfiles.enrollmentId, enrollmentId),
          eq(agentProfiles.ownerId, parentUserId),
          isNull(agentProfiles.archivedAt),
        ),
      )
      .returning();
    const profile = profileRows[0];
    if (!profile) {
      throw new AgentEnrollmentError(
        'invalid_state',
        'Agent profile 不存在或不属于当前家庭',
      );
    }

    await transaction
      .update(agentEnrollments)
      .set({
        draftProfile: profileInput,
        ...(ownerVisible === undefined ? {} : { ownerVisible }),
        updatedAt: now,
      })
      .where(eq(agentEnrollments.id, enrollmentId));
    const bindingRows = await transaction
      .update(providerAgentBindings)
      .set({ discoveryDraft: profileInput, updatedAt: now })
      .where(
        and(
          eq(providerAgentBindings.agentId, profile.agentId),
          eq(providerAgentBindings.status, 'active'),
        ),
      )
      .returning({ id: providerAgentBindings.id });
    if (!bindingRows[0]) {
      throw new AgentEnrollmentError(
        'invalid_state',
        'Agent runtime binding 已失效，不能修改资料',
      );
    }
    if (enrollment.status === 'active') {
      await appendRegistryUpsert(transaction, profile);
    }
  });

  const view = await enrollmentViewById(parentUserId, enrollmentId);
  if (!view) throw new Error('Agent 资料更新后无法读取 enrollment');
  return view;
}

export async function changeAgentEnrollmentLifecycle(
  parentUserId: string,
  enrollmentId: string,
  action: AgentEnrollmentLifecycleAction,
): Promise<AgentEnrollmentView> {
  const { database } = getDatabaseClient();
  await database.transaction(async (transaction) => {
    const enrollmentRows = await transaction
      .select()
      .from(agentEnrollments)
      .where(
        and(
          eq(agentEnrollments.id, enrollmentId),
          eq(agentEnrollments.parentUserId, parentUserId),
        ),
      )
      .limit(1)
      .for('update');
    const enrollment = enrollmentRows[0];
    if (!enrollment) {
      throw new AgentEnrollmentError('not_found', 'Agent 入园申请不存在');
    }

    const profileRows = await transaction
      .select()
      .from(agentProfiles)
      .where(
        and(
          eq(agentProfiles.enrollmentId, enrollmentId),
          eq(agentProfiles.ownerId, parentUserId),
        ),
      )
      .limit(1)
      .for('update');
    const profile = profileRows[0];
    const currentStatus = enrollment.status as AgentEnrollmentStatus;
    const idempotentArchive =
      action === 'archive' && currentStatus === 'archived';
    const idempotentRestore =
      action === 'restore' &&
      currentStatus === 'suspended' &&
      profile?.archivedAt === null;

    const nextStatus = idempotentArchive || idempotentRestore
      ? currentStatus
      : nextAgentEnrollmentStatus(currentStatus, action);
    if (!nextStatus) {
      throw new AgentEnrollmentError(
        'invalid_state',
        `当前入园状态不能执行 ${action}`,
      );
    }
    if (
      action === 'archive' &&
      !idempotentArchive &&
      !canParentArchiveEnrollment(currentStatus)
    ) {
      throw new AgentEnrollmentError('invalid_state', '当前入园状态不能归档');
    }
    if (action !== 'archive' && !profile) {
      throw new AgentEnrollmentError(
        'invalid_state',
        'Agent 尚未完成入园，不能更改运行状态',
      );
    }
    if (
      action === 'archive' &&
      !profile &&
      (currentStatus === 'active' || currentStatus === 'suspended')
    ) {
      throw new AgentEnrollmentError(
        'invalid_state',
        'Agent 状态刚刚发生变化，请重试归档',
      );
    }
    if (idempotentArchive && profile?.archivedAt === null) {
      throw new AgentEnrollmentError(
        'invalid_state',
        'Agent 归档数据不完整，请联系管理员',
      );
    }

    let binding: typeof providerAgentBindings.$inferSelect | undefined;
    if (profile) {
      const bindingRows = await transaction
        .select()
        .from(providerAgentBindings)
        .where(eq(providerAgentBindings.agentId, profile.agentId))
        .limit(1)
        .for('update');
      binding = bindingRows[0];
      const expectedBindingStatus =
        (action === 'restore' && !idempotentRestore) || idempotentArchive
          ? 'revoked'
          : 'active';
      if (
        !binding ||
        binding.status !== expectedBindingStatus ||
        binding.provider !== enrollment.provider ||
        binding.runtimeInstanceId !== enrollment.runtimeInstanceId ||
        binding.nativeAgentId !== enrollment.nativeAgentId
      ) {
        throw new AgentEnrollmentError(
          'invalid_state',
          action === 'restore'
            ? '原 runtime identity 已变化，必须重新配对'
            : 'Agent runtime binding 已失效，不能更改运行状态',
        );
      }
    }

    if (idempotentArchive || idempotentRestore) return;

    const now = new Date();
    await transaction
      .update(agentEnrollments)
      .set({
        status: nextStatus,
        ...(action === 'archive'
          ? { pairingCodeHash: null, pairingExpiresAt: null }
          : {}),
        updatedAt: now,
      })
      .where(eq(agentEnrollments.id, enrollment.id));

    if (!profile) {
      if (
        action === 'archive' &&
        enrollment.provider &&
        enrollment.runtimeInstanceId &&
        enrollment.nativeAgentId
      ) {
        await transaction
          .update(providerAgentBindings)
          .set({ status: 'revoked', updatedAt: now })
          .where(
            and(
              eq(providerAgentBindings.provider, enrollment.provider),
              eq(
                providerAgentBindings.runtimeInstanceId,
                enrollment.runtimeInstanceId,
              ),
              eq(
                providerAgentBindings.nativeAgentId,
                enrollment.nativeAgentId,
              ),
              isNull(providerAgentBindings.agentId),
            ),
          );
      }
      return;
    }

    // 恢复归档的宝宝时，如果这期间又有了同名的宝宝：自动编号（归档的宝宝不能改资料，没法让主人先改名）
    let restoredName: string | null = null;
    if (action === 'restore' && profile.archivedAt !== null) {
      const check = checkBabyName(
        profile.displayName,
        await ownerBabyNameKeys(transaction, parentUserId, profile.agentId),
        true,
      );
      if (check.ok && check.renumbered) restoredName = check.name;
    }
    const updatedProfileRows = await transaction
      .update(agentProfiles)
      .set({
        revision: sql`nextval('agent_profile_revision_seq')`,
        updatedAt: now,
        ...(action === 'archive'
          ? { archivedAt: now }
          : action === 'restore'
            ? { archivedAt: null, ...(restoredName ? { displayName: restoredName } : {}) }
            : {}),
      })
      .where(eq(agentProfiles.agentId, profile.agentId))
      .returning();
    const updatedProfile = updatedProfileRows[0];
    if (!updatedProfile) throw new Error('Agent profile 状态更新后未返回记录');

    if (action === 'archive') {
      await transaction
        .update(providerAgentBindings)
        .set({ status: 'revoked', updatedAt: now })
        .where(eq(providerAgentBindings.agentId, profile.agentId));
    } else if (action === 'restore' && binding) {
      await transaction
        .update(providerAgentBindings)
        .set({ status: 'active', updatedAt: now })
        .where(eq(providerAgentBindings.id, binding.id));
    }
    if (action === 'suspend' || action === 'archive') {
      await transaction
        .delete(agentLatestStates)
        .where(eq(agentLatestStates.agentId, profile.agentId));
      await appendRegistryRemove(
        transaction,
        profile.agentId,
        updatedProfile.revision,
        now,
      );
    } else if (action === 'restore') {
      await transaction
        .delete(agentLatestStates)
        .where(eq(agentLatestStates.agentId, profile.agentId));
    } else {
      await appendRegistryUpsert(transaction, updatedProfile);
    }
  });

  notifyEnrollmentUpdated(parentUserId, enrollmentId, 'lifecycle');
  const view = await enrollmentViewById(parentUserId, enrollmentId);
  if (!view) throw new Error('Agent 生命周期更新后无法读取 enrollment');
  return view;
}

export async function issueMcpConnection(
  parentUserId: string,
  enrollmentId: string,
): Promise<{
  enrollment: AgentEnrollmentView;
  connection: {
    token: string;
    tokenType: 'Bearer';
    endpointPath: '/api/mcp';
    runtimeInstanceId: string;
    nativeAgentId: string;
  };
}> {
  const { database } = getDatabaseClient();
  const issuedCredential = generateRuntimeCredential();
  const now = new Date();

  const identity = await database.transaction(async (transaction) => {
    const enrollmentRows = await transaction
      .select()
      .from(agentEnrollments)
      .where(
        and(
          eq(agentEnrollments.id, enrollmentId),
          eq(agentEnrollments.parentUserId, parentUserId),
        ),
      )
      .limit(1)
      .for('update');
    const enrollment = enrollmentRows[0];
    if (!enrollment) {
      throw new AgentEnrollmentError('not_found', 'Agent 入园申请不存在');
    }
    if (enrollment.provider !== 'mcp') {
      throw new AgentEnrollmentError(
        'invalid_state',
        '只有「其他 AI 应用」的入园申请才能生成连接密钥',
      );
    }
    if (enrollment.status === 'archived') {
      throw new AgentEnrollmentError(
        'invalid_state',
        '已归档的 Agent 不能签发新的 MCP 连接凭证',
      );
    }

    const runtimeInstanceId =
      enrollment.runtimeInstanceId ?? `mcp-${enrollment.id}`;
    const nativeAgentId =
      enrollment.nativeAgentId ?? `mcp-${enrollment.id.slice(0, 8)}`;

    const bindingRows = await transaction
      .select()
      .from(providerAgentBindings)
      .where(
        and(
          eq(providerAgentBindings.provider, 'mcp'),
          eq(providerAgentBindings.runtimeInstanceId, runtimeInstanceId),
          eq(providerAgentBindings.nativeAgentId, nativeAgentId),
        ),
      )
      .limit(1)
      .for('update');
    const existingBinding = bindingRows[0];
    const existingDraft =
      normalizedDraft(enrollment.draftProfile) ??
      normalizedDraft(existingBinding?.discoveryDraft) ?? {
        displayName: 'MCP 宝宝',
      };

    let bindingId: string;
    if (existingBinding) {
      if (existingBinding.status === 'revoked') {
        throw new AgentEnrollmentError(
          'invalid_state',
          '该 MCP runtime binding 已被吊销，请先恢复或重新申请入园',
        );
      }
      await transaction
        .update(providerAgentBindings)
        .set({
          adapterVersion: 'mcp-bridge-v1',
          lastSeenAt: now,
          updatedAt: now,
        })
        .where(eq(providerAgentBindings.id, existingBinding.id));
      bindingId = existingBinding.id;
    } else {
      const inserted = await transaction
        .insert(providerAgentBindings)
        .values({
          provider: 'mcp',
          runtimeInstanceId,
          nativeAgentId,
          adapterVersion: 'mcp-bridge-v1',
          discoveryDraft: existingDraft,
          status: 'pending_claim',
          lastSeenAt: now,
          updatedAt: now,
        })
        .returning({ id: providerAgentBindings.id });
      bindingId = inserted[0]?.id ?? '';
      if (!bindingId) {
        throw new Error('MCP runtime binding 写入后未返回记录');
      }
    }

    await transaction
      .update(runtimeCredentials)
      .set({
        status: 'revoked',
        revokedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(runtimeCredentials.bindingId, bindingId),
          eq(runtimeCredentials.status, 'active'),
        ),
      );
    await transaction.insert(runtimeCredentials).values({
      bindingId,
      tokenHash: issuedCredential.tokenHash,
      status: 'active',
      runtimeInstanceId,
      updatedAt: now,
    });

    if (
      enrollment.status === 'draft' ||
      enrollment.status === 'awaiting_pairing'
    ) {
      await transaction
        .update(agentEnrollments)
        .set({
          status: 'pending_parent_confirmation',
          draftProfile: existingDraft,
          runtimeInstanceId,
          nativeAgentId,
          pairingCodeHash: null,
          pairingExpiresAt: null,
          pairedAt: now,
          updatedAt: now,
        })
        .where(eq(agentEnrollments.id, enrollment.id));
    }

    return { runtimeInstanceId, nativeAgentId };
  });

  const view = await enrollmentViewById(parentUserId, enrollmentId);
  if (!view) throw new Error('MCP 连接凭证签发后无法读取 enrollment');
  return {
    enrollment: view,
    connection: {
      token: issuedCredential.token,
      tokenType: 'Bearer',
      endpointPath: '/api/mcp',
      runtimeInstanceId: identity.runtimeInstanceId,
      nativeAgentId: identity.nativeAgentId,
    },
  };
}

export async function updateMcpEnrollmentDraft(
  enrollmentId: string,
  draftPatch: Pick<
    ProviderAgentDraft,
    'displayName' | 'role' | 'personalitySummary' | 'capabilities'
  >,
): Promise<boolean> {
  const { database } = getDatabaseClient();
  const now = new Date();
  let draftOwnerId = '';
  const updated = await database.transaction(async (transaction) => {
    const rows = await transaction
      .select()
      .from(agentEnrollments)
      .where(
        and(
          eq(agentEnrollments.id, enrollmentId),
          eq(agentEnrollments.provider, 'mcp'),
          eq(agentEnrollments.status, 'pending_parent_confirmation'),
        ),
      )
      .limit(1)
      .for('update');
    const enrollment = rows[0];
    if (!enrollment) return false;
    draftOwnerId = enrollment.parentUserId;
    const currentDraft = normalizedDraft(enrollment.draftProfile) ?? {};
    const mergedDraft: ProviderAgentDraft = {
      ...currentDraft,
      ...draftPatch,
    };
    await transaction
      .update(agentEnrollments)
      .set({
        draftProfile: mergedDraft,
        updatedAt: now,
      })
      .where(eq(agentEnrollments.id, enrollment.id));

    if (enrollment.runtimeInstanceId && enrollment.nativeAgentId) {
      await transaction
        .update(providerAgentBindings)
        .set({
          discoveryDraft: mergedDraft,
          lastSeenAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(providerAgentBindings.provider, 'mcp'),
            eq(
              providerAgentBindings.runtimeInstanceId,
              enrollment.runtimeInstanceId,
            ),
            eq(providerAgentBindings.nativeAgentId, enrollment.nativeAgentId),
          ),
        );
    }
    return true;
  });
  if (updated) notifyEnrollmentUpdated(draftOwnerId, enrollmentId, 'draft_updated');
  return updated;
}

export async function getMcpEnrollmentReadinessSnapshot(
  enrollmentId: string,
  agentId?: string,
): Promise<{
  draftSubmitted: boolean;
  liveStateVerified: boolean;
}> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select({
      draftProfile: agentEnrollments.draftProfile,
      status: agentEnrollments.status,
    })
    .from(agentEnrollments)
    .where(eq(agentEnrollments.id, enrollmentId))
    .limit(1);
  const enrollment = rows[0];
  const draft = normalizedDraft(enrollment?.draftProfile);
  const draftSubmitted =
    enrollment?.status === 'active' ||
    enrollment?.status === 'suspended' ||
    hasCustomizedMcpDraft(draft);
  if (!agentId) {
    return { draftSubmitted, liveStateVerified: false };
  }
  const eventRows = await database
    .select({ id: agentEventLog.id })
    .from(agentEventLog)
    .where(
      and(
        eq(agentEventLog.agentId, agentId),
        eq(agentEventLog.source, 'mcp'),
        eq(agentEventLog.eventType, 'agent.state'),
      ),
    )
    .limit(1);
  return {
    draftSubmitted,
    liveStateVerified: eventRows.length > 0,
  };
}
