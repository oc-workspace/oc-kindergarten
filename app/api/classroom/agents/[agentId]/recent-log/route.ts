import { NextResponse } from 'next/server';

import { listAgentRecentLog } from '@/lib/agent-recent-log';
import { parseAgentRecentLogQuery } from '@/lib/agent-recent-log-contract';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 教室里点自己的宝宝 →「最近动态」。只给主人本人看（含仅主人可见的对话）；别人的宝宝返回 404。 */
export async function GET(
  request: Request,
  context: { params: { agentId: string } },
) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) {
    return NextResponse.json({ ok: false, error: '请先登录' }, { status: 401 });
  }

  const agentId = context.params.agentId;
  if (!agentId || agentId.length > 128) {
    return NextResponse.json({ ok: false, error: 'agentId 无效' }, { status: 400 });
  }

  const query = parseAgentRecentLogQuery(new URL(request.url).searchParams);
  if (!query.ok) {
    return NextResponse.json({ ok: false, error: query.error }, { status: 400 });
  }

  const page = await listAgentRecentLog(parentUserId, agentId, query);
  if (!page) {
    return NextResponse.json(
      { ok: false, error: '只能查看自己宝宝的动态' },
      { status: 404 },
    );
  }

  return NextResponse.json(
    { ok: true, ...page },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
