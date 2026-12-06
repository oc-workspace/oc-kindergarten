// 「我用 AI 做了啥」：主人把合格的课分享出去。
// 只在服务器渲染文案；直接创建一条 source = 'lesson' 的成长瞬间，并以 unlisted（凭链接访问）发布。
import { randomBytes } from 'node:crypto';

import { and, asc, eq, isNull } from 'drizzle-orm';

import { AgentMomentError } from './agent-moments';
import { MAX_AGENT_MOMENT_TITLE_LENGTH } from './agent-moment-contract';
import { getDatabaseClient } from './db/client';
import {
  agentEnrollments,
  agentMoments,
  agentProfiles,
  courseSkills,
  courseVersions,
  courses,
  lessonProgress,
  parentUsers,
  skills,
} from './db/schema';
import { getActiveShareTemplate } from './share-templates';
import {
  cleanStoredShareText,
  defaultShareSummary,
  lessonShareValues,
  momentShareUrl,
  renderShareTemplate,
  type LessonShareContext,
  type LessonShareInput,
} from './share-template';

type Executor = ReturnType<typeof getDatabaseClient>['database'];

export interface LessonShareDetails extends LessonShareContext {
  lessonProgressId: string;
  agentId: string;
  courseSlug: string;
  defaultSummary: string;
}

/** 站点地址：PUBLIC_SITE_URL，没有就用 NEXTAUTH_URL（dev 是 https://kindergarten-dev.rococo.dev）。 */
export function shareSiteOrigin(fallback?: string): string {
  const configured = process.env.PUBLIC_SITE_URL?.trim() || process.env.NEXTAUTH_URL?.trim() || fallback || '';
  try {
    return new URL(configured).origin;
  } catch {
    return '';
  }
}

/** 读取一节课的分享信息：必须是当前主人自己的、合格的、宝宝没归档。 */
export async function getLessonShareDetails(
  parentUserId: string,
  lessonProgressId: string,
  executor?: Executor,
): Promise<LessonShareDetails> {
  const database = executor ?? getDatabaseClient().database;
  const rows = await database
    .select({
      lessonProgressId: lessonProgress.id,
      status: lessonProgress.status,
      rating: lessonProgress.rating,
      agentId: lessonProgress.agentId,
      courseId: courses.id,
      courseSlug: courses.slug,
      courseTitle: courseVersions.title,
      shareSummary: courseVersions.shareSummary,
      babyName: agentProfiles.displayName,
      ownerName: parentUsers.displayName,
    })
    .from(lessonProgress)
    .innerJoin(courses, eq(courses.id, lessonProgress.courseId))
    .innerJoin(courseVersions, eq(courseVersions.id, courses.currentVersionId))
    .innerJoin(
      agentProfiles,
      and(
        eq(agentProfiles.agentId, lessonProgress.agentId),
        eq(agentProfiles.ownerId, parentUserId),
        isNull(agentProfiles.archivedAt),
      ),
    )
    .innerJoin(
      agentEnrollments,
      and(eq(agentEnrollments.id, agentProfiles.enrollmentId), eq(agentEnrollments.parentUserId, parentUserId)),
    )
    .innerJoin(parentUsers, eq(parentUsers.id, parentUserId))
    .where(and(eq(lessonProgress.id, lessonProgressId), eq(lessonProgress.parentUserId, parentUserId)))
    .limit(1);
  const row = rows[0];
  if (!row) throw new AgentMomentError('not_found', '没有找到这节课的学习记录');
  if (row.status !== 'passed') {
    throw new AgentMomentError('invalid_state', '主人把这节课标为合格以后才能分享');
  }
  const skillRows = await database
    .select({ name: skills.name })
    .from(courseSkills)
    .innerJoin(skills, eq(skills.id, courseSkills.skillId))
    .where(eq(courseSkills.courseId, row.courseId))
    .orderBy(asc(courseSkills.sortOrder))
    .limit(1);
  const courseTitle = cleanStoredShareText(row.courseTitle, 60) || '一门新课';
  return {
    lessonProgressId: row.lessonProgressId,
    agentId: row.agentId,
    courseSlug: row.courseSlug,
    courseTitle,
    babyName: cleanStoredShareText(row.babyName, 48) || 'AI 宝宝',
    ownerName: cleanStoredShareText(row.ownerName, 40) || null,
    skillName: skillRows[0] ? cleanStoredShareText(skillRows[0].name, 60) || null : null,
    rating: row.rating,
    defaultSummary: defaultShareSummary(courseTitle, row.shareSummary).slice(0, 40),
  };
}

export interface LessonShareResult {
  momentId: string;
  shareSlug: string;
  url: string;
  text: string;
  templateSlug: string;
}

function isShareSlugConflict(error: unknown): boolean {
  let candidate = error;
  for (let depth = 0; depth < 4; depth += 1) {
    if (typeof candidate !== 'object' || candidate === null) return false;
    const record = candidate as { code?: unknown; constraint?: unknown; constraint_name?: unknown; cause?: unknown };
    if (record.code === '23505') {
      const constraint = record.constraint_name ?? record.constraint;
      return constraint === undefined || constraint === 'agent_moments_share_slug_uq';
    }
    candidate = record.cause;
  }
  return false;
}

/** 生成分享：校验归属和合格状态，渲染文案，创建并发布成长瞬间。 */
export async function createLessonShare(
  parentUserId: string,
  lessonProgressId: string,
  input: LessonShareInput,
  origin: string,
): Promise<LessonShareResult> {
  if (!origin) throw new AgentMomentError('invalid_state', '站点地址没有配置，暂时不能生成分享');
  const { database } = getDatabaseClient();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await database.transaction(async (tx) => {
        const executor = tx as unknown as Executor;
        const details = await getLessonShareDetails(parentUserId, lessonProgressId, executor);
        const template = await getActiveShareTemplate(executor);
        const shareSlug = randomBytes(24).toString('base64url');
        const url = momentShareUrl(origin, shareSlug);
        const text = renderShareTemplate(template.body, lessonShareValues(details, input, url));
        const title = Array.from(`学会了「${details.courseTitle}」`).slice(0, MAX_AGENT_MOMENT_TITLE_LENGTH).join('');
        const now = new Date();
        const inserted = await tx
          .insert(agentMoments)
          .values({
            ownerId: parentUserId,
            agentId: details.agentId,
            shareSlug,
            title,
            ownerCaption: input.ownerQuote,
            template: 'achievement',
            visibility: 'unlisted',
            status: 'published',
            publishedAt: now,
            source: 'lesson',
            lessonProgressId: details.lessonProgressId,
            courseSlugSnapshot: details.courseSlug,
            courseTitleSnapshot: details.courseTitle,
            skillNameSnapshot: details.skillName,
            workSummary: input.workSummary,
            workResult: input.workResult,
            workUrl: input.workUrl,
            ratingSnapshot: details.rating,
            showOwnerName: input.showOwnerName,
            shareTemplateSlug: template.slug,
            shareTextSnapshot: text,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: agentMoments.id });
        return { momentId: inserted[0]!.id, shareSlug, url, text, templateSlug: template.slug };
      });
    } catch (error) {
      if (!isShareSlugConflict(error) || attempt === 2) throw error;
    }
  }
  throw new AgentMomentError('conflict', '无法生成唯一分享链接，请重试');
}
