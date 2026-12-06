import { and, eq, isNotNull, isNull } from 'drizzle-orm';

import { ownerJson, protectOwnerMutation } from '@/lib/agent-moment-route';
import { parseOwnerInteractionPrefsPatch } from '@/lib/agent-interaction-contract';
import { getMyInteractionState, updateOwnerInteractionPrefs } from '@/lib/agent-interactions';
import { getDatabaseClient } from '@/lib/db/client';
import { agentProfiles } from '@/lib/db/schema';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 家长页「🤝 宝宝互动设置」：功能开没开、我能不能开放宝宝、可见设置、每只宝宝是否开放（按入园记录） */
export async function GET() {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) return ownerJson({ ok: false, error: 'Unauthorized' }, 401);
  const state = await getMyInteractionState(parentUserId);
  if (!state) return ownerJson({ ok: false, error: '主人资料不存在，请重新登录' }, 401);
  const { database } = getDatabaseClient();
  const rows = await database
    .select({ enrollmentId: agentProfiles.enrollmentId, open: agentProfiles.interactionOpen })
    .from(agentProfiles)
    .where(
      and(eq(agentProfiles.ownerId, parentUserId), isNull(agentProfiles.archivedAt), isNotNull(agentProfiles.enrollmentId)),
    );
  const openByEnrollment: Record<string, boolean> = {};
  for (const row of rows) if (row.enrollmentId) openByEnrollment[row.enrollmentId] = row.open;
  return ownerJson({ ok: true, ...state, openByEnrollment });
}

/** { animationPublic?, aiPublic? }：我的宝宝参与的互动，别人能不能看到 */
export async function PATCH(request: Request) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) return ownerJson({ ok: false, error: 'Unauthorized' }, 401);
  const protection = protectOwnerMutation(request, parentUserId, 'interaction-prefs');
  if (protection) return protection;
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return ownerJson({ ok: false, error: '请求体必须是 JSON' }, 400);
  }
  const parsed = parseOwnerInteractionPrefsPatch(input);
  if (!parsed.ok) return ownerJson({ ok: false, error: parsed.error }, 400);
  const prefs = await updateOwnerInteractionPrefs(parentUserId, parsed.value);
  if (!prefs) return ownerJson({ ok: false, error: '主人资料不存在，请重新登录' }, 401);
  return ownerJson({ ok: true, prefs });
}
