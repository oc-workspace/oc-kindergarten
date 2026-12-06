// 教室里的「宝宝档案」：谁都能看的基础资料。前后端共用，不依赖 Node 模块。

export const OWNER_MYSTERY_NAME = '神秘人';

/** 入园确认页和家长页「是否公开主人」开关旁边的提示 */
export const OWNER_VISIBILITY_TIP =
  '如果主人允许别人看这个宝宝的主人是谁，教室里宝宝档案就显示主人的昵称；如果不允许，就显示主人是「神秘人」。';

export interface AgentPublicProfile {
  agentId: string;
  displayName: string;
  /** 入园（主人确认入园）的时间 */
  enrolledAt: string;
  role?: string;
  personalitySummary?: string;
  capabilities: string[];
  /** visible=false 时显示「神秘人」，不返回任何主人信息 */
  owner: { visible: true; name: string } | { visible: false };
  /** 主人公开时才有：主人的身份徽章，例如「👪 家长」「🍎 老师 · 带班老师」 */
  ownerBadge?: string;
  /** 宝宝的分组和等级徽章，例如「🎒 托班宝宝」「🧑‍🏫 初级小助教」，显示在「角色/职责」 */
  babyBadge?: string;
  /** 看档案的人是不是这只宝宝的主人 */
  isMine: boolean;
  /** 只有主人自己看时返回：当前是否公开主人 */
  ownerVisible?: boolean;
  /** 入园学号（显示成 #0012） */
  studentNo?: number;
  /** 全园（没归档的）和它同名的其他宝宝；主人公不公开按各自的设置 */
  sameNamePeers: AgentSameNamePeer[];
}

/** 同名小伙伴：学号、形象、入园日期；主人没公开时只显示「神秘人」 */
export interface AgentSameNamePeer {
  agentId: string;
  studentNo: number;
  characterVariant: string;
  enrolledAt: string;
  owner: { visible: true; name: string } | { visible: false };
}

export interface AgentSameNamePeerRow {
  agentId: string;
  studentNo: number;
  characterVariant: string;
  profileCreatedAt: Date;
  confirmedAt: Date | null;
  ownerVisible: boolean | null;
  ownerName: string | null;
}

/** 同名小伙伴列表：遵守主人公开规则（不公开时不返回主人的任何信息），按学号排 */
export function toSameNamePeers(rows: AgentSameNamePeerRow[]): AgentSameNamePeer[] {
  return rows
    .map((row) => {
      const ownerName = cleanText(row.ownerName, 40);
      return {
        agentId: row.agentId,
        studentNo: row.studentNo,
        characterVariant: row.characterVariant,
        enrolledAt: (row.confirmedAt ?? row.profileCreatedAt).toISOString(),
        owner: row.ownerVisible === true && ownerName ? { visible: true as const, name: ownerName } : { visible: false as const },
      };
    })
    .sort((a, b) => a.studentNo - b.studentNo);
}

export interface AgentPublicProfileRow {
  agentId: string;
  displayName: string;
  role: string | null;
  personalitySummary: string | null;
  capabilities: unknown;
  profileCreatedAt: Date;
  confirmedAt: Date | null;
  ownerId: string | null;
  ownerVisible: boolean | null;
  ownerName: string | null;
  /** 服务器按等级配置算好的主人徽章（主人不公开时不会返回给别人） */
  ownerBadge?: string | null;
  /** 服务器按等级配置算好的宝宝徽章 */
  babyBadge?: string | null;
  studentNo?: number | null;
  sameNamePeers?: AgentSameNamePeerRow[];
}

function cleanText(value: string | null, max: number): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return Array.from(trimmed).slice(0, max).join('');
}

export function toAgentPublicProfile(
  row: AgentPublicProfileRow,
  viewerParentUserId: string | null,
): AgentPublicProfile {
  const isMine = Boolean(viewerParentUserId && row.ownerId && row.ownerId === viewerParentUserId);
  const ownerVisible = row.ownerVisible === true;
  const ownerName = cleanText(row.ownerName, 40);
  const capabilities = Array.isArray(row.capabilities)
    ? row.capabilities
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => Array.from(item.trim()).slice(0, 40).join(''))
        .slice(0, 12)
    : [];
  const showOwner = (ownerVisible || isMine) && Boolean(ownerName);
  const role = cleanText(row.role, 80);
  const personalitySummary = cleanText(row.personalitySummary, 280);
  return {
    agentId: row.agentId,
    displayName: row.displayName,
    enrolledAt: (row.confirmedAt ?? row.profileCreatedAt).toISOString(),
    ...(role ? { role } : {}),
    ...(personalitySummary ? { personalitySummary } : {}),
    capabilities,
    // 主人自己看时也照实显示名字，方便确认别人看到的是什么
    owner: showOwner && ownerName ? { visible: true, name: ownerName } : { visible: false },
    ...(showOwner && row.ownerBadge ? { ownerBadge: row.ownerBadge } : {}),
    ...(row.babyBadge ? { babyBadge: row.babyBadge } : {}),
    isMine,
    ...(isMine ? { ownerVisible } : {}),
    ...(typeof row.studentNo === 'number' ? { studentNo: row.studentNo } : {}),
    sameNamePeers: toSameNamePeers(row.sameNamePeers ?? []),
  };
}

/** 入园第几天：按看档案的人所在时区的日历天算，入园当天算第 1 天 */
export function daysSinceEnrolled(enrolledAt: string, now = new Date()): number {
  const start = new Date(enrolledAt);
  if (!Number.isFinite(start.getTime())) return 1;
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  // 夏令时那天一天不是 24 小时，四舍五入
  return Math.max(1, Math.round((today - startDay) / 86_400_000) + 1);
}

export function parseOwnerVisibilityPatch(
  input: unknown,
): { ok: true; ownerVisible: boolean } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, error: '请求体必须是对象' };
  }
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== 'ownerVisible') {
    return { ok: false, error: '只能修改 ownerVisible' };
  }
  const value = (input as { ownerVisible: unknown }).ownerVisible;
  if (typeof value !== 'boolean') return { ok: false, error: 'ownerVisible 必须是布尔值' };
  return { ok: true, ownerVisible: value };
}
