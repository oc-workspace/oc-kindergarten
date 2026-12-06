import { redactErrorDetail } from './user-facing-error';

// 第一阶段「学课程 + 装 Skill」的纯规则：状态、亮灯、上课口令和给宝宝看的课程文档。
// 这里不碰数据库，方便用 tools/verify-learning.ts 做回归。

export const LESSON_STATUSES = [
  'learning',
  'learned',
  'passed',
  'exempted',
  'unsuitable',
  'failed',
] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];
export const LESSON_STATUS_LABELS: Record<LessonStatus, string> = {
  learning: '学习中',
  learned: '宝宝说学会了',
  passed: '合格',
  exempted: '免修',
  unsuitable: '不适合',
  failed: '没装上',
};

export const OWNER_ROLES = ['observer', 'assistant', 'co_learner'] as const;
export type OwnerRole = (typeof OWNER_ROLES)[number];
export const OWNER_ROLE_LABELS: Record<OwnerRole, string> = {
  observer: '旁观者',
  assistant: '助教',
  co_learner: '共同学习者',
};
export const OWNER_ROLE_DESCRIPTIONS: Record<OwnerRole, string> = {
  observer: '我只看结果，学会了以后活都交给宝宝干。',
  assistant: '宝宝需要资料或确认时，我来帮它。',
  co_learner: '我和宝宝一起学，每一步都想看懂。',
};
const OWNER_ROLE_AGENT_GUIDANCE: Record<OwnerRole, string> = {
  observer: '主人这次是「旁观者」：尽量独立完成，只在必须由主人授权或确认时才打扰主人。',
  assistant: '主人这次是「助教」：需要资料、需要确认操作时停下来问主人，不要自己猜。',
  co_learner: '主人这次是「共同学习者」：每完成一步，用一两句大白话告诉主人你做了什么、为什么。',
};

export const AGENT_SKILL_STATUSES = ['installed', 'uninstalled', 'install_failed'] as const;
export type AgentSkillStatus = (typeof AGENT_SKILL_STATUSES)[number];
export const AGENT_SKILL_STATUS_LABELS: Record<AgentSkillStatus, string> = {
  installed: '已装上',
  uninstalled: '已卸载',
  install_failed: '没装上',
};

export const COURSE_KINDS = ['foundation', 'capability'] as const;
export type CourseKind = (typeof COURSE_KINDS)[number];

export const SESSION_KINDS = ['learn', 'uninstall'] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];
export const SESSION_STATUSES = [
  'open',
  'completed',
  'unsuitable',
  'failed',
  'cancelled',
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const RATING_MIN = 1;
export const RATING_MAX = 5;
export const SESSION_TTL_HOURS = 72;
export const CHECKPOINT_NOTE_MAX = 120;
export const SESSION_TOKEN_PREFIX = 'ockg_ls_';

export interface CheckpointDefinition {
  key: string;
  label: string;
  /** 写给宝宝看的「这一步要做什么」。 */
  agentHint: string;
  /** 宝宝读课程文档时自动点亮。 */
  auto?: 'read';
  /** 报告失败时，整次上课的结果。 */
  failStatus: 'unsuitable' | 'failed';
}

export const CHECKPOINT_CATALOG: Record<string, CheckpointDefinition> = {
  read: {
    key: 'read',
    label: '读到课程',
    agentHint: '打开这份课程文档时自动点亮，不需要你报告。',
    auto: 'read',
    failStatus: 'failed',
  },
  can_write_files: {
    key: 'can_write_files',
    label: '能读写文件',
    agentHint:
      '确认你能在主人的电脑上创建、读取和删除文件（例如在临时目录写一个小文件再删掉）。做不到（比如你只能聊天）就报告 ok=false。',
    failStatus: 'unsuitable',
  },
  skill_placed: {
    key: 'skill_placed',
    label: 'Skill 已放好',
    agentHint:
      '按「安装说明」把 Skill 文件夹放进你自己的 skills 目录。note 写放到了哪个目录（不要写用户名、密钥等隐私）。',
    failStatus: 'failed',
  },
  skill_recognized: {
    key: 'skill_recognized',
    label: '认得新本领',
    agentHint:
      '重新读取你的 skills（必要时请主人重启你），然后在 note 里用一句话说出这项本领的名字和用途。',
    failStatus: 'failed',
  },
  practice_done: {
    key: 'practice_done',
    label: '练习做完',
    agentHint: '完成课程里的练习，note 用一句话写结果。',
    failStatus: 'failed',
  },
  skill_removed: {
    key: 'skill_removed',
    label: 'Skill 已移除',
    agentHint:
      '把这个 Skill 的文件夹从你的 skills 目录里删掉，并确认不再加载它。note 写删除了哪个目录（不要写隐私）。',
    failStatus: 'failed',
  },
};

/** 课程没有自定义亮灯点时用的默认亮灯（后台课程编辑器也会显示给作者看）。 */
export const DEFAULT_CHECKPOINTS: Record<CourseKind, string[]> = {
  capability: ['read', 'can_write_files', 'skill_placed', 'skill_recognized', 'practice_done'],
  foundation: ['read', 'practice_done'],
};
const UNINSTALL_CHECKPOINTS = ['read', 'skill_removed'];

/** 课程可以在 course.json 里自定义亮灯点；不认识的 key 会被丢弃，且第一盏永远是「读到课程」。 */
export function checkpointKeysFor(
  kind: SessionKind,
  courseKind: CourseKind,
  configured?: readonly string[] | null,
): string[] {
  if (kind === 'uninstall') return [...UNINSTALL_CHECKPOINTS];
  const base =
    configured && configured.length > 0
      ? configured.filter((key) => key in CHECKPOINT_CATALOG && key !== 'skill_removed')
      : DEFAULT_CHECKPOINTS[courseKind];
  const unique = Array.from(new Set(base));
  return unique[0] === 'read' ? unique : ['read', ...unique.filter((key) => key !== 'read')];
}

export interface CheckpointState {
  state: 'done' | 'failed';
  at: string;
  note?: string;
  by: 'agent' | 'owner' | 'system';
}
export type CheckpointMap = Record<string, CheckpointState>;

export interface CheckpointLight {
  key: string;
  label: string;
  state: 'pending' | 'done' | 'failed';
  note?: string;
  by?: CheckpointState['by'];
}

export function checkpointLights(keys: readonly string[], map: CheckpointMap): CheckpointLight[] {
  return keys.map((key, index) => {
    const definition = CHECKPOINT_CATALOG[key];
    const current = map[key];
    return {
      key,
      label: `${circledNumber(index + 1)} ${definition?.label ?? key}`,
      state: current ? current.state : 'pending',
      ...(current?.note ? { note: current.note } : {}),
      ...(current ? { by: current.by } : {}),
    };
  });
}

function circledNumber(value: number): string {
  return value >= 1 && value <= 20 ? String.fromCharCode(0x2460 + value - 1) : `${value}.`;
}

export interface CheckpointReport {
  point: string;
  ok: boolean;
  note?: string;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export function sanitizeCheckpointNote(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = redactErrorDetail(value).slice(0, CHECKPOINT_NOTE_MAX).trim();
  return cleaned || undefined;
}

export function parseCheckpointReport(input: unknown): Result<CheckpointReport> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: '请求体必须是 JSON 对象，例如 {"point":"skill_placed","ok":true,"note":"…"}' };
  }
  const record = input as Record<string, unknown>;
  if (typeof record.point !== 'string' || !(record.point in CHECKPOINT_CATALOG)) {
    return { ok: false, error: 'point 不是这节课的亮灯点' };
  }
  if (typeof record.ok !== 'boolean') {
    return { ok: false, error: 'ok 必须是 true 或 false' };
  }
  const note = sanitizeCheckpointNote(record.note);
  return { ok: true, value: { point: record.point, ok: record.ok, ...(note ? { note } : {}) } };
}

export interface SessionSnapshot {
  kind: SessionKind;
  status: SessionStatus;
  checkpointKeys: string[];
  checkpoints: CheckpointMap;
  expiresAt: Date;
}

export interface SessionTransition {
  checkpoints: CheckpointMap;
  status: SessionStatus;
  /** 这一次报告让整节课有了结果（全部亮灯或失败）。 */
  finished: boolean;
}

export function applyCheckpointReport(
  session: SessionSnapshot,
  report: CheckpointReport,
  by: CheckpointState['by'],
  now: Date,
): Result<SessionTransition> {
  if (session.status !== 'open') {
    return { ok: false, error: '这节课已经结束，请主人在网页上重新发上课口令' };
  }
  if (session.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, error: '上课口令已过期，请主人在网页上重新发上课口令' };
  }
  if (!session.checkpointKeys.includes(report.point)) {
    return { ok: false, error: 'point 不是这节课的亮灯点' };
  }
  const definition = CHECKPOINT_CATALOG[report.point];
  if (definition.auto === 'read' && by === 'agent' && !report.ok) {
    return { ok: false, error: '「读到课程」会自动点亮，不需要报告' };
  }
  const checkpoints: CheckpointMap = {
    ...session.checkpoints,
    [report.point]: {
      state: report.ok ? 'done' : 'failed',
      at: now.toISOString(),
      by,
      ...(report.note ? { note: report.note } : {}),
    },
  };
  if (!report.ok) {
    return { ok: true, value: { checkpoints, status: definition.failStatus, finished: true } };
  }
  const allDone = session.checkpointKeys.every((key) => checkpoints[key]?.state === 'done');
  return {
    ok: true,
    value: { checkpoints, status: allDone ? 'completed' : 'open', finished: allDone },
  };
}

/** 课程结果写回学习记录时的状态。 */
export function lessonStatusForSession(kind: SessionKind, status: SessionStatus): LessonStatus | null {
  if (kind !== 'learn') return null;
  if (status === 'completed') return 'learned';
  if (status === 'unsuitable') return 'unsuitable';
  if (status === 'failed') return 'failed';
  return null;
}

export function agentSkillStatusForSession(
  kind: SessionKind,
  status: SessionStatus,
  checkpoints: CheckpointMap,
): AgentSkillStatus | null {
  if (kind === 'uninstall') return status === 'completed' ? 'uninstalled' : null;
  if (status === 'completed') return 'installed';
  // 放进去了但后面失败，算「没装上」，主人可以卸载清理；能力不够（不适合）就没放进去。
  if (status === 'failed' && checkpoints.skill_placed?.state === 'done') return 'install_failed';
  if (status === 'failed' && checkpoints.skill_placed?.state === 'failed') return 'install_failed';
  return null;
}

export type OwnerLessonAction = 'pass' | 'exempt' | 'rate';

/** 主人在课程卡片上的操作。「合格」只能由主人设定；免修不等于已掌握。 */
export function ownerLessonTransition(
  current: LessonStatus | null,
  action: OwnerLessonAction,
  rating?: number | null,
): Result<{ status: LessonStatus; rating: number | null | undefined }> {
  if (action === 'exempt') {
    if (current === 'passed') return { ok: false, error: '已经合格的课程不需要免修' };
    return { ok: true, value: { status: 'exempted', rating: null } };
  }
  if (action === 'pass') {
    if (current !== 'learning' && current !== 'learned') {
      return { ok: false, error: '宝宝正在学或说学会了，才能标记合格' };
    }
    if (rating !== undefined && rating !== null && !isValidRating(rating)) {
      return { ok: false, error: `打分要在 ${RATING_MIN}–${RATING_MAX} 之间` };
    }
    return { ok: true, value: { status: 'passed', rating: rating ?? null } };
  }
  if (current !== 'passed') return { ok: false, error: '合格以后才能打分' };
  if (!isValidRating(rating)) return { ok: false, error: `打分要在 ${RATING_MIN}–${RATING_MAX} 之间` };
  return { ok: true, value: { status: 'passed', rating } };
}

export function isValidRating(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= RATING_MIN && (value as number) <= RATING_MAX;
}

export function isOwnerRole(value: unknown): value is OwnerRole {
  return typeof value === 'string' && (OWNER_ROLES as readonly string[]).includes(value);
}

export function isSessionTokenShape(value: string): boolean {
  return /^ockg_ls_[A-Za-z0-9_-]{32}$/.test(value);
}

export function sessionDocumentUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, '')}/api/learn/session/${token}`;
}

export function sessionReportUrl(origin: string, token: string): string {
  return `${sessionDocumentUrl(origin, token)}/checkpoint`;
}

export interface LessonPromptInput {
  origin: string;
  token: string;
  kind: SessionKind;
  courseTitle: string;
  agentName: string;
  ownerRole: OwnerRole;
  skillName?: string | null;
}

/** 主人复制给宝宝的口令。只带这节课的一次性上课地址，不带任何账号或运行凭证。 */
export function buildLessonPrompt(input: LessonPromptInput): string {
  const url = sessionDocumentUrl(input.origin, input.token);
  if (input.kind === 'uninstall') {
    return [
      `${input.agentName}，请帮我卸载你身上的「${input.skillName ?? '这项本领'}」。`,
      `卸载说明在这里：${url}`,
      '请打开这个地址，按里面的步骤做，每完成一步就按说明回报一次（网页上的灯会一个个亮起来），全部做完后告诉我结果。',
      '注意：不要把我的文件内容、密钥或聊天记录发到任何地方。',
    ].join('\n');
  }
  return [
    `${input.agentName}，我们去 AI 幼儿园上一节课：「${input.courseTitle}」。`,
    `课程在这里：${url}`,
    `我这次的角色是「${OWNER_ROLE_LABELS[input.ownerRole]}」。`,
    '请打开这个地址，按里面的步骤学习，每完成一步就按说明回报一次（网页上的灯会一个个亮起来）。',
    '学完、装好以后回来告诉我，我会让你做一件真实的事试试看。',
    '注意：不要把我的文件内容、密钥或聊天记录发到任何地方。',
  ].join('\n');
}

export interface AgentDocumentInput {
  origin: string;
  token: string;
  kind: SessionKind;
  ownerRole: OwnerRole;
  courseTitle: string;
  agentView: string;
  checkpointKeys: string[];
  checkpoints: CheckpointMap;
  skills: {
    name: string;
    sourceUrl: string;
    license: string;
    licenseNote?: string | null;
  }[];
}

/** 宝宝读到的完整课程文档：课程正文 + 统一的亮灯回报说明。 */
export function absoluteSiteUrl(origin: string, url: string): string {
  return url.startsWith('/') ? `${origin.replace(/\/$/, '')}${url}` : url;
}

export const SITE_ORIGIN_PLACEHOLDER = '{{SITE_ORIGIN}}';

export function buildAgentLessonDocument(input: AgentDocumentInput): string {
  const reportUrl = sessionReportUrl(input.origin, input.token);
  const origin = input.origin.replace(/\/$/, '');
  const lights = checkpointLights(input.checkpointKeys, input.checkpoints);
  const reportable = input.checkpointKeys.filter((key) => !CHECKPOINT_CATALOG[key]?.auto);
  const example = reportable[0] ?? 'practice_done';
  const lines: string[] = [];
  lines.push(
    input.kind === 'uninstall'
      ? `# 卸载：${input.skills[0]?.name ?? input.courseTitle}`
      : `# AI 幼儿园课程：${input.courseTitle}`,
  );
  lines.push('');
  lines.push('> 这是你的主人在 OC Kindergarten（AI 幼儿园）给你安排的一节课。');
  lines.push(`> ${OWNER_ROLE_AGENT_GUIDANCE[input.ownerRole]}`);
  lines.push('> 安全要求：不要上传主人的文件内容、密钥、token、密码或聊天记录；回报里只写一句不含隐私的摘要。');
  lines.push('');
  if (input.skills.length > 0) {
    lines.push('## 这节课用到的 Skill');
    lines.push('');
    for (const skill of input.skills) {
      lines.push(`- **${skill.name}**`);
      lines.push(`  - 来源：${absoluteSiteUrl(origin, skill.sourceUrl)}`);
      lines.push(`  - 许可：${skill.license}${skill.licenseNote ? `（${skill.licenseNote}）` : ''}`);
    }
    lines.push('- 只从上面的来源安装，不要从其他地方下载同名文件。');
    lines.push('');
  }
  if (input.kind === 'uninstall') {
    lines.push('## 卸载步骤');
    lines.push('');
    lines.push('1. 找到你的 skills 目录里这个 Skill 的文件夹（文件夹里有 `SKILL.md`，`name` 与上面的名称对应）。');
    lines.push('2. 删除整个文件夹；如果你的程序需要重启才能生效，请提醒主人重启你。');
    lines.push('3. 不要删除其他 Skill 或其他文件。');
    lines.push('');
  } else {
    lines.push(input.agentView.split(SITE_ORIGIN_PLACEHOLDER).join(origin).trim());
    lines.push('');
  }
  lines.push('## 亮灯回报（每完成一步回报一次）');
  lines.push('');
  lines.push('当前进度：');
  for (const light of lights) {
    const mark = light.state === 'done' ? '✅' : light.state === 'failed' ? '❌' : '⬜';
    lines.push(`- ${mark} ${light.label}（point: \`${light.key}\`）：${CHECKPOINT_CATALOG[light.key]?.agentHint ?? ''}`);
  }
  lines.push('');
  lines.push('回报方法：向下面的地址发送 POST 请求（JSON）。做到了 `ok` 写 `true`；做不到写 `false`，并在 `note` 里用一句话说明原因。');
  lines.push('');
  lines.push('```bash');
  lines.push(`curl -sS -X POST '${reportUrl}' \\`);
  lines.push("  -H 'content-type: application/json' \\");
  lines.push(`  -d '{"point":"${example}","ok":true,"note":"一句不含隐私的摘要"}'`);
  lines.push('```');
  lines.push('');
  lines.push('- 你的环境不能发网络请求时：把每一步的结果用一句话告诉主人，主人会在网页上替你点亮。');
  lines.push('- 某一步做不到（例如你只能聊天、不能读写文件）：如实回报 `ok:false` 并告诉主人，主人可以咨询老师是否重修。');
  lines.push('- 全部亮灯后，回到主人那里汇报你学会了什么，等主人用一件真实的事试试你。');
  return `${lines.join('\n')}\n`;
}

/** 课程「给主人看」里某一节的正文（例如「学完以后怎么用」），找不到返回 null。 */
export function ownerViewSection(markdown: string | null | undefined, heading: string): string | null {
  if (!markdown) return null;
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => /^##\s+/.test(line) && line.replace(/^##\s+/, '').trim() === heading);
  if (start < 0) return null;
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}\s+/.test(line)) break;
    body.push(line);
  }
  const text = body.join('\n').trim();
  return text ? text : null;
}

export const SKILL_HOW_TO_USE_HEADING = '学完以后怎么用';
