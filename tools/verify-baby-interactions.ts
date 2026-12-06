import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { parseAgentRuntimeEvent } from '../lib/agent-event-contract';
import {
  DEFAULT_INTERACTION_SETTINGS,
  DEFAULT_OWNER_INTERACTION_PREFS,
  INTERACTION_KINDS,
  INTERACTION_KIND_SPECS,
  fillInteractionText,
  interactionOpenBlockedReason,
  interactionVisibility,
  parseInteractionRequest,
  parseInteractionSettingsPatch,
  parseOwnerInteractionPrefsPatch,
  sanitizeInteractionSettings,
} from '../lib/agent-interaction-contract';
import { isAgentEventVisibleTo } from '../lib/agent-message-visibility';
import { mapAgentRecentLogRecord } from '../lib/agent-recent-log-contract';

const read = (path: string) => readFileSync(path, 'utf8');

// 1. 五种互动，现在都是动画和气泡
assert.deepEqual([...INTERACTION_KINDS], ['greet', 'highfive', 'hug', 'ask', 'play']);
assert.deepEqual(
  INTERACTION_KINDS.map((kind) => `${INTERACTION_KIND_SPECS[kind].icon}${INTERACTION_KIND_SPECS[kind].label}`),
  ['👋打招呼', '✋击掌', '🤗抱抱', '🙋请教问题', '🧸一起玩'],
);
assert.ok(INTERACTION_KINDS.every((kind) => INTERACTION_KIND_SPECS[kind].category === 'animation'));
assert.equal(fillInteractionText(INTERACTION_KIND_SPECS.greet.notice, '小明宝', '小红宝'), '小明宝 向 小红宝 打招呼');
assert.equal(fillInteractionText('{target}', 'a', 'x'.repeat(40)), `${'x'.repeat(24)}…`);

// 2. 可见范围：动画默认公开，AI 默认只有双方；任何一方关掉就只有双方
assert.deepEqual(DEFAULT_OWNER_INTERACTION_PREFS, { animationPublic: true, aiPublic: false });
const pub = DEFAULT_OWNER_INTERACTION_PREFS;
const shy = { animationPublic: false, aiPublic: false };
const open = { animationPublic: true, aiPublic: true };
assert.equal(interactionVisibility('animation', pub, pub), 'public');
assert.equal(interactionVisibility('animation', pub, shy), 'participants');
assert.equal(interactionVisibility('animation', shy, pub), 'participants');
assert.equal(interactionVisibility('ai', pub, pub), 'participants');
assert.equal(interactionVisibility('ai', open, open), 'public');
assert.equal(interactionVisibility('ai', open, pub), 'participants');
assert.deepEqual(parseOwnerInteractionPrefsPatch({ animationPublic: false }), { ok: true, value: { animationPublic: false } });
assert.equal(parseOwnerInteractionPrefsPatch({}).ok, false);
assert.equal(parseOwnerInteractionPrefsPatch({ animationPublic: 'no' }).ok, false);
assert.equal(parseOwnerInteractionPrefsPatch({ other: true }).ok, false);

// 3. 全站开关：默认关；老师默认不能开放
assert.deepEqual(DEFAULT_INTERACTION_SETTINGS, { enabled: false, teachersCanOpen: false });
assert.deepEqual(sanitizeInteractionSettings(null), { enabled: false, teachersCanOpen: false });
assert.deepEqual(sanitizeInteractionSettings({ enabled: 'yes', teachersCanOpen: true }), { enabled: false, teachersCanOpen: true });
assert.deepEqual(parseInteractionSettingsPatch({ enabled: true }), { ok: true, value: { enabled: true } });
assert.equal(parseInteractionSettingsPatch({ enabled: 1 }).ok, false);
assert.equal(parseInteractionSettingsPatch({ hack: true }).ok, false);
const on = { enabled: true, teachersCanOpen: false };
assert.match(interactionOpenBlockedReason('principal', DEFAULT_INTERACTION_SETTINGS) ?? '', /园长或老师来开启/);
assert.equal(interactionOpenBlockedReason('principal', on), null);
assert.match(interactionOpenBlockedReason('teacher', on) ?? '', /允许老师开放互动/);
assert.equal(interactionOpenBlockedReason('teacher', { enabled: true, teachersCanOpen: true }), null);
assert.match(interactionOpenBlockedReason('student', on) ?? '', /只有园长和老师/);
assert.match(interactionOpenBlockedReason(null, on) ?? '', /只有园长和老师/);

// 4. 发起请求校验
assert.deepEqual(parseInteractionRequest({ actorAgentId: 'a-1', targetAgentId: 'b-2', kind: 'hug' }), {
  ok: true,
  value: { actorAgentId: 'a-1', targetAgentId: 'b-2', kind: 'hug' },
});
assert.equal(parseInteractionRequest({ actorAgentId: 'a', targetAgentId: 'a', kind: 'hug' }).ok, false);
assert.equal(parseInteractionRequest({ actorAgentId: 'a', targetAgentId: 'b', kind: 'kiss' }).ok, false);
assert.equal(parseInteractionRequest({ actorAgentId: 'a', targetAgentId: 'b', kind: 'hug', extra: 1 }).ok, false);
assert.equal(parseInteractionRequest({ actorAgentId: '../x', targetAgentId: 'b', kind: 'hug' }).ok, false);

// 5. 事件：能解析；只有双方的互动只推给双方主人
const event = {
  schemaVersion: 1,
  eventId: 'interaction:1:actor',
  type: 'agent.interaction',
  agentId: 'a',
  source: 'command',
  observedAt: '2026-12-06T08:00:00.000Z',
  sequence: 3,
  interactionId: '1',
  role: 'actor',
  kind: 'greet',
  actorAgentId: 'a',
  targetAgentId: 'b',
  actorLine: '👋 你好呀，B！',
  targetLine: '👋 你好，A！',
  notice: 'A 向 B 打招呼',
  visibility: 'participants',
};
const parsed = parseAgentRuntimeEvent(event);
assert.ok(parsed.ok);
assert.equal(parseAgentRuntimeEvent({ ...event, role: 'target' }).ok, false, 'role=target 时 agentId 必须是对方');
assert.equal(parseAgentRuntimeEvent({ ...event, kind: 'kiss' }).ok, false);
assert.equal(parseAgentRuntimeEvent({ ...event, visibility: 'everyone' }).ok, false);
assert.equal(parseAgentRuntimeEvent({ ...event, notice: 'x'.repeat(121) }).ok, false);
if (parsed.ok) {
  assert.equal(isAgentEventVisibleTo(parsed.event, new Set()), false);
  assert.equal(isAgentEventVisibleTo(parsed.event, new Set(['a'])), true);
  assert.equal(isAgentEventVisibleTo(parsed.event, new Set(['b'])), true);
  assert.equal(isAgentEventVisibleTo(parsed.event, new Set(['c'])), false);
}
const publicParsed = parseAgentRuntimeEvent({ ...event, visibility: 'public' });
assert.ok(publicParsed.ok && isAgentEventVisibleTo(publicParsed.event, new Set()));

// 6. 最近动态里显示
const logItem = mapAgentRecentLogRecord({ id: 9, eventType: 'agent.interaction', payload: event, observedAt: new Date('2026-12-06T08:00:00Z') } as never);
assert.equal(logItem?.category, 'peer');
assert.equal(logItem?.visibility, 'private');
assert.equal(logItem?.text, 'A 向 B 打招呼');

// 7. 接线：Runtime 不能上报互动；接口有登录 / 同源 / 管理员保护；迁移幂等
assert.match(read('app/api/agent-events/route.ts'), /parsed\.event\.type === 'agent\.interaction'/);
assert.match(read('app/api/classroom/interactions/route.ts'), /protectOwnerMutation\(request, parentUserId, 'interaction'\)/);
assert.match(read('app/api/me/interactions/route.ts'), /protectOwnerMutation/);
assert.match(read('app/api/enrollments/[enrollmentId]/interaction/route.ts'), /protectOwnerMutation/);
assert.match(read('app/api/admin/interaction-settings/route.ts'), /guardAdminRequest\(request, \{ mutation: true \}\)/);
assert.match(read('app/api/classroom/agent-brands/route.ts'), /listInteractiveAgentIds/);
const migration = read('drizzle/0021_baby_interactions.sql');
assert.equal((migration.match(/ADD COLUMN IF NOT EXISTS/g) ?? []).length, 3);
assert.match(migration, /"interaction_open" boolean DEFAULT false NOT NULL/);
assert.match(migration, /"interaction_animation_public" boolean DEFAULT true NOT NULL/);
assert.match(migration, /"interaction_ai_public" boolean DEFAULT false NOT NULL/);
// 教室：互动菜单、走过去再反应、跳一跳
const sim = read('components/ClassroomSimulation.tsx');
assert.match(sim, /label: '互动'/);
assert.match(sim, /playInteraction\(event\)/);
assert.match(sim, /emoteLift2D\(agent\)/);
assert.match(read('components/Classroom3DCanvas.tsx'), /agent\.emoteUntil/);
assert.match(read('components/FamilyInteractionSettings.tsx'), /需要先找<strong>园长或老师<\/strong>来开启/);
assert.match(read('docs/product/baby-interactions-ai-todo.md'), /AI 对话互动/);

console.log('verify-baby-interactions: ok');
