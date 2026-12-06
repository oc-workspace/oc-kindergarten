import { NextResponse } from 'next/server';

import { listClassroomAgentBrands } from '@/lib/agent-brands';
import { listClassroomBabyBadges } from '@/lib/member-levels';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 教室名牌用：每只宝宝的 AI 应用 logo，以及不是普通「上学」的宝宝的徽章（例如小助教） */
export async function GET() {
  try {
    const [brands, badges] = await Promise.all([listClassroomAgentBrands(), listClassroomBabyBadges()]);
    return NextResponse.json({ ok: true, brands, badges }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false, error: '暂时读不到宝宝类型' }, { status: 500 });
  }
}
