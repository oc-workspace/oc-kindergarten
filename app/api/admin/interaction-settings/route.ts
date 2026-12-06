import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { parseInteractionSettingsPatch } from '@/lib/agent-interaction-contract';
import { getInteractionSettings, updateInteractionSettings } from '@/lib/agent-interactions';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 园长在管理后台：是否开启宝宝互动功能、是否允许老师的宝宝开放互动 */
export async function GET(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  return NextResponse.json({ ok: true, settings: await getInteractionSettings() }, { headers: { 'Cache-Control': 'no-store' } });
}

/** { enabled?, teachersCanOpen? } */
export async function PUT(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = parseInteractionSettingsPatch(body.value);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  return NextResponse.json({ ok: true, settings: await updateInteractionSettings(parsed.value) });
}
