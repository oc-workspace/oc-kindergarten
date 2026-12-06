import { ownerJson, protectOwnerMutation } from '@/lib/agent-moment-route';
import { isMcpClient } from '@/lib/mcp-client-guide';
import { setEnrollmentClientApp } from '@/lib/member-levels';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 主人在入园页选了用哪个 AI 应用：{ clientApp }。用来显示正确的名牌 logo。 */
export async function PATCH(request: Request, context: { params: { enrollmentId: string } }) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) return ownerJson({ ok: false, error: 'Unauthorized' }, 401);
  const protection = protectOwnerMutation(request, parentUserId, 'client-app');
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
  const clientApp = (input as { clientApp?: unknown } | null)?.clientApp;
  if (!isMcpClient(clientApp)) return ownerJson({ ok: false, error: '不认识这个 AI 应用' }, 400);
  const result = await setEnrollmentClientApp(parentUserId, context.params.enrollmentId, clientApp);
  if (!result) return ownerJson({ ok: false, error: '找不到这条入园记录' }, 404);
  return ownerJson({ ok: true, ...result });
}
