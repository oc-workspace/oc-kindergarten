import { NextResponse } from 'next/server';

import { parseAgentActivation } from '@/lib/agent-enrollment-contract';
import {
  AgentEnrollmentError,
  agentEnrollmentErrorStatus,
  updateAgentEnrollmentProfile,
} from '@/lib/agent-enrollments';
import { dispatchPendingOutbox } from '@/lib/durable-agent-store';
import { applyBabyGroupChoice, babyGroupChoiceError, characterChangeError } from '@/lib/member-levels';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';

/** 「角色/职责」统一由宝宝分组决定（默认上学），宝宝或家长填的角色文字不再保存 */
function withoutRoleText<T extends { role?: string }>(activation: T): T {
  const copy = { ...activation };
  delete copy.role;
  return copy;
}
export const runtime = 'nodejs';

export async function PATCH(
  request: Request,
  context: { params: { enrollmentId: string } },
) {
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
  // 「角色/职责」（宝宝分组）单独处理，其余字段照旧校验
  const { babyGroupKey, ...activationInput } =
    typeof input === 'object' && input !== null && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : { babyGroupKey: undefined };
  const parsed = parseAgentActivation(
    typeof input === 'object' && input !== null && !Array.isArray(input) ? activationInput : input,
  );
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  }

  const groupError = await babyGroupChoiceError(parentUserId, context.params.enrollmentId, babyGroupKey);
  if (groupError) {
    return NextResponse.json({ ok: false, error: groupError, code: 'baby_group_locked' }, { status: 403 });
  }
  const characterError = await characterChangeError(
    parentUserId,
    context.params.enrollmentId,
    parsed.activation.characterVariant,
    typeof babyGroupKey === 'string' ? babyGroupKey : null,
  );
  if (characterError) {
    return NextResponse.json({ ok: false, error: characterError, code: 'character_locked' }, { status: 403 });
  }

  try {
    const enrollment = await updateAgentEnrollmentProfile(
      parentUserId,
      context.params.enrollmentId,
      withoutRoleText(parsed.activation),
    );
    if (typeof babyGroupKey === 'string') {
      await applyBabyGroupChoice(parentUserId, context.params.enrollmentId, babyGroupKey);
    }
    await dispatchPendingOutbox();
    return NextResponse.json({ ok: true, enrollment });
  } catch (error) {
    if (error instanceof AgentEnrollmentError) {
      return NextResponse.json(
        { ok: false, error: error.message, code: error.code },
        { status: agentEnrollmentErrorStatus(error) },
      );
    }
    throw error;
  }
}
