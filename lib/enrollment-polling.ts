// 入园页轮询规则（轮询性能优化方案 3.1）：只盯「正在办」的申请，越等越慢，15 分钟后停下来改成手动刷新。
// 纯函数，组件和验证脚本共用。

export interface PollableEnrollment {
  id: string;
  status: string;
  provider?: string;
  createdAt: string;
  updatedAt: string;
  readiness?: { liveEventReceived?: boolean } | null;
}

/** 最近这么久内创建或有变化的申请才算「正在办」 */
export const ENROLLMENT_IN_PROGRESS_WINDOW_MS = 30 * 60_000;
/** 连续轮询这么久之后停下，显示「🔄 刷新状态」 */
export const ENROLLMENT_POLL_MAX_MS = 15 * 60_000;

/** 这条申请还在等什么（等配对、等主人确认、确认了但还没收到活动） */
export function enrollmentNeedsWatching(item: PollableEnrollment): boolean {
  return (
    item.status === 'awaiting_pairing' ||
    (item.provider === 'mcp' && item.status === 'pending_parent_confirmation') ||
    (item.status === 'active' && !item.readiness?.liveEventReceived)
  );
}

function lastChangedAt(item: PollableEnrollment): number {
  const times = [Date.parse(item.createdAt), Date.parse(item.updatedAt)].filter((value) => Number.isFinite(value));
  return times.length > 0 ? Math.max(...times) : 0;
}

/**
 * 要轮询的申请：还在等、并且是最近 30 分钟内创建或变过的，或者是主人正在看（展开）的那一条。
 * 测试留下的老申请、早就入园但一直没发活动的老宝宝不再触发轮询。
 */
export function enrollmentsToWatch(
  items: readonly PollableEnrollment[],
  now: number,
  focusedId: string | null = null,
): string[] {
  return items
    .filter(
      (item) =>
        enrollmentNeedsWatching(item) &&
        (item.id === focusedId || now - lastChangedAt(item) <= ENROLLMENT_IN_PROGRESS_WINDOW_MS),
    )
    .map((item) => item.id)
    .sort();
}

/** 推送连着时的兜底轮询间隔（防止推送断了没人发现） */
export const ENROLLMENT_STREAM_FALLBACK_MS = 30_000;

/** 已经轮询了多久 → 下一次隔多久；返回 null 表示该停了。推送连着时只留 30 秒一次兜底。 */
export function enrollmentPollDelayMs(elapsedMs: number, streamLive = false): number | null {
  if (elapsedMs >= ENROLLMENT_POLL_MAX_MS) return null;
  if (streamLive) return ENROLLMENT_STREAM_FALLBACK_MS;
  if (elapsedMs < 2 * 60_000) return 4_000;
  if (elapsedMs < 5 * 60_000) return 10_000;
  if (elapsedMs < ENROLLMENT_POLL_MAX_MS) return 30_000;
  return null;
}
