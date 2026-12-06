import { CHECKPOINT_CATALOG, DEFAULT_CHECKPOINTS } from './learning-contract';

// 后台课程编辑器：前后端共用的字段规则。规则与仓库导入脚本（scripts/learning-content.mjs）保持一致。

export const COURSE_EDITOR_KINDS = ['foundation', 'capability'] as const;
export type CourseEditorKind = (typeof COURSE_EDITOR_KINDS)[number];
export const COURSE_EDITOR_AREAS = ['beginner', 'advanced', 'expert'] as const;
export type CourseEditorArea = (typeof COURSE_EDITOR_AREAS)[number];
/** 后台能设的状态：草稿（家长和宝宝看不到）、已发布、已下架 */
export const COURSE_ADMIN_STATUSES = ['draft', 'published', 'archived'] as const;
export type CourseAdminStatus = (typeof COURSE_ADMIN_STATUSES)[number];

export const COURSE_KIND_LABELS: Record<CourseEditorKind, string> = {
  foundation: '基础课',
  capability: '特色能力课',
};
export const COURSE_AREA_LABELS: Record<CourseEditorArea, string> = {
  beginner: '新手区',
  advanced: '进阶区',
  expert: '高手区',
};
export const COURSE_STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  in_review: '审核中',
  published: '已发布',
  archived: '已下架',
};

export const COURSE_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
/** /admin/courses/new 是新建页，课程标识不能叫 new */
export const RESERVED_COURSE_SLUGS = new Set(['new']);

export const COURSE_EDITOR_LIMITS = {
  title: 60,
  summary: 160,
  view: 20000,
  changeNote: 200,
  tagLength: 20,
  tags: 12,
  agentLength: 40,
  agents: 8,
  skills: 10,
  minutes: 600,
  sortOrder: 9999,
} as const;

/** 作者能勾选的亮灯点（「读到课程」永远是第一盏，自动加上） */
export const EDITABLE_COURSE_CHECKPOINTS = Object.keys(CHECKPOINT_CATALOG).filter(
  (key) => key !== 'skill_removed' && key !== 'read',
);

export function courseCheckpointLabel(key: string): string {
  return CHECKPOINT_CATALOG[key]?.label ?? key;
}

export function defaultCourseCheckpoints(kind: CourseEditorKind): string[] {
  return DEFAULT_CHECKPOINTS[kind];
}

const SECRET_RE = /ockg_[a-z]{2,8}_[A-Za-z0-9_-]{8,}|\bsk-[A-Za-z0-9]{16,}|\bghp_[A-Za-z0-9]{20,}|\bAKIA[A-Z0-9]{16}\b/;

export interface CourseDraft {
  slug: string;
  title: string;
  summary: string;
  kind: CourseEditorKind;
  area: CourseEditorArea;
  sortOrder: number;
  estimatedMinutes: number | null;
  tags: string[];
  suitableAgents: string[];
  skills: string[];
  checkpoints: string[];
  ownerView: string;
  agentView: string;
  changeNote: string | null;
}

export type CourseDraftResult =
  | { ok: true; value: CourseDraft }
  | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(errors: string[], value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${label}必填`);
    return '';
  }
  const trimmed = value.trim();
  if (Array.from(trimmed).length > max) errors.push(`${label}不能超过 ${max} 个字`);
  return trimmed;
}

function list(
  errors: string[],
  value: unknown,
  label: string,
  maxItems: number,
  maxLength: number,
): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    errors.push(`${label}格式不对`);
    return [];
  }
  const items = Array.from(new Set(value.map((item) => item.trim()).filter(Boolean)));
  if (items.length > maxItems) errors.push(`${label}最多 ${maxItems} 个`);
  if (items.some((item) => Array.from(item).length > maxLength)) {
    errors.push(`${label}每个不能超过 ${maxLength} 个字`);
  }
  return items;
}

function integer(
  errors: string[],
  value: unknown,
  label: string,
  min: number,
  max: number,
): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed) || parsed < min || parsed > max) {
    errors.push(`${label}要填 ${min}-${max} 的整数`);
    return null;
  }
  return parsed;
}

/** 把标签、适合的宝宝等「逗号分隔」的输入拆成列表（中英文逗号、顿号、换行都行）。 */
export function splitCourseList(value: string): string[] {
  return value
    .split(/[,，、\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * 校验后台提交的课程。knownSkillSlugs 是数据库里已有的 Skill。
 * 返回的 value 可以直接存库；errors 是给作者看的中文提示。
 */
export function parseCourseDraft(
  input: unknown,
  options: { knownSkillSlugs: ReadonlySet<string> },
): CourseDraftResult {
  if (!isRecord(input)) return { ok: false, errors: ['请求体必须是对象'] };
  const errors: string[] = [];

  const slug = typeof input.slug === 'string' ? input.slug.trim() : '';
  if (!COURSE_SLUG_RE.test(slug)) {
    errors.push('课程标识只能用小写字母、数字和连字符（-），1-60 个字符，不能以连字符开头或结尾');
  } else if (RESERVED_COURSE_SLUGS.has(slug)) {
    errors.push(`课程标识不能叫 ${slug}`);
  }

  const title = text(errors, input.title, '课程标题', COURSE_EDITOR_LIMITS.title);
  const summary = text(errors, input.summary, '一句话简介', COURSE_EDITOR_LIMITS.summary);

  const kind = input.kind;
  if (!COURSE_EDITOR_KINDS.includes(kind as CourseEditorKind)) errors.push('请选择课程类型');
  const area = input.area ?? 'beginner';
  if (!COURSE_EDITOR_AREAS.includes(area as CourseEditorArea)) errors.push('请选择课程所在区域');

  const sortOrder = integer(errors, input.sortOrder, '排序', 0, COURSE_EDITOR_LIMITS.sortOrder) ?? 0;
  const estimatedMinutes = integer(errors, input.estimatedMinutes, '预计时长', 1, COURSE_EDITOR_LIMITS.minutes);
  const tags = list(errors, input.tags, '标签', COURSE_EDITOR_LIMITS.tags, COURSE_EDITOR_LIMITS.tagLength);
  const suitableAgents = list(
    errors,
    input.suitableAgents,
    '适合的宝宝',
    COURSE_EDITOR_LIMITS.agents,
    COURSE_EDITOR_LIMITS.agentLength,
  );
  const skills = list(errors, input.skills, '关联的 Skill', COURSE_EDITOR_LIMITS.skills, 60);
  for (const skill of skills) {
    if (!options.knownSkillSlugs.has(skill)) errors.push(`找不到 Skill：${skill}`);
  }
  if (kind === 'capability' && skills.length === 0) errors.push('特色能力课至少要关联一个 Skill');

  const checkpoints = list(errors, input.checkpoints, '亮灯点', 10, 40).filter((key) => key !== 'read');
  for (const key of checkpoints) {
    if (!EDITABLE_COURSE_CHECKPOINTS.includes(key)) errors.push(`不认识的亮灯点：${key}`);
  }

  const ownerView = typeof input.ownerView === 'string' ? input.ownerView.trim() : '';
  const agentView = typeof input.agentView === 'string' ? input.agentView.trim() : '';
  if (!ownerView) errors.push('「给主人看」的内容不能为空');
  if (!agentView) errors.push('「给宝宝看」的内容不能为空');
  if (ownerView.length > COURSE_EDITOR_LIMITS.view) errors.push(`「给主人看」不能超过 ${COURSE_EDITOR_LIMITS.view} 个字符`);
  if (agentView.length > COURSE_EDITOR_LIMITS.view) errors.push(`「给宝宝看」不能超过 ${COURSE_EDITOR_LIMITS.view} 个字符`);

  const changeNoteRaw = typeof input.changeNote === 'string' ? input.changeNote.trim() : '';
  if (Array.from(changeNoteRaw).length > COURSE_EDITOR_LIMITS.changeNote) {
    errors.push(`修改说明不能超过 ${COURSE_EDITOR_LIMITS.changeNote} 个字`);
  }

  if (SECRET_RE.test(`${title}\n${summary}\n${ownerView}\n${agentView}\n${changeNoteRaw}`)) {
    errors.push('内容里疑似有密钥（例如 ockg_、sk-、ghp_ 开头的字符串），请删掉再保存');
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      slug,
      title,
      summary,
      kind: kind as CourseEditorKind,
      area: area as CourseEditorArea,
      sortOrder,
      estimatedMinutes,
      tags,
      suitableAgents,
      skills,
      checkpoints: checkpoints.length > 0 ? ['read', ...checkpoints] : [],
      ownerView,
      agentView,
      changeNote: changeNoteRaw || null,
    },
  };
}

/**
 * 计算版本指纹用的字段，顺序与导入脚本 validateCourse 的 versioned 一致：
 * 内容没变时不新增版本；Skill、状态、排序不算版本内容。
 */
export function courseVersionHashInput(draft: CourseDraft) {
  return {
    slug: draft.slug,
    title: draft.title,
    summary: draft.summary,
    tags: draft.tags,
    kind: draft.kind,
    area: draft.area,
    estimatedMinutes: draft.estimatedMinutes,
    suitableAgents: draft.suitableAgents,
    checkpoints: draft.checkpoints,
    changeNote: draft.changeNote,
    ownerView: draft.ownerView,
    agentView: draft.agentView,
  };
}
