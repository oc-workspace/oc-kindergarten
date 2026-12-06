import { NextResponse } from 'next/server';

import { guardAdminRequest } from '@/lib/admin-request-guard';
import { listAdminMembers, loadTierConfig } from '@/lib/member-levels';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 后台用户管理：用户列表（?q= 按昵称或邮箱搜索，最多 200 条）和等级配置（给下拉框用） */
export async function GET(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  const query = new URL(request.url).searchParams.get('q');
  const [members, config] = await Promise.all([listAdminMembers(query), loadTierConfig()]);
  return NextResponse.json({ ok: true, members, config }, { headers: { 'Cache-Control': 'no-store' } });
}
