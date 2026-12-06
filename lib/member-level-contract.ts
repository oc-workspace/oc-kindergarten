// 等级系统（docs/product/tier-system-plan.md）：用户（园长 / 老师 / 家长）和宝宝（上学 / 小助教）两套分组。
// 结构写在代码里，分组名、图标、等级名和等级数量放在数据库（member_tier_groups / member_tier_levels），后台可以改。
// 这里是前后端共用的纯函数：徽章、默认值、形象开放规则、后台修改的校验。不依赖 Node 模块。

import {
  AGENT_CHARACTER_VARIANTS,
  type AgentCharacterVariant,
} from './agent-registry-contract';

export const TIER_SCOPES = ['user', 'baby'] as const;
export type TierScope = (typeof TIER_SCOPES)[number];
export const TIER_SCOPE_LABELS: Record<TierScope, string> = { user: '用户', baby: '宝宝' };

/** 园长分组（系统分组）：主人是园长的宝宝能用所有形象 */
export const PRINCIPAL_GROUP_KEY = 'principal';
/** 老师分组：主人是老师的宝宝，教室名牌旁也显示徽章 */
export const TEACHER_GROUP_KEY = 'teacher';

export interface TierGroup {
  key: string;
  scope: TierScope;
  label: string;
  icon: string;
  description: string;
  /** 宝宝分组的徽章后缀，例如「宝宝」「小助教」 */
  levelSuffix: string | null;
  sortOrder: number;
  isSystem: boolean;
  isDefault: boolean;
  /** 预留：家长可以在「角色/职责」下拉框里自己选这个宝宝分组 */
  userSelectable: boolean;
  archived: boolean;
}

export interface TierLevel {
  id: string;
  groupKey: string;
  label: string;
  sortOrder: number;
  isDefault: boolean;
  isFree: boolean;
  upgradePriceCents: number | null;
  archived: boolean;
}

export interface TierConfig {
  groups: TierGroup[];
  levels: TierLevel[];
}

/** 人或宝宝的分组和等级（按等级 id 记，改名、调顺序不影响） */
export interface TierRef {
  groupKey: string;
  levelId: string;
}

export interface TierView extends TierRef {
  scope: TierScope;
  groupLabel: string;
  groupIcon: string;
  levelLabel: string;
  badge: string;
}

const bySort = <T extends { sortOrder: number; label: string }>(a: T, b: T) =>
  a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'zh-CN');

export function isTierScope(value: unknown): value is TierScope {
  return value === 'user' || value === 'baby';
}

export function findGroup(config: TierConfig, key: string): TierGroup | undefined {
  return config.groups.find((group) => group.key === key);
}

export function findLevel(config: TierConfig, id: string): TierLevel | undefined {
  return config.levels.find((level) => level.id === id);
}

/** 某个 scope 的分组，按顺序；默认不含停用的 */
export function scopeGroups(config: TierConfig, scope: TierScope, includeArchived = false): TierGroup[] {
  return config.groups.filter((group) => group.scope === scope && (includeArchived || !group.archived)).sort(bySort);
}

/** 某个分组的等级，按顺序；默认不含停用的 */
export function groupLevels(config: TierConfig, groupKey: string, includeArchived = false): TierLevel[] {
  return config.levels.filter((level) => level.groupKey === groupKey && (includeArchived || !level.archived)).sort(bySort);
}

export function defaultGroup(config: TierConfig, scope: TierScope): TierGroup | undefined {
  return config.groups.find((group) => group.scope === scope && group.isDefault && !group.archived) ?? scopeGroups(config, scope)[0];
}

export function defaultLevel(config: TierConfig, groupKey: string): TierLevel | undefined {
  const levels = groupLevels(config, groupKey);
  return levels.find((level) => level.isDefault) ?? levels[0];
}

/** 新人 / 新宝宝的分组和等级：默认分组的默认等级 */
export function defaultTierRef(config: TierConfig, scope: TierScope): TierRef | null {
  const group = defaultGroup(config, scope);
  const level = group ? defaultLevel(config, group.key) : undefined;
  return group && level ? { groupKey: group.key, levelId: level.id } : null;
}

/**
 * 徽章文字。
 * 用户：分组只有一个等级并且等级名和分组名相同时只显示「🏫 园长」，否则「🍎 老师 · 带班老师」。
 * 宝宝：图标 + 等级名 + 后缀，例如「🎒 托班宝宝」「🧑‍🏫 初级小助教」。
 */
export function tierBadge(config: TierConfig, group: TierGroup, level: TierLevel): string {
  const icon = group.icon ? `${group.icon} ` : '';
  if (group.scope === 'baby') return `${icon}${level.label}${group.levelSuffix ?? ''}`;
  const levels = groupLevels(config, group.key);
  if (levels.length <= 1 && level.label === group.label) return `${icon}${group.label}`;
  return `${icon}${group.label} · ${level.label}`;
}

/** 把数据库里的分组和等级变成显示用的样子；找不到（被删了或数据不对）时退回默认分组的默认等级 */
export function resolveTier(config: TierConfig, scope: TierScope, ref: Partial<TierRef> | null | undefined): TierView | null {
  let group = ref?.groupKey ? findGroup(config, ref.groupKey) : undefined;
  let level = ref?.levelId ? findLevel(config, ref.levelId) : undefined;
  if (!group || group.scope !== scope || !level || level.groupKey !== group.key) {
    const fallback = defaultTierRef(config, scope);
    group = fallback ? findGroup(config, fallback.groupKey) : undefined;
    level = fallback ? findLevel(config, fallback.levelId) : undefined;
  }
  if (!group || !level) return null;
  return {
    groupKey: group.key,
    levelId: level.id,
    scope,
    groupLabel: group.label,
    groupIcon: group.icon,
    levelLabel: level.label,
    badge: tierBadge(config, group, level),
  };
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

/** 后台给人 / 宝宝设分组和等级：{ groupKey, levelId }。停用的分组和等级不能再选（已经在用的不受影响）。 */
export function parseTierAssignment(input: unknown, config: TierConfig, scope: TierScope): Parsed<TierRef> {
  if (!isRecord(input)) return { ok: false, error: '请求体必须是对象' };
  if (Object.keys(input).some((key) => key !== 'groupKey' && key !== 'levelId')) {
    return { ok: false, error: '只能修改 groupKey 和 levelId' };
  }
  const group = typeof input.groupKey === 'string' ? findGroup(config, input.groupKey) : undefined;
  if (!group || group.scope !== scope) return { ok: false, error: `没有这个${TIER_SCOPE_LABELS[scope]}分组` };
  if (group.archived) return { ok: false, error: `「${group.label}」分组已停用，不能再选` };
  const level = typeof input.levelId === 'string' ? findLevel(config, input.levelId) : defaultLevel(config, group.key);
  if (!level || level.groupKey !== group.key) return { ok: false, error: `「${group.label}」分组里没有这个等级` };
  if (level.archived) return { ok: false, error: `「${level.label}」等级已停用，不能再选` };
  return { ok: true, value: { groupKey: group.key, levelId: level.id } };
}

// ---------- 后台「等级设置」：分组和等级的增改删，规则在这里统一判断（服务器端调用） ----------

const KEY_RE = /^[a-z][a-z0-9_]{1,31}$/;
const MAX_PRICE_CENTS = 100_000_000;

function cleanLabel(value: unknown, field: string, max: number, required: boolean): Parsed<string> {
  if (value === undefined && !required) return { ok: true, value: '' };
  if (typeof value !== 'string') return { ok: false, error: `${field}必须是文字` };
  const trimmed = value.trim();
  if (required && !trimmed) return { ok: false, error: `${field}不能为空` };
  if (Array.from(trimmed).length > max) return { ok: false, error: `${field}最多 ${max} 个字` };
  return { ok: true, value: trimmed };
}

export interface TierGroupCreate {
  scope: TierScope;
  key: string;
  label: string;
  icon: string;
  description: string;
  levelSuffix: string | null;
  /** 新分组至少要有一个等级，这是它的第一个（默认）等级 */
  firstLevelLabel: string;
}

export function parseTierGroupCreate(input: unknown, config: TierConfig): Parsed<TierGroupCreate> {
  if (!isRecord(input)) return { ok: false, error: '请求体必须是对象' };
  if (!isTierScope(input.scope)) return { ok: false, error: '分组要属于用户或宝宝' };
  if (typeof input.key !== 'string' || !KEY_RE.test(input.key)) {
    return { ok: false, error: '分组标识只能用小写字母开头的字母、数字、下划线，2–32 个字符' };
  }
  if (findGroup(config, input.key)) return { ok: false, error: '这个分组标识已经有了' };
  const label = cleanLabel(input.label, '分组名', 12, true);
  if (!label.ok) return label;
  const icon = cleanLabel(input.icon, '图标', 4, false);
  if (!icon.ok) return icon;
  const description = cleanLabel(input.description, '说明', 60, false);
  if (!description.ok) return description;
  const suffix = cleanLabel(input.levelSuffix, '徽章后缀', 8, false);
  if (!suffix.ok) return suffix;
  const firstLevel = cleanLabel(input.firstLevelLabel ?? input.label, '第一个等级名', 12, true);
  if (!firstLevel.ok) return firstLevel;
  return {
    ok: true,
    value: {
      scope: input.scope,
      key: input.key,
      label: label.value,
      icon: icon.value,
      description: description.value,
      levelSuffix: input.scope === 'baby' ? suffix.value || null : null,
      firstLevelLabel: firstLevel.value,
    },
  };
}

export interface TierGroupPatch {
  label?: string;
  icon?: string;
  description?: string;
  levelSuffix?: string | null;
  isDefault?: true;
  userSelectable?: boolean;
  archived?: boolean;
  move?: 'up' | 'down';
}

const GROUP_PATCH_KEYS = ['label', 'icon', 'description', 'levelSuffix', 'isDefault', 'userSelectable', 'archived', 'move'];

/** 改分组：系统分组（园长）不能停用；默认分组不能停用；停用的分组不能设为默认 */
export function parseTierGroupPatch(input: unknown, config: TierConfig, key: string): Parsed<TierGroupPatch> {
  const group = findGroup(config, key);
  if (!group) return { ok: false, error: '找不到这个分组' };
  if (!isRecord(input)) return { ok: false, error: '请求体必须是对象' };
  if (Object.keys(input).length === 0 || Object.keys(input).some((field) => !GROUP_PATCH_KEYS.includes(field))) {
    return { ok: false, error: '只能修改分组名、图标、说明、徽章后缀、默认、家长可选、停用和顺序' };
  }
  const patch: TierGroupPatch = {};
  if (input.label !== undefined) {
    const label = cleanLabel(input.label, '分组名', 12, true);
    if (!label.ok) return label;
    patch.label = label.value;
  }
  if (input.icon !== undefined) {
    const icon = cleanLabel(input.icon, '图标', 4, false);
    if (!icon.ok) return icon;
    patch.icon = icon.value;
  }
  if (input.description !== undefined) {
    const description = cleanLabel(input.description, '说明', 60, false);
    if (!description.ok) return description;
    patch.description = description.value;
  }
  if (input.levelSuffix !== undefined) {
    if (group.scope !== 'baby') return { ok: false, error: '只有宝宝分组有徽章后缀' };
    const suffix = cleanLabel(input.levelSuffix ?? '', '徽章后缀', 8, false);
    if (!suffix.ok) return suffix;
    patch.levelSuffix = suffix.value || null;
  }
  if (input.isDefault !== undefined) {
    if (input.isDefault !== true) return { ok: false, error: '只能把别的分组设为默认来替换默认分组' };
    if (group.archived) return { ok: false, error: '停用的分组不能设为默认' };
    patch.isDefault = true;
  }
  if (input.userSelectable !== undefined) {
    if (typeof input.userSelectable !== 'boolean') return { ok: false, error: 'userSelectable 必须是布尔值' };
    if (group.scope !== 'baby') return { ok: false, error: '只有宝宝分组可以让家长自己选' };
    patch.userSelectable = input.userSelectable;
  }
  if (input.archived !== undefined) {
    if (typeof input.archived !== 'boolean') return { ok: false, error: 'archived 必须是布尔值' };
    if (input.archived && group.isSystem) return { ok: false, error: `「${group.label}」是系统分组，不能停用` };
    if (input.archived && group.isDefault) return { ok: false, error: `「${group.label}」是默认分组，先把别的分组设为默认再停用` };
    patch.archived = input.archived;
  }
  if (input.move !== undefined) {
    if (input.move !== 'up' && input.move !== 'down') return { ok: false, error: 'move 只能是 up 或 down' };
    patch.move = input.move;
  }
  return { ok: true, value: patch };
}

/** 删除分组：系统分组、默认分组、有人或宝宝在用、有形象规则在用的都不能删 */
export function tierGroupDeleteError(config: TierConfig, key: string, usage: { members: number; rules: number }): string | null {
  const group = findGroup(config, key);
  if (!group) return '找不到这个分组';
  if (group.isSystem) return `「${group.label}」是系统分组，不能删除`;
  if (group.isDefault) return `「${group.label}」是默认分组，不能删除`;
  if (usage.members > 0) return `「${group.label}」还有 ${usage.members} 个${TIER_SCOPE_LABELS[group.scope]}在用，只能停用`;
  if (usage.rules > 0) return `「${group.label}」还在宝宝形象开放设置里用着，先改掉那里的设置`;
  return null;
}

export interface TierLevelCreate {
  groupKey: string;
  label: string;
  isFree: boolean;
  upgradePriceCents: number | null;
}

function parsePrice(value: unknown): Parsed<number | null> {
  if (value === null || value === undefined || value === '') return { ok: true, value: null };
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_PRICE_CENTS) {
    return { ok: false, error: '升级价格要是 0 到 1000000 元之间的金额（以分为单位的整数）' };
  }
  return { ok: true, value };
}

export function parseTierLevelCreate(input: unknown, config: TierConfig): Parsed<TierLevelCreate> {
  if (!isRecord(input)) return { ok: false, error: '请求体必须是对象' };
  const group = typeof input.groupKey === 'string' ? findGroup(config, input.groupKey) : undefined;
  if (!group) return { ok: false, error: '找不到这个分组' };
  const label = cleanLabel(input.label, '等级名', 12, true);
  if (!label.ok) return label;
  if (groupLevels(config, group.key, true).some((level) => level.label === label.value)) {
    return { ok: false, error: `「${group.label}」里已经有「${label.value}」这个等级` };
  }
  if (input.isFree !== undefined && typeof input.isFree !== 'boolean') return { ok: false, error: 'isFree 必须是布尔值' };
  const price = parsePrice(input.upgradePriceCents);
  if (!price.ok) return price;
  return { ok: true, value: { groupKey: group.key, label: label.value, isFree: input.isFree !== false, upgradePriceCents: price.value } };
}

export interface TierLevelPatch {
  label?: string;
  isDefault?: true;
  archived?: boolean;
  isFree?: boolean;
  upgradePriceCents?: number | null;
  move?: 'up' | 'down';
}

const LEVEL_PATCH_KEYS = ['label', 'isDefault', 'archived', 'isFree', 'upgradePriceCents', 'move'];

/** 改等级：默认等级不能停用；每个分组至少留一个没停用的等级；停用的等级不能设为默认 */
export function parseTierLevelPatch(input: unknown, config: TierConfig, id: string): Parsed<TierLevelPatch> {
  const level = findLevel(config, id);
  if (!level) return { ok: false, error: '找不到这个等级' };
  if (!isRecord(input)) return { ok: false, error: '请求体必须是对象' };
  if (Object.keys(input).length === 0 || Object.keys(input).some((field) => !LEVEL_PATCH_KEYS.includes(field))) {
    return { ok: false, error: '只能修改等级名、默认、停用、是否免费、升级价格和顺序' };
  }
  const patch: TierLevelPatch = {};
  if (input.label !== undefined) {
    const label = cleanLabel(input.label, '等级名', 12, true);
    if (!label.ok) return label;
    if (groupLevels(config, level.groupKey, true).some((other) => other.id !== id && other.label === label.value)) {
      return { ok: false, error: `这个分组里已经有「${label.value}」这个等级` };
    }
    patch.label = label.value;
  }
  if (input.isDefault !== undefined) {
    if (input.isDefault !== true) return { ok: false, error: '只能把别的等级设为默认来替换默认等级' };
    if (level.archived) return { ok: false, error: '停用的等级不能设为默认' };
    patch.isDefault = true;
  }
  if (input.archived !== undefined) {
    if (typeof input.archived !== 'boolean') return { ok: false, error: 'archived 必须是布尔值' };
    if (input.archived && !level.archived) {
      if (level.isDefault) return { ok: false, error: `「${level.label}」是默认等级，先把别的等级设为默认再停用` };
      if (groupLevels(config, level.groupKey).length <= 1) return { ok: false, error: '每个分组至少要留一个没停用的等级' };
    }
    patch.archived = input.archived;
  }
  if (input.isFree !== undefined) {
    if (typeof input.isFree !== 'boolean') return { ok: false, error: 'isFree 必须是布尔值' };
    patch.isFree = input.isFree;
  }
  if (input.upgradePriceCents !== undefined) {
    const price = parsePrice(input.upgradePriceCents);
    if (!price.ok) return price;
    patch.upgradePriceCents = price.value;
  }
  if (input.move !== undefined) {
    if (input.move !== 'up' && input.move !== 'down') return { ok: false, error: 'move 只能是 up 或 down' };
    patch.move = input.move;
  }
  return { ok: true, value: patch };
}

/** 删除等级：有人或宝宝在用（包括离园的宝宝）、形象规则在用的不能删，只能停用；默认等级和最后一个等级不能删 */
export function tierLevelDeleteError(config: TierConfig, id: string, usage: { members: number; rules: number }): string | null {
  const level = findLevel(config, id);
  if (!level) return '找不到这个等级';
  if (level.isDefault) return `「${level.label}」是默认等级，不能删除`;
  if (!level.archived && groupLevels(config, level.groupKey).length <= 1) return '每个分组至少要留一个没停用的等级';
  if (usage.members > 0) return `「${level.label}」还有 ${usage.members} 个在用，只能停用`;
  if (usage.rules > 0) return `「${level.label}」还在宝宝形象开放设置里用着，先改掉那里的设置`;
  return null;
}

/**
 * 家长在「角色/职责」下拉框里能选的宝宝分组：这只宝宝现在的分组（不变也算）+ 后台打开了「家长可以自己选」、没停用的分组。
 * 现在所有分组都没打开，所以下拉框只有当前分组，等于只能看不能改。
 */
export function ownerSelectableBabyGroups(config: TierConfig, currentGroupKey: string | null | undefined): TierGroup[] {
  return scopeGroups(config, 'baby').filter((group) => group.key === currentGroupKey || group.userSelectable);
}

/** 家长提交的宝宝分组是否允许：不传或和现在一样都放行；要换就必须是允许家长自己选的分组 */
export function ownerBabyGroupChoiceError(
  config: TierConfig,
  currentGroupKey: string | null | undefined,
  requested: unknown,
): string | null {
  if (requested === undefined || requested === null || requested === currentGroupKey) return null;
  if (typeof requested !== 'string') return '角色/职责格式不对';
  const group = findGroup(config, requested);
  if (!group || group.scope !== 'baby' || group.archived) return '没有这个角色/职责';
  if (!group.userSelectable) return `「${group.label}」要由管理员设置，主人不能自己选`;
  return null;
}

/** 宝宝自己的名牌徽章：普通的默认分组（上学）不显示，其他分组（例如小助教）显示 */
export function classroomBabyBadge(config: TierConfig, tier: TierView | null): string | null {
  if (!tier) return null;
  const group = findGroup(config, tier.groupKey);
  if (!group || group.isDefault) return null;
  return tier.badge;
}

/** 教室名牌旁的徽章种类：role = 宝宝自己的分组（小助教等）；teacher / principal = 主人是老师 / 园长 */
export const CLASSROOM_BADGE_KINDS = ['principal', 'teacher', 'role'] as const;
export type ClassroomBadgeKind = (typeof CLASSROOM_BADGE_KINDS)[number];
export interface ClassroomBadge {
  kind: ClassroomBadgeKind;
  text: string;
}

export function isClassroomBadge(value: unknown): value is ClassroomBadge {
  if (typeof value !== 'object' || value === null) return false;
  const badge = value as { kind?: unknown; text?: unknown };
  return (
    typeof badge.text === 'string' &&
    badge.text.trim().length > 0 &&
    (CLASSROOM_BADGE_KINDS as readonly string[]).includes(badge.kind as string)
  );
}

/**
 * 名牌下面的徽章分行（负责人 2026-12-06）：第一行是名牌本身（名字 + AI 应用 logo），
 * 第二行「园长的宝宝 / 带班老师的宝宝」，第三行宝宝自己的角色（例如「初级小助教」）。没有的行不占位置。
 */
export function nameTagBadgeRows(badges: readonly ClassroomBadge[] | null | undefined): ClassroomBadge[][] {
  if (!badges || badges.length === 0) return [];
  const owner = badges.filter((badge) => badge.kind === 'principal' || badge.kind === 'teacher');
  const role = badges.filter((badge) => badge.kind === 'role');
  return [owner, role].filter((row) => row.length > 0);
}

/** 名牌徽章设置（园长在后台「宝宝管理」改）：园长的宝宝、老师的宝宝的徽章各自显示不显示。默认都显示。 */
export interface NameTagBadgeSettings {
  showPrincipal: boolean;
  showTeacher: boolean;
}

export const DEFAULT_NAME_TAG_BADGE_SETTINGS: NameTagBadgeSettings = { showPrincipal: true, showTeacher: true };

export function sanitizeNameTagBadgeSettings(value: unknown): NameTagBadgeSettings {
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    showPrincipal: record.showPrincipal !== false,
    showTeacher: record.showTeacher !== false,
  };
}

export function parseNameTagBadgeSettingsPatch(
  input: unknown,
): { ok: true; value: Partial<NameTagBadgeSettings> } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, error: '请求体必须是对象' };
  const record = input as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0 || keys.some((key) => key !== 'showPrincipal' && key !== 'showTeacher')) {
    return { ok: false, error: '只能修改 showPrincipal 和 showTeacher' };
  }
  const value: Partial<NameTagBadgeSettings> = {};
  for (const key of keys as Array<keyof NameTagBadgeSettings>) {
    if (typeof record[key] !== 'boolean') return { ok: false, error: `${key} 必须是布尔值` };
    value[key] = record[key] as boolean;
  }
  return { ok: true, value };
}

/**
 * 教室名牌旁的徽章，方便知道有问题找谁（负责人确认）：
 * - 主人是园长：「🏫 园长的宝宝」；主人是老师：「🍎 带班老师的宝宝」（放在最前面，最显眼）
 * - 不是普通上学的宝宝：宝宝自己的徽章，例如「🧑‍🏫 初级小助教」
 * 家长的普通上学宝宝没有徽章。园长可以在后台分别关掉「园长的宝宝」「老师的宝宝」两种徽章（settings）。
 */
export function classroomNameTagBadges(
  config: TierConfig,
  baby: TierView | null,
  owner: TierView | null,
  settings: NameTagBadgeSettings = DEFAULT_NAME_TAG_BADGE_SETTINGS,
): ClassroomBadge[] {
  const badges: ClassroomBadge[] = [];
  if (owner && owner.scope === 'user') {
    const icon = owner.groupIcon ? `${owner.groupIcon} ` : '';
    if (owner.groupKey === PRINCIPAL_GROUP_KEY) {
      if (settings.showPrincipal) badges.push({ kind: 'principal', text: `${icon}${owner.groupLabel}的宝宝` });
    } else if (owner.groupKey === TEACHER_GROUP_KEY) {
      if (settings.showTeacher) badges.push({ kind: 'teacher', text: `${icon}${owner.levelLabel}的宝宝` });
    }
  }
  const babyBadge = classroomBabyBadge(config, baby);
  if (babyBadge) badges.push({ kind: 'role', text: babyBadge });
  return badges;
}

// ---------- 宝宝形象开放规则（形象是宝宝的属性，按宝宝的分组和等级判断） ----------

/** 所有宝宝都能用的基础形象 */
export const BASE_CHARACTER_VARIANTS: readonly AgentCharacterVariant[] = ['boy', 'girl', 'genderless'];

export const CHARACTER_VARIANT_LABELS: Record<AgentCharacterVariant, string> = {
  boy: '男孩外观',
  girl: '女孩外观',
  genderless: '无性别孩子外观',
  rabbit: '毛绒小兔子',
};

export interface CharacterAccessRule {
  groupKey: string;
  /** 这个宝宝分组里最低哪一级（按等级顺序比较） */
  minLevelId: string;
}

export interface CharacterAccessPolicy {
  variant: string;
  rules: CharacterAccessRule[];
}

/** 判断形象用的：这只宝宝的分组和等级，以及主人是不是园长 */
export interface BabyAccessContext {
  baby: TierRef;
  ownerIsPrincipal: boolean;
}

export function isBaseCharacterVariant(variant: string): boolean {
  return (BASE_CHARACTER_VARIANTS as readonly string[]).includes(variant);
}

/** 需要设置开放规则的形象（基础形象以外的全部） */
export function restrictedCharacterVariants(): AgentCharacterVariant[] {
  return AGENT_CHARACTER_VARIANTS.filter((variant) => !isBaseCharacterVariant(variant));
}

/** 能不能用这个形象：基础形象都能用；主人是园长的宝宝都能用；其他按宝宝分组 + 最低等级，没设置的只给园长的宝宝 */
export function canUseCharacter(
  variant: string,
  context: BabyAccessContext,
  policies: readonly CharacterAccessPolicy[],
  config: TierConfig,
): boolean {
  if (isBaseCharacterVariant(variant)) return true;
  if (context.ownerIsPrincipal) return true;
  const rule = policies.find((item) => item.variant === variant)?.rules.find((item) => item.groupKey === context.baby.groupKey);
  if (!rule) return false;
  const babyLevel = findLevel(config, context.baby.levelId);
  const minLevel = findLevel(config, rule.minLevelId);
  if (!babyLevel || babyLevel.groupKey !== rule.groupKey) return false;
  return !minLevel || babyLevel.sortOrder >= minLevel.sortOrder;
}

/** 给用不了的人看的说明，例如「园长专属」「园长、中班宝宝以上可用」 */
export function characterLockLabel(variant: string, policies: readonly CharacterAccessPolicy[], config: TierConfig): string {
  if (isBaseCharacterVariant(variant)) return '';
  const rules = policies.find((item) => item.variant === variant)?.rules ?? [];
  const parts = rules
    .map((rule) => ({ rule, group: findGroup(config, rule.groupKey), level: findLevel(config, rule.minLevelId) }))
    .filter((item): item is { rule: CharacterAccessRule; group: TierGroup; level: TierLevel | undefined } => Boolean(item.group))
    .sort((a, b) => a.group.sortOrder - b.group.sortOrder)
    .map(({ group, level }) => (level ? `${level.label}${group.levelSuffix ?? ''}以上` : `${group.label}的宝宝`));
  if (parts.length === 0) return '园长专属';
  return `${['园长', ...parts].join('、')}可用`;
}

export interface CharacterAvailability {
  variant: AgentCharacterVariant;
  label: string;
  allowed: boolean;
  lockLabel: string;
}

export function characterAvailability(
  context: BabyAccessContext,
  policies: readonly CharacterAccessPolicy[],
  config: TierConfig,
): CharacterAvailability[] {
  return AGENT_CHARACTER_VARIANTS.map((variant) => ({
    variant,
    label: CHARACTER_VARIANT_LABELS[variant],
    allowed: canUseCharacter(variant, context, policies, config),
    lockLabel: characterLockLabel(variant, policies, config),
  }));
}

/** 后台设形象开放规则：{ variant, rules: [{ groupKey, minLevelId }] }；空 rules = 只给园长的宝宝 */
export function parseCharacterAccessPatch(input: unknown, config: TierConfig): Parsed<CharacterAccessPolicy> {
  if (!isRecord(input)) return { ok: false, error: '请求体必须是对象' };
  if (typeof input.variant !== 'string' || !restrictedCharacterVariants().includes(input.variant as AgentCharacterVariant)) {
    return { ok: false, error: '只能设置男孩、女孩、无性别以外的形象' };
  }
  if (!Array.isArray(input.rules)) return { ok: false, error: 'rules 必须是列表' };
  const rules: CharacterAccessRule[] = [];
  for (const item of input.rules) {
    if (!isRecord(item) || typeof item.groupKey !== 'string' || typeof item.minLevelId !== 'string') {
      return { ok: false, error: '开放规则格式不对' };
    }
    const group = findGroup(config, item.groupKey);
    if (!group || group.scope !== 'baby') return { ok: false, error: '形象只能开放给宝宝分组' };
    if (group.archived) return { ok: false, error: `「${group.label}」分组已停用` };
    const level = findLevel(config, item.minLevelId);
    if (!level || level.groupKey !== group.key) return { ok: false, error: `「${group.label}」分组里没有这个等级` };
    if (level.archived) return { ok: false, error: `「${level.label}」等级已停用` };
    if (rules.some((rule) => rule.groupKey === group.key)) return { ok: false, error: `「${group.label}」重复了` };
    rules.push({ groupKey: group.key, minLevelId: level.id });
  }
  return { ok: true, value: { variant: input.variant, rules } };
}
