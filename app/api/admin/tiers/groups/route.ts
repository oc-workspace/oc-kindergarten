import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { parseTierGroupCreate } from '@/lib/member-level-contract';
import { createTierGroup, loadTierConfig } from '@/lib/member-levels';
import { withTierRules } from '@/lib/tier-admin-response';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 新增分组：{ scope, key, label, icon?, description?, levelSuffix?, firstLevelLabel? }，同时建好第一个（默认）等级 */
export async function POST(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  return withTierRules(async () => {
    const parsed = parseTierGroupCreate(body.value, await loadTierConfig());
    if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    await createTierGroup(parsed.value);
    return NextResponse.json({ ok: true, config: await loadTierConfig() }, { status: 201 });
  });
}
