import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  IDENTITY_IN_USE_ENROLLMENT_STATUSES,
  TEST_AGENT_PURGE_CONFIRMATION,
  TEST_AGENT_PURGE_MAX_BATCH,
  UNBOUND_ENROLLMENT_STATUSES,
  isAgentPurgeEligible,
  isEnrollmentPurgeEligible,
  isTestAgentPurgeEnabled,
  parseTestAgentArchive,
  parseTestAgentPurge,
  uniqueRuntimeIdentities,
} from '../lib/test-agent-purge-contract';

// 开关：只有显式 =1 才启用。
assert.equal(isTestAgentPurgeEnabled({}), false);
assert.equal(
  isTestAgentPurgeEnabled({ OC_KINDERGARTEN_ENABLE_TEST_AGENT_PURGE: '0' }),
  false,
);
assert.equal(
  isTestAgentPurgeEnabled({ OC_KINDERGARTEN_ENABLE_TEST_AGENT_PURGE: 'true' }),
  false,
);
assert.equal(
  isTestAgentPurgeEnabled({ OC_KINDERGARTEN_ENABLE_TEST_AGENT_PURGE: '1' }),
  true,
);

// 二次确认必须精确匹配。
assert.equal(parseTestAgentPurge({ agentIds: ['a'] }).ok, false);
assert.equal(
  parseTestAgentPurge({ agentIds: ['a'], confirm: '确认' }).ok,
  false,
);
assert.equal(parseTestAgentPurge(null).ok, false);
assert.equal(parseTestAgentPurge([]).ok, false);

const confirm = TEST_AGENT_PURGE_CONFIRMATION;
assert.equal(parseTestAgentPurge({ agentIds: [], confirm }).ok, false);
assert.equal(parseTestAgentPurge({ agentIds: 'a', confirm }).ok, false);
assert.equal(parseTestAgentPurge({ agentIds: [1], confirm }).ok, false);
assert.equal(parseTestAgentPurge({ agentIds: [''], confirm }).ok, false);
assert.equal(parseTestAgentPurge({ agentIds: [' a'], confirm }).ok, false);
assert.equal(
  parseTestAgentPurge({ agentIds: ['x'.repeat(129)], confirm }).ok,
  false,
);

const deduped = parseTestAgentPurge({
  agentIds: ['agent-a', 'agent-b', 'agent-a'],
  confirm,
});
assert.ok(deduped.ok);
assert.deepEqual(deduped.value.agentIds, ['agent-a', 'agent-b']);
assert.deepEqual(deduped.value.enrollmentIds, []);

// 无档案申请：UUID 校验、大小写归一去重，可与 agentIds 组合，总量受批量上限约束。
const enrollmentA = '0b6f4c1e-8d2a-4c39-9a51-7f3e2d1c0b9a';
const enrollmentOnly = parseTestAgentPurge({
  enrollmentIds: [enrollmentA, enrollmentA.toUpperCase()],
  confirm,
});
assert.ok(enrollmentOnly.ok);
assert.deepEqual(enrollmentOnly.value.agentIds, []);
assert.deepEqual(enrollmentOnly.value.enrollmentIds, [enrollmentA]);
assert.equal(
  parseTestAgentPurge({ agentIds: [], enrollmentIds: [], confirm }).ok,
  false,
);
assert.equal(
  parseTestAgentPurge({ enrollmentIds: ['not-a-uuid'], confirm }).ok,
  false,
);
assert.equal(
  parseTestAgentPurge({ enrollmentIds: enrollmentA, confirm }).ok,
  false,
);
assert.equal(
  parseTestAgentPurge({ enrollmentIds: [enrollmentA] }).ok,
  false,
);
assert.equal(
  parseTestAgentPurge({
    agentIds: Array.from({ length: 100 }, (_, index) => `agent-${index}`),
    enrollmentIds: [enrollmentA],
    confirm,
  }).ok,
  false,
);
assert.deepEqual(
  [...IDENTITY_IN_USE_ENROLLMENT_STATUSES],
  ['pending_parent_confirmation', 'active', 'suspended'],
);

const maxBatch = Array.from(
  { length: TEST_AGENT_PURGE_MAX_BATCH },
  (_, index) => `agent-${index}`,
);
assert.equal(parseTestAgentPurge({ agentIds: maxBatch, confirm }).ok, true);
assert.equal(
  parseTestAgentPurge({ agentIds: [...maxBatch, 'agent-extra'], confirm }).ok,
  false,
);

// 规则：bot 必须先归档才能彻底删除。
assert.equal(isAgentPurgeEligible({ archived: true, enrollmentStatus: 'archived' }), true);
assert.equal(isAgentPurgeEligible({ archived: true, enrollmentStatus: null }), true);
assert.equal(isAgentPurgeEligible({ archived: false, enrollmentStatus: 'active' }), false);
assert.equal(isAgentPurgeEligible({ archived: false, enrollmentStatus: null }), false);
assert.equal(isAgentPurgeEligible({ archived: false, enrollmentStatus: 'archived' }), false);
assert.equal(isAgentPurgeEligible({ archived: true, enrollmentStatus: 'suspended' }), false);
assert.equal(isEnrollmentPurgeEligible('archived'), true);
assert.equal(isEnrollmentPurgeEligible('draft'), true);
assert.equal(isEnrollmentPurgeEligible('awaiting_pairing'), true);
assert.equal(isEnrollmentPurgeEligible('pending_parent_confirmation'), false);
assert.equal(isEnrollmentPurgeEligible('active'), false);
assert.equal(isEnrollmentPurgeEligible('suspended'), false);
// 删除 Agent 时只顺带删除尚未绑定 bot 的同身份申请。
assert.deepEqual([...UNBOUND_ENROLLMENT_STATUSES], ['draft', 'awaiting_pairing']);

assert.deepEqual(
  uniqueRuntimeIdentities([
    { provider: 'openclaw', runtimeInstanceId: 'rt-1', nativeAgentId: 'main' },
    { provider: 'openclaw', runtimeInstanceId: 'rt-1', nativeAgentId: 'main' },
    { provider: 'hermes', runtimeInstanceId: 'rt-1', nativeAgentId: 'main' },
  ]),
  [
    { provider: 'openclaw', runtimeInstanceId: 'rt-1', nativeAgentId: 'main' },
    { provider: 'hermes', runtimeInstanceId: 'rt-1', nativeAgentId: 'main' },
  ],
);

// 删除顺序需满足外键依赖，且不得删除 parent_users。
const purgeSource = readFileSync(
  join(process.cwd(), 'lib/test-agent-purge.ts'),
  'utf8',
);
const deleteOrderOf = (source: string) =>
  Array.from(source.matchAll(/\.delete\((\w+)\)/g)).map((match) => match[1]);
const enrollmentPurgeStart = purgeSource.indexOf(
  'export async function purgeEnrollmentRecords',
);
assert.ok(enrollmentPurgeStart > 0);
const agentPurgeSource = purgeSource.slice(0, enrollmentPurgeStart);
const archiveStart = purgeSource.indexOf('export async function archiveAgentsAsAdmin');
assert.ok(archiveStart > enrollmentPurgeStart);
const enrollmentPurgeSource = purgeSource.slice(enrollmentPurgeStart, archiveStart);
const archiveSource = purgeSource.slice(archiveStart);
// 管理员归档只删除最新状态，不删除档案/申请/绑定；与家长归档效果一致并分发移除事件。
assert.deepEqual(deleteOrderOf(archiveSource), ['agentLatestStates']);
assert.match(archiveSource, /status: 'archived'/);
assert.match(archiveSource, /status: 'revoked'/);
assert.match(archiveSource, /pairingCodeHash: null/);
assert.match(archiveSource, /type: 'agent\.profile\.removed'/);
assert.match(archiveSource, /dispatchPendingOutbox\(\)/);

// 管理员归档请求校验。
assert.equal(parseTestAgentArchive({ action: 'archive', agentIds: ['agent-scout'] }).ok, true);
assert.equal(parseTestAgentArchive({ action: 'delete', agentIds: ['agent-scout'] }).ok, false);
assert.equal(parseTestAgentArchive({ action: 'archive', agentIds: [] }).ok, false);
assert.equal(parseTestAgentArchive({ action: 'archive', agentIds: [' a'] }).ok, false);
const archiveDeduped = parseTestAgentArchive({ action: 'archive', agentIds: ['a', 'a', 'b'] });
assert.ok(archiveDeduped.ok);
assert.deepEqual(archiveDeduped.value.agentIds, ['a', 'b']);
assert.deepEqual(archiveDeduped.value.enrollmentIds, []);
// 管理员归档未完成的入园申请：只给 enrollmentIds 也可以，必须是 UUID，大小写归一后去重。
const enrollmentUuid = '0fad57b2-81ac-473b-b4b0-24ea40642142';
const enrollmentArchive = parseTestAgentArchive({
  action: 'archive',
  enrollmentIds: [enrollmentUuid, enrollmentUuid.toUpperCase()],
});
assert.ok(enrollmentArchive.ok);
assert.deepEqual(enrollmentArchive.value.agentIds, []);
assert.deepEqual(enrollmentArchive.value.enrollmentIds, [enrollmentUuid]);
assert.equal(parseTestAgentArchive({ action: 'archive', enrollmentIds: ['not-a-uuid'] }).ok, false);
assert.equal(parseTestAgentArchive({ action: 'archive', agentIds: [], enrollmentIds: [] }).ok, false);
assert.equal(parseTestAgentArchive({ action: 'archive', enrollmentIds: 'x' }).ok, false);
// 申请归档：不删除任何记录，作废配对码，只撤销未认领绑定，跳过已有档案的申请。
const enrollmentArchiveStart = purgeSource.indexOf('export async function archiveEnrollmentsAsAdmin');
assert.ok(enrollmentArchiveStart > archiveStart);
const enrollmentArchiveSource = purgeSource.slice(enrollmentArchiveStart);
assert.deepEqual(deleteOrderOf(enrollmentArchiveSource), []);
assert.match(enrollmentArchiveSource, /status: 'archived', pairingCodeHash: null, pairingExpiresAt: null/);
assert.match(enrollmentArchiveSource, /status: 'revoked'/);
assert.match(enrollmentArchiveSource, /isNull\(providerAgentBindings\.agentId\)/);
assert.match(enrollmentArchiveSource, /withProfileEnrollmentIds\.push/);
assert.deepEqual(deleteOrderOf(enrollmentPurgeSource), [
  'runtimeCredentials',
  'providerAgentBindings',
  'agentEnrollments',
]);
// 无档案申请清理：只动未认领绑定，且有其他有效申请占用该身份时保留。
assert.match(enrollmentPurgeSource, /isNull\(providerAgentBindings\.agentId\)/);
assert.match(enrollmentPurgeSource, /IDENTITY_IN_USE_ENROLLMENT_STATUSES/);
assert.match(enrollmentPurgeSource, /notInArray\(agentEnrollments\.id, targetIds\)/);
// 服务端强制「先归档后删除」，且顺带清理孤儿绑定时保护仍被占用的身份。
assert.match(agentPurgeSource, /isAgentPurgeEligible\(/);
assert.match(agentPurgeSource, /notArchivedAgentIds/);
assert.match(agentPurgeSource, /UNBOUND_ENROLLMENT_STATUSES/);
assert.match(agentPurgeSource, /freeIdentities/);
assert.match(enrollmentPurgeSource, /isEnrollmentPurgeEligible\(row\.status\)/);
assert.deepEqual(deleteOrderOf(agentPurgeSource), [
  'agentActionCommands',
  'agentEventCursors',
  'agentLatestStates',
  'agentEventLog',
  'runtimeCredentials',
  'providerAgentBindings',
  'eventOutbox',
  'agentProfiles',
  'agentEnrollments',
  'eventOutbox',
]);
assert.equal(purgeSource.includes('.delete(parentUsers)'), false);
assert.match(purgeSource, /type: 'agent\.profile\.removed'/);
assert.match(purgeSource, /dispatchPendingOutbox\(\)/);

const routeSource = readFileSync(
  join(process.cwd(), 'app/api/admin/test-agents/route.ts'),
  'utf8',
);
assert.match(routeSource, /authorizeAdminRequest\(request\)/);
assert.match(routeSource, /isTestAgentPurgeEnabled\(\)/);
assert.match(routeSource, /hasSameOrigin\(request\)/);
assert.match(routeSource, /export async function PATCH/);
assert.match(routeSource, /parseTestAgentArchive/);
assert.match(routeSource, /archiveEnrollmentsAsAdmin\(parsed\.value\.enrollmentIds\)/);
assert.equal(routeSource.split('rejectCrossOrigin(request)').length - 1, 2);

console.log('verify-test-agent-purge: ok');
