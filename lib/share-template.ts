// 「我用 AI 做了啥」分享文案：模板渲染和输入清洗。纯函数，前后端共用，不依赖数据库。
// 模板分两类：lesson（宝宝学会并合格后推荐这门课，带作业，链接是作业公开页）、
// course（学习区直接推荐一门课，链接是课程页）。种子模板在 content/share-templates/*.txt，部署时导入；
// 之后园长可以在后台改、加、删。不要把模板正文写进 JS/TS 字符串。

import { momentSensitiveKinds, sanitizeMomentText } from './agent-moment-sanitizer';

export const SHARE_TEMPLATE_KINDS = ['lesson', 'course'] as const;
export type ShareTemplateKind = (typeof SHARE_TEMPLATE_KINDS)[number];
export const SHARE_TEMPLATE_KIND_LABELS: Record<ShareTemplateKind, string> = {
  lesson: '推荐这门课（宝宝合格后，带作业）',
  course: '推荐课程（学习区，不用先学）',
};
export function isShareTemplateKind(value: unknown): value is ShareTemplateKind {
  return typeof value === 'string' && (SHARE_TEMPLATE_KINDS as readonly string[]).includes(value);
}

/** 每类的默认模板（园长没选或选的被停用时用） */
export const DEFAULT_SHARE_TEMPLATE_SLUGS: Record<ShareTemplateKind, string> = {
  lesson: 'classic-x',
  course: 'course-classic',
};
export const DEFAULT_SHARE_TEMPLATE_SLUG = DEFAULT_SHARE_TEMPLATE_SLUGS.lesson;
/** classroom_settings 里记「当前使用哪一套」的键 */
export const SHARE_TEMPLATE_SETTING_KEYS: Record<ShareTemplateKind, string> = {
  lesson: 'share.lessonTemplate',
  course: 'share.courseTemplate',
};
export const SHARE_TEMPLATE_SETTING_KEY = SHARE_TEMPLATE_SETTING_KEYS.lesson;
export const SHARE_TEMPLATE_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;
/** 后台新建模板的代号：小写字母、数字、连字符，2–40 个字符 */
export const SHARE_TEMPLATE_NEW_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,39}$/;
export const SHARE_TEMPLATE_BODY_MAX = 2000;
export const SHARE_TEMPLATE_NAME_MAX = 40;
export const SHARE_TEMPLATE_DESCRIPTION_MAX = 200;

/** 每类模板能用的占位符和说明（后台编辑时显示） */
export const SHARE_PLACEHOLDERS_BY_KIND: Record<ShareTemplateKind, ReadonlyArray<{ name: string; label: string }>> = {
  lesson: [
    { name: 'babyIntro', label: '宝宝介绍：小汤圆（AI 幼儿园的宝宝），主人选了显示昵称时是「阿树家的 AI 宝宝」' },
    { name: 'babyName', label: '宝宝名字' },
    { name: 'courseTitle', label: '课程名' },
    { name: 'stars', label: '主人打的星，例如 ★★★★☆；没打分时为空' },
    { name: 'workSummary', label: '做了啥（必填）' },
    { name: 'workResult', label: '效果（选填）' },
    { name: 'workUrl', label: '作品链接（选填）' },
    { name: 'ownerQuote', label: '主人说（选填）' },
    { name: 'skillName', label: '这门课装的 Skill 名字' },
    { name: 'url', label: '这次作业的公开页链接（必须有）' },
  ],
  course: [
    { name: 'courseTitle', label: '课程名' },
    { name: 'courseSummary', label: '课程简介' },
    { name: 'skillName', label: '学完会装上的 Skill 名字（没有时为空）' },
    { name: 'skillSummary', label: '这个 Skill 有啥用（没有时为空）' },
    { name: 'url', label: '课程页链接（必须有）' },
  ],
};

export const SHARE_PLACEHOLDERS = [
  'babyIntro',
  'babyName',
  'courseTitle',
  'courseSummary',
  'workSummary',
  'workResult',
  'ownerQuote',
  'skillName',
  'skillSummary',
  'stars',
  'workUrl',
  'url',
] as const;
export type SharePlaceholder = (typeof SHARE_PLACEHOLDERS)[number];
export type ShareTemplateValues = Partial<Record<SharePlaceholder, string | null | undefined>>;

export const SHARE_RENDER_RISKS = ['low', 'medium'] as const;
export type ShareRenderRisk = (typeof SHARE_RENDER_RISKS)[number];
export const SHARE_RENDER_RISK_LABELS: Record<ShareRenderRisk, string> = {
  low: '不怕错位',
  medium: '需真机看对齐',
};

/** 弹层里各项的字数上限（按字符数算，一个汉字算一个）。 */
export const SHARE_FIELD_LIMITS = {
  workSummary: 40,
  workResult: 40,
  ownerQuote: 60,
  workUrl: 300,
} as const;

export const SHARE_WORK_URL_HINT = '链接会公开给所有看到分享的人，私人文档请先确认权限';
export const SHARE_WECHAT_LINK_HINT = '部分链接在微信里可能需要复制到浏览器打开';

const PLACEHOLDER_PATTERN = /\{\{(\?)?([A-Za-z]+)\}\}/g;
const NEWLINE_PATTERN = /\r\n|[\r\n\u0085\u2028\u2029]/g;

function isPlaceholder(name: string): name is SharePlaceholder {
  return (SHARE_PLACEHOLDERS as readonly string[]).includes(name);
}

/** 用户输入只能有一行：换行变成空格，去掉首尾空格。 */
export function oneLine(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';
  return value.replace(NEWLINE_PATTERN, ' ').trim();
}

/**
 * 渲染分享文案：
 * - `{{x}}` 直接替换，空值换成空字符串；
 * - `{{?x}}` 的值为空时整行删掉；
 * - 不认识的占位符原样保留；
 * - 行里其他字符（行首空格、全角空格、反斜杠）一律保留；
 * - 连续空行合并成一个，去掉开头结尾的空行；换行统一成 \n。
 */
export function renderShareTemplate(body: string, values: ShareTemplateValues): string {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const kept: string[] = [];
  for (const line of lines) {
    let drop = false;
    const rendered = line.replace(PLACEHOLDER_PATTERN, (match, optional: string | undefined, name: string) => {
      if (!isPlaceholder(name)) return match;
      const value = oneLine(values[name]);
      if (optional && !value) drop = true;
      return value;
    });
    if (!drop) kept.push(rendered);
  }
  const merged: string[] = [];
  for (const line of kept) {
    const blank = line.trim() === '';
    if (blank && (merged.length === 0 || merged[merged.length - 1]!.trim() === '')) continue;
    merged.push(line);
  }
  while (merged.length > 0 && merged[merged.length - 1]!.trim() === '') merged.pop();
  return merged.join('\n');
}

/** 模板里用到的、不认识的占位符（后台校验和测试用）。给了 kind 时按这一类能用的算。 */
export function unknownPlaceholders(body: string, kind?: ShareTemplateKind): string[] {
  const allowed = kind ? SHARE_PLACEHOLDERS_BY_KIND[kind].map((item) => item.name) : null;
  const unknown = new Set<string>();
  body.replace(PLACEHOLDER_PATTERN, (match, _optional: string | undefined, name: string) => {
    if (allowed ? !allowed.includes(name) : !isPlaceholder(name)) unknown.add(match);
    return match;
  });
  return Array.from(unknown);
}

/** 后台保存模板前的检查；没问题返回 null。 */
export function shareTemplateBodyError(body: string, kind: ShareTemplateKind): string | null {
  if (!body.trim()) return '模板正文不能为空';
  if (Array.from(body).length > SHARE_TEMPLATE_BODY_MAX) return `模板正文最多 ${SHARE_TEMPLATE_BODY_MAX} 字`;
  if (!body.includes('{{url}}')) return '模板里必须有 {{url}}（分享链接），不然别人点不进来';
  if (!body.includes('{{courseTitle}}')) return '模板里必须有 {{courseTitle}}（课程名）';
  const unknown = unknownPlaceholders(body, kind);
  if (unknown.length > 0) return `这类模板不认识这些占位符：${unknown.join('、')}`;
  return null;
}

/** 4 分 → ★★★★☆；没打分 → 空。 */
export function formatShareStars(rating: number | null | undefined): string {
  if (!Number.isInteger(rating) || (rating as number) < 1 || (rating as number) > 5) return '';
  return '★'.repeat(rating as number) + '☆'.repeat(5 - (rating as number));
}

/** 小汤圆（阿树家的 AI 宝宝）／小汤圆（AI 幼儿园的宝宝）。 */
export function formatBabyIntro(babyName: string, ownerName: string | null | undefined): string {
  const owner = oneLine(ownerName);
  return owner ? `${babyName}（${owner}家的 AI 宝宝）` : `${babyName}（AI 幼儿园的宝宝）`;
}

/** 课程没有 shareSummary 时，「做了啥」的默认值。 */
export function defaultShareSummary(courseTitle: string, shareSummary?: string | null): string {
  const summary = oneLine(shareSummary);
  return summary || `学会了「${oneLine(courseTitle)}」`;
}

export type ShareTextResult = { ok: true; text: string | null } | { ok: false; error: string };

/**
 * 主人填的文字：变成一行，过成长瞬间的敏感信息检查（命中就拒绝，让主人自己删），超长截断。
 * 必填项为空时报错，选填项为空时返回 null。
 */
export function cleanShareText(
  value: unknown,
  options: { field: string; maximum: number; required?: boolean },
): ShareTextResult {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    return { ok: false, error: `${options.field}格式不对` };
  }
  const text = oneLine(value as string | null | undefined);
  if (!text) {
    return options.required ? { ok: false, error: `请填写${options.field}` } : { ok: true, text: null };
  }
  const sanitized = sanitizeMomentText(text, { mode: 'owner', maximum: options.maximum });
  if (sanitized.status === 'rejected') {
    return {
      ok: false,
      error:
        sanitized.reason === 'empty'
          ? `请填写${options.field}`
          : `${options.field}里好像有密钥、邮箱、电话或文件路径，请删掉后再试`,
    };
  }
  return { ok: true, text: sanitized.text };
}

/** 数据库里来的文字（宝宝名、课程名）：走一遍同样的清洗，命中敏感信息就替换成占位。 */
export function cleanStoredShareText(value: string, maximum: number): string {
  const sanitized = sanitizeMomentText(oneLine(value), { maximum });
  return sanitized.status === 'rejected' ? '' : sanitized.text;
}

const SECRET_QUERY_KEYS = new Set([
  'token',
  'key',
  'secret',
  'sig',
  'signature',
  'password',
  'passwd',
  'pwd',
  'auth',
  'authorization',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'apikey',
  'code',
  'credential',
  'credentials',
  'session',
  'sessionid',
  'xamzsignature',
  'xamzcredential',
  'xamzsecuritytoken',
]);

function isSecretQueryKey(rawKey: string): boolean {
  const key = rawKey.replace(/[_.-]/g, '').toLowerCase();
  return SECRET_QUERY_KEYS.has(key) || key.endsWith('token') || key.endsWith('secret');
}

function isLocalOrIpHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host.startsWith('[') || host.includes(':')) return true; // IPv6
  if (/^\d+(?:\.\d+){0,3}$/.test(host)) return true; // IPv4（含 127.1 这种简写）
  if (/^0x[0-9a-f]+$/i.test(host)) return true;
  return !host.includes('.');
}

export type WorkUrlResult = { ok: true; url: string | null } | { ok: false; error: string };

export const WORK_URL_SECRET_ERROR = '这个链接里好像带了密钥，请换一个公开分享链接';

/**
 * 作品链接：只收 https，≤ 300 字，不收本机和 IP 地址；去掉账号密码；
 * 查询参数或 # 后面带 token、key、secret 之类的直接拒绝。
 */
export function normalizeWorkUrl(value: unknown): WorkUrlResult {
  if (value === undefined || value === null) return { ok: true, url: null };
  if (typeof value !== 'string') return { ok: false, error: '作品链接格式不对' };
  const raw = value.trim();
  if (!raw) return { ok: true, url: null };
  if (/\s/.test(raw)) return { ok: false, error: '作品链接里不能有空格或换行' };
  if (Array.from(raw).length > SHARE_FIELD_LIMITS.workUrl) {
    return { ok: false, error: `作品链接太长了（最多 ${SHARE_FIELD_LIMITS.workUrl} 个字符）` };
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: '请填写完整的链接，以 https:// 开头' };
  }
  if (url.protocol !== 'https:') return { ok: false, error: '作品链接只支持 https:// 开头的网址' };
  if (isLocalOrIpHost(url.hostname)) return { ok: false, error: '作品链接不能是本机地址或 IP 地址' };
  url.username = '';
  url.password = '';
  if (Array.from(url.searchParams.keys()).some(isSecretQueryKey)) return { ok: false, error: WORK_URL_SECRET_ERROR };
  if (url.hash.length > 1) {
    const hashParams = new URLSearchParams(url.hash.slice(1).replace(/^[^?]*\?/, ''));
    if (Array.from(hashParams.keys()).some(isSecretQueryKey)) return { ok: false, error: WORK_URL_SECRET_ERROR };
  }
  const normalized = url.toString();
  // 长串 ID（文档、仓库地址里很常见）不算密钥；其他敏感规则命中就拒绝。
  const kinds = momentSensitiveKinds(normalized).filter((kind) => kind !== 'high_entropy');
  if (kinds.length > 0) return { ok: false, error: WORK_URL_SECRET_ERROR };
  if (normalized.length > SHARE_FIELD_LIMITS.workUrl) {
    return { ok: false, error: `作品链接太长了（最多 ${SHARE_FIELD_LIMITS.workUrl} 个字符）` };
  }
  return { ok: true, url: normalized };
}

export interface LessonShareInput {
  workSummary: string;
  workResult: string | null;
  workUrl: string | null;
  ownerQuote: string | null;
  showOwnerName: boolean;
}

export type LessonShareInputResult = { ok: true; value: LessonShareInput } | { ok: false; error: string };

/** 解析弹层提交的内容（前端预览和服务器用同一套规则）。 */
export function parseLessonShareInput(raw: unknown): LessonShareInputResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: '请求格式不对' };
  const input = raw as Record<string, unknown>;
  const summary = cleanShareText(input.workSummary, {
    field: '「做了啥」',
    maximum: SHARE_FIELD_LIMITS.workSummary,
    required: true,
  });
  if (!summary.ok) return summary;
  const result = cleanShareText(input.workResult, { field: '「效果」', maximum: SHARE_FIELD_LIMITS.workResult });
  if (!result.ok) return result;
  const quote = cleanShareText(input.ownerQuote, { field: '「主人说」', maximum: SHARE_FIELD_LIMITS.ownerQuote });
  if (!quote.ok) return quote;
  const workUrl = normalizeWorkUrl(input.workUrl);
  if (!workUrl.ok) return workUrl;
  if (input.showOwnerName !== undefined && typeof input.showOwnerName !== 'boolean') {
    return { ok: false, error: '「显示我的昵称」格式不对' };
  }
  return {
    ok: true,
    value: {
      workSummary: summary.text!,
      workResult: result.text,
      workUrl: workUrl.url,
      ownerQuote: quote.text,
      showOwnerName: input.showOwnerName === true,
    },
  };
}

export interface LessonShareContext {
  babyName: string;
  ownerName: string | null;
  courseTitle: string;
  skillName: string | null;
  rating: number | null;
}

/** 把课程信息和主人填的内容拼成模板变量。 */
export function lessonShareValues(
  context: LessonShareContext,
  input: LessonShareInput,
  shareUrl: string,
): ShareTemplateValues {
  return {
    babyIntro: formatBabyIntro(context.babyName, input.showOwnerName ? context.ownerName : null),
    babyName: context.babyName,
    courseTitle: context.courseTitle,
    workSummary: input.workSummary,
    workResult: input.workResult,
    ownerQuote: input.ownerQuote,
    skillName: context.skillName,
    stars: formatShareStars(context.rating),
    workUrl: input.workUrl,
    url: shareUrl,
  };
}

/** 后台预览用的示例数据（方案 6.8）。 */
export const SHARE_SAMPLE_VALUES: ShareTemplateValues = {
  babyIntro: '小汤圆（阿树家的 AI 宝宝）',
  babyName: '小汤圆',
  courseTitle: '写文档去 AI 味',
  workSummary: '帮主人把一篇周报改得不像 AI 写的',
  workResult: 'AI 味 82 分 → 23 分',
  ownerQuote: '终于能直接发给老板了',
  skillName: 'lieflat-less-ai-tone',
  stars: '★★★★★',
  workUrl: 'https://docs.example.com/weekly-report',
  url: 'https://kindergarten.rococo.dev/moments/k7Qx2m',
};

/** 课程推荐的示例数据（后台预览用） */
export const COURSE_SHARE_SAMPLE_VALUES: ShareTemplateValues = {
  courseTitle: '看懂 429 这类报错',
  courseSummary: 'Agent 报错了，一串编号看不懂？让宝宝学会把报错翻译成大白话，告诉你下一步怎么办。',
  skillName: '报错翻译官',
  skillSummary: '把 429、401 这类看不懂的报错翻译成大白话：什么意思、为什么、下一步怎么办。',
  url: 'https://kindergarten.rococo.dev/learn/read-error-codes',
};

export function shareSampleValues(kind: ShareTemplateKind): ShareTemplateValues {
  return kind === 'course' ? COURSE_SHARE_SAMPLE_VALUES : SHARE_SAMPLE_VALUES;
}

export interface CourseShareContext {
  title: string;
  summary: string;
  skillName?: string | null;
  skillSummary?: string | null;
}

/** 课程推荐的模板变量 */
export function courseShareValues(course: CourseShareContext, url: string): ShareTemplateValues {
  return {
    courseTitle: oneLine(course.title),
    courseSummary: oneLine(course.summary),
    skillName: oneLine(course.skillName),
    skillSummary: oneLine(course.skillSummary),
    url,
  };
}

/** 课程页地址 */
export function courseShareUrl(origin: string, courseSlug: string): string {
  return `${origin.replace(/\/+$/, '')}/learn/${encodeURIComponent(courseSlug)}`;
}

/** 分享页地址：服务器从 PUBLIC_SITE_URL（没有就用 NEXTAUTH_URL）取站点地址。 */
export function momentShareUrl(origin: string, shareSlug: string): string {
  return `${origin.replace(/\/+$/, '')}/moments/${shareSlug}`;
}
