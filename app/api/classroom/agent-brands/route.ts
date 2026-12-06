import { NextResponse } from 'next/server';

import { listClassroomAgentBrands } from '@/lib/agent-brands';
import { listInteractiveAgentIds } from '@/lib/agent-interactions';
import { listClassroomBabyBadges } from '@/lib/member-levels';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 教室名牌用：每只宝宝的 AI 应用 logo、徽章（园长 / 老师 / 小助教……），以及现在可以互动的宝宝 */
export async function GET() {
  try {
    const [brands, badges, interactive] = await Promise.all([
      listClassroomAgentBrands(),
      listClassroomBabyBadges(),
      listInteractiveAgentIds(),
    ]);
    return NextResponse.json({ ok: true, brands, badges, interactive }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false, error: '暂时读不到宝宝类型' }, { status: 500 });
  }
}
