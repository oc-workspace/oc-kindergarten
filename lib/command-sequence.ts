import { sql } from 'drizzle-orm';

/**
 * 服务器自己生成的事件（主人指令、宝宝互动、同名打招呼……）共用 command 序号，
 * 保证同一只宝宝的这类事件序号一直往上走。必须在事务里调用。
 */
export async function nextCommandSequence(
  transaction: { execute: (query: ReturnType<typeof sql>) => Promise<unknown> },
  agentId: string,
): Promise<number> {
  const result = await transaction.execute(sql`
    insert into agent_event_cursors (source, agent_id, last_sequence, updated_at)
    values ('command', ${agentId}, 1, now())
    on conflict (source, agent_id) do update
    set last_sequence = agent_event_cursors.last_sequence + 1,
        updated_at = now()
    returning last_sequence
  `);
  // postgres-js 返回数组；其他驱动（测试用的 PGlite）返回 { rows }
  const rows = (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows ?? []) as Array<{
    last_sequence: string | number;
  }>;
  const sequence = Number(rows[0]?.last_sequence);
  if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error('无法取得有效的事件序号');
  return sequence;
}
