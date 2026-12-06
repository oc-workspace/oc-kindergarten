import { and, eq, isNull, ne } from 'drizzle-orm';

import { agentProfiles } from './db/schema';
import { DEFAULT_MCP_BABY_NAME, isReservedName, nameKey, nextNumberedName } from './name-rules';

// 宝宝名字规则（宝宝重名与入园学号方案 2.1）：不同家长的宝宝可以重名；同一个家长名下、没归档的宝宝不能重名；
// 不能用保留词。默认名「MCP 宝宝」撞了自动编号。

type Executor = {
  select: (...args: never[]) => unknown;
};

/** 这个家长名下没归档的宝宝的名字键（不含 exceptAgentId） */
export async function ownerBabyNameKeys(
  executor: Executor,
  ownerId: string,
  exceptAgentId?: string,
): Promise<Set<string>> {
  // drizzle 的 transaction 和 database 都有 select；这里只用最基本的查询
  const db = executor as unknown as {
    select: (fields: { displayName: typeof agentProfiles.displayName }) => {
      from: (table: typeof agentProfiles) => { where: (condition: unknown) => Promise<Array<{ displayName: string }>> };
    };
  };
  const rows = await db
    .select({ displayName: agentProfiles.displayName })
    .from(agentProfiles)
    .where(
      and(
        eq(agentProfiles.ownerId, ownerId),
        isNull(agentProfiles.archivedAt),
        ...(exceptAgentId ? [ne(agentProfiles.agentId, exceptAgentId)] : []),
      ),
    );
  return new Set(rows.map((row) => nameKey(row.displayName)));
}

export type BabyNameCheck =
  | { ok: true; name: string; renumbered: boolean }
  | { ok: false; code: 'reserved' | 'taken'; error: string };

/**
 * 检查宝宝名字。allowRenumber：默认名或恢复归档时撞名，自动编号（小橘 → 小橘 2），不报错。
 */
export function checkBabyName(name: string, takenKeys: ReadonlySet<string>, allowRenumber = false): BabyNameCheck {
  const trimmed = name.trim();
  if (isReservedName(trimmed, 'baby')) {
    return { ok: false, code: 'reserved', error: `「${trimmed}」是保留词，不能当宝宝的名字，换一个吧` };
  }
  if (!takenKeys.has(nameKey(trimmed))) return { ok: true, name: trimmed, renumbered: false };
  if (allowRenumber || nameKey(trimmed) === nameKey(DEFAULT_MCP_BABY_NAME)) {
    return { ok: true, name: nextNumberedName(trimmed, takenKeys), renumbered: true };
  }
  return { ok: false, code: 'taken', error: `你已经有一只叫「${trimmed}」的宝宝了，换个名字吧` };
}
