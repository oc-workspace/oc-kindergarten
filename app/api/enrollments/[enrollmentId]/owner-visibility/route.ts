import { parseOwnerVisibilityPatch } from '@/lib/agent-public-profile-contract';
import { setEnrollmentOwnerVisible } from '@/lib/agent-public-profile';
import { ownerJson, protectOwnerMutation } from '@/lib/agent-moment-route';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 主人修改「是否允许别人看到这个宝宝的主人是谁」：{ ownerVisible: boolean } */
export async function PATCH(request: Request, context: { params: { enrollmentId: string } }) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) return ownerJson({ ok: false, error: 'Unauthorized' }, 401);
  const protection = protectOwnerMutation(request, parentUserId, 'owner-visibility');
  if (protection) return protection;
  if (!UUID_RE.test(context.params.enrollmentId)) {
    return ownerJson({ ok: false, error: '找不到这条入园记录' }, 404);
  }
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return ownerJson({ ok: false, error: '请求体必须是 JSON' }, 400);
  }
  const parsed = parseOwnerVisibilityPatch(input);
  if (!parsed.ok) return ownerJson({ ok: false, error: parsed.error }, 400);
  const result = await setEnrollmentOwnerVisible(parentUserId, context.params.enrollmentId, parsed.ownerVisible);
  if (!result) return ownerJson({ ok: false, error: '找不到这条入园记录' }, 404);
  return ownerJson({ ok: true, ...result });
}
