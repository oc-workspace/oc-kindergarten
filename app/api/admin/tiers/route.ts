import { NextResponse } from 'next/server';

import { guardAdminRequest } from '@/lib/admin-request-guard';
import { getTierUsage, loadTierConfig } from '@/lib/member-levels';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 后台等级设置：全部分组和等级（含停用的）和每个分组 / 等级有多少人或宝宝在用 */
export async function GET(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  const [config, usage] = await Promise.all([loadTierConfig(), getTierUsage()]);
  return NextResponse.json({ ok: true, config, usage }, { headers: { 'Cache-Control': 'no-store' } });
}
