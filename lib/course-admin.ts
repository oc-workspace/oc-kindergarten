import 'server-only';

import { createHash } from 'node:crypto';
import { asc, eq, inArray, sql } from 'drizzle-orm';

import {
  courseVersionHashInput,
  type CourseAdminStatus,
  type CourseDraft,
} from './course-editor-contract';
import { getDatabaseClient } from './db/client';
import {
  courseSkills,
  courseVersions,
  courses,
  lessonProgress,
  lessonSessions,
  skills,
} from './db/schema';

// 后台课程增删改查。只给管理员用（路由里用 guardAdminRequest 校验）。
// 在后台改过的课程 source 改为 'editor'，仓库导入脚本以后不再覆盖它。

type Result<T> = { ok: true; value: T } | { ok: false; status: number; error: string };
type Database = ReturnType<typeof getDatabaseClient>['database'];
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export interface AdminCourseListItem {
  slug: string;
  title: string;
  summary: string;
  kind: string;
  area: string;
  status: string;
  source: string;
  sortOrder: number;
  version: number | null;
  skillCount: number;
  learnerCount: number;
  updatedAt: string;
}

export interface AdminCourseDetail {
  draft: CourseDraft;
  status: string;
  source: string;
  version: number | null;
  lastChangeNote: string | null;
  learnerCount: number;
  updatedAt: string;
}

export interface AdminSkillOption {
  slug: string;
  name: string;
  status: string;
}

function courseContentHash(draft: CourseDraft): string {
  return createHash('sha256').update(JSON.stringify(courseVersionHashInput(draft))).digest('hex');
}

const learnerCountColumn = sql<number>`(select count(*)::int from ${lessonProgress} where ${lessonProgress.courseId} = ${courses.id})`;
const skillCountColumn = sql<number>`(select count(*)::int from ${courseSkills} where ${courseSkills.courseId} = ${courses.id})`;

export async function listAdminCourses(): Promise<AdminCourseListItem[]> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select({
      slug: courses.slug,
      kind: courses.kind,
      area: courses.area,
      status: courses.status,
      source: courses.source,
      sortOrder: courses.sortOrder,
      updatedAt: courses.updatedAt,
      title: courseVersions.title,
      summary: courseVersions.summary,
      version: courseVersions.version,
      skillCount: skillCountColumn,
      learnerCount: learnerCountColumn,
    })
    .from(courses)
    .leftJoin(courseVersions, eq(courseVersions.id, courses.currentVersionId))
    .orderBy(asc(courses.sortOrder), asc(courses.slug));
  return rows.map((row) => ({
    ...row,
    title: row.title ?? row.slug,
    summary: row.summary ?? '',
    version: row.version ?? null,
    skillCount: Number(row.skillCount),
    learnerCount: Number(row.learnerCount),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function listAdminSkillOptions(): Promise<AdminSkillOption[]> {
  const { database } = getDatabaseClient();
  return database
    .select({ slug: skills.slug, name: skills.name, status: skills.status })
    .from(skills)
    .orderBy(asc(skills.sortOrder), asc(skills.slug));
}

export async function getAdminCourse(slug: string): Promise<AdminCourseDetail | null> {
  const { database } = getDatabaseClient();
  const [row] = await database
    .select({
      id: courses.id,
      slug: courses.slug,
      kind: courses.kind,
      area: courses.area,
      status: courses.status,
      source: courses.source,
      sortOrder: courses.sortOrder,
      updatedAt: courses.updatedAt,
      version: courseVersions.version,
      title: courseVersions.title,
      summary: courseVersions.summary,
      tags: courseVersions.tags,
      suitableAgents: courseVersions.suitableAgents,
      estimatedMinutes: courseVersions.estimatedMinutes,
      ownerView: courseVersions.ownerView,
      agentView: courseVersions.agentView,
      checkpoints: courseVersions.checkpoints,
      changeNote: courseVersions.changeNote,
      learnerCount: learnerCountColumn,
    })
    .from(courses)
    .leftJoin(courseVersions, eq(courseVersions.id, courses.currentVersionId))
    .where(eq(courses.slug, slug))
    .limit(1);
  if (!row) return null;
  const linkedSkills = await database
    .select({ slug: skills.slug })
    .from(courseSkills)
    .innerJoin(skills, eq(skills.id, courseSkills.skillId))
    .where(eq(courseSkills.courseId, row.id))
    .orderBy(asc(courseSkills.sortOrder));
  return {
    draft: {
      slug: row.slug,
      title: row.title ?? '',
      summary: row.summary ?? '',
      kind: row.kind as CourseDraft['kind'],
      area: row.area as CourseDraft['area'],
      sortOrder: row.sortOrder,
      estimatedMinutes: row.estimatedMinutes ?? null,
      tags: row.tags ?? [],
      suitableAgents: row.suitableAgents ?? [],
      skills: linkedSkills.map((skill) => skill.slug),
      checkpoints: row.checkpoints ?? [],
      ownerView: row.ownerView ?? '',
      agentView: row.agentView ?? '',
      changeNote: null,
    },
    status: row.status,
    source: row.source,
    version: row.version ?? null,
    lastChangeNote: row.changeNote ?? null,
    learnerCount: Number(row.learnerCount),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function replaceCourseSkills(tx: Transaction, courseId: string, skillSlugs: string[]) {
  await tx.delete(courseSkills).where(eq(courseSkills.courseId, courseId));
  if (skillSlugs.length === 0) return;
  const rows = await tx
    .select({ id: skills.id, slug: skills.slug })
    .from(skills)
    .where(inArray(skills.slug, skillSlugs));
  const idBySlug = new Map(rows.map((row) => [row.slug, row.id]));
  const values = skillSlugs
    .map((slug, index) => ({ courseId, skillId: idBySlug.get(slug), sortOrder: index }))
    .filter((value): value is { courseId: string; skillId: string; sortOrder: number } => Boolean(value.skillId));
  if (values.length > 0) await tx.insert(courseSkills).values(values);
}

function versionValues(courseId: string, version: number, draft: CourseDraft) {
  return {
    courseId,
    version,
    title: draft.title,
    summary: draft.summary,
    tags: draft.tags,
    suitableAgents: draft.suitableAgents,
    estimatedMinutes: draft.estimatedMinutes,
    ownerView: draft.ownerView,
    agentView: draft.agentView,
    checkpoints: draft.checkpoints,
    contentHash: courseContentHash(draft),
    changeNote: draft.changeNote,
  };
}

export async function createAdminCourse(
  draft: CourseDraft,
  status: 'draft' | 'published',
): Promise<Result<{ slug: string; version: number }>> {
  const { database } = getDatabaseClient();
  return database.transaction(async (tx): Promise<Result<{ slug: string; version: number }>> => {
    const [existing] = await tx
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.slug, draft.slug))
      .limit(1);
    if (existing) {
      return { ok: false, status: 409, error: `课程标识 ${draft.slug} 已经被别的课程用了，换一个吧` };
    }
    const now = new Date();
    const [course] = await tx
      .insert(courses)
      .values({
        slug: draft.slug,
        source: 'editor',
        status,
        area: draft.area,
        kind: draft.kind,
        sortOrder: draft.sortOrder,
        publishedAt: status === 'published' ? now : null,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: courses.id });
    const [version] = await tx
      .insert(courseVersions)
      .values(versionValues(course!.id, 1, draft))
      .returning({ id: courseVersions.id });
    await tx.update(courses).set({ currentVersionId: version!.id }).where(eq(courses.id, course!.id));
    await replaceCourseSkills(tx, course!.id, draft.skills);
    return { ok: true, value: { slug: draft.slug, version: 1 } };
  });
}

/**
 * 保存修改：内容变了就新增一个版本（旧版本保留，学习记录不受影响）；
 * 只改了排序、Skill 或状态时不新增版本。status 不传就保持原状态。
 */
export async function updateAdminCourse(
  slug: string,
  draft: CourseDraft,
  status?: CourseAdminStatus,
): Promise<Result<{ slug: string; version: number; versionCreated: boolean; status: string }>> {
  const { database } = getDatabaseClient();
  return database.transaction(
    async (tx): Promise<Result<{ slug: string; version: number; versionCreated: boolean; status: string }>> => {
      const [course] = await tx
        .select({
          id: courses.id,
          status: courses.status,
          currentVersionId: courses.currentVersionId,
          publishedAt: courses.publishedAt,
          archivedAt: courses.archivedAt,
        })
        .from(courses)
        .where(eq(courses.slug, slug))
        .for('update');
      if (!course) return { ok: false, status: 404, error: '找不到这门课程' };

      const hash = courseContentHash(draft);
      const [current] = course.currentVersionId
        ? await tx
            .select({ contentHash: courseVersions.contentHash, version: courseVersions.version })
            .from(courseVersions)
            .where(eq(courseVersions.id, course.currentVersionId))
        : [];
      let versionNumber = current?.version ?? 0;
      let versionCreated = false;
      if (!current || current.contentHash !== hash) {
        const [latest] = await tx
          .select({ maxVersion: sql<number>`coalesce(max(${courseVersions.version}), 0)::int` })
          .from(courseVersions)
          .where(eq(courseVersions.courseId, course.id));
        versionNumber = Number(latest?.maxVersion ?? 0) + 1;
        const [version] = await tx
          .insert(courseVersions)
          .values(versionValues(course.id, versionNumber, draft))
          .returning({ id: courseVersions.id });
        await tx.update(courses).set({ currentVersionId: version!.id }).where(eq(courses.id, course.id));
        versionCreated = true;
      }

      const now = new Date();
      const nextStatus = status ?? course.status;
      await tx
        .update(courses)
        .set({
          kind: draft.kind,
          area: draft.area,
          sortOrder: draft.sortOrder,
          source: 'editor',
          status: nextStatus,
          publishedAt: nextStatus === 'published' ? (course.publishedAt ?? now) : course.publishedAt,
          archivedAt: nextStatus === 'archived' ? (course.archivedAt ?? now) : null,
          updatedAt: now,
        })
        .where(eq(courses.id, course.id));
      await replaceCourseSkills(tx, course.id, draft.skills);
      return { ok: true, value: { slug, version: versionNumber, versionCreated, status: nextStatus } };
    },
  );
}

/** 发布、改回草稿、下架。改过状态的仓库课程也转为后台管理，免得导入时又被改回去。 */
export async function setAdminCourseStatus(
  slug: string,
  status: CourseAdminStatus,
): Promise<Result<{ slug: string; status: CourseAdminStatus }>> {
  const { database } = getDatabaseClient();
  return database.transaction(async (tx): Promise<Result<{ slug: string; status: CourseAdminStatus }>> => {
    const [course] = await tx
      .select({
        id: courses.id,
        currentVersionId: courses.currentVersionId,
        publishedAt: courses.publishedAt,
        archivedAt: courses.archivedAt,
      })
      .from(courses)
      .where(eq(courses.slug, slug))
      .for('update');
    if (!course) return { ok: false, status: 404, error: '找不到这门课程' };
    if (status === 'published' && !course.currentVersionId) {
      return { ok: false, status: 400, error: '这门课还没有内容，先编辑保存后再发布' };
    }
    const now = new Date();
    await tx
      .update(courses)
      .set({
        status,
        source: 'editor',
        publishedAt: status === 'published' ? (course.publishedAt ?? now) : course.publishedAt,
        archivedAt: status === 'archived' ? (course.archivedAt ?? now) : null,
        updatedAt: now,
      })
      .where(eq(courses.id, course.id));
    return { ok: true, value: { slug, status } };
  });
}

/**
 * 删除课程：没有任何学习记录、且是在后台新建的课程才彻底删除；
 * 已经有宝宝学过，或来自仓库（彻底删掉会在下次导入时又冒出来）的课程改为下架，学习记录保留。
 */
export async function deleteAdminCourse(
  slug: string,
): Promise<Result<{ slug: string; mode: 'deleted' | 'archived'; learningRecords: number }>> {
  const { database } = getDatabaseClient();
  return database.transaction(
    async (tx): Promise<Result<{ slug: string; mode: 'deleted' | 'archived'; learningRecords: number }>> => {
      const [course] = await tx
        .select({ id: courses.id, source: courses.source, archivedAt: courses.archivedAt })
        .from(courses)
        .where(eq(courses.slug, slug))
        .for('update');
      if (!course) return { ok: false, status: 404, error: '找不到这门课程' };

      const [progress] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(lessonProgress)
        .where(eq(lessonProgress.courseId, course.id));
      const [sessions] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(lessonSessions)
        .where(eq(lessonSessions.courseId, course.id));
      const learningRecords = Number(progress?.count ?? 0) + Number(sessions?.count ?? 0);

      if (learningRecords > 0 || course.source === 'repo') {
        const now = new Date();
        await tx
          .update(courses)
          .set({ status: 'archived', source: 'editor', archivedAt: course.archivedAt ?? now, updatedAt: now })
          .where(eq(courses.id, course.id));
        return { ok: true, value: { slug, mode: 'archived', learningRecords } };
      }

      await tx.delete(courseSkills).where(eq(courseSkills.courseId, course.id));
      await tx.update(courses).set({ currentVersionId: null }).where(eq(courses.id, course.id));
      await tx.delete(courseVersions).where(eq(courseVersions.courseId, course.id));
      await tx.delete(courses).where(eq(courses.id, course.id));
      return { ok: true, value: { slug, mode: 'deleted', learningRecords: 0 } };
    },
  );
}
