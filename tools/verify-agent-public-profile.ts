import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { AGENT_BRAND_ICONS } from '../lib/agent-brand';
import { parseAgentActivation } from '../lib/agent-enrollment-contract';
import {
  OWNER_MYSTERY_NAME,
  OWNER_VISIBILITY_TIP,
  daysSinceEnrolled,
  parseOwnerVisibilityPatch,
  toAgentPublicProfile,
  type AgentPublicProfileRow,
} from '../lib/agent-public-profile-contract';
import { DEFAULT_UI_SETTINGS, sanitizeUiSettings } from '../lib/classroom-ui-settings';
import {
  GAIT_WHEEL_RADIUS,
  SMOOTH_CHARACTER_GLB_URLS,
  gaitArmPhase,
  gaitHopPhase,
} from '../lib/classroom-3d-layout';

const root = process.cwd();
const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const base: AgentPublicProfileRow = {
  agentId: 'agent-1',
  displayName: '小龙虾',
  role: '  办公助理 ',
  personalitySummary: null,
  capabilities: ['做表格', '', 3, ' 写周报 '],
  profileCreatedAt: new Date('2026-12-01T02:00:00Z'),
  confirmedAt: new Date('2026-12-02T03:00:00Z'),
  ownerId: OWNER,
  ownerVisible: false,
  ownerName: '小明妈妈',
};

// 默认不公开：别人和未登录的人都只看到神秘人，拿不到主人名字和公开设置。
for (const viewer of [null, OTHER]) {
  const profile = toAgentPublicProfile(base, viewer);
  assert.deepEqual(profile.owner, { visible: false });
  assert.equal(profile.isMine, false);
  assert.equal('ownerVisible' in profile, false);
  assert.ok(!JSON.stringify(profile).includes('小明妈妈'));
  assert.ok(!JSON.stringify(profile).includes(OWNER));
}
// 主人没公开时不带身份徽章；公开时带（徽章由服务器按等级配置算好）。
assert.equal('ownerBadge' in toAgentPublicProfile({ ...base, ownerBadge: '🏫 园长' }, OTHER), false);
assert.equal(toAgentPublicProfile({ ...base, ownerVisible: true, ownerBadge: '🏫 园长' }, OTHER).ownerBadge, '🏫 园长');
assert.equal(toAgentPublicProfile({ ...base, ownerVisible: true, ownerBadge: '🍎 老师 · 带班老师' }, OTHER).ownerBadge, '🍎 老师 · 带班老师');
assert.equal(toAgentPublicProfile({ ...base, babyBadge: '🎒 托班宝宝' }, OTHER).babyBadge, '🎒 托班宝宝');
// 主人允许公开：别人看到昵称。
assert.deepEqual(toAgentPublicProfile({ ...base, ownerVisible: true }, OTHER).owner, { visible: true, name: '小明妈妈' });
assert.deepEqual(toAgentPublicProfile({ ...base, ownerVisible: true }, null).owner, { visible: true, name: '小明妈妈' });
// 主人自己看：看到自己名字，并知道当前是否公开。
{
  const mine = toAgentPublicProfile(base, OWNER);
  assert.equal(mine.isMine, true);
  assert.equal(mine.ownerVisible, false);
  assert.deepEqual(mine.owner, { visible: true, name: '小明妈妈' });
}
// 没有入园记录 / 没有主人 / 昵称为空：神秘人。
assert.deepEqual(toAgentPublicProfile({ ...base, ownerVisible: null, ownerId: null, ownerName: null }, OTHER).owner, { visible: false });
assert.deepEqual(toAgentPublicProfile({ ...base, ownerVisible: true, ownerName: '   ' }, OTHER).owner, { visible: false });
// 入园日期优先用主人确认入园的时间，没有就用档案创建时间；资料做清洗。
{
  const profile = toAgentPublicProfile(base, null);
  assert.equal(profile.enrolledAt, '2026-12-02T03:00:00.000Z');
  assert.equal(toAgentPublicProfile({ ...base, confirmedAt: null }, null).enrolledAt, '2026-12-01T02:00:00.000Z');
  assert.equal(profile.role, '办公助理');
  assert.equal('personalitySummary' in profile, false);
  assert.deepEqual(profile.capabilities, ['做表格', '写周报']);
}
assert.equal(daysSinceEnrolled('2026-12-06T00:00:00Z', new Date('2026-12-06T10:00:00Z')), 1);
assert.equal(daysSinceEnrolled('2026-12-01T00:00:00Z', new Date('2026-12-06T10:00:00Z')), 6);
// 按日历天：前一天晚上入园，第二天一早就是第 2 天（不足 24 小时也算）
assert.equal(daysSinceEnrolled(new Date(2026, 11, 5, 23, 0).toISOString(), new Date(2026, 11, 6, 8, 0)), 2);
assert.equal(daysSinceEnrolled(new Date(2026, 11, 6, 9, 0).toISOString(), new Date(2026, 11, 6, 8, 0)), 1);
assert.equal(OWNER_MYSTERY_NAME, '神秘人');
assert.ok(OWNER_VISIBILITY_TIP.includes('昵称') && OWNER_VISIBILITY_TIP.includes('神秘人'));

// 修改开关：只接受 { ownerVisible: boolean }。
assert.deepEqual(parseOwnerVisibilityPatch({ ownerVisible: true }), { ok: true, ownerVisible: true });
assert.equal(parseOwnerVisibilityPatch({ ownerVisible: 'yes' }).ok, false);
assert.equal(parseOwnerVisibilityPatch({ ownerVisible: true, extra: 1 }).ok, false);
assert.equal(parseOwnerVisibilityPatch(null).ok, false);

// 确认入园：ownerVisible 可选；不传就不带（编辑资料时保持原样），类型不对拒绝。
{
  const draft = { displayName: '小龙虾', characterVariant: 'boy' };
  const absent = parseAgentActivation(draft);
  assert.ok(absent.ok && !('ownerVisible' in absent.activation));
  const on = parseAgentActivation({ ...draft, ownerVisible: true });
  assert.ok(on.ok && on.activation.ownerVisible === true);
  assert.equal(parseAgentActivation({ ...draft, ownerVisible: 'true' }).ok, false);
}

// 数据库：新列默认不公开。
const migration = readdirSync(join(root, 'drizzle')).find((name) => name.includes('agent_owner_visible'));
assert.ok(migration);
assert.match(readFileSync(join(root, 'drizzle', migration!), 'utf8'), /"owner_visible" boolean DEFAULT false NOT NULL/);

// 接口：档案谁都能看但不缓存；修改开关要登录、同源、限频、只能改自己的。
const profileRoute = readFileSync(join(root, 'app/api/classroom/agents/[agentId]/profile/route.ts'), 'utf8');
assert.ok(profileRoute.includes("'Cache-Control': 'no-store'"));
const visibilityRoute = readFileSync(join(root, 'app/api/enrollments/[enrollmentId]/owner-visibility/route.ts'), 'utf8');
assert.ok(visibilityRoute.includes('authenticatedParentUserId()'));
assert.ok(visibilityRoute.includes('protectOwnerMutation('));
const serverLib = readFileSync(join(root, 'lib/agent-public-profile.ts'), 'utf8');
assert.ok(serverLib.includes('eq(agentEnrollments.parentUserId, parentUserId)'));
assert.ok(serverLib.includes('isNull(agentProfiles.archivedAt)'));

// 界面设置：透明度有上下限，坏数据回到默认。
assert.deepEqual(sanitizeUiSettings(null), DEFAULT_UI_SETTINGS);
assert.deepEqual(
  sanitizeUiSettings({ panelBackgroundAlpha: 0, panelTextAlpha: 0.1, nameTag2DScale: 0.1, nameTag3DScale: 9 }),
  { panelBackgroundAlpha: 0.2, panelTextAlpha: 0.5, nameTag2DScale: 0.8, nameTag3DScale: 2, characterStyle3D: 'smooth' },
);
assert.deepEqual(
  sanitizeUiSettings({ panelBackgroundAlpha: 0.634, panelTextAlpha: 3, nameTag3DScale: 1.456 }),
  { panelBackgroundAlpha: 0.63, panelTextAlpha: 1, nameTag2DScale: 1, nameTag3DScale: 1.46, characterStyle3D: 'smooth' },
);
assert.deepEqual(sanitizeUiSettings({ panelBackgroundAlpha: 'x' }), DEFAULT_UI_SETTINGS);
// 走路节奏接近现实：宝宝平时约 1.1 米/秒时，每秒跳 1.5–2.5 下，手臂每秒摆 0.8–1.5 个来回
{
  const wheelPerSecond = 1.1 / GAIT_WHEEL_RADIUS;
  const hopsPerSecond = gaitHopPhase(wheelPerSecond) / Math.PI;
  const armCyclesPerSecond = gaitArmPhase(wheelPerSecond) / (Math.PI * 2);
  assert.ok(hopsPerSecond >= 1.5 && hopsPerSecond <= 2.5, `hops/s ${hopsPerSecond}`);
  assert.ok(armCyclesPerSecond >= 0.8 && armCyclesPerSecond <= 1.5, `arm cycles/s ${armCyclesPerSecond}`);
}
// 3D 宝宝风格：默认细腻平滑，选过像素块的保留，其他值回到默认
assert.equal(DEFAULT_UI_SETTINGS.characterStyle3D, 'smooth');
assert.equal(sanitizeUiSettings({ characterStyle3D: 'voxel' }).characterStyle3D, 'voxel');
assert.equal(sanitizeUiSettings({ characterStyle3D: 'fancy' }).characterStyle3D, 'smooth');
{
  assert.deepEqual(Object.keys(SMOOTH_CHARACTER_GLB_URLS).sort(), ['boy', 'genderless', 'girl']);
  for (const url of Object.values(SMOOTH_CHARACTER_GLB_URLS)) {
    assert.ok(url && existsSync(`public${url}`), `平滑模型文件不存在：${url}`);
  }
}

// 名牌 logo：文件都在，SVG 带明确宽高（2D 画布要用），不含脚本或外链。
for (const icon of Object.values(AGENT_BRAND_ICONS)) {
  const file = join(root, 'public', icon);
  assert.ok(existsSync(file), icon);
  if (icon.endsWith('.svg')) {
    const svg = readFileSync(file, 'utf8');
    assert.match(svg, /^<svg width="\d+" height="\d+"/, icon);
    assert.doesNotMatch(svg, /<script|href=|\son[a-z]+=|<image|foreignObject/i, icon);
  }
}

console.log('verify-agent-public-profile: ok');
