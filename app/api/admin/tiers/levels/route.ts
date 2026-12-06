import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { parseTierLevelCreate } from '@/lib/member-level-contract';
import { createTierLevel, loadTierConfig } from '@/lib/member-levels';
import { withTierRules } from '@/lib/tier-admin-response';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 给分组加一个等级（加在最后）：{ groupKey, label, isFree?, upgradePriceCents? } */
export async function POST(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  return withTierRules(async () => {
    const parsed = parseTierLevelCreate(body.value, await loadTierConfig());
    if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    await createTierLevel(parsed.value);
    return NextResponse.json({ ok: true, config: await loadTierConfig() }, { status: 201 });
  });
}
