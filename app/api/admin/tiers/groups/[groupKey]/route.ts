import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { parseTierGroupPatch } from '@/lib/member-level-contract';
import { deleteTierGroup, loadTierConfig, updateTierGroup } from '@/lib/member-levels';
import { TIER_KEY_RE, withTierRules } from '@/lib/tier-admin-response';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const notFound = () => NextResponse.json({ ok: false, error: '找不到这个分组' }, { status: 404 });

/** 改分组：名字、图标、说明、徽章后缀、设为默认、家长可选、停用 / 恢复、上移 / 下移 */
export async function PATCH(request: Request, context: { params: { groupKey: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  if (!TIER_KEY_RE.test(context.params.groupKey)) return notFound();
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  return withTierRules(async () => {
    const parsed = parseTierGroupPatch(body.value, await loadTierConfig(), context.params.groupKey);
    if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    await updateTierGroup(context.params.groupKey, parsed.value);
    return NextResponse.json({ ok: true, config: await loadTierConfig() });
  });
}

/** 删除分组：只有没人用、没有形象规则在用的非系统、非默认分组能删，其他只能停用 */
export async function DELETE(request: Request, context: { params: { groupKey: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  if (!TIER_KEY_RE.test(context.params.groupKey)) return notFound();
  return withTierRules(async () => {
    await deleteTierGroup(context.params.groupKey);
    return NextResponse.json({ ok: true, config: await loadTierConfig() });
  });
}
