import { NextResponse } from 'next/server';

import {
  getBetaParticipation,
  parseBetaParticipationInput,
} from '@/lib/beta-participation';
import { getMembership } from '@/lib/member-levels';
import { updateParentOnboarding } from '@/lib/parent-onboarding';
import { type ParentProfilePatch, parseParentProfilePatch } from '@/lib/parent-profile-contract';
import { authenticatedParentUserId } from '@/lib/parent-session';
import {
  DisplayNameTakenError,
  displayNameProblem,
  getParentUserById,
  updateParentUserProfile,
} from '@/lib/parent-users';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const parent = await getParentUserById(parentUserId);
  if (!parent) {
    return NextResponse.json(
      { ok: false, error: '主人资料不存在，请重新登录' },
      { status: 401 },
    );
  }
  const [betaParticipation, membership] = await Promise.all([
    getBetaParticipation(parentUserId),
    getMembership(parentUserId),
  ]);
  return NextResponse.json({ ok: true, parent, betaParticipation, membership });
}

export async function PATCH(request: Request) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: '请求体必须是 JSON' },
      { status: 400 },
    );
  }
  const recordInput =
    typeof input === 'object' && input !== null
      ? (input as Record<string, unknown>)
      : null;
  const structuredInput = recordInput !== null && 'profile' in recordInput;
  const candidate =
    structuredInput
      ? recordInput.profile
      : input;
  const parsed = parseParentProfilePatch(candidate);
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  }
  const betaParsed =
    structuredInput && 'betaParticipation' in recordInput
      ? parseBetaParticipationInput(recordInput.betaParticipation)
      : null;
  if (betaParsed && !betaParsed.ok) {
    return NextResponse.json(
      { ok: false, error: betaParsed.error },
      { status: 400 },
    );
  }
  // 昵称不能重名、不能用保留词（宝宝重名与入园学号方案 1.2）
  if (parsed.patch.displayName !== undefined) {
    const problem = await displayNameProblem(parsed.patch.displayName, parentUserId);
    if (problem) {
      return NextResponse.json(
        { ok: false, error: problem, code: 'display_name_unavailable' },
        { status: problem.includes('已经有人用了') ? 409 : 400 },
      );
    }
  }
  try {
    return await applyProfilePatch(parentUserId, parsed.patch, betaParsed);
  } catch (error) {
    if (error instanceof DisplayNameTakenError) {
      return NextResponse.json({ ok: false, error: error.message, code: 'display_name_unavailable' }, { status: 409 });
    }
    throw error;
  }
}

async function applyProfilePatch(
  parentUserId: string,
  patch: ParentProfilePatch,
  betaParsed: ReturnType<typeof parseBetaParticipationInput> | null,
) {
  const parsed = { patch };
  const onboardingResult = betaParsed?.ok
    ? await updateParentOnboarding(
        parentUserId,
        parsed.patch,
        betaParsed.input,
      )
    : null;
  const parent = onboardingResult?.parent ??
    (betaParsed === null
      ? await updateParentUserProfile(parentUserId, parsed.patch)
      : null);
  if (!parent) {
    return NextResponse.json(
      { ok: false, error: '主人资料不存在，请重新登录' },
      { status: 401 },
    );
  }
  const betaParticipation =
    onboardingResult?.betaParticipation ??
    (await getBetaParticipation(parentUserId));
  return NextResponse.json({ ok: true, parent, betaParticipation });
}
