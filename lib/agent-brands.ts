// 服务端：记录 MCP 客户端名字，并给教室提供「宝宝 → logo 品牌」对照表。
import { and, eq, isNotNull, isNull, ne, or } from 'drizzle-orm';

import { brandForBinding, preferBrand, type AgentBrand } from './agent-brand';
import { getDatabaseClient } from './db/client';
import { agentEnrollments, agentProfiles, providerAgentBindings } from './db/schema';

export async function recordMcpClientName(
  identity: { runtimeInstanceId: string; nativeAgentId: string },
  clientName: string,
): Promise<void> {
  const { database } = getDatabaseClient();
  await database
    .update(providerAgentBindings)
    .set({ clientName, updatedAt: new Date() })
    .where(
      and(
        eq(providerAgentBindings.provider, 'mcp'),
        eq(providerAgentBindings.runtimeInstanceId, identity.runtimeInstanceId),
        eq(providerAgentBindings.nativeAgentId, identity.nativeAgentId),
        or(isNull(providerAgentBindings.clientName), ne(providerAgentBindings.clientName, clientName)),
      ),
    );
}

/** 在园宝宝（未归档、入园状态为空或 active）的品牌对照表。 */
export async function listClassroomAgentBrands(): Promise<Record<string, AgentBrand>> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select({
      agentId: providerAgentBindings.agentId,
      provider: providerAgentBindings.provider,
      clientName: providerAgentBindings.clientName,
    })
    .from(providerAgentBindings)
    .innerJoin(agentProfiles, eq(agentProfiles.agentId, providerAgentBindings.agentId))
    .leftJoin(agentEnrollments, eq(agentEnrollments.id, agentProfiles.enrollmentId))
    .where(
      and(
        isNotNull(providerAgentBindings.agentId),
        ne(providerAgentBindings.status, 'revoked'),
        isNull(agentProfiles.archivedAt),
        or(isNull(agentProfiles.enrollmentId), eq(agentEnrollments.status, 'active')),
      ),
    );
  const brands: Record<string, AgentBrand> = {};
  for (const row of rows) {
    if (!row.agentId) continue;
    brands[row.agentId] = preferBrand(brands[row.agentId], brandForBinding(row.provider, row.clientName));
  }
  return brands;
}
