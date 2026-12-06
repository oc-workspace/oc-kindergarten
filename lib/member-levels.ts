import 'server-only';

import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';

import { isMcpClient, type McpClient } from './mcp-client-guide';
import {
  characterAvailability,
  canUseCharacter,
  characterLockLabel,
  isMemberGroup,
  normalizeMemberStatus,
  toMemberView,
  CHARACTER_VARIANT_LABELS,
  type CharacterAccessPolicy,
  type CharacterAvailability,
  type MemberStatus,
  type MemberView,
} from './member-level-contract';
import type { AgentCharacterVariant } from './agent-registry-contract';
import { getDatabaseClient } from './db/client';
import { agentEnrollments, agentProfiles, characterAccess, parentUsers } from './db/schema';

// 用户等级和宝宝形象权限（服务端）。

export async function getMemberStatus(parentUserId: string): Promise<MemberStatus> {
  const { database } = getDatabaseClient();
  const [row] = await database
    .select({ group: parentUsers.memberGroup, level: parentUsers.memberLevel })
    .from(parentUsers)
    .where(eq(parentUsers.id, parentUserId))
    .limit(1);
  return normalizeMemberStatus(row?.group, row?.level);
}

export async function listCharacterAccessPolicies(): Promise<CharacterAccessPolicy[]> {
  const { database } = getDatabaseClient();
  const rows = await database.select().from(characterAccess).orderBy(asc(characterAccess.variant));
  return rows.map((row) => ({
    variant: row.variant,
    allowedGroups: row.allowedGroups.filter(isMemberGroup),
    minStudentLevel: row.minStudentLevel,
  }));
}

export async function getMemberCharacterAvailability(
  parentUserId: string,
): Promise<{ member: MemberView; characters: CharacterAvailability[] }> {
  const [status, policies] = await Promise.all([getMemberStatus(parentUserId), listCharacterAccessPolicies()]);
  return { member: toMemberView(status), characters: characterAvailability(status, policies) };
}

/**
 * 入园确认或改资料时检查形象权限。宝宝现在已经是这个形象就放行（不影响已有的宝宝改名字等资料）。
 * 能用返回 null，不能用返回给主人看的中文原因。
 */
export async function characterChangeError(
  parentUserId: string,
  enrollmentId: string,
  nextVariant: AgentCharacterVariant,
): Promise<string | null> {
  const { database } = getDatabaseClient();
  const [current] = await database
    .select({ variant: agentProfiles.characterVariant })
    .from(agentProfiles)
    .innerJoin(agentEnrollments, eq(agentEnrollments.id, agentProfiles.enrollmentId))
    .where(and(eq(agentEnrollments.id, enrollmentId), eq(agentEnrollments.parentUserId, parentUserId)))
    .limit(1);
  if (current?.variant === nextVariant) return null;
  const [status, policies] = await Promise.all([getMemberStatus(parentUserId), listCharacterAccessPolicies()]);
  if (canUseCharacter(nextVariant, status, policies)) return null;
  return `「${CHARACTER_VARIANT_LABELS[nextVariant]}」目前${characterLockLabel(nextVariant, policies)}，请换一个形象。`;
}

// ---------- 后台：用户管理 ----------

export interface AdminMemberItem extends MemberView {
  id: string;
  displayName: string;
  email: string | null;
  agentCount: number;
  createdAt: string;
}

export async function listAdminMembers(query: string | null): Promise<AdminMemberItem[]> {
  const { database } = getDatabaseClient();
  const keyword = query?.trim().slice(0, 80);
  const agentCount = sql<number>`(select count(*)::int from ${agentProfiles} where ${agentProfiles.ownerId} = ${parentUsers.id} and ${agentProfiles.archivedAt} is null)`;
  const rows = await database
    .select({
      id: parentUsers.id,
      displayName: parentUsers.displayName,
      email: parentUsers.email,
      group: parentUsers.memberGroup,
      level: parentUsers.memberLevel,
      createdAt: parentUsers.createdAt,
      agentCount,
    })
    .from(parentUsers)
    .where(
      keyword
        ? or(ilike(parentUsers.displayName, `%${keyword}%`), ilike(parentUsers.email, `%${keyword}%`))
        : undefined,
    )
    // 园长、老师排在前面，再按注册时间从新到旧
    .orderBy(
      sql`case ${parentUsers.memberGroup} when 'principal' then 0 when 'teacher' then 1 else 2 end`,
      desc(parentUsers.createdAt),
    )
    .limit(200);
  return rows.map((row) => ({
    id: row.id,
    displayName: row.displayName,
    email: row.email,
    agentCount: Number(row.agentCount),
    createdAt: row.createdAt.toISOString(),
    ...toMemberView(normalizeMemberStatus(row.group, row.level)),
  }));
}

export async function setMemberStatus(parentUserId: string, status: MemberStatus): Promise<MemberView | null> {
  const { database } = getDatabaseClient();
  const rows = await database
    .update(parentUsers)
    .set({ memberGroup: status.group, memberLevel: status.level, updatedAt: new Date() })
    .where(eq(parentUsers.id, parentUserId))
    .returning({ group: parentUsers.memberGroup, level: parentUsers.memberLevel });
  const row = rows[0];
  return row ? toMemberView(normalizeMemberStatus(row.group, row.level)) : null;
}

export async function upsertCharacterAccess(policy: CharacterAccessPolicy): Promise<CharacterAccessPolicy> {
  const { database } = getDatabaseClient();
  const now = new Date();
  await database
    .insert(characterAccess)
    .values({ ...policy, updatedAt: now })
    .onConflictDoUpdate({
      target: characterAccess.variant,
      set: { allowedGroups: policy.allowedGroups, minStudentLevel: policy.minStudentLevel, updatedAt: now },
    });
  return policy;
}

/** 后台看：每个受限形象现在有多少只在园宝宝在用 */
export async function countActiveAgentsByVariant(variants: string[]): Promise<Record<string, number>> {
  if (variants.length === 0) return {};
  const { database } = getDatabaseClient();
  const rows = await database
    .select({ variant: agentProfiles.characterVariant, count: sql<number>`count(*)::int` })
    .from(agentProfiles)
    .where(and(inArray(agentProfiles.characterVariant, variants), isNull(agentProfiles.archivedAt)))
    .groupBy(agentProfiles.characterVariant);
  return Object.fromEntries(rows.map((row) => [row.variant, Number(row.count)]));
}

// ---------- 入园时选的 AI 应用（决定名牌 logo） ----------

export async function setEnrollmentClientApp(
  parentUserId: string,
  enrollmentId: string,
  clientApp: McpClient,
): Promise<{ enrollmentId: string; clientApp: McpClient } | null> {
  if (!isMcpClient(clientApp)) return null;
  const { database } = getDatabaseClient();
  const rows = await database
    .update(agentEnrollments)
    .set({ clientApp, updatedAt: new Date() })
    .where(
      and(
        eq(agentEnrollments.id, enrollmentId),
        eq(agentEnrollments.parentUserId, parentUserId),
        eq(agentEnrollments.provider, 'mcp'),
      ),
    )
    .returning({ id: agentEnrollments.id });
  return rows[0] ? { enrollmentId: rows[0].id, clientApp } : null;
}
