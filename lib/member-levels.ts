import 'server-only';

import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';

import { isMcpClient, type McpClient } from './mcp-client-guide';
import {
  CHARACTER_VARIANT_LABELS,
  PRINCIPAL_GROUP_KEY,
  canUseCharacter,
  characterAvailability,
  characterLockLabel,
  TEACHER_GROUP_KEY,
  classroomNameTagBadges,
  DEFAULT_NAME_TAG_BADGE_SETTINGS,
  sanitizeNameTagBadgeSettings,
  type ClassroomBadge,
  type NameTagBadgeSettings,
  defaultLevel,
  defaultTierRef,
  findGroup,
  isTierScope,
  ownerBabyGroupChoiceError,
  resolveTier,
  scopeGroups,
  tierGroupDeleteError,
  tierLevelDeleteError,
  type CharacterAccessPolicy,
  type CharacterAvailability,
  type TierConfig,
  type TierGroup,
  type TierGroupCreate,
  type TierGroupPatch,
  type TierLevel,
  type TierLevelCreate,
  type TierLevelPatch,
  type TierRef,
  type TierScope,
  type TierView,
} from './member-level-contract';
import type { AgentCharacterVariant } from './agent-registry-contract';
import { getDatabaseClient } from './db/client';
import {
  agentEnrollments,
  agentProfiles,
  characterAccess,
  characterAccessRules,
  memberTierGroups,
  memberTierLevels,
  parentUsers,
  classroomSettings,
} from './db/schema';

// 等级系统（服务端）：读分组和等级配置、给人和宝宝设等级、后台「等级设置」、宝宝形象开放规则。

/** 后台改等级设置时违反规则（中文原因直接给管理员看） */
export class TierRuleError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = 'TierRuleError';
  }
}

type GroupRow = typeof memberTierGroups.$inferSelect;
type LevelRow = typeof memberTierLevels.$inferSelect;

function toGroup(row: GroupRow): TierGroup {
  return {
    key: row.key,
    scope: isTierScope(row.scope) ? row.scope : 'user',
    label: row.label,
    icon: row.icon,
    description: row.description,
    levelSuffix: row.levelSuffix,
    sortOrder: row.sortOrder,
    isSystem: row.isSystem,
    isDefault: row.isDefault,
    userSelectable: row.userSelectable,
    archived: row.archivedAt !== null,
  };
}

function toLevel(row: LevelRow): TierLevel {
  return {
    id: row.id,
    groupKey: row.groupKey,
    label: row.label,
    sortOrder: row.sortOrder,
    isDefault: row.isDefault,
    isFree: row.isFree,
    upgradePriceCents: row.upgradePriceCents,
    archived: row.archivedAt !== null,
  };
}

/** 全部分组和等级（含停用的），按顺序 */
export async function loadTierConfig(): Promise<TierConfig> {
  const { database } = getDatabaseClient();
  const [groups, levels] = await Promise.all([
    database.select().from(memberTierGroups).orderBy(asc(memberTierGroups.scope), asc(memberTierGroups.sortOrder)),
    database.select().from(memberTierLevels).orderBy(asc(memberTierLevels.groupKey), asc(memberTierLevels.sortOrder)),
  ]);
  return { groups: groups.map(toGroup), levels: levels.map(toLevel) };
}

export async function getUserTier(parentUserId: string, config?: TierConfig): Promise<TierView | null> {
  const { database } = getDatabaseClient();
  const [row] = await database
    .select({ groupKey: parentUsers.memberGroup, levelId: parentUsers.memberLevelId })
    .from(parentUsers)
    .where(eq(parentUsers.id, parentUserId))
    .limit(1);
  return resolveTier(config ?? (await loadTierConfig()), 'user', row ?? null);
}

export async function listCharacterAccessPolicies(): Promise<CharacterAccessPolicy[]> {
  const { database } = getDatabaseClient();
  const [variants, rules] = await Promise.all([
    database.select({ variant: characterAccess.variant }).from(characterAccess).orderBy(asc(characterAccess.variant)),
    database.select().from(characterAccessRules),
  ]);
  return variants.map(({ variant }) => ({
    variant,
    rules: rules
      .filter((rule) => rule.variant === variant)
      .map((rule) => ({ groupKey: rule.groupKey, minLevelId: rule.minLevelId })),
  }));
}

/** 家长页 / 入园页要用的：家长自己的徽章、可选的宝宝分组、每只宝宝（和新宝宝）的分组和能用的形象 */
export interface MembershipState {
  member: TierView | null;
  isPrincipal: boolean;
  /** 没停用的宝宝分组，给「角色/职责」下拉框用 */
  babyGroups: Array<{ key: string; label: string; icon: string; userSelectable: boolean }>;
  /** 新入园的宝宝：默认分组的默认等级 */
  newBaby: TierView | null;
  characters: CharacterAvailability[];
  byEnrollment: Record<string, { baby: TierView | null; characters: CharacterAvailability[] }>;
}

export async function getMembership(parentUserId: string): Promise<MembershipState> {
  const { database } = getDatabaseClient();
  const [config, policies, babies] = await Promise.all([
    loadTierConfig(),
    listCharacterAccessPolicies(),
    database
      .select({ enrollmentId: agentEnrollments.id, groupKey: agentProfiles.babyGroup, levelId: agentProfiles.babyLevelId })
      .from(agentProfiles)
      .innerJoin(agentEnrollments, eq(agentEnrollments.id, agentProfiles.enrollmentId))
      .where(and(eq(agentEnrollments.parentUserId, parentUserId), isNull(agentProfiles.archivedAt))),
  ]);
  const member = await getUserTier(parentUserId, config);
  const ownerIsPrincipal = member?.groupKey === PRINCIPAL_GROUP_KEY;
  const newRef = defaultTierRef(config, 'baby') ?? { groupKey: '', levelId: '' };
  const byEnrollment: MembershipState['byEnrollment'] = {};
  for (const row of babies) {
    const baby = resolveTier(config, 'baby', row);
    byEnrollment[row.enrollmentId] = {
      baby,
      characters: characterAvailability({ baby: baby ?? newRef, ownerIsPrincipal }, policies, config),
    };
  }
  return {
    member,
    isPrincipal: ownerIsPrincipal,
    babyGroups: scopeGroups(config, 'baby').map((group) => ({
      key: group.key,
      label: group.label,
      icon: group.icon,
      userSelectable: group.userSelectable,
    })),
    newBaby: resolveTier(config, 'baby', newRef),
    characters: characterAvailability({ baby: newRef, ownerIsPrincipal }, policies, config),
    byEnrollment,
  };
}

async function enrollmentBaby(parentUserId: string, enrollmentId: string) {
  const { database } = getDatabaseClient();
  const [row] = await database
    .select({ variant: agentProfiles.characterVariant, groupKey: agentProfiles.babyGroup, levelId: agentProfiles.babyLevelId })
    .from(agentProfiles)
    .innerJoin(agentEnrollments, eq(agentEnrollments.id, agentProfiles.enrollmentId))
    .where(and(eq(agentEnrollments.id, enrollmentId), eq(agentEnrollments.parentUserId, parentUserId)))
    .limit(1);
  return row ?? null;
}

/**
 * 入园确认或改资料时检查形象权限：按这只宝宝的分组和等级判断（还没入园的宝宝是默认等级，例如托班；
 * 同时换了分组的按新分组的默认等级）。宝宝现在已经是这个形象就放行。能用返回 null，不能用返回中文原因。
 */
export async function characterChangeError(
  parentUserId: string,
  enrollmentId: string,
  nextVariant: AgentCharacterVariant,
  nextBabyGroup?: string | null,
): Promise<string | null> {
  const current = await enrollmentBaby(parentUserId, enrollmentId);
  if (current?.variant === nextVariant) return null;
  const [config, policies] = await Promise.all([loadTierConfig(), listCharacterAccessPolicies()]);
  const member = await getUserTier(parentUserId, config);
  let baby: TierRef = current ?? defaultTierRef(config, 'baby') ?? { groupKey: '', levelId: '' };
  if (nextBabyGroup && nextBabyGroup !== baby.groupKey) {
    baby = { groupKey: nextBabyGroup, levelId: defaultLevel(config, nextBabyGroup)?.id ?? '' };
  }
  if (canUseCharacter(nextVariant, { baby, ownerIsPrincipal: member?.groupKey === PRINCIPAL_GROUP_KEY }, policies, config)) {
    return null;
  }
  return `「${CHARACTER_VARIANT_LABELS[nextVariant]}」目前${characterLockLabel(nextVariant, policies, config)}，请换一个形象。`;
}

/** 家长在「角色/职责」下拉框里选的宝宝分组：现在只有后台打开了「家长可以自己选」的分组才行 */
export async function babyGroupChoiceError(parentUserId: string, enrollmentId: string, requested: unknown): Promise<string | null> {
  if (requested === undefined || requested === null) return null;
  const [config, current] = await Promise.all([loadTierConfig(), enrollmentBaby(parentUserId, enrollmentId)]);
  const currentGroup = current?.groupKey ?? defaultTierRef(config, 'baby')?.groupKey ?? null;
  return ownerBabyGroupChoiceError(config, currentGroup, requested);
}

/** 家长选了别的（允许自选的）宝宝分组：换到那个分组的默认等级；分组没变就什么都不做 */
export async function applyBabyGroupChoice(parentUserId: string, enrollmentId: string, groupKey: string): Promise<void> {
  const config = await loadTierConfig();
  const level = defaultLevel(config, groupKey);
  if (!level) return;
  const { database } = getDatabaseClient();
  const owned = database
    .select({ id: agentEnrollments.id })
    .from(agentEnrollments)
    .where(and(eq(agentEnrollments.id, enrollmentId), eq(agentEnrollments.parentUserId, parentUserId)));
  await database
    .update(agentProfiles)
    .set({ babyGroup: groupKey, babyLevelId: level.id, updatedAt: new Date() })
    .where(and(inArray(agentProfiles.enrollmentId, owned), sql`${agentProfiles.babyGroup} <> ${groupKey}`));
}

// ---------- 教室：名牌旁的宝宝徽章（只给不是默认分组的宝宝，例如小助教） ----------

const NAME_TAG_BADGE_SETTINGS_KEY = 'nameTagBadges';

export async function getNameTagBadgeSettings(): Promise<NameTagBadgeSettings> {
  const { database } = getDatabaseClient();
  const [row] = await database
    .select({ value: classroomSettings.value })
    .from(classroomSettings)
    .where(eq(classroomSettings.key, NAME_TAG_BADGE_SETTINGS_KEY))
    .limit(1);
  return row ? sanitizeNameTagBadgeSettings(row.value) : { ...DEFAULT_NAME_TAG_BADGE_SETTINGS };
}

/** 只给管理员接口调用 */
export async function updateNameTagBadgeSettings(patch: Partial<NameTagBadgeSettings>): Promise<NameTagBadgeSettings> {
  const next = sanitizeNameTagBadgeSettings({ ...(await getNameTagBadgeSettings()), ...patch });
  const { database } = getDatabaseClient();
  await database
    .insert(classroomSettings)
    .values({ key: NAME_TAG_BADGE_SETTINGS_KEY, value: next })
    .onConflictDoUpdate({ target: classroomSettings.key, set: { value: next, updatedAt: new Date() } });
  return next;
}

export async function listClassroomBabyBadges(): Promise<Record<string, ClassroomBadge[]>> {
  const { database } = getDatabaseClient();
  const [config, settings] = await Promise.all([loadTierConfig(), getNameTagBadgeSettings()]);
  const defaultKey = defaultTierRef(config, 'baby')?.groupKey ?? '';
  const rows = await database
    .select({
      agentId: agentProfiles.agentId,
      groupKey: agentProfiles.babyGroup,
      levelId: agentProfiles.babyLevelId,
      ownerGroup: parentUsers.memberGroup,
      ownerLevelId: parentUsers.memberLevelId,
    })
    .from(agentProfiles)
    .leftJoin(parentUsers, eq(parentUsers.id, agentProfiles.ownerId))
    .where(
      and(
        isNull(agentProfiles.archivedAt),
        or(
          sql`${agentProfiles.babyGroup} <> ${defaultKey}`,
          inArray(parentUsers.memberGroup, [TEACHER_GROUP_KEY, PRINCIPAL_GROUP_KEY]),
        ),
      ),
    );
  const badges: Record<string, ClassroomBadge[]> = {};
  for (const row of rows) {
    const owner = row.ownerGroup && row.ownerLevelId
      ? resolveTier(config, 'user', { groupKey: row.ownerGroup, levelId: row.ownerLevelId })
      : null;
    const list = classroomNameTagBadges(config, resolveTier(config, 'baby', row), owner, settings);
    if (list.length > 0) badges[row.agentId] = list;
  }
  return badges;
}

/** 每只在园宝宝的「角色/职责」徽章（含普通上学），例如「🎒 托班宝宝」；给 MCP 教室伙伴列表用 */
export async function listBabyRoleBadges(): Promise<Record<string, string>> {
  const { database } = getDatabaseClient();
  const [config, rows] = await Promise.all([
    loadTierConfig(),
    database
      .select({ agentId: agentProfiles.agentId, groupKey: agentProfiles.babyGroup, levelId: agentProfiles.babyLevelId })
      .from(agentProfiles)
      .where(isNull(agentProfiles.archivedAt)),
  ]);
  const badges: Record<string, string> = {};
  for (const row of rows) {
    const badge = resolveTier(config, 'baby', row)?.badge;
    if (badge) badges[row.agentId] = badge;
  }
  return badges;
}

// ---------- 后台：用户管理（只管人） ----------

export interface AdminMemberItem {
  id: string;
  displayName: string;
  email: string | null;
  agentCount: number;
  createdAt: string;
  tier: TierView | null;
}

const groupSortOrder = (column: typeof parentUsers.memberGroup | typeof agentProfiles.babyGroup) =>
  sql`(select ${memberTierGroups.sortOrder} from ${memberTierGroups} where ${memberTierGroups.key} = ${column})`;

export async function listAdminMembers(query: string | null): Promise<AdminMemberItem[]> {
  const { database } = getDatabaseClient();
  const keyword = query?.trim().slice(0, 80);
  const agentCount = sql<number>`(select count(*)::int from ${agentProfiles} where ${agentProfiles.ownerId} = ${parentUsers.id} and ${agentProfiles.archivedAt} is null)`;
  const [config, rows] = await Promise.all([
    loadTierConfig(),
    database
      .select({
        id: parentUsers.id,
        displayName: parentUsers.displayName,
        email: parentUsers.email,
        groupKey: parentUsers.memberGroup,
        levelId: parentUsers.memberLevelId,
        createdAt: parentUsers.createdAt,
        agentCount,
      })
      .from(parentUsers)
      .where(keyword ? or(ilike(parentUsers.displayName, `%${keyword}%`), ilike(parentUsers.email, `%${keyword}%`)) : undefined)
      // 按分组顺序（园长、老师在前），再按注册时间从新到旧
      .orderBy(groupSortOrder(parentUsers.memberGroup), desc(parentUsers.createdAt))
      .limit(200),
  ]);
  return rows.map((row) => ({
    id: row.id,
    displayName: row.displayName,
    email: row.email,
    agentCount: Number(row.agentCount),
    createdAt: row.createdAt.toISOString(),
    tier: resolveTier(config, 'user', row),
  }));
}

export async function setUserTier(parentUserId: string, ref: TierRef): Promise<TierView | null> {
  const { database } = getDatabaseClient();
  const rows = await database
    .update(parentUsers)
    .set({ memberGroup: ref.groupKey, memberLevelId: ref.levelId, updatedAt: new Date() })
    .where(eq(parentUsers.id, parentUserId))
    .returning({ groupKey: parentUsers.memberGroup, levelId: parentUsers.memberLevelId });
  return rows[0] ? resolveTier(await loadTierConfig(), 'user', rows[0]) : null;
}

// ---------- 后台：宝宝管理 ----------

export interface AdminBabyItem {
  agentId: string;
  displayName: string;
  studentNo: number;
  characterVariant: string;
  owner: { id: string; displayName: string; email: string | null } | null;
  enrolledAt: string;
  tier: TierView | null;
}

export async function listAdminBabies(query: string | null): Promise<AdminBabyItem[]> {
  const { database } = getDatabaseClient();
  const keyword = query?.trim().slice(0, 80);
  const like = keyword ? `%${keyword}%` : null;
  // 按学号搜索：「#12」「0012」「12」都行
  const studentNoMatch = keyword?.match(/^#?0*(\d{1,9})$/);
  const studentNo = studentNoMatch ? Number(studentNoMatch[1]) : null;
  const [config, rows] = await Promise.all([
    loadTierConfig(),
    database
      .select({
        agentId: agentProfiles.agentId,
        displayName: agentProfiles.displayName,
        studentNo: agentProfiles.studentNo,
        characterVariant: agentProfiles.characterVariant,
        groupKey: agentProfiles.babyGroup,
        levelId: agentProfiles.babyLevelId,
        createdAt: agentProfiles.createdAt,
        confirmedAt: agentEnrollments.confirmedAt,
        ownerId: parentUsers.id,
        ownerName: parentUsers.displayName,
        ownerEmail: parentUsers.email,
      })
      .from(agentProfiles)
      .leftJoin(agentEnrollments, eq(agentEnrollments.id, agentProfiles.enrollmentId))
      .leftJoin(parentUsers, eq(parentUsers.id, agentProfiles.ownerId))
      .where(
        and(
          isNull(agentProfiles.archivedAt),
          like
            ? or(
                ilike(agentProfiles.displayName, like),
                ilike(agentProfiles.agentId, like),
                ilike(parentUsers.displayName, like),
                ilike(parentUsers.email, like),
                ...(studentNo !== null ? [eq(agentProfiles.studentNo, studentNo)] : []),
              )
            : undefined,
        ),
      )
      // 按分组顺序（上学、小助教……），再按入园时间从新到旧
      .orderBy(groupSortOrder(agentProfiles.babyGroup), desc(agentProfiles.createdAt))
      .limit(200),
  ]);
  return rows.map((row) => ({
    agentId: row.agentId,
    displayName: row.displayName,
    studentNo: row.studentNo,
    characterVariant: row.characterVariant,
    owner: row.ownerId ? { id: row.ownerId, displayName: row.ownerName ?? '', email: row.ownerEmail } : null,
    enrolledAt: (row.confirmedAt ?? row.createdAt).toISOString(),
    tier: resolveTier(config, 'baby', row),
  }));
}

export async function setBabyTier(agentId: string, ref: TierRef): Promise<TierView | null> {
  const { database } = getDatabaseClient();
  const rows = await database
    .update(agentProfiles)
    .set({ babyGroup: ref.groupKey, babyLevelId: ref.levelId, updatedAt: new Date() })
    .where(and(eq(agentProfiles.agentId, agentId), isNull(agentProfiles.archivedAt)))
    .returning({ groupKey: agentProfiles.babyGroup, levelId: agentProfiles.babyLevelId });
  return rows[0] ? resolveTier(await loadTierConfig(), 'baby', rows[0]) : null;
}

// ---------- 后台：等级设置 ----------

export interface TierUsage {
  /** 每个分组：在用的人或宝宝（宝宝含已离园的，删除时要算上）、在园宝宝、形象规则数 */
  groups: Record<string, { members: number; active: number; rules: number }>;
  levels: Record<string, { members: number; active: number; rules: number }>;
}

export async function getTierUsage(): Promise<TierUsage> {
  const { database } = getDatabaseClient();
  const [users, babies, rules] = await Promise.all([
    database
      .select({ groupKey: parentUsers.memberGroup, levelId: parentUsers.memberLevelId, count: sql<number>`count(*)::int` })
      .from(parentUsers)
      .groupBy(parentUsers.memberGroup, parentUsers.memberLevelId),
    database
      .select({
        groupKey: agentProfiles.babyGroup,
        levelId: agentProfiles.babyLevelId,
        count: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${agentProfiles.archivedAt} is null)::int`,
      })
      .from(agentProfiles)
      .groupBy(agentProfiles.babyGroup, agentProfiles.babyLevelId),
    database.select({ groupKey: characterAccessRules.groupKey, levelId: characterAccessRules.minLevelId }).from(characterAccessRules),
  ]);
  const usage: TierUsage = { groups: {}, levels: {} };
  const bump = (bucket: Record<string, { members: number; active: number; rules: number }>, key: string, members: number, active: number, ruleCount: number) => {
    const entry = (bucket[key] ??= { members: 0, active: 0, rules: 0 });
    entry.members += members;
    entry.active += active;
    entry.rules += ruleCount;
  };
  for (const row of users) {
    bump(usage.groups, row.groupKey, Number(row.count), Number(row.count), 0);
    bump(usage.levels, row.levelId, Number(row.count), Number(row.count), 0);
  }
  for (const row of babies) {
    bump(usage.groups, row.groupKey, Number(row.count), Number(row.active), 0);
    bump(usage.levels, row.levelId, Number(row.count), Number(row.active), 0);
  }
  for (const row of rules) {
    bump(usage.groups, row.groupKey, 0, 0, 1);
    bump(usage.levels, row.levelId, 0, 0, 1);
  }
  return usage;
}

const ZERO_USAGE = { members: 0, active: 0, rules: 0 };

/** 同一层（同 scope 的分组 / 同分组的等级）先按现在的顺序重排成 1..n，再和上 / 下一个交换 */
function reorder<T extends { sortOrder: number }>(siblings: T[], index: number, move: 'up' | 'down'): Map<T, number> {
  const orders = new Map<T, number>();
  siblings.forEach((item, position) => orders.set(item, position + 1));
  const target = move === 'up' ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= siblings.length) return orders;
  orders.set(siblings[index]!, target + 1);
  orders.set(siblings[target]!, index + 1);
  return orders;
}

export async function createTierGroup(input: TierGroupCreate): Promise<void> {
  const { database } = getDatabaseClient();
  const config = await loadTierConfig();
  const maxSort = Math.max(0, ...config.groups.filter((group) => group.scope === input.scope).map((group) => group.sortOrder));
  await database.transaction(async (tx) => {
    await tx.insert(memberTierGroups).values({
      key: input.key,
      scope: input.scope,
      label: input.label,
      icon: input.icon,
      description: input.description,
      levelSuffix: input.levelSuffix,
      sortOrder: maxSort + 1,
    });
    await tx.insert(memberTierLevels).values({ groupKey: input.key, label: input.firstLevelLabel, sortOrder: 1, isDefault: true });
  });
}

export async function updateTierGroup(key: string, patch: TierGroupPatch): Promise<void> {
  const { database } = getDatabaseClient();
  const config = await loadTierConfig();
  const group = findGroup(config, key);
  if (!group) throw new TierRuleError('找不到这个分组', 404);
  const now = new Date();
  await database.transaction(async (tx) => {
    const fields: Partial<typeof memberTierGroups.$inferInsert> = { updatedAt: now };
    if (patch.label !== undefined) fields.label = patch.label;
    if (patch.icon !== undefined) fields.icon = patch.icon;
    if (patch.description !== undefined) fields.description = patch.description;
    if (patch.levelSuffix !== undefined) fields.levelSuffix = patch.levelSuffix;
    if (patch.userSelectable !== undefined) fields.userSelectable = patch.userSelectable;
    if (patch.archived !== undefined) fields.archivedAt = patch.archived ? now : null;
    if (patch.isDefault) {
      await tx
        .update(memberTierGroups)
        .set({ isDefault: false, updatedAt: now })
        .where(and(eq(memberTierGroups.scope, group.scope), eq(memberTierGroups.isDefault, true)));
      fields.isDefault = true;
    }
    await tx.update(memberTierGroups).set(fields).where(eq(memberTierGroups.key, key));
    if (patch.move) {
      const siblings = scopeGroups(config, group.scope, true);
      const orders = reorder(siblings, siblings.findIndex((item) => item.key === key), patch.move);
      for (const [item, sortOrder] of Array.from(orders)) {
        if (item.sortOrder !== sortOrder) await tx.update(memberTierGroups).set({ sortOrder }).where(eq(memberTierGroups.key, item.key));
      }
    }
  });
}

export async function deleteTierGroup(key: string): Promise<void> {
  const [config, usage] = await Promise.all([loadTierConfig(), getTierUsage()]);
  const error = tierGroupDeleteError(config, key, usage.groups[key] ?? ZERO_USAGE);
  if (error) throw new TierRuleError(error, findGroup(config, key) ? 409 : 404);
  const { database } = getDatabaseClient();
  await database.transaction(async (tx) => {
    await tx.delete(memberTierLevels).where(eq(memberTierLevels.groupKey, key));
    await tx.delete(memberTierGroups).where(eq(memberTierGroups.key, key));
  });
}

export async function createTierLevel(input: TierLevelCreate): Promise<void> {
  const { database } = getDatabaseClient();
  const config = await loadTierConfig();
  const maxSort = Math.max(0, ...config.levels.filter((level) => level.groupKey === input.groupKey).map((level) => level.sortOrder));
  await database.insert(memberTierLevels).values({
    groupKey: input.groupKey,
    label: input.label,
    sortOrder: maxSort + 1,
    isFree: input.isFree,
    upgradePriceCents: input.upgradePriceCents,
  });
}

export async function updateTierLevel(id: string, patch: TierLevelPatch): Promise<void> {
  const { database } = getDatabaseClient();
  const config = await loadTierConfig();
  const level = config.levels.find((item) => item.id === id);
  if (!level) throw new TierRuleError('找不到这个等级', 404);
  const now = new Date();
  await database.transaction(async (tx) => {
    const fields: Partial<typeof memberTierLevels.$inferInsert> = { updatedAt: now };
    if (patch.label !== undefined) fields.label = patch.label;
    if (patch.isFree !== undefined) fields.isFree = patch.isFree;
    if (patch.upgradePriceCents !== undefined) fields.upgradePriceCents = patch.upgradePriceCents;
    if (patch.archived !== undefined) fields.archivedAt = patch.archived ? now : null;
    if (patch.isDefault) {
      await tx
        .update(memberTierLevels)
        .set({ isDefault: false, updatedAt: now })
        .where(and(eq(memberTierLevels.groupKey, level.groupKey), eq(memberTierLevels.isDefault, true)));
      fields.isDefault = true;
    }
    await tx.update(memberTierLevels).set(fields).where(eq(memberTierLevels.id, id));
    if (patch.move) {
      const siblings = config.levels.filter((item) => item.groupKey === level.groupKey).sort((a, b) => a.sortOrder - b.sortOrder);
      const orders = reorder(siblings, siblings.findIndex((item) => item.id === id), patch.move);
      for (const [item, sortOrder] of Array.from(orders)) {
        if (item.sortOrder !== sortOrder) await tx.update(memberTierLevels).set({ sortOrder }).where(eq(memberTierLevels.id, item.id));
      }
    }
  });
}

export async function deleteTierLevel(id: string): Promise<void> {
  const [config, usage] = await Promise.all([loadTierConfig(), getTierUsage()]);
  const error = tierLevelDeleteError(config, id, usage.levels[id] ?? ZERO_USAGE);
  if (error) throw new TierRuleError(error, config.levels.some((level) => level.id === id) ? 409 : 404);
  const { database } = getDatabaseClient();
  await database.delete(memberTierLevels).where(eq(memberTierLevels.id, id));
}

// ---------- 后台：宝宝形象开放设置 ----------

export async function upsertCharacterAccess(policy: CharacterAccessPolicy): Promise<CharacterAccessPolicy> {
  const { database } = getDatabaseClient();
  const now = new Date();
  await database.transaction(async (tx) => {
    await tx
      .insert(characterAccess)
      .values({ variant: policy.variant, updatedAt: now })
      .onConflictDoUpdate({ target: characterAccess.variant, set: { updatedAt: now } });
    await tx.delete(characterAccessRules).where(eq(characterAccessRules.variant, policy.variant));
    if (policy.rules.length > 0) {
      await tx
        .insert(characterAccessRules)
        .values(policy.rules.map((rule) => ({ variant: policy.variant, groupKey: rule.groupKey, minLevelId: rule.minLevelId, updatedAt: now })));
    }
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

export type { TierScope };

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
