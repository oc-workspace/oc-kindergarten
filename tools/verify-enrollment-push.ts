// 入园状态推送（轮询性能优化方案第二步）、后台列表按学号搜索、家长页 Skill「怎么用」。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { durableLiveEvents, type EnrollmentUpdate } from '../lib/durable-live-events';
import {
  ENROLLMENT_POLL_MAX_MS,
  ENROLLMENT_STREAM_FALLBACK_MS,
  enrollmentPollDelayMs,
} from '../lib/enrollment-polling';
import { SKILL_HOW_TO_USE_HEADING, ownerViewSection } from '../lib/learning-contract';
import { matchesAdminSearch, parseStudentNoQuery } from '../lib/name-rules';

const read = (path: string) => readFileSync(path, 'utf8');

function main() {
  // 1. 推送只给这个主人；退订后不再收到
  const got: Record<string, EnrollmentUpdate[]> = { a: [], b: [] };
  const offA = durableLiveEvents.subscribeEnrollmentUpdates('parent-a', (update) => got.a!.push(update));
  const offB = durableLiveEvents.subscribeEnrollmentUpdates('parent-b', (update) => got.b!.push(update));
  durableLiveEvents.subscribeEnrollmentUpdates('parent-a', () => {
    throw new Error('坏连接');
  });
  durableLiveEvents.publishEnrollmentUpdate({ parentUserId: 'parent-a', enrollmentId: 'e1', reason: 'paired' });
  assert.equal(got.a!.length, 1, '一个连接出错不影响别的连接');
  assert.equal(got.b!.length, 0, '别的主人收不到');
  offA();
  durableLiveEvents.publishEnrollmentUpdate({ parentUserId: 'parent-a', enrollmentId: 'e1', reason: 'confirmed' });
  assert.equal(got.a!.length, 1);
  offB();

  // 2. 推送连着时只留 30 秒一次兜底轮询；断开时照旧退避；15 分钟后都停
  assert.equal(enrollmentPollDelayMs(0), 4_000);
  assert.equal(enrollmentPollDelayMs(0, true), ENROLLMENT_STREAM_FALLBACK_MS);
  assert.equal(ENROLLMENT_STREAM_FALLBACK_MS, 30_000);
  assert.equal(enrollmentPollDelayMs(3 * 60_000), 10_000);
  assert.equal(enrollmentPollDelayMs(ENROLLMENT_POLL_MAX_MS), null);
  assert.equal(enrollmentPollDelayMs(ENROLLMENT_POLL_MAX_MS, true), null);

  // 3. 发推送的时刻都接上了
  const enrollments = read('lib/agent-enrollments.ts');
  for (const reason of ['paired', 'draft_updated', 'confirmed', 'lifecycle', 'deleted']) {
    assert.match(enrollments, new RegExp(`notifyEnrollmentUpdated\\([^)]*'${reason}'\\)`), reason);
  }
  const auth = read('lib/agent-event-auth.ts');
  assert.match(auth, /credentialLastUsedAt === null/);
  assert.match(auth, /reason: 'credential_used'/);
  const route = read('app/api/enrollments/stream/route.ts');
  assert.match(route, /authenticatedParentUserId/);
  assert.match(route, /subscribeEnrollmentUpdates\(parentUserId/);
  assert.match(route, /reason: 'first_event'/);
  assert.match(route, /X-Accel-Buffering/);
  const panel = read('components/AgentEnrollmentPanel.tsx');
  assert.match(panel, /new EventSource\('\/api\/enrollments\/stream'\)/);
  assert.match(panel, /enrollmentPollDelayMs\(Date\.now\(\) - startedAt, streamLiveRef\.current\)/);
  assert.match(panel, /visibilityState === 'hidden' \? shut\(\) : open\(\)/);

  // 4. 后台列表按学号搜索：#12、0012、12 都行；也能按名字、ID 搜
  assert.equal(parseStudentNoQuery('#0012'), 12);
  assert.equal(parseStudentNoQuery(' 12 '), 12);
  assert.equal(parseStudentNoQuery('小橘'), null);
  assert.equal(matchesAdminSearch('#12', 12, ['小橘']), true);
  assert.equal(matchesAdminSearch('0012', 13, ['小橘']), false);
  assert.equal(matchesAdminSearch('橘', 13, ['小橘', null]), true);
  assert.equal(matchesAdminSearch('AGENT-X', null, ['agent-x-1']), true);
  assert.equal(matchesAdminSearch('  ', null, []), true);
  assert.match(read('components/AdminFeedbackBoard.tsx'), /formatStudentNo\(item\.agentStudentNo\)/);
  assert.match(read('lib/parent-feedback.ts'), /agentStudentNo: agentProfiles\.studentNo/);
  assert.match(read('components/ClassroomSimulation.tsx'), /formatStudentNo\(agent\.studentNo\)/);
  assert.match(read('lib/test-agent-purge.ts'), /studentNo: profile\.studentNo/);

  // 5. 家长页 Skill「怎么用」取课程里「学完以后怎么用」那一节
  const md = '## 常见编号\n\n表格\n\n## 学完以后怎么用\n\n把报错**复制**给宝宝。\n\n> 这是什么意思？\n\n## 宝宝自己报错的时候\n\n另一节';
  assert.equal(ownerViewSection(md, SKILL_HOW_TO_USE_HEADING), '把报错**复制**给宝宝。\n\n> 这是什么意思？');
  assert.equal(ownerViewSection(md, '没有这一节'), null);
  assert.equal(ownerViewSection(null, SKILL_HOW_TO_USE_HEADING), null);
  for (const slug of ['less-ai-tone', 'read-error-codes', 'word-pdf-images']) {
    assert.ok(ownerViewSection(read(`content/courses/${slug}/owner.md`), SKILL_HOW_TO_USE_HEADING), slug);
  }
  const section = read('components/AgentLearningSection.tsx');
  assert.match(section, /有啥用：/);
  assert.match(section, /<summary>怎么用<\/summary>/);
  assert.match(section, /aria-label="看哪只宝宝"/);

  console.log('verify-enrollment-push: ok');
}

main();
