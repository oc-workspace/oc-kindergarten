import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { brandForBinding, brandFromClientApp } from '../lib/agent-brand';
import {
  DEFAULT_MEMBER_STATUS,
  MEMBER_LEVEL_NAMES,
  canUseCharacter,
  characterAvailability,
  characterLockLabel,
  memberBadge,
  normalizeMemberStatus,
  parseCharacterAccessPatch,
  parseMemberStatusPatch,
  restrictedCharacterVariants,
  type CharacterAccessPolicy,
} from '../lib/member-level-contract';

const root = process.cwd();

// 等级体系
assert.deepEqual(DEFAULT_MEMBER_STATUS, { group: 'student', level: 1 });
assert.deepEqual(MEMBER_LEVEL_NAMES.student, ['托班', '小班', '中班', '大班', '学前班']);
assert.deepEqual(MEMBER_LEVEL_NAMES.teacher, ['助教老师', '带班老师', '主任老师']);
assert.equal(memberBadge({ group: 'principal', level: 1 }), '🏫 园长');
assert.equal(memberBadge({ group: 'teacher', level: 2 }), '🍎 老师 · 带班老师');
assert.equal(memberBadge({ group: 'student', level: 1 }), '🎒 学员 · 托班');
assert.deepEqual(normalizeMemberStatus('hacker', 7), { group: 'student', level: 5 });
assert.deepEqual(normalizeMemberStatus('principal', 3), { group: 'principal', level: 1 });
assert.deepEqual(normalizeMemberStatus(null, null), { group: 'student', level: 1 });
assert.deepEqual(parseMemberStatusPatch({ group: 'teacher', level: 3 }), { ok: true, value: { group: 'teacher', level: 3 } });
assert.equal(parseMemberStatusPatch({ group: 'teacher', level: 4 }).ok, false);
assert.equal(parseMemberStatusPatch({ group: 'principal', level: 2 }).ok, false);
assert.equal(parseMemberStatusPatch({ group: 'student', level: 1, extra: true }).ok, false);
assert.equal(parseMemberStatusPatch({ group: 'admin' }).ok, false);

// 形象权限：基础形象人人可用；兔子默认只给园长；没设置的新形象也只给园长
const rabbitPrincipalOnly: CharacterAccessPolicy[] = [{ variant: 'rabbit', allowedGroups: ['principal'], minStudentLevel: 1 }];
const student = { group: 'student' as const, level: 1 };
const teacher = { group: 'teacher' as const, level: 1 };
const principal = { group: 'principal' as const, level: 1 };
for (const variant of ['boy', 'girl', 'genderless']) {
  assert.equal(canUseCharacter(variant, student, rabbitPrincipalOnly), true);
}
assert.equal(canUseCharacter('rabbit', student, rabbitPrincipalOnly), false);
assert.equal(canUseCharacter('rabbit', teacher, rabbitPrincipalOnly), false);
assert.equal(canUseCharacter('rabbit', principal, rabbitPrincipalOnly), true);
assert.equal(canUseCharacter('rabbit', student, []), false);
assert.equal(canUseCharacter('rabbit', principal, []), true);
assert.equal(characterLockLabel('rabbit', rabbitPrincipalOnly), '园长专属');
const openToMidStudents: CharacterAccessPolicy[] = [{ variant: 'rabbit', allowedGroups: ['teacher', 'student'], minStudentLevel: 3 }];
assert.equal(canUseCharacter('rabbit', teacher, openToMidStudents), true);
assert.equal(canUseCharacter('rabbit', { group: 'student', level: 2 }, openToMidStudents), false);
assert.equal(canUseCharacter('rabbit', { group: 'student', level: 3 }, openToMidStudents), true);
assert.equal(characterLockLabel('rabbit', openToMidStudents), '园长、老师、学员中班以上可用');
assert.deepEqual(restrictedCharacterVariants(), ['rabbit']);
assert.deepEqual(
  characterAvailability(student, rabbitPrincipalOnly).map((item) => [item.variant, item.allowed]),
  [['boy', true], ['girl', true], ['genderless', true], ['rabbit', false]],
);
assert.deepEqual(parseCharacterAccessPatch({ variant: 'rabbit', allowedGroups: ['principal', 'teacher'], minStudentLevel: 1 }), {
  ok: true,
  value: { variant: 'rabbit', allowedGroups: ['teacher'], minStudentLevel: 1 },
});
assert.equal(parseCharacterAccessPatch({ variant: 'boy', allowedGroups: [] }).ok, false);
assert.equal(parseCharacterAccessPatch({ variant: 'rabbit', allowedGroups: ['vip'] }).ok, false);
assert.equal(parseCharacterAccessPatch({ variant: 'rabbit', allowedGroups: [], minStudentLevel: 6 }).ok, false);

// 名牌 logo：主人选的应用优先于宝宝自报的名字（WorkBuddy 内部组件会自报 executor-mcp）
assert.equal(brandFromClientApp('workbuddy'), 'workbuddy');
assert.equal(brandFromClientApp('qwenwork'), 'qwen');
assert.equal(brandFromClientApp('deepseek'), 'deepseek');
assert.equal(brandFromClientApp('codex'), null);
assert.equal(brandForBinding('mcp', 'executor-mcp', 'workbuddy'), 'workbuddy');
assert.equal(brandForBinding('mcp', 'quest-mcp-adaptor', 'qwenwork'), 'qwen');
assert.equal(brandForBinding('mcp', 'executor-mcp', null), 'mcp');
assert.equal(brandForBinding('mcp', 'WorkBuddy', 'other'), 'workbuddy');
assert.equal(brandForBinding('openclaw', null, 'qwenwork'), 'openclaw');

// 迁移：新列默认学员第 1 级；兔子只给园长
const migration = readdirSync(join(root, 'drizzle')).find((name) => name.includes('member_levels'));
assert.ok(migration);
const migrationSql = readFileSync(join(root, 'drizzle', migration!), 'utf8');
assert.match(migrationSql, /"member_group" text DEFAULT 'student' NOT NULL/);
assert.match(migrationSql, /"member_level" integer DEFAULT 1 NOT NULL/);
assert.match(migrationSql, /VALUES \('rabbit', ARRAY\['principal'\]::text\[\], 1\)/);

// 服务器检查：确认入园、改资料都查形象权限；后台接口都要管理员；客户端名字不被降级覆盖
for (const route of ['app/api/enrollments/[enrollmentId]/activate/route.ts', 'app/api/enrollments/[enrollmentId]/profile/route.ts']) {
  assert.ok(readFileSync(join(root, route), 'utf8').includes('characterChangeError('), route);
}
for (const route of ['app/api/admin/users/route.ts', 'app/api/admin/users/[userId]/route.ts', 'app/api/admin/character-access/route.ts']) {
  const source = readFileSync(join(root, route), 'utf8');
  const handlers = source.match(/export async function (GET|POST|PUT|PATCH|DELETE)/g) ?? [];
  const guards = source.match(/guardAdminRequest\(request, \{ mutation: (true|false) \}\)/g) ?? [];
  assert.equal(guards.length, handlers.length, route);
}
const clientAppRoute = readFileSync(join(root, 'app/api/enrollments/[enrollmentId]/client-app/route.ts'), 'utf8');
assert.ok(clientAppRoute.includes('protectOwnerMutation('));
const brandsSource = readFileSync(join(root, 'lib/agent-brands.ts'), 'utf8');
assert.ok(brandsSource.includes("brandFromClientName(clientName) === 'mcp'"));
assert.ok(readFileSync(join(root, 'lib/member-levels.ts'), 'utf8').includes("eq(agentEnrollments.provider, 'mcp')"));

console.log('verify-member-levels: ok');
