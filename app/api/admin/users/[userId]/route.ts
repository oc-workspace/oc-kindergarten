import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { parseTierAssignment } from '@/lib/member-level-contract';
import { loadTierConfig, setUserTier } from '@/lib/member-levels';
import { UUID_RE } from '@/lib/tier-admin-response';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 设置用户的分组和等级：{ groupKey, levelId } */
export async function PATCH(request: Request, context: { params: { userId: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  if (!UUID_RE.test(context.params.userId)) {
    return NextResponse.json({ ok: false, error: '找不到这个用户' }, { status: 404 });
  }
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = parseTierAssignment(body.value, await loadTierConfig(), 'user');
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  const tier = await setUserTier(context.params.userId, parsed.value);
  if (!tier) return NextResponse.json({ ok: false, error: '找不到这个用户' }, { status: 404 });
  return NextResponse.json({ ok: true, tier });
}
