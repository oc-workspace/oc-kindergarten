import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { parseNameTagBadgeSettingsPatch } from '@/lib/member-level-contract';
import { getNameTagBadgeSettings, updateNameTagBadgeSettings } from '@/lib/member-levels';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 园长在管理后台：教室名牌旁显示不显示「园长的宝宝」「带班老师的宝宝」徽章（各自设置） */
export async function GET(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  return NextResponse.json({ ok: true, settings: await getNameTagBadgeSettings() }, { headers: { 'Cache-Control': 'no-store' } });
}

/** { showPrincipal?, showTeacher? } */
export async function PUT(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = parseNameTagBadgeSettingsPatch(body.value);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  return NextResponse.json({ ok: true, settings: await updateNameTagBadgeSettings(parsed.value) });
}
