import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import {
  AGENT_EVENT_SCHEMA_VERSION,
  parseAgentRuntimeEvent,
  type AgentRuntimeEvent,
} from '../lib/agent-event-contract';
import {
  agentMessageVisibility,
  isAgentEventVisibleTo,
  PRIVATE_BUBBLE_TIP,
} from '../lib/agent-message-visibility';

const base = {
  schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
  eventId: 'evt-1',
  agentId: 'agent-a',
  source: 'openclaw',
  observedAt: '2026-12-05T08:00:00.000Z',
  sequence: 1,
};

function parse(input: Record<string, unknown>): AgentRuntimeEvent {
  const parsed = parseAgentRuntimeEvent(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.event;
}

// 1. Contract: visibility is optional, only private/public accepted.
const legacy = parse({ ...base, type: 'agent.message', direction: 'outgoing', content: '你好' });
const privateMsg = parse({ ...base, type: 'agent.message', direction: 'incoming', content: '主人的话', visibility: 'private' });
const publicMsg = parse({ ...base, type: 'agent.message', direction: 'outgoing', content: '大家好', visibility: 'public' });
const state = parse({ ...base, type: 'agent.state', state: 'writing' });
assert.equal(
  parseAgentRuntimeEvent({ ...base, type: 'agent.message', direction: 'outgoing', content: 'x', visibility: 'everyone' }).ok,
  false,
);
if (legacy.type === 'agent.message') assert.equal(agentMessageVisibility(legacy), 'private');

// 2. Viewer filtering: private messages reach only the owner; states and public messages reach everyone.
const owner = new Set(['agent-a']);
const stranger = new Set<string>(['agent-b']);
const anonymous = new Set<string>();
for (const viewer of [owner, stranger, anonymous]) {
  assert.equal(isAgentEventVisibleTo(state, viewer), true);
  assert.equal(isAgentEventVisibleTo(publicMsg, viewer), true);
}
assert.equal(isAgentEventVisibleTo(legacy, owner), true);
assert.equal(isAgentEventVisibleTo(privateMsg, owner), true);
assert.equal(isAgentEventVisibleTo(legacy, stranger), false);
assert.equal(isAgentEventVisibleTo(privateMsg, stranger), false);
assert.equal(isAgentEventVisibleTo(privateMsg, anonymous), false);

// 3. Runtime adapters never mark owner conversations as public.
for (const file of readdirSync('lib').filter((name) => /adapter|bridge/.test(name))) {
  const source = readFileSync(`lib/${file}`, 'utf8');
  assert.equal(/visibility:\s*'public'/.test(source), false, `${file} must not produce public messages`);
}

// 4. The live classroom stream filters per viewer, in both replay/live and snapshot paths.
const stream = readFileSync('app/api/agent-events/stream/route.ts', 'utf8');
assert.equal(stream.match(/isAgentEventVisibleTo\(stored\.event, ownedAgentIds\)/g)?.length, 2);
assert.equal(stream.includes("'Cache-Control': 'private, no-cache, no-transform'"), true);
assert.equal(stream.includes('authenticatedParentUserId()'), true);

// 5. UI: bubbles default to private styling, tip copy is shared, Hermes reply bubbles default on.
const bubble = readFileSync('components/AgentSpeechBubble.tsx', 'utf8');
assert.equal(bubble.includes("visibility = 'private'"), true);
assert.equal(PRIVATE_BUBBLE_TIP, '主人和 agent 的对话只有主人自己能看到。');
// 气泡说明只放在教室页（提示条 + 教室说明），入园流程里不再讲
for (const file of ['components/ClassroomInfoPanel.tsx', 'components/ClassroomSimulation.tsx']) {
  assert.equal(readFileSync(file, 'utf8').includes('PRIVATE_BUBBLE_TIP'), true, `${file} shows the private bubble tip`);
}
const panel = readFileSync('components/AgentEnrollmentPanel.tsx', 'utf8');
assert.equal(panel.includes('PRIVATE_BUBBLE_TIP') || panel.includes('对话气泡：'), false, 'enrollment flow no longer explains bubbles');
assert.equal(/shareReplies\[enrollment(Id|\.id)\] \?\? false/.test(panel), false, 'Hermes reply bubbles default on');

process.stdout.write('Message visibility regression passed: private-by-default contract, per-viewer stream filtering, adapters stay private, shared tips\n');
