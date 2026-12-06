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
  upsertCharacterAccess,
} from '@/lib/member-levels';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 受限形象（男孩、女孩、无性别以外）的开放设置 */
export async function GET(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  const variants = restrictedCharacterVariants();
  const [policies, counts] = await Promise.all([listCharacterAccessPolicies(), countActiveAgentsByVariant(variants)]);
  const characters = variants.map((variant) => {
    const policy = policies.find((item) => item.variant === variant);
    return {
      variant,
      label: CHARACTER_VARIANT_LABELS[variant],
      allowedGroups: policy?.allowedGroups ?? [],
      minStudentLevel: policy?.minStudentLevel ?? 1,
      lockLabel: characterLockLabel(variant, policies),
      activeAgents: counts[variant] ?? 0,
    };
  });
  return NextResponse.json({ ok: true, characters }, { headers: { 'Cache-Control': 'no-store' } });
}

/** { variant, allowedGroups: ('teacher' | 'student')[], minStudentLevel } */
export async function PUT(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = parseCharacterAccessPatch(body.value);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  const policy = await upsertCharacterAccess(parsed.value);
  return NextResponse.json({ ok: true, policy, lockLabel: characterLockLabel(policy.variant, [policy]) });
}
