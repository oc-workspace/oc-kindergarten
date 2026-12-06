import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { parseTierLevelPatch } from '@/lib/member-level-contract';
import { deleteTierLevel, loadTierConfig, updateTierLevel } from '@/lib/member-levels';
import { UUID_RE, withTierRules } from '@/lib/tier-admin-response';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const notFound = () => NextResponse.json({ ok: false, error: '找不到这个等级' }, { status: 404 });

/** 改等级：名字、设为默认、停用 / 恢复、是否免费、升级价格、上移 / 下移 */
export async function PATCH(request: Request, context: { params: { levelId: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  if (!UUID_RE.test(context.params.levelId)) return notFound();
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  return withTierRules(async () => {
    const parsed = parseTierLevelPatch(body.value, await loadTierConfig(), context.params.levelId);
    if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    await updateTierLevel(context.params.levelId, parsed.value);
    return NextResponse.json({ ok: true, config: await loadTierConfig() });
  });
}

/** 删除等级：有人或宝宝在用（含离园的）、形象规则在用、默认等级、最后一个等级都不能删 */
export async function DELETE(request: Request, context: { params: { levelId: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  if (!UUID_RE.test(context.params.levelId)) return notFound();
  return withTierRules(async () => {
    await deleteTierLevel(context.params.levelId);
    return NextResponse.json({ ok: true, config: await loadTierConfig() });
  });
}
