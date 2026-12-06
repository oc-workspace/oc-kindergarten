import 'server-only';

import { and, eq, isNull, ne, sql } from 'drizzle-orm';

import {
  toAgentPublicProfile,
  type AgentPublicProfile,
} from './agent-public-profile-contract';
import { getDatabaseClient } from './db/client';
import { resolveTier } from './member-level-contract';
import { loadTierConfig } from './member-levels';
import { agentEnrollments, agentProfiles, parentUsers } from './db/schema';

/** 教室宝宝档案：只返回公开资料；主人没公开时不返回主人的任何信息。 */
export async function getAgentPublicProfile(
  agentId: string,
  viewerParentUserId: string | null,
): Promise<AgentPublicProfile | null> {
  const { database } = getDatabaseClient();
  const [row] = await database
    .select({
      agentId: agentProfiles.agentId,
      displayName: agentProfiles.displayName,
      role: agentProfiles.role,
      personalitySummary: agentProfiles.personalitySummary,
      capabilities: agentProfiles.capabilities,
      profileCreatedAt: agentProfiles.createdAt,
      confirmedAt: agentEnrollments.confirmedAt,
      ownerId: agentProfiles.ownerId,
      ownerVisible: agentEnrollments.ownerVisible,
      ownerName: parentUsers.displayName,
      ownerGroup: parentUsers.memberGroup,
      ownerLevelId: parentUsers.memberLevelId,
      babyGroup: agentProfiles.babyGroup,
      babyLevelId: agentProfiles.babyLevelId,
      studentNo: agentProfiles.studentNo,
    })
    .from(agentProfiles)
    .leftJoin(agentEnrollments, eq(agentEnrollments.id, agentProfiles.enrollmentId))
    .leftJoin(parentUsers, eq(parentUsers.id, agentProfiles.ownerId))
    .where(and(eq(agentProfiles.agentId, agentId), isNull(agentProfiles.archivedAt)))
    .limit(1);
  if (!row) return null;
  // 同名小伙伴：名字比较规则和 lib/name-rules.ts 的 nameKey() 一致；每次现算，不存固定值
  const nameKeySql = (column: typeof agentProfiles.displayName) =>
    sql`lower(regexp_replace(btrim(normalize(${column}, NFKC)), '[[:space:]]+', ' ', 'g'))`;
  const sameNamePeers = await database
    .select({
      agentId: agentProfiles.agentId,
      studentNo: agentProfiles.studentNo,
      characterVariant: agentProfiles.characterVariant,
      profileCreatedAt: agentProfiles.createdAt,
      confirmedAt: agentEnrollments.confirmedAt,
      ownerVisible: agentEnrollments.ownerVisible,
      ownerName: parentUsers.displayName,
    })
    .from(agentProfiles)
    .leftJoin(agentEnrollments, eq(agentEnrollments.id, agentProfiles.enrollmentId))
    .leftJoin(parentUsers, eq(parentUsers.id, agentProfiles.ownerId))
    .where(
      and(
        isNull(agentProfiles.archivedAt),
        ne(agentProfiles.agentId, row.agentId),
        sql`${nameKeySql(agentProfiles.displayName)} = lower(regexp_replace(btrim(normalize(${row.displayName}::text, NFKC)), '[[:space:]]+', ' ', 'g'))`,
      ),
    )
    .limit(30);
  const config = await loadTierConfig();
  const ownerTier = row.ownerGroup && row.ownerLevelId
    ? resolveTier(config, 'user', { groupKey: row.ownerGroup, levelId: row.ownerLevelId })
    : null;
  const babyTier = resolveTier(config, 'baby', { groupKey: row.babyGroup, levelId: row.babyLevelId });
  return toAgentPublicProfile(
    { ...row, ownerBadge: ownerTier?.badge ?? null, babyBadge: babyTier?.badge ?? null, sameNamePeers },
    viewerParentUserId,
  );
}

/** 主人修改「是否允许别人看到主人是谁」。找不到或不是自己的入园记录返回 null。 */
export async function setEnrollmentOwnerVisible(
  parentUserId: string,
  enrollmentId: string,
  ownerVisible: boolean,
): Promise<{ enrollmentId: string; ownerVisible: boolean } | null> {
  const { database } = getDatabaseClient();
  const rows = await database
    .update(agentEnrollments)
    .set({ ownerVisible, updatedAt: new Date() })
    .where(and(eq(agentEnrollments.id, enrollmentId), eq(agentEnrollments.parentUserId, parentUserId)))
    .returning({ id: agentEnrollments.id, ownerVisible: agentEnrollments.ownerVisible });
  const row = rows[0];
  return row ? { enrollmentId: row.id, ownerVisible: row.ownerVisible } : null;
}
