import { NextResponse } from 'next/server';

import { getAgentPublicProfile } from '@/lib/agent-public-profile';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

/** 教室宝宝档案：谁都能看（不用登录）；主人没公开时显示「神秘人」。 */
export async function GET(_request: Request, context: { params: { agentId: string } }) {
  const agentId = context.params.agentId;
  if (!agentId || agentId.length > 128) {
    return NextResponse.json({ ok: false, error: '找不到这只宝宝' }, { status: 404, headers: NO_STORE });
  }
  const viewer = await authenticatedParentUserId();
  const profile = await getAgentPublicProfile(agentId, viewer);
  if (!profile) {
    return NextResponse.json({ ok: false, error: '找不到这只宝宝' }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true, profile }, { headers: NO_STORE });
}
