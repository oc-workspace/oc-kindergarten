export const TEST_AGENT_PURGE_CONFIRMATION = '确认删除';
export const TEST_AGENT_PURGE_MAX_BATCH = 100;
export const TEST_AGENT_PURGE_ENV = 'OC_KINDERGARTEN_ENABLE_TEST_AGENT_PURGE';

export interface TestAgentPurgeInput {
  agentIds: string[];
  enrollmentIds: string[];
}

/** 仍在使用运行时身份的申请状态：清理孤儿绑定前需确认没有其他这些状态的申请。 */
export const IDENTITY_IN_USE_ENROLLMENT_STATUSES = [
  'pending_parent_confirmation',
  'active',
  'suspended',
] as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RuntimeIdentity {
  provider: string;
  runtimeInstanceId: string;
  nativeAgentId: string;
}

type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isTestAgentPurgeEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env[TEST_AGENT_PURGE_ENV] === '1';
}

export function parseTestAgentPurge(
  input: unknown,
): ParseResult<TestAgentPurgeInput> {
  if (!isRecord(input)) return { ok: false, error: '请求体必须是对象' };
  if (input.confirm !== TEST_AGENT_PURGE_CONFIRMATION) {
    return {
      ok: false,
      error: `需要输入「${TEST_AGENT_PURGE_CONFIRMATION}」进行二次确认`,
    };
  }
  const rawAgentIds = input.agentIds ?? [];
  const rawEnrollmentIds = input.enrollmentIds ?? [];
  if (!Array.isArray(rawAgentIds) || !Array.isArray(rawEnrollmentIds)) {
    return { ok: false, error: 'agentIds 与 enrollmentIds 必须是数组' };
  }
  if (rawAgentIds.length === 0 && rawEnrollmentIds.length === 0) {
    return { ok: false, error: '请至少选择一个 Agent 或入园申请' };
  }
  const agentIds: string[] = [];
  const seen = new Set<string>();
  for (const value of rawAgentIds) {
    if (
      typeof value !== 'string' ||
      value.trim() !== value ||
      value.length === 0 ||
      value.length > 128
    ) {
      return { ok: false, error: 'agentIds 只能包含 1-128 位的 agentId 字符串' };
    }
    if (seen.has(value)) continue;
    seen.add(value);
    agentIds.push(value);
  }
  const enrollmentIds: string[] = [];
  const seenEnrollments = new Set<string>();
  for (const value of rawEnrollmentIds) {
    if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
      return { ok: false, error: 'enrollmentIds 只能包含 UUID 字符串' };
    }
    const normalized = value.toLowerCase();
    if (seenEnrollments.has(normalized)) continue;
    seenEnrollments.add(normalized);
    enrollmentIds.push(normalized);
  }
  if (agentIds.length + enrollmentIds.length > TEST_AGENT_PURGE_MAX_BATCH) {
    return {
      ok: false,
      error: `单次最多删除 ${TEST_AGENT_PURGE_MAX_BATCH} 条记录`,
    };
  }
  return { ok: true, value: { agentIds, enrollmentIds } };
}

export function runtimeIdentityKey(identity: RuntimeIdentity): string {
  return JSON.stringify([
    identity.provider,
    identity.runtimeInstanceId,
    identity.nativeAgentId,
  ]);
}

/** 去重运行时身份，用于定位同一 provider+runtimeInstanceId+nativeAgentId 的未完成申请。 */
export function uniqueRuntimeIdentities(
  identities: readonly RuntimeIdentity[],
): RuntimeIdentity[] {
  const byKey = new Map<string, RuntimeIdentity>();
  for (const identity of identities) {
    byKey.set(runtimeIdentityKey(identity), identity);
  }
  return Array.from(byKey.values());
}

/** 尚未绑定任何 bot 的申请状态：没有 bot 可归档，允许直接彻底删除。 */
export const UNBOUND_ENROLLMENT_STATUSES = ['draft', 'awaiting_pairing'] as const;

export const PURGE_REQUIRES_ARCHIVE_MESSAGE =
  '必须先归档才能彻底删除：请家长在家庭页归档该 Agent（或撤销申请）后再清理';

/**
 * 有档案的 Agent 是否允许彻底删除：档案必须已归档；
 * 若关联入园申请，申请也必须处于 archived。
 */
export function isAgentPurgeEligible(input: {
  archived: boolean;
  enrollmentStatus: string | null;
}): boolean {
  if (!input.archived) return false;
  return input.enrollmentStatus === null || input.enrollmentStatus === 'archived';
}

/** 无档案的入园申请是否允许彻底删除：已归档，或尚未绑定任何 bot。 */
export function isEnrollmentPurgeEligible(status: string): boolean {
  return (
    status === 'archived' ||
    (UNBOUND_ENROLLMENT_STATUSES as readonly string[]).includes(status)
  );
}

export interface TestAgentArchiveInput {
  agentIds: string[];
  /** 没有档案的入园申请（例如「等待确认」），管理员归档后可以彻底删除 */
  enrollmentIds: string[];
}

/**
 * 管理员归档请求：{ action: 'archive', agentIds?: [...], enrollmentIds?: [...] }。
 * 两者合计 1–100 个，去重；enrollmentIds 必须是 UUID。
 */
export function parseTestAgentArchive(
  input: unknown,
): ParseResult<TestAgentArchiveInput> {
  if (!isRecord(input)) return { ok: false, error: '请求体必须是对象' };
  if (input.action !== 'archive') {
    return { ok: false, error: 'action 必须是 archive' };
  }
  const rawAgentIds = input.agentIds ?? [];
  const rawEnrollmentIds = input.enrollmentIds ?? [];
  if (!Array.isArray(rawAgentIds) || !Array.isArray(rawEnrollmentIds)) {
    return { ok: false, error: 'agentIds 与 enrollmentIds 必须是数组' };
  }
  const agentIds: string[] = [];
  const seen = new Set<string>();
  for (const value of rawAgentIds) {
    if (
      typeof value !== 'string' ||
      value.trim() !== value ||
      value.length === 0 ||
      value.length > 128
    ) {
      return { ok: false, error: 'agentIds 只能包含 1-128 位的 agentId 字符串' };
    }
    if (seen.has(value)) continue;
    seen.add(value);
    agentIds.push(value);
  }
  const enrollmentIds: string[] = [];
  const seenEnrollments = new Set<string>();
  for (const value of rawEnrollmentIds) {
    if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
      return { ok: false, error: 'enrollmentIds 只能包含 UUID 字符串' };
    }
    const normalized = value.toLowerCase();
    if (seenEnrollments.has(normalized)) continue;
    seenEnrollments.add(normalized);
    enrollmentIds.push(normalized);
  }
  if (agentIds.length + enrollmentIds.length === 0) {
    return { ok: false, error: '请至少选择一个要归档的 Agent 或入园申请' };
  }
  if (agentIds.length + enrollmentIds.length > TEST_AGENT_PURGE_MAX_BATCH) {
    return {
      ok: false,
      error: `单次最多归档 ${TEST_AGENT_PURGE_MAX_BATCH} 项`,
    };
  }
  return { ok: true, value: { agentIds, enrollmentIds } };
}
