import { ownerJson, protectOwnerMutation } from '@/lib/agent-moment-route';
import { parseInteractionRequest } from '@/lib/agent-interaction-contract';
import { InteractionError, performInteraction } from '@/lib/agent-interactions';
import { dispatchPendingOutbox } from '@/lib/durable-agent-store';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 教室里点别人的宝宝 →「🤝 互动」：{ actorAgentId, targetAgentId, kind }。自己的宝宝走过去，两边冒气泡。 */
export async function POST(request: Request) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) return ownerJson({ ok: false, error: '请先登录' }, 401);
  const protection = protectOwnerMutation(request, parentUserId, 'interaction');
  if (protection) return protection;
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return ownerJson({ ok: false, error: '请求体必须是 JSON' }, 400);
  }
  const parsed = parseInteractionRequest(input);
  if (!parsed.ok) return ownerJson({ ok: false, error: parsed.error }, 400);
  try {
    const result = await performInteraction(parentUserId, parsed.value);
    await dispatchPendingOutbox();
    return ownerJson({
      ok: true,
      interactionId: result.interactionId,
      visibility: result.visibility,
      event: result.stored[0]?.event ?? null,
    });
  } catch (error) {
    if (error instanceof InteractionError) return ownerJson({ ok: false, error: error.message }, error.status);
    throw error;
  }
}
