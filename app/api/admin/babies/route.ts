import { NextResponse } from 'next/server';

import { guardAdminRequest } from '@/lib/admin-request-guard';
import { listAdminBabies, loadTierConfig } from '@/lib/member-levels';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 后台宝宝管理：在园宝宝列表（?q= 按宝宝名、agentId、家长昵称或邮箱搜索，最多 200 条）和等级配置 */
export async function GET(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  const query = new URL(request.url).searchParams.get('q');
  const [babies, config] = await Promise.all([listAdminBabies(query), loadTierConfig()]);
  return NextResponse.json({ ok: true, babies, config }, { headers: { 'Cache-Control': 'no-store' } });
}
