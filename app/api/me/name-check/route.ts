import { NextResponse } from 'next/server';

import { consumesOwnerMutationAllowance } from '@/lib/owner-mutation-security';
import { authenticatedParentUserId } from '@/lib/parent-session';
import { displayNameProblem } from '@/lib/parent-users';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 改昵称时实时检查能不能用：GET ?name=xxx → { ok, available, reason }。要登录，限频。 */
export async function GET(request: Request) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const allowance = consumesOwnerMutationAllowance(parentUserId, 'name-check');
  if (!allowance.allowed) {
    return NextResponse.json(
      { ok: false, error: '检查太频繁，请稍后再试', code: 'rate_limited' },
      { status: 429, headers: { 'Retry-After': String(allowance.retryAfterSeconds) } },
    );
  }
  const name = new URL(request.url).searchParams.get('name') ?? '';
  const reason = await displayNameProblem(name, parentUserId);
  return NextResponse.json(
    { ok: true, available: reason === null, reason },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
