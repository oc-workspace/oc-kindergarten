import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { parseMemberStatusPatch } from '@/lib/member-level-contract';
import { setMemberStatus } from '@/lib/member-levels';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 设置用户组和等级：{ group, level } */
export async function PATCH(request: Request, context: { params: { userId: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  if (!UUID_RE.test(context.params.userId)) {
    return NextResponse.json({ ok: false, error: '找不到这个用户' }, { status: 404 });
  }
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = parseMemberStatusPatch(body.value);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  const member = await setMemberStatus(context.params.userId, parsed.value);
  if (!member) return NextResponse.json({ ok: false, error: '找不到这个用户' }, { status: 404 });
  return NextResponse.json({ ok: true, member });
}
