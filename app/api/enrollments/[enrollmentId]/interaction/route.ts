import { ownerJson, protectOwnerMutation } from '@/lib/agent-moment-route';
import { InteractionError, setBabyInteractionOpen } from '@/lib/agent-interactions';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** { open }：允许 / 不允许其他宝宝和我的这只宝宝互动（园长，或园长开放后的老师） */
export async function PATCH(request: Request, context: { params: { enrollmentId: string } }) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) return ownerJson({ ok: false, error: 'Unauthorized' }, 401);
  const protection = protectOwnerMutation(request, parentUserId, 'interaction-open');
  if (protection) return protection;
  if (!UUID_RE.test(context.params.enrollmentId)) return ownerJson({ ok: false, error: '找不到这只宝宝' }, 404);
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return ownerJson({ ok: false, error: '请求体必须是 JSON' }, 400);
  }
  const open = (input as { open?: unknown } | null)?.open;
  if (typeof open !== 'boolean') return ownerJson({ ok: false, error: 'open 必须是布尔值' }, 400);
  try {
    return ownerJson({ ok: true, ...(await setBabyInteractionOpen(parentUserId, context.params.enrollmentId, open)) });
  } catch (error) {
    if (error instanceof InteractionError) return ownerJson({ ok: false, error: error.message }, error.status);
    throw error;
  }
}
