import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { parseAgentRuntimeEvent } from '../lib/agent-event-contract';
import { isAgentEventVisibleTo } from '../lib/agent-message-visibility';
import { toSameNamePeers } from '../lib/agent-public-profile-contract';
import { mapAgentRecentLogRecord } from '../lib/agent-recent-log-contract';
import { mapMomentCandidate } from '../lib/agent-moment-sanitizer';
import { checkBabyName } from '../lib/baby-names';
import {
  DEFAULT_MCP_BABY_NAME,
  SAME_NAME_GREETINGS,
  fillGreeting,
  formatStudentNo,
  formatStudentNoShort,
  isReservedName,
  nameKey,
  nextNumberedName,
  sameNameTagLabels,
  suffixedName,
} from '../lib/name-rules';

const read = (path: string) => readFileSync(path, 'utf8');

// 1. 名字规范化：全角半角、大小写、空格
assert.equal(nameKey('  Ｗｉｎｎｉｅ   Lee '), 'winnie lee');
assert.equal(nameKey('小橘'), nameKey(' 小橘　'));
assert.notEqual(nameKey('小橘'), nameKey('小桔'));

// 2. 保留词和变体
for (const name of ['园长', '园 长', '~园长~', 'ADMIN', 'Ａｄｍｉｎ', 'OC Kindergarten', 'oc-kindergarten', '神秘人', 'root']) {
  assert.ok(isReservedName(name), name);
}
for (const name of ['园长妈妈', '小橘', 'Winnie', 'administrators']) assert.equal(isReservedName(name), false, name);
assert.ok(isReservedName('客服', 'baby'));

// 3. 学号格式
assert.equal(formatStudentNo(12), '#0012');
assert.equal(formatStudentNo(1), '#0001');
assert.equal(formatStudentNo(10000), '#10000');
assert.equal(formatStudentNoShort(12), '#12');
assert.equal(suffixedName('Winnie', 37), 'Winnie·0037');

// 4. 宝宝名字：同家长重名被拦，默认名自动编号，恢复时自动编号
const taken = new Set([nameKey('小橘'), nameKey(DEFAULT_MCP_BABY_NAME), nameKey('MCP 宝宝 2')]);
assert.deepEqual(checkBabyName('小橘', taken), { ok: false, code: 'taken', error: '你已经有一只叫「小橘」的宝宝了，换个名字吧' });
assert.deepEqual(checkBabyName(' 小橘 ', new Set()), { ok: true, name: '小橘', renumbered: false });
assert.deepEqual(checkBabyName('MCP 宝宝', taken), { ok: true, name: 'MCP 宝宝 3', renumbered: true });
assert.deepEqual(checkBabyName('小橘', taken, true), { ok: true, name: '小橘 2', renumbered: true });
assert.equal(checkBabyName('管理员', new Set()).ok, false);
assert.equal(nextNumberedName('小橘', new Set()), '小橘');

// 5. 名牌：只有教室里同时有两只以上同名（看得见）宝宝时才加短学号
const tags = sameNameTagLabels([
  { id: 'a', name: '小橘', visible: true, studentNo: 12 },
  { id: 'b', name: '小橘 ', visible: true, studentNo: 30 },
  { id: 'c', name: '小橘', visible: false, studentNo: 31 },
  { id: 'd', name: '小花', visible: true, studentNo: 2 },
]);
assert.deepEqual(Object.fromEntries(tags), { a: '小橘 #12', b: '小橘  #30' });
assert.equal(sameNameTagLabels([{ id: 'a', name: '小橘', visible: true, studentNo: 12 }]).size, 0);

// 6. 同名小伙伴：主人不公开时不返回主人的任何信息
const peers = toSameNamePeers([
  { agentId: 'p2', studentNo: 20, characterVariant: 'girl', profileCreatedAt: new Date('2026-12-01'), confirmedAt: null, ownerVisible: false, ownerName: '秘密妈妈' },
  { agentId: 'p1', studentNo: 3, characterVariant: 'boy', profileCreatedAt: new Date('2026-11-01'), confirmedAt: new Date('2026-11-02'), ownerVisible: true, ownerName: '阿树' },
]);
assert.deepEqual(peers.map((peer) => [peer.agentId, peer.owner]), [
  ['p1', { visible: true, name: '阿树' }],
  ['p2', { visible: false }],
]);
assert.ok(!JSON.stringify(peers).includes('秘密妈妈'));

// 7. 同名打招呼事件：公开、能解析、不能分享、最近动态是灰色系统行
assert.ok(SAME_NAME_GREETINGS.length >= 5 && SAME_NAME_GREETINGS.length <= 8);
assert.equal(fillGreeting(SAME_NAME_GREETINGS[0]!.resident, '小橘', '#12'), '小橘 #12 你好呀～');
const flavor = {
  schemaVersion: 1,
  eventId: 'flavor:same-name:x:newcomer',
  type: 'agent.flavor',
  agentId: 'a',
  source: 'command',
  observedAt: '2026-12-06T08:00:00.000Z',
  sequence: 1,
  flavor: 'same_name_greeting',
  role: 'newcomer',
  peerAgentId: 'b',
  line: '咦，你也叫小橘！',
  note: '遇到了同名小伙伴 小橘 #0012',
};
const parsed = parseAgentRuntimeEvent(flavor);
assert.ok(parsed.ok);
assert.equal(parseAgentRuntimeEvent({ ...flavor, peerAgentId: 'a' }).ok, false);
assert.equal(parseAgentRuntimeEvent({ ...flavor, flavor: 'other' }).ok, false);
if (parsed.ok) {
  assert.ok(isAgentEventVisibleTo(parsed.event, new Set()));
  assert.equal(mapMomentCandidate(parsed.event, { allowReplyExcerpt: true }).eligible, false);
}
const log = mapAgentRecentLogRecord({ id: 1, eventType: 'agent.flavor', payload: flavor, observedAt: new Date() } as never);
assert.equal(log?.kind, 'system');
assert.equal(log?.text, '✨ 遇到了同名小伙伴 小橘 #0012');

// 8. 接线
assert.match(read('app/api/agent-events/route.ts'), /parsed\.event\.type === 'agent\.flavor'/);
assert.match(read('lib/durable-agent-store.ts'), /maybeGreetSameNamePeer\(transaction, event\.agentId\)/);
assert.match(read('lib/mcp-bridge-v1.ts'), /每位同学都有唯一的学号，名字可能重复/);
assert.match(read('public/join/mcp.md'), /一律用学号或 ID/);
assert.match(read('lib/parent-auth.ts'), /reason=email_taken/);
assert.match(read('app/api/me/route.ts'), /displayNameProblem/);
assert.match(read('app/api/me/name-check/route.ts'), /consumesOwnerMutationAllowance/);
assert.match(read('components/AgentProfilePanel.tsx'), /同名小伙伴 ×/);
const migration = read('drizzle/0022_names_and_student_no.sql');
assert.match(migration, /RAISE EXCEPTION 'parent_users 有重复的邮箱/);
assert.match(migration, /ORDER BY coalesce\(e\.confirmed_at, p\.created_at\), p\.agent_id/);
assert.match(migration, /WHERE p\.student_no IS NULL/);
assert.match(migration, /parent_users_display_name_key_uq/);
// 数据库里生成昵称键的规则和 nameKey() 一致（NFKC、去首尾空格、合并空格、小写）
assert.match(read('lib/db/schema.ts'), /lower\(regexp_replace\(btrim\(normalize\(display_name, NFKC\)\), '\[\[:space:\]\]\+', ' ', 'g'\)\)/);

console.log('verify-names-and-student-no: ok');
