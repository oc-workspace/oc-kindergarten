import { NextResponse } from 'next/server';

import { listClassroomAgentBrands } from '@/lib/agent-brands';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    return NextResponse.json(
      { ok: true, brands: await listClassroomAgentBrands() },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return NextResponse.json({ ok: false, error: '暂时读不到宝宝类型' }, { status: 500 });
  }
}
