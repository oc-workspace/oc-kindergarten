import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  AGENT_RECENT_LOG_TEXT_MAX,
  AGENT_RECENT_LOG_WINDOW_HOURS,
  agentRecentLogHeardTitle,
  agentRecentLogWindowStart,
  isAgentRecentLogUnreadCandidate,
  mapAgentRecentLogRecord,
  parseAgentRecentLogQuery,
} from '../lib/agent-recent-log-contract';
import type { AgentMessageOrigin } from '../lib/agent-event-contract';

const observedAt = '2026-12-06T09:15:00.000Z';
const base = {
  schemaVersion: 1,
  agentId: 'agent-log',
  source: 'openclaw',
  observedAt,
  sequence: 1,
} as const;

function message(id: number, extra: Record<string, unknown>) {
  return mapAgentRecentLogRecord({
    id,
    eventType: 'agent.message',
    observedAt,
    payload: { ...base, eventId: `log-${id}`, type: 'agent.message', ...extra },
  });
}

// 宝宝对主人说的话：仅主人可见（虚线），算未读
const said = message(1, { direction: 'outgoing', content: '  报告写好啦，放在桌面了  ' });
assert.deepEqual(said, {
  cursor: '1',
  at: observedAt,
  kind: 'said',
  category: 'chat',
  visibility: 'private',
  title: '对你说',
  text: '报告写好啦，放在桌面了',
  tone: 'positive',
});
assert.equal(isAgentRecentLogUnreadCandidate(said!), true);

// 公开消息：实线，归到「宝宝互动」
const publicSaid = message(2, { direction: 'outgoing', content: '一起搭积木吗？', visibility: 'public' });
assert.equal(publicSaid?.kind, 'said');
assert.equal(publicSaid?.category, 'peer');
assert.equal(publicSaid?.visibility, 'public');
assert.equal(publicSaid?.title, '在教室里说');

// 主人发给宝宝的话：显示但不算未读
const heard = message(3, { direction: 'incoming', content: '帮我写份周报' });
assert.equal(heard?.kind, 'heard');
assert.equal(heard?.title, '主人对它说');
assert.equal(isAgentRecentLogUnreadCandidate(heard!), false);

// 称呼与教室提示一致
assert.equal(agentRecentLogHeardTitle(undefined), '主人对它说');
assert.equal(
  agentRecentLogHeardTitle({ conversationType: 'group', senderRole: 'member', senderName: '小明' } as unknown as AgentMessageOrigin),
  '群聊里小明对它说',
);
assert.equal(
  agentRecentLogHeardTitle({ conversationType: 'group', senderRole: 'owner' } as unknown as AgentMessageOrigin),
  '群聊里主人对它说',
);

// 入口允许的最长消息（280 字）完整显示，不截断
const long = message(4, { direction: 'outgoing', content: '长'.repeat(AGENT_RECENT_LOG_TEXT_MAX) });
assert.equal(Array.from(long!.text).length, AGENT_RECENT_LOG_TEXT_MAX);
assert.equal(long!.text.endsWith('…'), false);

// 换活动：灰色系统行
const state = mapAgentRecentLogRecord({
  id: 5,
  eventType: 'agent.state',
  observedAt,
  payload: {
    ...base,
    eventId: 'log-5',
    type: 'agent.state',
    state: 'researching',
    taskSummary: '读资料',
  },
});
assert.equal(state?.kind, 'system');
assert.equal(state?.category, 'activity');
assert.equal(state?.visibility, null);
assert.equal(state?.title, '开始阅读活动');

// 读不懂的记录不显示
assert.equal(mapAgentRecentLogRecord({ id: 6, eventType: 'agent.message', observedAt, payload: { nope: true } }), null);
assert.equal(
  mapAgentRecentLogRecord({
    id: 7,
    eventType: 'agent.state',
    observedAt,
    payload: { ...base, eventId: 'log-7', type: 'agent.message', direction: 'outgoing', content: '类型对不上' },
  }),
  null,
);

// 查询参数
assert.deepEqual(parseAgentRecentLogQuery(new URLSearchParams()), { ok: true, limit: 40 });
assert.deepEqual(parseAgentRecentLogQuery(new URLSearchParams('cursor=12&limit=5')), { ok: true, cursor: 12, limit: 5 });
assert.equal(parseAgentRecentLogQuery(new URLSearchParams('cursor=abc')).ok, false);
assert.equal(parseAgentRecentLogQuery(new URLSearchParams('limit=101')).ok, false);
assert.equal(parseAgentRecentLogQuery(new URLSearchParams('limit=0')).ok, false);

// 默认窗口 24 小时
assert.equal(AGENT_RECENT_LOG_WINDOW_HOURS, 24);
assert.equal(
  agentRecentLogWindowStart(new Date(observedAt)).toISOString(),
  '2026-12-05T09:15:00.000Z',
);

// 服务器端只给主人本人看：按主人、未归档过滤，限定时间窗口
const librarySource = readFileSync(join(process.cwd(), 'lib/agent-recent-log.ts'), 'utf8');
assert.match(librarySource, /eq\(agentProfiles\.ownerId, parentUserId\)/);
assert.match(librarySource, /isNull\(agentProfiles\.archivedAt\)/);
assert.match(librarySource, /gte\(agentEventLog\.observedAt/);
const routeSource = readFileSync(
  join(process.cwd(), 'app/api/classroom/agents/[agentId]/recent-log/route.ts'),
  'utf8',
);
assert.match(routeSource, /authenticatedParentUserId\(\)/);
assert.match(routeSource, /status: 401/);
assert.match(routeSource, /status: 404/);
assert.match(routeSource, /'Cache-Control': 'no-store'/);

console.log('verify-agent-recent-log: ok');
