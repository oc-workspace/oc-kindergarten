import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import {
  CHARACTER_VARIANT_LABELS,
  characterLockLabel,
  parseCharacterAccessPatch,
  restrictedCharacterVariants,
} from '@/lib/member-level-contract';
import {
  countActiveAgentsByVariant,
  listCharacterAccessPolicies,
  loadTierConfig,
  upsertCharacterAccess,
} from '@/lib/member-levels';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 受限形象（男孩、女孩、无性别以外）的开放设置：按宝宝分组 + 最低等级 */
export async function GET(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  const variants = restrictedCharacterVariants();
  const [policies, counts, config] = await Promise.all([
    listCharacterAccessPolicies(),
    countActiveAgentsByVariant(variants),
    loadTierConfig(),
  ]);
  const characters = variants.map((variant) => ({
    variant,
    label: CHARACTER_VARIANT_LABELS[variant],
    rules: policies.find((item) => item.variant === variant)?.rules ?? [],
    lockLabel: characterLockLabel(variant, policies, config),
    activeAgents: counts[variant] ?? 0,
  }));
  return NextResponse.json({ ok: true, characters, config }, { headers: { 'Cache-Control': 'no-store' } });
}

/** { variant, rules: [{ groupKey, minLevelId }] }；空 rules = 只给主人是园长的宝宝 */
export async function PUT(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const config = await loadTierConfig();
  const parsed = parseCharacterAccessPatch(body.value, config);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  const policy = await upsertCharacterAccess(parsed.value);
  return NextResponse.json({ ok: true, policy, lockLabel: characterLockLabel(policy.variant, [policy], config) });
}
