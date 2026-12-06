import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { brandForBinding, brandFromClientApp } from '../lib/agent-brand';
import { toAgentPublicProfile } from '../lib/agent-public-profile-contract';
import { MCP_CLIENT_LABELS, VISIBLE_MCP_CLIENTS, isMcpClient } from '../lib/mcp-client-guide';
import {
  canUseCharacter,
  characterAvailability,
  characterLockLabel,
  classroomBabyBadge,
  classroomNameTagBadges,
  nameTagBadgeRows,
  parseNameTagBadgeSettingsPatch,
  sanitizeNameTagBadgeSettings,
  isClassroomBadge,
  defaultTierRef,
  ownerBabyGroupChoiceError,
  ownerSelectableBabyGroups,
  parseCharacterAccessPatch,
  parseTierAssignment,
  parseTierGroupCreate,
  parseTierGroupPatch,
  parseTierLevelCreate,
  parseTierLevelPatch,
  resolveTier,
  restrictedCharacterVariants,
  tierGroupDeleteError,
  tierLevelDeleteError,
  type CharacterAccessPolicy,
  type TierConfig,
  type TierGroup,
  type TierLevel,
} from '../lib/member-level-contract';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

// ---------- 和迁移 0018 种子一样的初始配置 ----------
const id = (n: string) => `7e7a0000-0000-4000-8000-0000000000${n}`;
const group = (key: string, scope: 'user' | 'baby', label: string, icon: string, sortOrder: number, extra: Partial<TierGroup> = {}): TierGroup => ({
  key, scope, label, icon, description: '', levelSuffix: null, sortOrder, isSystem: false, isDefault: false, userSelectable: false, archived: false, ...extra,
});
const level = (n: string, groupKey: string, label: string, sortOrder: number, extra: Partial<TierLevel> = {}): TierLevel => ({
  id: id(n), groupKey, label, sortOrder, isDefault: sortOrder === 1, isFree: true, upgradePriceCents: null, archived: false, ...extra,
});
const seed: TierConfig = {
  groups: [
    group('principal', 'user', '园长', '🏫', 1, { isSystem: true }),
    group('teacher', 'user', '老师', '🍎', 2),
    group('parent', 'user', '家长', '👪', 3, { isDefault: true }),
    group('class', 'baby', '上学', '🎒', 1, { isDefault: true, levelSuffix: '宝宝' }),
    group('assistant', 'baby', '小助教', '🧑‍🏫', 2, { levelSuffix: '小助教' }),
  ],
  levels: [
    level('01', 'principal', '园长', 1),
    level('11', 'teacher', '助教老师', 1),
    level('12', 'teacher', '带班老师', 2),
    level('13', 'teacher', '主任老师', 3),
    level('21', 'parent', '家长', 1),
    level('31', 'class', '托班', 1),
    level('32', 'class', '小班', 2, { isFree: false }),
    level('33', 'class', '中班', 3, { isFree: false }),
    level('34', 'class', '大班', 4, { isFree: false }),
    level('35', 'class', '学前班', 5, { isFree: false }),
    level('41', 'assistant', '初级', 1),
    level('42', 'assistant', '中级', 2),
    level('43', 'assistant', '高级', 3),
  ],
};
const clone = (config: TierConfig): TierConfig => JSON.parse(JSON.stringify(config));

// ---------- 默认值和徽章 ----------
assert.deepEqual(defaultTierRef(seed, 'user'), { groupKey: 'parent', levelId: id('21') });
assert.deepEqual(defaultTierRef(seed, 'baby'), { groupKey: 'class', levelId: id('31') });
const badge = (scope: 'user' | 'baby', groupKey: string, n: string) => resolveTier(seed, scope, { groupKey, levelId: id(n) })?.badge;
assert.equal(badge('user', 'principal', '01'), '🏫 园长');
assert.equal(badge('user', 'parent', '21'), '👪 家长');
assert.equal(badge('user', 'teacher', '12'), '🍎 老师 · 带班老师');
assert.equal(badge('baby', 'class', '31'), '🎒 托班宝宝');
assert.equal(badge('baby', 'class', '33'), '🎒 中班宝宝');
assert.equal(badge('baby', 'assistant', '41'), '🧑‍🏫 初级小助教');
// 数据不对（等级不属于这个分组、分组不存在、scope 不对）时退回默认
assert.equal(badge('user', 'teacher', '31'), '👪 家长');
assert.equal(resolveTier(seed, 'user', { groupKey: 'nope', levelId: id('01') })?.groupKey, 'parent');
assert.equal(resolveTier(seed, 'baby', { groupKey: 'principal', levelId: id('01') })?.groupKey, 'class');
assert.equal(resolveTier(seed, 'baby', null)?.badge, '🎒 托班宝宝');

// 按 id 记：改名、调顺序后，已经设好的人显示新名字，等级不变
{
  const renamed = clone(seed);
  renamed.levels.find((item) => item.id === id('12'))!.label = '班主任';
  renamed.groups.find((item) => item.key === 'teacher')!.label = '教师';
  renamed.levels.find((item) => item.id === id('12'))!.sortOrder = 9;
  const view = resolveTier(renamed, 'user', { groupKey: 'teacher', levelId: id('12') });
  assert.equal(view?.levelId, id('12'));
  assert.equal(view?.badge, '🍎 教师 · 班主任');
}

// ---------- 后台设人 / 宝宝的分组和等级 ----------
assert.deepEqual(parseTierAssignment({ groupKey: 'teacher', levelId: id('13') }, seed, 'user'), { ok: true, value: { groupKey: 'teacher', levelId: id('13') } });
assert.deepEqual(parseTierAssignment({ groupKey: 'assistant' }, seed, 'baby'), { ok: true, value: { groupKey: 'assistant', levelId: id('41') } });
assert.equal(parseTierAssignment({ groupKey: 'teacher', levelId: id('31') }, seed, 'user').ok, false);
assert.equal(parseTierAssignment({ groupKey: 'class', levelId: id('31') }, seed, 'user').ok, false);
assert.equal(parseTierAssignment({ groupKey: 'teacher', levelId: id('11'), extra: 1 }, seed, 'user').ok, false);
{
  const archived = clone(seed);
  archived.groups.find((item) => item.key === 'assistant')!.archived = true;
  archived.levels.find((item) => item.id === id('13'))!.archived = true;
  assert.equal(parseTierAssignment({ groupKey: 'assistant' }, archived, 'baby').ok, false);
  assert.equal(parseTierAssignment({ groupKey: 'teacher', levelId: id('13') }, archived, 'user').ok, false);
  // 停用的等级仍能正常显示（已经在用的不受影响）
  assert.equal(resolveTier(archived, 'user', { groupKey: 'teacher', levelId: id('13') })?.badge, '🍎 老师 · 主任老师');
}

// ---------- 等级设置：分组 ----------
assert.equal(parseTierGroupCreate({ scope: 'baby', key: 'volunteer', label: '志愿者', icon: '🙋' }, seed).ok, true);
assert.deepEqual(
  parseTierGroupCreate({ scope: 'baby', key: 'volunteer', label: '志愿者', levelSuffix: '志愿者', firstLevelLabel: '新手' }, seed),
  { ok: true, value: { scope: 'baby', key: 'volunteer', label: '志愿者', icon: '', description: '', levelSuffix: '志愿者', firstLevelLabel: '新手' } },
);
assert.equal(parseTierGroupCreate({ scope: 'user', key: 'teacher', label: '重复' }, seed).ok, false);
assert.equal(parseTierGroupCreate({ scope: 'user', key: 'Bad Key', label: 'x' }, seed).ok, false);
assert.equal(parseTierGroupCreate({ scope: 'pet', key: 'cat', label: '猫' }, seed).ok, false);
assert.equal((parseTierGroupCreate({ scope: 'user', key: 'vip', label: '会员', levelSuffix: 'x' }, seed) as { value: { levelSuffix: unknown } }).value.levelSuffix, null);
assert.equal(parseTierGroupPatch({ archived: true }, seed, 'principal').ok, false); // 系统分组
assert.equal(parseTierGroupPatch({ archived: true }, seed, 'parent').ok, false); // 默认分组
assert.equal(parseTierGroupPatch({ archived: true }, seed, 'teacher').ok, true);
assert.equal(parseTierGroupPatch({ isDefault: false }, seed, 'teacher').ok, false);
assert.equal(parseTierGroupPatch({ levelSuffix: '老师' }, seed, 'teacher').ok, false); // 用户分组没有后缀
assert.equal(parseTierGroupPatch({ userSelectable: true }, seed, 'teacher').ok, false);
assert.deepEqual(parseTierGroupPatch({ userSelectable: true }, seed, 'assistant'), { ok: true, value: { userSelectable: true } });
assert.deepEqual(parseTierGroupPatch({ move: 'up', label: ' 小老师 ' }, seed, 'assistant'), { ok: true, value: { label: '小老师', move: 'up' } });
assert.equal(parseTierGroupPatch({}, seed, 'assistant').ok, false);
assert.equal(parseTierGroupPatch({ key: 'x' }, seed, 'assistant').ok, false);
assert.match(tierGroupDeleteError(seed, 'principal', { members: 0, rules: 0 }) ?? '', /系统分组/);
assert.match(tierGroupDeleteError(seed, 'class', { members: 0, rules: 0 }) ?? '', /默认分组/);
assert.match(tierGroupDeleteError(seed, 'assistant', { members: 2, rules: 0 }) ?? '', /只能停用/);
assert.match(tierGroupDeleteError(seed, 'assistant', { members: 0, rules: 1 }) ?? '', /形象开放设置/);
assert.equal(tierGroupDeleteError(seed, 'assistant', { members: 0, rules: 0 }), null);

// ---------- 等级设置：等级 ----------
assert.deepEqual(parseTierLevelCreate({ groupKey: 'assistant', label: '特级', isFree: false, upgradePriceCents: 990 }, seed), {
  ok: true,
  value: { groupKey: 'assistant', label: '特级', isFree: false, upgradePriceCents: 990 },
});
assert.equal(parseTierLevelCreate({ groupKey: 'assistant', label: '初级' }, seed).ok, false); // 重名
assert.equal(parseTierLevelCreate({ groupKey: 'assistant', label: '特级', upgradePriceCents: -1 }, seed).ok, false);
assert.equal(parseTierLevelCreate({ groupKey: 'assistant', label: '特级', upgradePriceCents: 9.9 }, seed).ok, false);
assert.equal(parseTierLevelPatch({ archived: true }, seed, id('31')).ok, false); // 默认等级
assert.equal(parseTierLevelPatch({ archived: true }, seed, id('01')).ok, false); // 默认（也是唯一）等级
assert.equal(parseTierLevelPatch({ archived: true }, seed, id('33')).ok, true);
assert.equal(parseTierLevelPatch({ label: '小班' }, seed, id('33')).ok, false); // 同分组重名
assert.deepEqual(parseTierLevelPatch({ upgradePriceCents: null, isFree: true }, seed, id('33')), { ok: true, value: { isFree: true, upgradePriceCents: null } });
{
  const archived = clone(seed);
  archived.levels.find((item) => item.id === id('33'))!.archived = true;
  assert.equal(parseTierLevelPatch({ isDefault: true }, archived, id('33')).ok, false);
}
assert.match(tierLevelDeleteError(seed, id('31'), { members: 0, rules: 0 }) ?? '', /默认等级/);
assert.match(tierLevelDeleteError(seed, id('33'), { members: 1, rules: 0 }) ?? '', /只能停用/);
assert.match(tierLevelDeleteError(seed, id('33'), { members: 0, rules: 1 }) ?? '', /形象开放设置/);
assert.equal(tierLevelDeleteError(seed, id('33'), { members: 0, rules: 0 }), null);

// ---------- 宝宝「角色/职责」：现在家长不能自己选，后台打开「家长可以自己选」后才行 ----------
assert.deepEqual(ownerSelectableBabyGroups(seed, 'class').map((item) => item.key), ['class']);
assert.deepEqual(ownerSelectableBabyGroups(seed, 'assistant').map((item) => item.key), ['assistant']);
assert.equal(ownerBabyGroupChoiceError(seed, 'class', undefined), null);
assert.equal(ownerBabyGroupChoiceError(seed, 'class', 'class'), null);
assert.match(ownerBabyGroupChoiceError(seed, 'class', 'assistant') ?? '', /管理员/);
assert.ok(ownerBabyGroupChoiceError(seed, 'class', 'principal'));
assert.ok(ownerBabyGroupChoiceError(seed, 'class', 42));
{
  const open = clone(seed);
  open.groups.find((item) => item.key === 'assistant')!.userSelectable = true;
  assert.deepEqual(ownerSelectableBabyGroups(open, 'class').map((item) => item.key), ['class', 'assistant']);
  assert.equal(ownerBabyGroupChoiceError(open, 'class', 'assistant'), null);
}

// ---------- 教室名牌旁的徽章：普通上学不显示，小助教显示 ----------
assert.equal(classroomBabyBadge(seed, resolveTier(seed, 'baby', { groupKey: 'class', levelId: id('34') })), null);
assert.equal(classroomBabyBadge(seed, resolveTier(seed, 'baby', { groupKey: 'assistant', levelId: id('42') })), '🧑‍🏫 中级小助教');
assert.equal(classroomBabyBadge(seed, null), null);
// 主人是园长 / 老师的宝宝也显示（负责人确认），按种类上色；家长的普通上学宝宝不显示
{
  const classBaby = resolveTier(seed, 'baby', { groupKey: 'class', levelId: id('31') });
  const helper = resolveTier(seed, 'baby', { groupKey: 'assistant', levelId: id('41') });
  const teacherOwner = resolveTier(seed, 'user', { groupKey: 'teacher', levelId: id('12') });
  const parentOwner = resolveTier(seed, 'user', { groupKey: 'parent', levelId: id('21') });
  const principalOwner = resolveTier(seed, 'user', { groupKey: 'principal', levelId: id('01') });
  assert.deepEqual(classroomNameTagBadges(seed, classBaby, teacherOwner), [{ kind: 'teacher', text: '🍎 带班老师的宝宝' }]);
  assert.deepEqual(classroomNameTagBadges(seed, classBaby, principalOwner), [{ kind: 'principal', text: '🏫 园长的宝宝' }]);
  assert.deepEqual(classroomNameTagBadges(seed, helper, teacherOwner), [
    { kind: 'teacher', text: '🍎 带班老师的宝宝' },
    { kind: 'role', text: '🧑‍🏫 初级小助教' },
  ]);
  assert.deepEqual(classroomNameTagBadges(seed, helper, parentOwner), [{ kind: 'role', text: '🧑‍🏫 初级小助教' }]);
  assert.deepEqual(classroomNameTagBadges(seed, classBaby, parentOwner), []);
  assert.deepEqual(classroomNameTagBadges(seed, classBaby, null), []);
  // 园长可以在后台分别关掉「园长的宝宝」「老师的宝宝」徽章；宝宝自己的角色徽章不受影响
  const hidePrincipal = { showPrincipal: false, showTeacher: true };
  const hideTeacher = { showPrincipal: true, showTeacher: false };
  assert.deepEqual(classroomNameTagBadges(seed, classBaby, principalOwner, hidePrincipal), []);
  assert.deepEqual(classroomNameTagBadges(seed, classBaby, teacherOwner, hidePrincipal), [{ kind: 'teacher', text: '🍎 带班老师的宝宝' }]);
  assert.deepEqual(classroomNameTagBadges(seed, classBaby, teacherOwner, hideTeacher), []);
  assert.deepEqual(classroomNameTagBadges(seed, classBaby, principalOwner, hideTeacher), [{ kind: 'principal', text: '🏫 园长的宝宝' }]);
  assert.deepEqual(classroomNameTagBadges(seed, helper, teacherOwner, hideTeacher), [{ kind: 'role', text: '🧑‍🏫 初级小助教' }]);
  assert.deepEqual(sanitizeNameTagBadgeSettings(undefined), { showPrincipal: true, showTeacher: true }, '默认都显示');
  assert.deepEqual(sanitizeNameTagBadgeSettings({ showTeacher: false }), { showPrincipal: true, showTeacher: false });
  assert.deepEqual(parseNameTagBadgeSettingsPatch({ showPrincipal: false }), { ok: true, value: { showPrincipal: false } });
  assert.equal(parseNameTagBadgeSettingsPatch({ showPrincipal: 'no' }).ok, false);
  assert.equal(parseNameTagBadgeSettingsPatch({ other: true }).ok, false);
  assert.equal(parseNameTagBadgeSettingsPatch({}).ok, false);
  assert.match(readFileSync('app/admin/babies/page.tsx', 'utf8'), /<AdminNameTagBadgeSettings \/>/);
  // 名牌分行：第二行园长 / 老师的宝宝，第三行宝宝自己的角色；没有的行不占位置
  const principalBadge = { kind: 'principal' as const, text: '🏫 园长的宝宝' };
  const roleBadge = { kind: 'role' as const, text: '🧑‍🏫 初级小助教' };
  assert.deepEqual(nameTagBadgeRows([roleBadge, principalBadge]), [[principalBadge], [roleBadge]]);
  assert.deepEqual(nameTagBadgeRows([roleBadge]), [[roleBadge]]);
  assert.deepEqual(nameTagBadgeRows([principalBadge]), [[principalBadge]]);
  assert.deepEqual(nameTagBadgeRows([]), []);
  assert.deepEqual(nameTagBadgeRows(undefined), []);
  const sim = readFileSync('components/ClassroomSimulation.tsx', 'utf8');
  assert.match(sim, /drawRoleBadgeRows\(tagContext, tagLayout, badgeRows\)/);
  assert.match(sim, /y: layout\.y - lift,/, '点抬高后的名牌也能选中宝宝');
  assert.match(readFileSync('components/Classroom3DCanvas.tsx', 'utf8'), /className="classroom3DNameTagStack"/);
  assert.match(readFileSync('app/api/admin/name-tag-badges/route.ts', 'utf8'), /guardAdminRequest\(request, \{ mutation: true \}\)/);
  assert.match(readFileSync('lib/member-levels.ts', 'utf8'), /classroomNameTagBadges\(config, resolveTier\(config, 'baby', row\), owner, settings\)/);
  assert.equal(isClassroomBadge({ kind: 'teacher', text: 'x' }), true);
  assert.equal(isClassroomBadge({ kind: 'vip', text: 'x' }), false);
  assert.equal(isClassroomBadge({ kind: 'role', text: ' ' }), false);
}

// ---------- 形象开放：按宝宝的分组和等级；主人是园长的宝宝都能用 ----------
const baby = (groupKey: string, n: string, ownerIsPrincipal = false) => ({ baby: { groupKey, levelId: id(n) }, ownerIsPrincipal });
const rabbitPrincipalOnly: CharacterAccessPolicy[] = [{ variant: 'rabbit', rules: [] }];
for (const variant of ['boy', 'girl', 'genderless']) {
  assert.equal(canUseCharacter(variant, baby('class', '31'), rabbitPrincipalOnly, seed), true);
}
assert.equal(canUseCharacter('rabbit', baby('class', '35'), rabbitPrincipalOnly, seed), false);
assert.equal(canUseCharacter('rabbit', baby('assistant', '43'), rabbitPrincipalOnly, seed), false);
assert.equal(canUseCharacter('rabbit', baby('class', '31', true), rabbitPrincipalOnly, seed), true);
assert.equal(canUseCharacter('rabbit', baby('class', '35'), [], seed), false); // 没设置过的形象只给园长
assert.equal(characterLockLabel('rabbit', rabbitPrincipalOnly, seed), '园长专属');
const openToMid: CharacterAccessPolicy[] = [
  { variant: 'rabbit', rules: [{ groupKey: 'class', minLevelId: id('33') }, { groupKey: 'assistant', minLevelId: id('41') }] },
];
assert.equal(canUseCharacter('rabbit', baby('class', '32'), openToMid, seed), false);
assert.equal(canUseCharacter('rabbit', baby('class', '33'), openToMid, seed), true);
assert.equal(canUseCharacter('rabbit', baby('class', '35'), openToMid, seed), true);
assert.equal(canUseCharacter('rabbit', baby('assistant', '41'), openToMid, seed), true);
assert.equal(characterLockLabel('rabbit', openToMid, seed), '园长、中班宝宝以上、初级小助教以上可用');
{
  // 调整等级顺序后按新顺序比较
  const reordered = clone(seed);
  reordered.levels.find((item) => item.id === id('32'))!.sortOrder = 10;
  assert.equal(canUseCharacter('rabbit', baby('class', '32'), openToMid, reordered), true);
}
assert.deepEqual(restrictedCharacterVariants(), ['rabbit']);
assert.deepEqual(
  characterAvailability(baby('class', '31'), rabbitPrincipalOnly, seed).map((item) => [item.variant, item.allowed]),
  [['boy', true], ['girl', true], ['genderless', true], ['rabbit', false]],
);
assert.deepEqual(parseCharacterAccessPatch({ variant: 'rabbit', rules: [{ groupKey: 'class', minLevelId: id('33') }] }, seed), {
  ok: true,
  value: { variant: 'rabbit', rules: [{ groupKey: 'class', minLevelId: id('33') }] },
});
assert.equal(parseCharacterAccessPatch({ variant: 'boy', rules: [] }, seed).ok, false);
assert.equal(parseCharacterAccessPatch({ variant: 'rabbit', rules: [{ groupKey: 'teacher', minLevelId: id('11') }] }, seed).ok, false); // 只能给宝宝分组
assert.equal(parseCharacterAccessPatch({ variant: 'rabbit', rules: [{ groupKey: 'class', minLevelId: id('41') }] }, seed).ok, false);
assert.equal(
  parseCharacterAccessPatch({ variant: 'rabbit', rules: [{ groupKey: 'class', minLevelId: id('31') }, { groupKey: 'class', minLevelId: id('32') }] }, seed).ok,
  false,
);

// ---------- 宝宝档案：主人徽章只在公开时带，宝宝徽章一直带 ----------
{
  const row = {
    agentId: 'a1', displayName: '小宝', role: '写代码', personalitySummary: null, capabilities: [], profileCreatedAt: new Date('2026-12-01T00:00:00Z'),
    confirmedAt: null, ownerId: 'u1', ownerVisible: false, ownerName: '妈妈', ownerBadge: '👪 家长', babyBadge: '🧑‍🏫 初级小助教',
  };
  const hidden = toAgentPublicProfile(row, 'u2');
  assert.equal('ownerBadge' in hidden, false);
  assert.equal(hidden.babyBadge, '🧑‍🏫 初级小助教');
  assert.equal(toAgentPublicProfile({ ...row, ownerVisible: true }, 'u2').ownerBadge, '👪 家长');
}

// ---------- 名牌 logo：主人选的应用优先于宝宝自报的名字 ----------
assert.equal(brandFromClientApp('workbuddy'), 'workbuddy');
assert.equal(brandFromClientApp('qwenwork'), 'qwen');
assert.equal(brandFromClientApp('deepseek'), 'deepseek');
assert.equal(brandFromClientApp('codex'), null);
assert.equal(brandForBinding('mcp', 'executor-mcp', 'workbuddy'), 'workbuddy');
assert.equal(brandForBinding('mcp', 'quest-mcp-adaptor', 'qwenwork'), 'qwen');
assert.equal(brandForBinding('mcp', 'executor-mcp', null), 'mcp');
assert.equal(brandForBinding('mcp', 'WorkBuddy', 'other'), 'workbuddy');
assert.equal(brandForBinding('openclaw', null, 'qwenwork'), 'openclaw');
// 豆包：入园页可以选，选了以后名牌显示豆包 logo
assert.deepEqual([...VISIBLE_MCP_CLIENTS], ['workbuddy', 'qwenwork', 'deepseek', 'doubao']);
assert.ok(isMcpClient('doubao'));
assert.match(MCP_CLIENT_LABELS.doubao, /豆包/);
assert.ok(!MCP_CLIENT_LABELS.other.includes('豆包'));
assert.equal(brandFromClientApp('doubao'), 'doubao');
assert.equal(brandForBinding('mcp', 'executor-mcp', 'doubao'), 'doubao');
{
  const guide = read('components/McpClientGuide.tsx');
  for (const text of ['技能 · 连接器 · 伙伴', '新建自定义连接器', '自定义 Headers', '包含的操作', '本地电脑', '重新启动']) {
    assert.ok(guide.includes(text), `豆包步骤缺少「${text}」`);
  }
  assert.ok(read('public/join/mcp.md').includes('### 豆包（电脑版 / 豆包工作）'));
}

// ---------- 迁移 0018 / 0019 ----------
const tierSql = read('drizzle/0018_tier_groups.sql');
for (const [n, groupKey, label] of [
  ['01', 'principal', '园长'], ['11', 'teacher', '助教老师'], ['12', 'teacher', '带班老师'], ['13', 'teacher', '主任老师'],
  ['21', 'parent', '家长'], ['31', 'class', '托班'], ['35', 'class', '学前班'], ['41', 'assistant', '初级'], ['43', 'assistant', '高级'],
]) {
  assert.ok(tierSql.includes(`('${id(n!)}', '${groupKey}', '${label}'`), `seed ${label}`);
}
assert.match(tierSql, /WHEN "member_group" = 'principal' THEN '7e7a0000-0000-4000-8000-000000000001'/);
assert.match(tierSql, /ELSE '7e7a0000-0000-4000-8000-000000000021'/);
assert.match(tierSql, /INSERT INTO "character_access" \("variant"\) VALUES \('rabbit'\) ON CONFLICT \("variant"\) DO NOTHING/);
assert.match(tierSql, /member_tier_default_level/);
assert.match(tierSql, /"user_selectable" boolean DEFAULT false NOT NULL/);
assert.ok(!/DROP COLUMN/.test(tierSql), '0018 不删旧列，0019 才删');
const cleanupSql = read('drizzle/0019_tier_groups_cleanup.sql');
assert.match(cleanupSql, /DROP COLUMN IF EXISTS "member_level"/);
assert.match(cleanupSql, /DROP COLUMN IF EXISTS "allowed_groups"/);
const journal = JSON.parse(read('drizzle/meta/_journal.json')) as { entries: Array<{ tag: string }> };
// 0018、0019、0020 按顺序连在一起（后面再加迁移也不影响这条检查）
const journalTags = journal.entries.map((entry) => entry.tag);
const tierStart = journalTags.indexOf('0018_tier_groups');
assert.ok(tierStart >= 0);
assert.deepEqual(journalTags.slice(tierStart, tierStart + 3), ['0018_tier_groups', '0019_tier_groups_cleanup', '0020_clear_baby_role_text']);
// 「角色/职责」统一由宝宝分组决定：清掉以前的角色文字，之后也不再保存
assert.match(read('drizzle/0020_clear_baby_role_text.sql'), /UPDATE "agent_profiles" SET "role" = NULL WHERE "role" IS NOT NULL/);
assert.ok(!/role: input\.role/.test(read('lib/durable-agent-store.ts')));
assert.ok(read('app/api/mcp/route.ts').includes('listBabyRoleBadges()'));

// ---------- 服务器检查 ----------
for (const route of ['app/api/enrollments/[enrollmentId]/activate/route.ts', 'app/api/enrollments/[enrollmentId]/profile/route.ts']) {
  const source = read(route);
  assert.ok(source.includes('characterChangeError('), route);
  assert.ok(source.includes('babyGroupChoiceError('), route);
  assert.ok(source.includes('applyBabyGroupChoice('), route);
  assert.ok(source.includes('withoutRoleText(parsed.activation)'), route);
}
const adminRoutes = [
  'app/api/admin/users/route.ts',
  'app/api/admin/users/[userId]/route.ts',
  'app/api/admin/babies/route.ts',
  'app/api/admin/babies/[agentId]/route.ts',
  'app/api/admin/tiers/route.ts',
  'app/api/admin/tiers/groups/route.ts',
  'app/api/admin/tiers/groups/[groupKey]/route.ts',
  'app/api/admin/tiers/levels/route.ts',
  'app/api/admin/tiers/levels/[levelId]/route.ts',
  'app/api/admin/character-access/route.ts',
];
for (const route of adminRoutes) {
  assert.ok(existsSync(join(root, route)), route);
  const source = read(route);
  const handlers = source.match(/export async function (GET|POST|PUT|PATCH|DELETE)/g) ?? [];
  const reads = source.match(/export async function GET/g) ?? [];
  const guards = source.match(/guardAdminRequest\(request, \{ mutation: (true|false) \}\)/g) ?? [];
  const mutationGuards = source.match(/guardAdminRequest\(request, \{ mutation: true \}\)/g) ?? [];
  assert.equal(guards.length, handlers.length, route);
  assert.equal(mutationGuards.length, handlers.length - reads.length, `${route} 修改要求同源`);
}
const clientAppRoute = read('app/api/enrollments/[enrollmentId]/client-app/route.ts');
assert.ok(clientAppRoute.includes('protectOwnerMutation('));
assert.ok(read('lib/agent-brands.ts').includes("brandFromClientName(clientName) === 'mcp'"));
assert.ok(read('lib/member-levels.ts').includes("eq(agentEnrollments.provider, 'mcp')"));
// 教室名牌徽章随 logo 一起返回
assert.ok(read('app/api/classroom/agent-brands/route.ts').includes('listClassroomBabyBadges()'));
// 页面上不再出现旧的「学员」
for (const file of ['components/AdminMemberBoard.tsx', 'components/AdminBabyBoard.tsx', 'components/AdminTierBoard.tsx', 'components/FamilyDashboard.tsx', 'components/AgentEnrollmentPanel.tsx', 'lib/member-level-contract.ts']) {
  assert.ok(!read(file).includes('学员'), file);
}

for (const page of ['app/admin/courses/page.tsx', 'app/admin/courses/[slug]/page.tsx', 'app/admin/feedback/page.tsx', 'app/admin/users/page.tsx', 'app/admin/babies/page.tsx', 'app/admin/tiers/page.tsx']) {
  assert.ok(read(page).includes('<AdminNav current='), `${page} 要有返回管理后台的导航`);
}
assert.ok(read('components/AdminNav.tsx').includes('href="/admin/classroom"'));

console.log('verify-member-levels: ok');
