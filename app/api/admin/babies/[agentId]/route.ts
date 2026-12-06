import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { parseTierAssignment } from '@/lib/member-level-contract';
import { loadTierConfig, setBabyTier } from '@/lib/member-levels';
import { AGENT_ID_RE } from '@/lib/tier-admin-response';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 设置宝宝的分组和等级（角色/职责）：{ groupKey, levelId } */
export async function PATCH(request: Request, context: { params: { agentId: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  if (!AGENT_ID_RE.test(context.params.agentId)) {
    return NextResponse.json({ ok: false, error: '找不到这只宝宝' }, { status: 404 });
  }
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = parseTierAssignment(body.value, await loadTierConfig(), 'baby');
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  const tier = await setBabyTier(context.params.agentId, parsed.value);
  if (!tier) return NextResponse.json({ ok: false, error: '找不到这只宝宝' }, { status: 404 });
  return NextResponse.json({ ok: true, tier });
}
