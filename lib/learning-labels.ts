import type { CourseKind } from './learning-contract';

// 页面上共用的文案。
export const COURSE_KIND_BADGES: Record<CourseKind, string> = {
  foundation: '主人学',
  capability: '宝宝学本领',
};

export const SKILL_ORIGIN_LABELS: Record<string, string> = {
  official: '幼儿园自制',
  third_party: '来自 GitHub',
  community: '社区分享',
};

export const WELCOME_COURSE_SLUG = 'welcome';

/** 把 Skill 来源地址缩短成好读的文字，例如 github.com/anthropics/skills · skills/docx。 */
export function skillSourceLabel(sourceUrl: string): string {
  if (sourceUrl.startsWith('/api/skills/')) return 'AI 幼儿园提供下载';
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/#?]+)(?:\/tree\/[^/]+\/(.+))?/.exec(sourceUrl);
  if (!match) return sourceUrl;
  const repo = `github.com/${match[1]}/${match[2].replace(/\.git$/, '')}`;
  return match[3] ? `${repo} · ${match[3]}` : repo;
}
