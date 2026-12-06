import { NextResponse } from 'next/server';

import { guardAdminRequest } from '@/lib/admin-request-guard';
import { getShareTemplateOverview } from '@/lib/share-templates';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 后台：全部分享模板和当前使用哪一套。 */
export async function GET(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  const overview = await getShareTemplateOverview();
  return NextResponse.json({ ok: true, ...overview }, { headers: { 'Cache-Control': 'no-store' } });
}
