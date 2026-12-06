'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import ClassroomGamePanel, { type GamePanelLayout } from '@/components/ClassroomGamePanel';
import { PRIVATE_BUBBLE_LABEL, PUBLIC_BUBBLE_LABEL } from '@/lib/agent-message-visibility';
import {
  AGENT_RECENT_LOG_WINDOW_HOURS,
  type AgentRecentLogCategory,
  type AgentRecentLogItem,
} from '@/lib/agent-recent-log-contract';

/** 靠右打开，左边还能看到教室和宝宝 */
const LOG_PANEL_LAYOUT: GamePanelLayout = {
  widthRatio: 0.36,
  maxWidth: 520,
  heightRatio: 0.82,
  maxHeight: 780,
  align: 'right',
};

type LogFilter = 'all' | AgentRecentLogCategory;

const FILTERS: { id: LogFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'chat', label: '对话' },
  { id: 'peer', label: '宝宝互动' },
  { id: 'activity', label: '活动' },
];

const PAGE_SIZE = 40;

const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function dayLabel(date: Date, now: Date): string {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (date.getTime() >= startOfToday) return '今天';
  if (date.getTime() >= startOfToday - 24 * 60 * 60 * 1000) return '昨天';
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

interface LogGroup {
  key: string;
  label: string;
  items: AgentRecentLogItem[];
}

/** 按小时分组，像游戏日志里的时间分隔线 */
function groupByHour(items: AgentRecentLogItem[], now: Date): LogGroup[] {
  const groups: LogGroup[] = [];
  for (const item of items) {
    const date = new Date(item.at);
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.items.push(item);
    } else {
      groups.push({
        key,
        label: `${dayLabel(date, now)} ${String(date.getHours()).padStart(2, '0')}:00`,
        items: [item],
      });
    }
  }
  return groups;
}

function mergeItems(current: AgentRecentLogItem[], incoming: AgentRecentLogItem[]): AgentRecentLogItem[] {
  const known = new Set(current.map((item) => item.cursor));
  const added = incoming.filter((item) => !known.has(item.cursor));
  if (added.length === 0) return current;
  return [...current, ...added].sort((first, second) => Number(second.cursor) - Number(first.cursor));
}

interface LogResponse {
  items?: AgentRecentLogItem[];
  nextCursor?: string | null;
  error?: string;
}

function LogEntry({ item, agentName }: { item: AgentRecentLogItem; agentName: string }) {
  const time = timeFormatter.format(new Date(item.at));
  if (item.kind === 'system') {
    return (
      <li className={`agentLogEntry isSystem tone-${item.tone}`}>
        <time dateTime={item.at}>{time}</time>
        <span className="agentLogSystemTitle">{item.title}</span>
        <span className="agentLogSystemDetail">{item.text}</span>
      </li>
    );
  }
  const isPrivate = item.visibility !== 'public';
  return (
    <li className={`agentLogEntry isBubble is-${item.kind} ${isPrivate ? 'isPrivate' : 'isPublic'}`}>
      <div className="agentLogBubble">
        <header className="agentLogBubbleHeader">
          <strong className="agentLogWho">
            {item.kind === 'said' ? `${agentName} ${item.title}` : item.title}
          </strong>
          <span className="agentLogScope">
            {isPrivate ? `🔒 ${PRIVATE_BUBBLE_LABEL}` : `📣 ${PUBLIC_BUBBLE_LABEL}`}
          </span>
        </header>
        <p className="agentLogText">{item.text}</p>
        <time className="agentLogTime" dateTime={item.at}>{time}</time>
      </div>
    </li>
  );
}

/**
 * 宝宝的「最近动态」：最近 24 小时说过的话、和其他宝宝的互动、换活动的记录。
 * 气泡一闪而过没看到的话，可以在这里补看。只有主人本人能打开。
 */
export default function AgentRecentLogPanel({
  agentId,
  agentName,
  accentColor,
  refreshToken,
  onClose,
}: {
  agentId: string;
  agentName: string;
  accentColor: string;
  /** 面板开着时有新事件，父组件加一，这里拉最新一页合并进来 */
  refreshToken: number;
  onClose: () => void;
}) {
  const [items, setItems] = useState<AgentRecentLogItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'more' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<LogFilter>('all');
  const requestRef = useRef(0);
  const seenRefreshToken = useRef(refreshToken);

  const fetchPage = useCallback(
    async (cursor?: string): Promise<LogResponse> => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (cursor) params.set('cursor', cursor);
      const response = await fetch(
        `/api/classroom/agents/${encodeURIComponent(agentId)}/recent-log?${params.toString()}`,
        { cache: 'no-store' },
      );
      const payload = (await response.json().catch(() => ({}))) as LogResponse;
      if (!response.ok || !payload.items) throw new Error(payload.error ?? '读取动态失败，请稍后再试');
      return payload;
    },
    [agentId],
  );

  const loadFirst = useCallback(
    async (merge: boolean) => {
      const request = ++requestRef.current;
      if (!merge) {
        setPhase('loading');
        setError(null);
      }
      try {
        const payload = await fetchPage();
        if (request !== requestRef.current) return;
        if (merge) {
          setItems((current) => mergeItems(current, payload.items ?? []));
        } else {
          setItems(payload.items ?? []);
          setNextCursor(payload.nextCursor ?? null);
        }
        setPhase('ready');
      } catch (cause) {
        if (request !== requestRef.current || merge) return;
        setError(cause instanceof Error ? cause.message : '读取动态失败，请稍后再试');
        setPhase('error');
      }
    },
    [fetchPage],
  );

  useEffect(() => {
    setFilter('all');
    setItems([]);
    setNextCursor(null);
    void loadFirst(false);
  }, [loadFirst]);

  useEffect(() => {
    if (refreshToken === seenRefreshToken.current) return;
    seenRefreshToken.current = refreshToken;
    void loadFirst(true);
  }, [refreshToken, loadFirst]);

  const loadMore = async () => {
    if (!nextCursor || phase !== 'ready') return;
    setPhase('more');
    setError(null);
    try {
      const payload = await fetchPage(nextCursor);
      setItems((current) => mergeItems(current, payload.items ?? []));
      setNextCursor(payload.nextCursor ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '读取动态失败，请稍后再试');
    } finally {
      setPhase('ready');
    }
  };

  const visibleItems = useMemo(
    () => (filter === 'all' ? items : items.filter((item) => item.category === filter)),
    [filter, items],
  );
  const groups = useMemo(() => groupByHour(visibleItems, new Date()), [visibleItems]);
  const settled = phase === 'ready' || phase === 'more';

  return (
    <ClassroomGamePanel
      panelKey={`agent-log-${agentId}`}
      title={`💬 ${agentName} · 最近动态`}
      variant="agentLog"
      layout={LOG_PANEL_LAYOUT}
      onClose={onClose}
    >
      <div className="agentLogPanel" style={{ '--agent-log-accent': accentColor } as CSSProperties}>
        <div className="agentLogToolbar">
          <div className="agentLogFilters" role="group" aria-label="筛选动态">
            {FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`agentLogFilter${filter === option.id ? ' isActive' : ''}`}
                aria-pressed={filter === option.id}
                onClick={() => setFilter(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <span className="agentLogWindow">近 {AGENT_RECENT_LOG_WINDOW_HOURS} 小时</span>
        </div>
        <div className="agentLogScroll">
          {phase === 'loading' ? <p className="agentLogEmpty">正在翻看记录…</p> : null}
          {phase === 'error' ? (
            <div className="agentLogEmpty">
              <p>{error}</p>
              <button type="button" className="agentLogMore" onClick={() => void loadFirst(false)}>
                再试一次
              </button>
            </div>
          ) : null}
          {settled && visibleItems.length === 0 ? (
            <p className="agentLogEmpty">
              {filter === 'all'
                ? `最近 ${AGENT_RECENT_LOG_WINDOW_HOURS} 小时还没有动态。宝宝说话、换活动时，都会记在这里。`
                : '这一类最近还没有记录。'}
            </p>
          ) : null}
          {groups.map((group) => (
            <section key={group.key} className="agentLogGroup" aria-label={group.label}>
              <h3 className="agentLogGroupTitle">
                <span>{group.label}</span>
              </h3>
              <ol className="agentLogEntries">
                {group.items.map((item) => (
                  <LogEntry key={item.cursor} item={item} agentName={agentName} />
                ))}
              </ol>
            </section>
          ))}
          {settled && error ? <p className="agentLogEmpty">{error}</p> : null}
          {settled && nextCursor ? (
            <button
              type="button"
              className="agentLogMore"
              disabled={phase === 'more'}
              onClick={() => void loadMore()}
            >
              {phase === 'more' ? '正在加载…' : '加载更早的'}
            </button>
          ) : null}
        </div>
        <p className="agentLogFooter">
          只有你能看到这份记录。<span className="agentLogLegend isPrivate">虚线</span>
          是只有你能看到的话，<span className="agentLogLegend isPublic">实线</span>是教室里所有人都能看到的话。
        </p>
      </div>
    </ClassroomGamePanel>
  );
}
