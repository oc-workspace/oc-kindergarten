import { NextResponse } from 'next/server';

import {
  getMcpEnrollmentReadinessSnapshot,
  updateMcpEnrollmentDraft,
} from '@/lib/agent-enrollments';
import { initializeClientName } from '@/lib/agent-brand';
import { recordMcpClientName } from '@/lib/agent-brands';
import { resolveMcpCredential } from '@/lib/agent-event-auth';
import { resolveAgentStateLiveness } from '@/lib/agent-state-liveness';
import { STATE_CONFIG, type AgentTaskState } from '@/lib/classroom-runtime';
import {
  dispatchPendingOutbox,
  snapshotAgentEvents,
  snapshotAgentProfiles,
  storeAgentEvents,
} from '@/lib/durable-agent-store';
import {
  handleMcpJsonRpc,
  MCP_JSONRPC_ERROR_CODES,
  type McpClassroomPeer,
} from '@/lib/mcp-bridge-v1';
import { listBabyRoleBadges } from '@/lib/member-levels';
import { isAgentPresent } from '@/lib/provider-agent-bindings';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const METHOD_ALLOW_HEADER = 'POST, OPTIONS';

async function listPublicClassroomPeers(
  selfAgentId?: string,
): Promise<McpClassroomPeer[]> {
  const [profiles, latestEvents, roleBadges] = await Promise.all([
    snapshotAgentProfiles(),
    snapshotAgentEvents(),
    // 「角色/职责」用宝宝分组的徽章（例如「🎒 托班宝宝」），读不到时就不显示
    listBabyRoleBadges().catch(() => ({}) as Record<string, string>),
  ]);
  const stateByAgentId = new Map<
    string,
    { state: AgentTaskState; taskSummary?: string }
  >();
  const nowMs = Date.now();
  for (const item of latestEvents) {
    if (item.event.type !== 'agent.state') continue;
    const liveness = resolveAgentStateLiveness(item.event, nowMs);
    stateByAgentId.set(item.event.agentId, {
      state: liveness.state,
      ...(liveness.state === item.event.state && item.event.taskSummary
        ? { taskSummary: item.event.taskSummary }
        : {}),
    });
  }
  return profiles.map((profile) => {
    const live = stateByAgentId.get(profile.agentId);
    const state: AgentTaskState = live?.state ?? 'idle';
    return {
      agentId: profile.agentId,
      displayName: profile.displayName,
      ...(profile.studentNo === undefined ? {} : { studentNo: profile.studentNo }),
      ...(roleBadges[profile.agentId] ? { role: roleBadges[profile.agentId] } : {}),
      state,
      location: STATE_CONFIG[state].location,
      ...(live?.taskSummary ? { taskSummary: live.taskSummary } : {}),
      ...(selfAgentId && profile.agentId === selfAgentId
        ? { isSelf: true }
        : {}),
    };
  });
}

export async function GET() {
  return NextResponse.json(
    {
      ok: false,
      error: 'OC Kindergarten MCP endpoint is stateless; use HTTP POST.',
    },
    {
      status: 405,
      headers: {
        allow: METHOD_ALLOW_HEADER,
        'cache-control': 'no-store',
      },
    },
  );
}

export async function DELETE() {
  return NextResponse.json(
    {
      ok: false,
      error: 'OC Kindergarten MCP endpoint is stateless; sessions are not used.',
    },
    {
      status: 405,
      headers: {
        allow: METHOD_ALLOW_HEADER,
        'cache-control': 'no-store',
      },
    },
  );
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      allow: METHOD_ALLOW_HEADER,
    },
  });
}

export async function POST(request: Request) {
  const caller = await resolveMcpCredential(request);
  if (!caller) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32001,
          message:
            'Unauthorized: provide a valid active MCP Bearer credential.',
        },
      },
      {
        status: 401,
        headers: {
          'www-authenticate': 'Bearer realm="oc-kindergarten-mcp"',
          'cache-control': 'no-store',
        },
      },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: MCP_JSONRPC_ERROR_CODES.PARSE_ERROR,
          message: 'Parse error: request body must be valid JSON',
        },
      },
      {
        status: 400,
        headers: { 'cache-control': 'no-store' },
      },
    );
  }

  const clientName = initializeClientName(body);
  if (clientName) {
    // 只用于教室显示 logo；记录失败不影响连接
    await recordMcpClientName(caller, clientName).catch(() => undefined);
  }

  const outcome = await handleMcpJsonRpc(body, {
    caller,
    isAgentPresent,
    emitEvents: async (events) => {
      const storedResults = await storeAgentEvents(events);
      const accepted = storedResults.filter((stored) => stored.accepted).length;
      if (accepted > 0) await dispatchPendingOutbox();
      return {
        accepted,
        inactive: storedResults.some(
          (stored) => stored.reason === 'inactive_agent',
        ),
      };
    },
    updateDraft: updateMcpEnrollmentDraft,
    listClassroomAgents: () => listPublicClassroomPeers(caller.agentId),
    checkReadiness: () =>
      getMcpEnrollmentReadinessSnapshot(caller.enrollmentId, caller.agentId),
  });

  if (outcome.kind === 'notification') {
    return new Response(null, {
      status: 202,
      headers: { 'cache-control': 'no-store' },
    });
  }

  return NextResponse.json(outcome.response, {
    status: 200,
    headers: { 'cache-control': 'no-store' },
  });
}
