import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import {
  COURSE_EDITOR_LIMITS,
  EDITABLE_COURSE_CHECKPOINTS,
  courseVersionHashInput,
  parseCourseDraft,
  splitCourseList,
} from '../lib/course-editor-contract';

const root = process.cwd();
const skillSlugs = new Set(
  readdirSync(join(root, 'content/skills'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.replace(/\.json$/, '')),
);

const base = {
  slug: 'make-ppt',
  title: '让宝宝帮你做 PPT',
  summary: '学会以后，宝宝能把一段文字整理成演示稿。',
  kind: 'foundation',
  area: 'beginner',
  sortOrder: '40',
  estimatedMinutes: '10',
  tags: ['办公', '办公', ' PPT '],
  suitableAgents: ['所有宝宝'],
  skills: [],
  checkpoints: [],
  ownerView: '## 这节课学什么\n\n内容',
  agentView: '## 练习\n\n回报 practice_done',
  changeNote: '  ',
};
const ok = (input: unknown) => parseCourseDraft(input, { knownSkillSlugs: skillSlugs });
const errorsOf = (input: unknown) => {
  const result = ok(input);
  assert.equal(result.ok, false, JSON.stringify(input).slice(0, 80));
  return result.ok ? [] : result.errors;
};

// 正常课程：数字字符串转整数，标签去重去空格，空修改说明为 null，默认亮灯用空数组表示。
{
  const result = ok(base);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.sortOrder, 40);
    assert.equal(result.value.estimatedMinutes, 10);
    assert.deepEqual(result.value.tags, ['办公', 'PPT']);
    assert.equal(result.value.changeNote, null);
    assert.deepEqual(result.value.checkpoints, []);
  }
}

// 课程标识：小写、不能以连字符开头结尾、不能叫 new。
for (const slug of ['', 'Make-PPT', '-ppt', 'ppt-', 'new', 'a'.repeat(61), '中文']) {
  errorsOf({ ...base, slug });
}
assert.equal(ok({ ...base, slug: 'a' }).ok, true);

// 必填与长度。
assert.ok(errorsOf({ ...base, title: '  ' }).some((message) => message.includes('课程标题')));
assert.ok(errorsOf({ ...base, title: '字'.repeat(COURSE_EDITOR_LIMITS.title + 1) }).length > 0);
assert.equal(ok({ ...base, title: '字'.repeat(COURSE_EDITOR_LIMITS.title) }).ok, true);
assert.ok(errorsOf({ ...base, summary: '' }).length > 0);
assert.ok(errorsOf({ ...base, ownerView: '   ' }).some((message) => message.includes('给主人看')));
assert.ok(errorsOf({ ...base, agentView: '' }).some((message) => message.includes('给宝宝看')));
errorsOf({ ...base, kind: 'other' });
errorsOf({ ...base, area: 'secret' });
errorsOf({ ...base, sortOrder: -1 });
errorsOf({ ...base, estimatedMinutes: '1.5' });
errorsOf(null);
errorsOf([]);

// 特色能力课必须关联已有 Skill。
const firstSkill = Array.from(skillSlugs)[0]!;
assert.ok(errorsOf({ ...base, kind: 'capability' }).some((message) => message.includes('至少')));
assert.ok(errorsOf({ ...base, skills: ['no-such-skill'] }).some((message) => message.includes('找不到')));
assert.equal(ok({ ...base, kind: 'capability', skills: [firstSkill] }).ok, true);

// 亮灯点：只能选已知的，read 自动放在第一位，不能选 skill_removed。
{
  const result = ok({ ...base, checkpoints: ['practice_done', 'read'] });
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.value.checkpoints, ['read', 'practice_done']);
}
errorsOf({ ...base, checkpoints: ['skill_removed'] });
errorsOf({ ...base, checkpoints: ['made_up'] });
assert.ok(!EDITABLE_COURSE_CHECKPOINTS.includes('read'));
assert.ok(!EDITABLE_COURSE_CHECKPOINTS.includes('skill_removed'));
assert.ok(EDITABLE_COURSE_CHECKPOINTS.includes('practice_done'));

// 疑似密钥不能存进课程。
assert.ok(errorsOf({ ...base, agentView: '用这个 key：ockg_rt_abcdefghijkl' }).some((message) => message.includes('密钥')));
errorsOf({ ...base, ownerView: 'sk-ABCDEFGHIJKLMNOPQRST' });

// 逗号拆分：中英文逗号、顿号、换行。
assert.deepEqual(splitCourseList('入门，办公,PPT、 新手\n\n'), ['入门', '办公', 'PPT', '新手']);

// 版本指纹字段顺序与导入脚本一致（Skill、状态、排序不算内容）。
{
  const result = ok(base);
  assert.ok(result.ok);
  if (result.ok) {
    assert.deepEqual(Object.keys(courseVersionHashInput(result.value)), [
      'slug', 'title', 'summary', 'tags', 'kind', 'area', 'estimatedMinutes',
      'suitableAgents', 'checkpoints', 'changeNote', 'ownerView', 'agentView',
    ]);
  }
}

// 仓库里现有的每门课，用后台规则校验也都能通过（老师打开就能直接保存）。
const coursesDir = join(root, 'content/courses');
let repoCourses = 0;
for (const slug of readdirSync(coursesDir)) {
  const dir = join(coursesDir, slug);
  if (!existsSync(join(dir, 'course.json'))) continue;
  const course = JSON.parse(readFileSync(join(dir, 'course.json'), 'utf8'));
  const result = ok({
    ...course,
    slug,
    ownerView: readFileSync(join(dir, 'owner.md'), 'utf8'),
    agentView: readFileSync(join(dir, 'agent.md'), 'utf8'),
  });
  assert.equal(result.ok, true, `${slug}: ${result.ok ? '' : result.errors.join('；')}`);
  repoCourses += 1;
}
assert.ok(repoCourses >= 1);

// 服务器端：改过的课程转为后台管理；有学习记录或来自仓库的课程只下架不硬删；路由都要管理员。
const adminSource = readFileSync(join(root, 'lib/course-admin.ts'), 'utf8');
assert.ok(adminSource.includes("import 'server-only'"));
assert.ok((adminSource.match(/source: 'editor'/g) ?? []).length >= 4);
assert.ok(adminSource.includes("learningRecords > 0 || course.source === 'repo'"));
assert.ok(adminSource.includes('.for(\'update\')'));
for (const route of [
  'app/api/admin/courses/route.ts',
  'app/api/admin/courses/[slug]/route.ts',
  'app/api/admin/courses/[slug]/status/route.ts',
]) {
  const source = readFileSync(join(root, route), 'utf8');
  const handlers = source.match(/export async function (GET|POST|PUT|DELETE)/g) ?? [];
  const guards = source.match(/guardAdminRequest\(request, \{ mutation: (true|false) \}\)/g) ?? [];
  assert.equal(guards.length, handlers.length, route);
  for (const method of ['POST', 'PUT', 'DELETE']) {
    if (source.includes(`export async function ${method}`)) {
      assert.ok(source.includes('mutation: true'), `${route} ${method}`);
    }
  }
}

// 导入脚本仍然只更新仓库课程，后台改过的课程不会被覆盖。
const importSource = readFileSync(join(root, 'scripts/import-learning-content.mjs'), 'utf8');
assert.ok(importSource.includes("'repo'"));

console.log(`verify-course-editor: ok (${repoCourses} repo courses parse)`);
