import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';

import { getDatabaseClient } from './db/client';
import {
  agentEnrollments,
  agentProfiles,
  agentSkills,
  courseSkills,
  courseVersions,
  courses,
  lessonProgress,
  lessonSessions,
  skillLikes,
  skills,
} from './db/schema';
import {
  type AgentSkillStatus,
  type CheckpointLight,
  type CheckpointMap,
  type CheckpointReport,
  type CourseKind,
  type LessonStatus,
  type OwnerLessonAction,
  type OwnerRole,
  type SessionKind,
  type SessionStatus,
  SESSION_TTL_HOURS,
  SKILL_HOW_TO_USE_HEADING,
  agentSkillStatusForSession,
  applyCheckpointReport,
  checkpointKeysFor,
  checkpointLights,
  lessonStatusForSession,
  ownerLessonTransition,
  ownerViewSection,
} from './learning-contract';
import { generateSessionToken, hashSessionToken } from './learning-session-token';

// 第一阶段课程、Skill、上课亮灯的数据库读写。所有主人操作都在这里校验「宝宝属于这位主人」。

type Result<T> = { ok: true; value: T } | { ok: false; error: string; status: number };

export interface SkillSummary {
  slug: string;
  name: string;
  summary: string;
  tags: string[];
  suitableAgents: string[];
  origin: string;
  sourceUrl: string;
  license: string;
  licenseNote: string | null;
  author: string;
  authorUrl: string | null;
  likeCount: number;
  likedByMe: boolean;
}

export interface SkillDetail extends SkillSummary {
  description: string;
  sourceCommit: string | null;
  /** 幼儿园自制 Skill 的文件列表（网站直接提供下载）。 */
  files: string[];
  courses: { slug: string; title: string }[];
}

export interface CourseSummary {
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  kind: CourseKind;
  estimatedMinutes: number | null;
  suitableAgents: string[];
  skills: CourseSkillRef[];
}

export interface CourseSkillRef {
  slug: string;
  name: string;
  /** 一句话：这个 Skill 有啥用 */
  summary: string;
  sourceUrl: string;
  author: string;
}

export interface CourseDetail extends CourseSummary {
  version: number;
  ownerView: string;
  agentView: string;
  checkpointKeys: string[];
}

export interface OwnedAgent {
  agentId: string;
  displayName: string;
}

const MAX_QUERY_LENGTH = 40;

/** 关键字匹配：去掉 LIKE 通配符，按空格拆成多个词，每个词都要命中。 */
export function searchTerms(query: string | null | undefined): string[] {
  if (!query) return [];
  return query
    .slice(0, MAX_QUERY_LENGTH)
    .replace(/[%_\\]/g, ' ')
    .split(/\s+/)
    .map((term) => term.trim())
    .filter(Boolean)
    .slice(0, 5);
}

function db() {
  return getDatabaseClient().database;
}

async function skillsForCourses(courseIds: string[]) {
  if (courseIds.length === 0) return new Map<string, CourseSkillRef[]>();
  const rows = await db()
    .select({
      courseId: courseSkills.courseId,
      slug: skills.slug,
      name: skills.name,
      summary: skills.summary,
      sourceUrl: skills.sourceUrl,
      author: skills.author,
    })
    .from(courseSkills)
    .innerJoin(skills, eq(skills.id, courseSkills.skillId))
    .where(and(inArray(courseSkills.courseId, courseIds), eq(skills.status, 'published')))
    .orderBy(asc(courseSkills.sortOrder));
  const map = new Map<string, CourseSkillRef[]>();
  for (const row of rows) {
    const list = map.get(row.courseId) ?? [];
    list.push({ slug: row.slug, name: row.name, summary: row.summary, sourceUrl: row.sourceUrl, author: row.author });
    map.set(row.courseId, list);
  }
  return map;
}

export async function listPublishedCourses(query?: string | null): Promise<CourseSummary[]> {
  const terms = searchTerms(query);
  const conditions = [eq(courses.status, 'published')];
  for (const term of terms) {
    const pattern = `%${term}%`;
    conditions.push(
      sql`(${courseVersions.title} ilike ${pattern} or ${courseVersions.summary} ilike ${pattern} or array_to_string(${courseVersions.tags}, ' ') ilike ${pattern})`,
    );
  }
  const rows = await db()
    .select({
      id: courses.id,
      slug: courses.slug,
      kind: courses.kind,
      title: courseVersions.title,
      summary: courseVersions.summary,
      tags: courseVersions.tags,
      estimatedMinutes: courseVersions.estimatedMinutes,
      suitableAgents: courseVersions.suitableAgents,
    })
    .from(courses)
    .innerJoin(courseVersions, eq(courseVersions.id, courses.currentVersionId))
    .where(and(...conditions))
    .orderBy(asc(courses.sortOrder), asc(courses.slug));
  const skillMap = await skillsForCourses(rows.map((row) => row.id));
  return rows.map(({ id, ...row }) => ({
    ...row,
    kind: row.kind as CourseKind,
    skills: skillMap.get(id) ?? [],
  }));
}

async function loadCourseRow(slug: string) {
  const [row] = await db()
    .select({
      id: courses.id,
      slug: courses.slug,
      kind: courses.kind,
      version: courseVersions.version,
      title: courseVersions.title,
      summary: courseVersions.summary,
      tags: courseVersions.tags,
      estimatedMinutes: courseVersions.estimatedMinutes,
      suitableAgents: courseVersions.suitableAgents,
      ownerView: courseVersions.ownerView,
      agentView: courseVersions.agentView,
      checkpoints: courseVersions.checkpoints,
    })
    .from(courses)
    .innerJoin(courseVersions, eq(courseVersions.id, courses.currentVersionId))
    .where(and(eq(courses.slug, slug), eq(courses.status, 'published')))
    .limit(1);
  return row ?? null;
}

export async function getPublishedCourse(slug: string): Promise<CourseDetail | null> {
  const row = await loadCourseRow(slug);
  if (!row) return null;
  const skillMap = await skillsForCourses([row.id]);
  const { id, checkpoints, ...rest } = row;
  return {
    ...rest,
    kind: rest.kind as CourseKind,
    checkpointKeys: checkpointKeysFor('learn', rest.kind as CourseKind, checkpoints),
    skills: skillMap.get(id) ?? [],
  };
}

const likeCountColumn = sql<number>`(select count(*)::int from ${skillLikes} where ${skillLikes.skillId} = ${skills.id})`;

function likedByMeColumn(parentUserId: string | null) {
  if (!parentUserId) return sql<boolean>`false`;
  return sql<boolean>`exists(select 1 from ${skillLikes} where ${skillLikes.skillId} = ${skills.id} and ${skillLikes.parentUserId} = ${parentUserId})`;
}

const skillSummaryColumns = (parentUserId: string | null) => ({
  slug: skills.slug,
  name: skills.name,
  summary: skills.summary,
  tags: skills.tags,
  suitableAgents: skills.suitableAgents,
  origin: skills.origin,
  sourceUrl: skills.sourceUrl,
  license: skills.license,
  licenseNote: skills.licenseNote,
  author: skills.author,
  authorUrl: skills.authorUrl,
  likeCount: likeCountColumn,
  likedByMe: likedByMeColumn(parentUserId),
});

export async function listPublishedSkills(
  query: string | null | undefined,
  parentUserId: string | null,
): Promise<SkillSummary[]> {
  const terms = searchTerms(query);
  const conditions = [eq(skills.status, 'published')];
  for (const term of terms) {
    const pattern = `%${term}%`;
    conditions.push(
      sql`(${skills.name} ilike ${pattern} or ${skills.summary} ilike ${pattern} or ${skills.description} ilike ${pattern} or array_to_string(${skills.tags}, ' ') ilike ${pattern})`,
    );
  }
  const rows = await db()
    .select(skillSummaryColumns(parentUserId))
    .from(skills)
    .where(and(...conditions))
    .orderBy(asc(skills.sortOrder), asc(skills.slug));
  return rows.map((row) => ({ ...row, likeCount: Number(row.likeCount), likedByMe: Boolean(row.likedByMe) }));
}

export async function getPublishedSkill(slug: string, parentUserId: string | null): Promise<SkillDetail | null> {
  const [row] = await db()
    .select({
      ...skillSummaryColumns(parentUserId),
      id: skills.id,
      description: skills.description,
      sourceCommit: skills.sourceCommit,
      bundle: skills.bundle,
    })
    .from(skills)
    .where(and(eq(skills.slug, slug), eq(skills.status, 'published')))
    .limit(1);
  if (!row) return null;
  const linked = await db()
    .select({ slug: courses.slug, title: courseVersions.title })
    .from(courseSkills)
    .innerJoin(courses, eq(courses.id, courseSkills.courseId))
    .innerJoin(courseVersions, eq(courseVersions.id, courses.currentVersionId))
    .where(and(eq(courseSkills.skillId, row.id), eq(courses.status, 'published')))
    .orderBy(asc(courses.sortOrder));
  const { id: _id, bundle, ...rest } = row;
  const files = bundle && typeof bundle === 'object' ? Object.keys(bundle as Record<string, string>).sort() : [];
  return {
    ...rest,
    files,
    likeCount: Number(rest.likeCount),
    likedByMe: Boolean(rest.likedByMe),
    courses: linked,
  };
}

/** 幼儿园自制 Skill 的单个文件（只读、只限已发布的 Skill）。 */
export async function getSkillBundleFile(slug: string, filePath: string): Promise<string | null> {
  const [row] = await db()
    .select({ bundle: skills.bundle })
    .from(skills)
    .where(and(eq(skills.slug, slug), eq(skills.status, 'published')))
    .limit(1);
  const bundle = row?.bundle as Record<string, unknown> | null | undefined;
  if (!bundle || !Object.prototype.hasOwnProperty.call(bundle, filePath)) return null;
  const content = bundle[filePath];
  return typeof content === 'string' ? content : null;
}

export async function setSkillLike(
  skillSlug: string,
  parentUserId: string,
  liked: boolean,
): Promise<Result<{ likeCount: number; likedByMe: boolean }>> {
  const [skill] = await db()
    .select({ id: skills.id })
    .from(skills)
    .where(and(eq(skills.slug, skillSlug), eq(skills.status, 'published')))
    .limit(1);
  if (!skill) return { ok: false, error: '找不到这个 Skill', status: 404 };
  if (liked) {
    await db().insert(skillLikes).values({ skillId: skill.id, parentUserId }).onConflictDoNothing();
  } else {
    await db()
      .delete(skillLikes)
      .where(and(eq(skillLikes.skillId, skill.id), eq(skillLikes.parentUserId, parentUserId)));
  }
  const [count] = await db()
    .select({ value: sql<number>`count(*)::int` })
    .from(skillLikes)
    .where(eq(skillLikes.skillId, skill.id));
  return { ok: true, value: { likeCount: Number(count?.value ?? 0), likedByMe: liked } };
}

/** 主人名下仍在园（未归档、入园已完成或无入园记录）的宝宝。 */
export async function listOwnedAgents(parentUserId: string): Promise<OwnedAgent[]> {
  return db()
    .select({ agentId: agentProfiles.agentId, displayName: agentProfiles.displayName })
    .from(agentProfiles)
    .leftJoin(agentEnrollments, eq(agentEnrollments.id, agentProfiles.enrollmentId))
    .where(
      and(
        eq(agentProfiles.ownerId, parentUserId),
        isNull(agentProfiles.archivedAt),
        or(isNull(agentProfiles.enrollmentId), eq(agentEnrollments.status, 'active')),
      ),
    )
    .orderBy(asc(agentProfiles.createdAt));
}

async function findOwnedAgent(parentUserId: string, agentId: string): Promise<OwnedAgent | null> {
  const agents = await listOwnedAgents(parentUserId);
  return agents.find((agent) => agent.agentId === agentId) ?? null;
}

function newExpiry(now: Date): Date {
  return new Date(now.getTime() + SESSION_TTL_HOURS * 60 * 60 * 1000);
}

export interface StartedSession {
  sessionId: string;
  token: string;
  kind: SessionKind;
  agentName: string;
  courseTitle: string;
  skillName: string | null;
  ownerRole: OwnerRole;
}

export async function startLessonSession(input: {
  parentUserId: string;
  agentId: string;
  courseSlug: string;
  ownerRole: OwnerRole;
}): Promise<Result<StartedSession>> {
  const agent = await findOwnedAgent(input.parentUserId, input.agentId);
  if (!agent) return { ok: false, error: '只能给自己在园的宝宝安排上课', status: 403 };
  const course = await loadCourseRow(input.courseSlug);
  if (!course) return { ok: false, error: '找不到这门课', status: 404 };
  const kind = course.kind as CourseKind;
  const [firstSkill] = (await skillsForCourses([course.id])).get(course.id) ?? [];
  const skillRow = firstSkill
    ? (await db().select({ id: skills.id }).from(skills).where(eq(skills.slug, firstSkill.slug)).limit(1))[0]
    : undefined;
  const token = generateSessionToken();
  const now = new Date();
  const sessionId = await db().transaction(async (tx) => {
    await tx
      .update(lessonSessions)
      .set({ status: 'cancelled', finishedAt: now, updatedAt: now })
      .where(
        and(
          eq(lessonSessions.agentId, input.agentId),
          eq(lessonSessions.courseId, course.id),
          eq(lessonSessions.kind, 'learn'),
          eq(lessonSessions.status, 'open'),
        ),
      );
    await tx
      .insert(lessonProgress)
      .values({
        parentUserId: input.parentUserId,
        agentId: input.agentId,
        courseId: course.id,
        courseVersion: course.version,
        ownerRole: input.ownerRole,
        status: 'learning',
      })
      .onConflictDoUpdate({
        target: [lessonProgress.agentId, lessonProgress.courseId],
        set: {
          parentUserId: input.parentUserId,
          courseVersion: course.version,
          ownerRole: input.ownerRole,
          status: 'learning',
          rating: null,
          learnedAt: null,
          passedAt: null,
          startedAt: now,
          updatedAt: now,
        },
      });
    const [session] = await tx
      .insert(lessonSessions)
      .values({
        tokenHash: hashSessionToken(token),
        kind: 'learn',
        parentUserId: input.parentUserId,
        agentId: input.agentId,
        courseId: course.id,
        courseVersion: course.version,
        skillId: skillRow?.id ?? null,
        ownerRole: input.ownerRole,
        checkpointKeys: checkpointKeysFor('learn', kind, course.checkpoints),
        checkpoints: {},
        expiresAt: newExpiry(now),
      })
      .returning({ id: lessonSessions.id });
    return session.id;
  });
  return {
    ok: true,
    value: {
      sessionId,
      token,
      kind: 'learn',
      agentName: agent.displayName,
      courseTitle: course.title,
      skillName: firstSkill?.name ?? null,
      ownerRole: input.ownerRole,
    },
  };
}

export async function startUninstallSession(input: {
  parentUserId: string;
  agentId: string;
  skillSlug: string;
}): Promise<Result<StartedSession>> {
  const agent = await findOwnedAgent(input.parentUserId, input.agentId);
  if (!agent) return { ok: false, error: '只能给自己在园的宝宝卸载 Skill', status: 403 };
  const [skill] = await db()
    .select({ id: skills.id, name: skills.name })
    .from(skills)
    .where(eq(skills.slug, input.skillSlug))
    .limit(1);
  if (!skill) return { ok: false, error: '找不到这个 Skill', status: 404 };
  const token = generateSessionToken();
  const now = new Date();
  const sessionId = await db().transaction(async (tx) => {
    await tx
      .update(lessonSessions)
      .set({ status: 'cancelled', finishedAt: now, updatedAt: now })
      .where(
        and(
          eq(lessonSessions.agentId, input.agentId),
          eq(lessonSessions.skillId, skill.id),
          eq(lessonSessions.kind, 'uninstall'),
          eq(lessonSessions.status, 'open'),
        ),
      );
    const [session] = await tx
      .insert(lessonSessions)
      .values({
        tokenHash: hashSessionToken(token),
        kind: 'uninstall',
        parentUserId: input.parentUserId,
        agentId: input.agentId,
        skillId: skill.id,
        ownerRole: 'observer',
        checkpointKeys: checkpointKeysFor('uninstall', 'capability'),
        checkpoints: {},
        expiresAt: newExpiry(now),
      })
      .returning({ id: lessonSessions.id });
    return session.id;
  });
  return {
    ok: true,
    value: {
      sessionId,
      token,
      kind: 'uninstall',
      agentName: agent.displayName,
      courseTitle: '',
      skillName: skill.name,
      ownerRole: 'observer',
    },
  };
}

export interface SessionView {
  sessionId: string;
  kind: SessionKind;
  status: SessionStatus;
  lights: CheckpointLight[];
  expiresAt: string;
  agentId: string;
}

function toSessionView(row: {
  id: string;
  kind: string;
  status: string;
  checkpointKeys: string[];
  checkpoints: unknown;
  expiresAt: Date;
  agentId: string;
}): SessionView {
  return {
    sessionId: row.id,
    kind: row.kind as SessionKind,
    status: row.status as SessionStatus,
    lights: checkpointLights(row.checkpointKeys, (row.checkpoints ?? {}) as CheckpointMap),
    expiresAt: row.expiresAt.toISOString(),
    agentId: row.agentId,
  };
}

const sessionColumns = {
  id: lessonSessions.id,
  kind: lessonSessions.kind,
  status: lessonSessions.status,
  checkpointKeys: lessonSessions.checkpointKeys,
  checkpoints: lessonSessions.checkpoints,
  expiresAt: lessonSessions.expiresAt,
  agentId: lessonSessions.agentId,
  parentUserId: lessonSessions.parentUserId,
  courseId: lessonSessions.courseId,
  courseVersion: lessonSessions.courseVersion,
  skillId: lessonSessions.skillId,
  ownerRole: lessonSessions.ownerRole,
};

export async function getOwnerSession(parentUserId: string, sessionId: string): Promise<SessionView | null> {
  const [row] = await db()
    .select(sessionColumns)
    .from(lessonSessions)
    .where(and(eq(lessonSessions.id, sessionId), eq(lessonSessions.parentUserId, parentUserId)))
    .limit(1);
  return row ? toSessionView(row) : null;
}

export interface AgentSessionDocument {
  kind: SessionKind;
  ownerRole: OwnerRole;
  courseTitle: string;
  agentView: string;
  checkpointKeys: string[];
  checkpoints: CheckpointMap;
  skills: { name: string; sourceUrl: string; license: string; licenseNote: string | null }[];
}

/** 宝宝打开上课地址：返回课程文档所需内容，并自动点亮「读到课程」。 */
export async function openSessionByToken(token: string): Promise<Result<AgentSessionDocument>> {
  const tokenHash = hashSessionToken(token);
  const [row] = await db()
    .select(sessionColumns)
    .from(lessonSessions)
    .where(eq(lessonSessions.tokenHash, tokenHash))
    .limit(1);
  if (!row) return { ok: false, error: '上课地址无效，请主人在网页上重新发上课口令', status: 404 };
  const now = new Date();
  if (row.status !== 'open' || row.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, error: '这节课已经结束或过期，请主人在网页上重新发上课口令', status: 410 };
  }
  let checkpoints = (row.checkpoints ?? {}) as CheckpointMap;
  if (!checkpoints.read) {
    const outcome = await reportSessionCheckpoint(row.id, { point: 'read', ok: true }, 'system');
    if (outcome.ok) checkpoints = outcome.value.checkpoints;
  }
  let courseTitle = '';
  let agentView = '';
  if (row.courseId && row.courseVersion) {
    const [version] = await db()
      .select({ title: courseVersions.title, agentView: courseVersions.agentView })
      .from(courseVersions)
      .where(and(eq(courseVersions.courseId, row.courseId), eq(courseVersions.version, row.courseVersion)))
      .limit(1);
    courseTitle = version?.title ?? '';
    agentView = version?.agentView ?? '';
  }
  const skillColumns = {
    name: skills.name,
    sourceUrl: skills.sourceUrl,
    license: skills.license,
    licenseNote: skills.licenseNote,
  };
  let sessionSkills: AgentSessionDocument['skills'] = [];
  if (row.kind === 'learn' && row.courseId) {
    sessionSkills = await db()
      .select(skillColumns)
      .from(courseSkills)
      .innerJoin(skills, eq(skills.id, courseSkills.skillId))
      .where(eq(courseSkills.courseId, row.courseId))
      .orderBy(asc(courseSkills.sortOrder));
  } else if (row.skillId) {
    sessionSkills = await db().select(skillColumns).from(skills).where(eq(skills.id, row.skillId)).limit(1);
  }
  return {
    ok: true,
    value: {
      kind: row.kind as SessionKind,
      ownerRole: row.ownerRole as OwnerRole,
      courseTitle,
      agentView,
      checkpointKeys: row.checkpointKeys,
      checkpoints,
      skills: sessionSkills,
    },
  };
}

export async function findSessionIdByToken(token: string): Promise<string | null> {
  const [row] = await db()
    .select({ id: lessonSessions.id })
    .from(lessonSessions)
    .where(eq(lessonSessions.tokenHash, hashSessionToken(token)))
    .limit(1);
  return row?.id ?? null;
}

/** 亮灯：在事务里锁住这次上课，结束时同步学习记录和宝宝的 Skill 状态。 */
export async function reportSessionCheckpoint(
  sessionId: string,
  report: CheckpointReport,
  by: 'agent' | 'owner' | 'system',
): Promise<Result<{ checkpoints: CheckpointMap; status: SessionStatus }>> {
  return db().transaction(async (tx) => {
    const [row] = await tx
      .select(sessionColumns)
      .from(lessonSessions)
      .where(eq(lessonSessions.id, sessionId))
      .for('update')
      .limit(1);
    if (!row) return { ok: false as const, error: '找不到这节课', status: 404 };
    const now = new Date();
    const transition = applyCheckpointReport(
      {
        kind: row.kind as SessionKind,
        status: row.status as SessionStatus,
        checkpointKeys: row.checkpointKeys,
        checkpoints: (row.checkpoints ?? {}) as CheckpointMap,
        expiresAt: row.expiresAt,
      },
      report,
      by,
      now,
    );
    if (!transition.ok) return { ok: false as const, error: transition.error, status: 409 };
    const { checkpoints, status, finished } = transition.value;
    await tx
      .update(lessonSessions)
      .set({ checkpoints, status, updatedAt: now, ...(finished ? { finishedAt: now } : {}) })
      .where(eq(lessonSessions.id, row.id));
    if (finished) {
      const kind = row.kind as SessionKind;
      const lessonStatus = lessonStatusForSession(kind, status);
      if (lessonStatus && row.courseId) {
        await tx
          .update(lessonProgress)
          .set({
            status: lessonStatus,
            updatedAt: now,
            ...(lessonStatus === 'learned' ? { learnedAt: now } : {}),
          })
          .where(
            and(
              eq(lessonProgress.agentId, row.agentId),
              eq(lessonProgress.courseId, row.courseId),
              eq(lessonProgress.status, 'learning'),
            ),
          );
      }
      const skillStatus = agentSkillStatusForSession(kind, status, checkpoints);
      if (skillStatus) {
        // 上课：这门课的全部配套 Skill；卸载：只有这一个 Skill。
        const affected =
          kind === 'learn' && row.courseId
            ? await tx
                .select({ id: skills.id, sourceCommit: skills.sourceCommit })
                .from(courseSkills)
                .innerJoin(skills, eq(skills.id, courseSkills.skillId))
                .where(eq(courseSkills.courseId, row.courseId))
            : row.skillId
              ? await tx
                  .select({ id: skills.id, sourceCommit: skills.sourceCommit })
                  .from(skills)
                  .where(eq(skills.id, row.skillId))
              : [];
        for (const skill of affected) {
          await upsertAgentSkill(tx, row.parentUserId, row.agentId, skill.id, skillStatus, skill.sourceCommit, now);
        }
      }
    }
    return { ok: true as const, value: { checkpoints, status } };
  });
}

type Transaction = Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0];

async function upsertAgentSkill(
  tx: Transaction,
  parentUserId: string,
  agentId: string,
  skillId: string,
  status: AgentSkillStatus,
  sourceCommit: string | null,
  now: Date,
) {
  await tx
    .insert(agentSkills)
    .values({ parentUserId, agentId, skillId, status, sourceCommit })
    .onConflictDoUpdate({
      target: [agentSkills.agentId, agentSkills.skillId],
      set: { parentUserId, status, sourceCommit, updatedAt: now },
    });
}

export async function ownerReportCheckpoint(
  parentUserId: string,
  sessionId: string,
  report: CheckpointReport,
): Promise<Result<SessionView>> {
  const session = await getOwnerSession(parentUserId, sessionId);
  if (!session) return { ok: false, error: '找不到这节课', status: 404 };
  const outcome = await reportSessionCheckpoint(sessionId, report, 'owner');
  if (!outcome.ok) return outcome;
  const updated = await getOwnerSession(parentUserId, sessionId);
  return updated ? { ok: true, value: updated } : { ok: false, error: '找不到这节课', status: 404 };
}

export async function applyOwnerLessonAction(input: {
  parentUserId: string;
  agentId: string;
  courseSlug: string;
  action: OwnerLessonAction;
  rating?: number | null;
}): Promise<Result<{ status: LessonStatus; rating: number | null }>> {
  const agent = await findOwnedAgent(input.parentUserId, input.agentId);
  if (!agent) return { ok: false, error: '只能操作自己在园的宝宝', status: 403 };
  const course = await loadCourseRow(input.courseSlug);
  if (!course) return { ok: false, error: '找不到这门课', status: 404 };
  const [current] = await db()
    .select({ status: lessonProgress.status, rating: lessonProgress.rating })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.agentId, input.agentId), eq(lessonProgress.courseId, course.id)))
    .limit(1);
  const transition = ownerLessonTransition(
    (current?.status as LessonStatus | undefined) ?? null,
    input.action,
    input.rating,
  );
  if (!transition.ok) return { ok: false, error: transition.error, status: 409 };
  const now = new Date();
  const rating = transition.value.rating === undefined ? current?.rating ?? null : transition.value.rating;
  await db()
    .insert(lessonProgress)
    .values({
      parentUserId: input.parentUserId,
      agentId: input.agentId,
      courseId: course.id,
      courseVersion: course.version,
      ownerRole: 'observer',
      status: transition.value.status,
      rating,
      ...(transition.value.status === 'passed' ? { passedAt: now } : {}),
    })
    .onConflictDoUpdate({
      target: [lessonProgress.agentId, lessonProgress.courseId],
      set: {
        status: transition.value.status,
        rating,
        updatedAt: now,
        ...(input.action === 'pass' ? { passedAt: now } : {}),
      },
    });
  return { ok: true, value: { status: transition.value.status, rating } };
}

/** 主人自己处理过（例如手动删掉了文件夹）时，直接把宝宝身上的 Skill 标成已卸载。 */
export async function ownerMarkSkillUninstalled(
  parentUserId: string,
  agentId: string,
  skillSlug: string,
): Promise<Result<{ status: AgentSkillStatus }>> {
  const agent = await findOwnedAgent(parentUserId, agentId);
  if (!agent) return { ok: false, error: '只能操作自己在园的宝宝', status: 403 };
  const [skill] = await db().select({ id: skills.id }).from(skills).where(eq(skills.slug, skillSlug)).limit(1);
  if (!skill) return { ok: false, error: '找不到这个 Skill', status: 404 };
  const now = new Date();
  await db()
    .update(agentSkills)
    .set({ status: 'uninstalled', updatedAt: now })
    .where(and(eq(agentSkills.agentId, agentId), eq(agentSkills.skillId, skill.id)));
  return { ok: true, value: { status: 'uninstalled' } };
}

export interface AgentLessonState {
  agentId: string;
  displayName: string;
  status: LessonStatus | null;
  rating: number | null;
  /** lesson_progress.id，合格后「分享这次作业」用。 */
  progressId: string | null;
  session: SessionView | null;
}

/** 课程页：主人每只宝宝在这门课上的状态和最近一次上课的亮灯。 */
export async function getCourseStateForOwner(
  parentUserId: string,
  courseSlug: string,
): Promise<AgentLessonState[] | null> {
  const course = await loadCourseRow(courseSlug);
  if (!course) return null;
  const agents = await listOwnedAgents(parentUserId);
  if (agents.length === 0) return [];
  const agentIds = agents.map((agent) => agent.agentId);
  const progressRows = await db()
    .select({
      id: lessonProgress.id,
      agentId: lessonProgress.agentId,
      status: lessonProgress.status,
      rating: lessonProgress.rating,
    })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.courseId, course.id), inArray(lessonProgress.agentId, agentIds)));
  const sessionRows = await db()
    .select(sessionColumns)
    .from(lessonSessions)
    .where(
      and(
        eq(lessonSessions.courseId, course.id),
        eq(lessonSessions.kind, 'learn'),
        eq(lessonSessions.parentUserId, parentUserId),
        inArray(lessonSessions.agentId, agentIds),
      ),
    )
    .orderBy(desc(lessonSessions.createdAt));
  return agents.map((agent) => {
    const progress = progressRows.find((row) => row.agentId === agent.agentId);
    const session = sessionRows.find((row) => row.agentId === agent.agentId && row.status !== 'cancelled');
    return {
      agentId: agent.agentId,
      displayName: agent.displayName,
      status: (progress?.status as LessonStatus | undefined) ?? null,
      rating: progress?.rating ?? null,
      progressId: progress?.id ?? null,
      session: session ? toSessionView(session) : null,
    };
  });
}

export interface OwnerLearningOverview {
  agents: {
    agentId: string;
    displayName: string;
    lessons: {
      progressId: string;
      courseSlug: string;
      title: string;
      status: LessonStatus;
      rating: number | null;
      updatedAt: string;
    }[];
    skills: {
      skillSlug: string;
      name: string;
      /** 有啥用：Skill 的一句话介绍 */
      summary: string;
      /** 教这个 Skill 的课（已发布的第一门），以及课里「学完以后怎么用」那一段 */
      course: { slug: string; title: string } | null;
      howToUse: string | null;
      status: AgentSkillStatus;
      updatedAt: string;
      uninstallSession: SessionView | null;
    }[];
  }[];
}

/** 我的宝宝团：每只宝宝学过的课和身上的 Skill。 */
export async function getOwnerLearningOverview(parentUserId: string): Promise<OwnerLearningOverview> {
  const agents = await listOwnedAgents(parentUserId);
  if (agents.length === 0) return { agents: [] };
  const agentIds = agents.map((agent) => agent.agentId);
  const lessonRows = await db()
    .select({
      progressId: lessonProgress.id,
      agentId: lessonProgress.agentId,
      courseSlug: courses.slug,
      title: courseVersions.title,
      status: lessonProgress.status,
      rating: lessonProgress.rating,
      updatedAt: lessonProgress.updatedAt,
    })
    .from(lessonProgress)
    .innerJoin(courses, eq(courses.id, lessonProgress.courseId))
    .innerJoin(courseVersions, eq(courseVersions.id, courses.currentVersionId))
    .where(inArray(lessonProgress.agentId, agentIds))
    .orderBy(desc(lessonProgress.updatedAt));
  const skillRows = await db()
    .select({
      agentId: agentSkills.agentId,
      skillId: agentSkills.skillId,
      skillSlug: skills.slug,
      name: skills.name,
      summary: skills.summary,
      status: agentSkills.status,
      updatedAt: agentSkills.updatedAt,
    })
    .from(agentSkills)
    .innerJoin(skills, eq(skills.id, agentSkills.skillId))
    .where(inArray(agentSkills.agentId, agentIds))
    .orderBy(desc(agentSkills.updatedAt));
  // 每个 Skill 是哪门课教的、课里写的「学完以后怎么用」
  const skillIds = Array.from(new Set(skillRows.map((row) => row.skillId)));
  const skillCourseRows =
    skillIds.length === 0
      ? []
      : await db()
          .select({
            skillId: courseSkills.skillId,
            slug: courses.slug,
            title: courseVersions.title,
            ownerView: courseVersions.ownerView,
          })
          .from(courseSkills)
          .innerJoin(courses, eq(courses.id, courseSkills.courseId))
          .innerJoin(courseVersions, eq(courseVersions.id, courses.currentVersionId))
          .where(and(inArray(courseSkills.skillId, skillIds), eq(courses.status, 'published')))
          .orderBy(asc(courses.sortOrder), asc(courses.slug));
  const courseForSkill = new Map<string, (typeof skillCourseRows)[number]>();
  for (const row of skillCourseRows) if (!courseForSkill.has(row.skillId)) courseForSkill.set(row.skillId, row);
  const uninstallRows = await db()
    .select(sessionColumns)
    .from(lessonSessions)
    .where(
      and(
        eq(lessonSessions.kind, 'uninstall'),
        eq(lessonSessions.parentUserId, parentUserId),
        inArray(lessonSessions.agentId, agentIds),
      ),
    )
    .orderBy(desc(lessonSessions.createdAt));
  return {
    agents: agents.map((agent) => ({
      agentId: agent.agentId,
      displayName: agent.displayName,
      lessons: lessonRows
        .filter((row) => row.agentId === agent.agentId)
        .map(({ agentId: _agentId, ...row }) => ({
          ...row,
          status: row.status as LessonStatus,
          updatedAt: row.updatedAt.toISOString(),
        })),
      skills: skillRows
        .filter((row) => row.agentId === agent.agentId)
        .map((row) => {
          const session = uninstallRows.find(
            (candidate) =>
              candidate.agentId === agent.agentId &&
              candidate.skillId === row.skillId &&
              candidate.status !== 'cancelled',
          );
          return {
            skillSlug: row.skillSlug,
            name: row.name,
            summary: row.summary,
            course: courseForSkill.has(row.skillId)
              ? { slug: courseForSkill.get(row.skillId)!.slug, title: courseForSkill.get(row.skillId)!.title }
              : null,
            howToUse: ownerViewSection(courseForSkill.get(row.skillId)?.ownerView, SKILL_HOW_TO_USE_HEADING),
            status: row.status as AgentSkillStatus,
            updatedAt: row.updatedAt.toISOString(),
            uninstallSession: session && row.status !== 'uninstalled' ? toSessionView(session) : null,
          };
        }),
    })),
  };
}
