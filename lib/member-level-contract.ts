// 用户等级体系（幼儿园主题）：园长 / 老师 / 学员，以及宝宝形象按组和等级开放的规则。
// 前后端共用，不依赖 Node 模块。

import {
  AGENT_CHARACTER_VARIANTS,
  type AgentCharacterVariant,
} from './agent-registry-contract';

export const MEMBER_GROUPS = ['principal', 'teacher', 'student'] as const;
export type MemberGroup = (typeof MEMBER_GROUPS)[number];

export const MEMBER_GROUP_LABELS: Record<MemberGroup, string> = {
  principal: '园长',
  teacher: '老师',
  student: '学员',
};

export const MEMBER_GROUP_ICONS: Record<MemberGroup, string> = {
  principal: '🏫',
  teacher: '🍎',
  student: '🎒',
};

export const MEMBER_GROUP_DESCRIPTIONS: Record<MemberGroup, string> = {
  principal: '总管理员，管理整个幼儿园',
  teacher: '管理员，带班、审核课程和反馈',
  student: '普通用户，带自己的宝宝来上学',
};

/** 每个组的等级名，下标 0 是第 1 级。园长只有一级；学员以后用于充值升级。 */
export const MEMBER_LEVEL_NAMES: Record<MemberGroup, readonly string[]> = {
  principal: ['园长'],
  teacher: ['助教老师', '带班老师', '主任老师'],
  student: ['托班', '小班', '中班', '大班', '学前班'],
};

export interface MemberStatus {
  group: MemberGroup;
  level: number;
}

export const DEFAULT_MEMBER_STATUS: MemberStatus = { group: 'student', level: 1 };

export function isMemberGroup(value: unknown): value is MemberGroup {
  return typeof value === 'string' && (MEMBER_GROUPS as readonly string[]).includes(value);
}

export function maxMemberLevel(group: MemberGroup): number {
  return MEMBER_LEVEL_NAMES[group].length;
}

/** 数据库里的值不合法时退回学员第 1 级，等级超出范围时截到有效范围。 */
export function normalizeMemberStatus(group: unknown, level: unknown): MemberStatus {
  const safeGroup = isMemberGroup(group) ? group : 'student';
  const raw = typeof level === 'number' && Number.isInteger(level) ? level : 1;
  return { group: safeGroup, level: Math.min(Math.max(raw, 1), maxMemberLevel(safeGroup)) };
}

export function memberLevelName(status: MemberStatus): string {
  return MEMBER_LEVEL_NAMES[status.group][status.level - 1] ?? MEMBER_LEVEL_NAMES[status.group][0]!;
}

/** 徽章文字，例如「🎒 学员 · 托班」「🏫 园长」 */
export function memberBadge(status: MemberStatus): string {
  const icon = MEMBER_GROUP_ICONS[status.group];
  const group = MEMBER_GROUP_LABELS[status.group];
  if (status.group === 'principal') return `${icon} ${group}`;
  return `${icon} ${group} · ${memberLevelName(status)}`;
}

export interface MemberView extends MemberStatus {
  groupLabel: string;
  levelName: string;
  badge: string;
}

export function toMemberView(status: MemberStatus): MemberView {
  return {
    ...status,
    groupLabel: MEMBER_GROUP_LABELS[status.group],
    levelName: memberLevelName(status),
    badge: memberBadge(status),
  };
}

export function parseMemberStatusPatch(
  input: unknown,
): { ok: true; value: MemberStatus } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, error: '请求体必须是对象' };
  }
  const record = input as Record<string, unknown>;
  if (Object.keys(record).some((key) => key !== 'group' && key !== 'level')) {
    return { ok: false, error: '只能修改 group 和 level' };
  }
  if (!isMemberGroup(record.group)) return { ok: false, error: '用户组只能是园长、老师或学员' };
  const level = record.level ?? 1;
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > maxMemberLevel(record.group)) {
    return { ok: false, error: `${MEMBER_GROUP_LABELS[record.group]}的等级只能是 1-${maxMemberLevel(record.group)}` };
  }
  return { ok: true, value: { group: record.group, level } };
}

// ---------- 宝宝形象权限 ----------

/** 所有人都能用的基础形象 */
export const BASE_CHARACTER_VARIANTS: readonly AgentCharacterVariant[] = ['boy', 'girl', 'genderless'];

export const CHARACTER_VARIANT_LABELS: Record<AgentCharacterVariant, string> = {
  boy: '男孩外观',
  girl: '女孩外观',
  genderless: '无性别孩子外观',
  rabbit: '毛绒小兔子',
};

export interface CharacterAccessPolicy {
  variant: string;
  allowedGroups: MemberGroup[];
  /** 学员至少要几级（只对学员生效） */
  minStudentLevel: number;
}

export function isBaseCharacterVariant(variant: string): boolean {
  return (BASE_CHARACTER_VARIANTS as readonly string[]).includes(variant);
}

/** 需要设置权限的形象（基础形象以外的全部） */
export function restrictedCharacterVariants(): AgentCharacterVariant[] {
  return AGENT_CHARACTER_VARIANTS.filter((variant) => !isBaseCharacterVariant(variant));
}

/** 能不能用这个形象：基础形象人人可用；园长全部可用；其他按后台设置，没有设置的只给园长。 */
export function canUseCharacter(
  variant: string,
  member: MemberStatus,
  policies: readonly CharacterAccessPolicy[],
): boolean {
  if (isBaseCharacterVariant(variant)) return true;
  if (member.group === 'principal') return true;
  const policy = policies.find((item) => item.variant === variant);
  if (!policy || !policy.allowedGroups.includes(member.group)) return false;
  return member.group !== 'student' || member.level >= policy.minStudentLevel;
}

/** 给用不了的人看的说明，例如「园长专属」「学员中班以上可用」 */
export function characterLockLabel(variant: string, policies: readonly CharacterAccessPolicy[]): string {
  if (isBaseCharacterVariant(variant)) return '';
  const policy = policies.find((item) => item.variant === variant);
  const groups = (policy?.allowedGroups ?? []).filter((group) => group !== 'principal');
  if (groups.length === 0) return '园长专属';
  const parts = groups.map((group) =>
    group === 'student' && policy && policy.minStudentLevel > 1
      ? `学员${MEMBER_LEVEL_NAMES.student[policy.minStudentLevel - 1] ?? ''}以上`
      : MEMBER_GROUP_LABELS[group],
  );
  return `${['园长', ...parts].join('、')}可用`;
}

export interface CharacterAvailability {
  variant: AgentCharacterVariant;
  label: string;
  allowed: boolean;
  lockLabel: string;
}

export function characterAvailability(
  member: MemberStatus,
  policies: readonly CharacterAccessPolicy[],
): CharacterAvailability[] {
  return AGENT_CHARACTER_VARIANTS.map((variant) => ({
    variant,
    label: CHARACTER_VARIANT_LABELS[variant],
    allowed: canUseCharacter(variant, member, policies),
    lockLabel: characterLockLabel(variant, policies),
  }));
}

export function parseCharacterAccessPatch(
  input: unknown,
): { ok: true; value: CharacterAccessPolicy } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, error: '请求体必须是对象' };
  }
  const record = input as Record<string, unknown>;
  if (typeof record.variant !== 'string' || !restrictedCharacterVariants().includes(record.variant as AgentCharacterVariant)) {
    return { ok: false, error: '只能设置男孩、女孩、无性别以外的形象' };
  }
  if (!Array.isArray(record.allowedGroups) || !record.allowedGroups.every(isMemberGroup)) {
    return { ok: false, error: '开放的用户组格式不对' };
  }
  const minStudentLevel = record.minStudentLevel ?? 1;
  if (
    typeof minStudentLevel !== 'number' ||
    !Number.isInteger(minStudentLevel) ||
    minStudentLevel < 1 ||
    minStudentLevel > maxMemberLevel('student')
  ) {
    return { ok: false, error: `学员最低等级只能是 1-${maxMemberLevel('student')}` };
  }
  return {
    ok: true,
    value: {
      variant: record.variant,
      // 园长总是能用，不单独存
      allowedGroups: Array.from(new Set(record.allowedGroups.filter((group) => group !== 'principal'))),
      minStudentLevel,
    },
  };
}
