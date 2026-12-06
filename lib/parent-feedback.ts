import { and, asc, count, desc, eq, gt, inArray, isNull } from 'drizzle-orm';
import 'server-only';

import { getDatabaseClient } from './db/client';
import {
  agentProfiles,
  feedbackCategories,
  parentFeedback,
  parentUsers,
} from './db/schema';
import {
  FEEDBACK_CATEGORY_MAX_COUNT,
  FEEDBACK_RATE_LIMIT,
} from './parent-feedback-contract';
import type {
  AdminFeedbackPatch,
  CategoryInput,
  FeedbackContext,
  FeedbackScreenshot,
  FeedbackStatus,
  FeedbackSubmission,
} from './parent-feedback-contract';

export class FeedbackError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface FeedbackCategoryView {
  id: string;
  label: string;
  sortOrder: number;
  enabled: boolean;
  usageCount?: number;
}

export interface ParentFeedbackView {
  id: string;
  categoryLabel: string;
  agentId: string | null;
  agentName: string | null;
  message: string;
  screenshots: FeedbackScreenshot[];
  status: FeedbackStatus;
  teacherReply: string | null;
  createdAt: string;
  repliedAt: string | null;
  resolvedAt: string | null;
}

export interface AdminFeedbackView extends ParentFeedbackView {
  parentUserId: string;
  /** 反馈里提到的宝宝的学号（宝宝已删除时为 null） */
  agentStudentNo: number | null;
  parentDisplayName: string | null;
  parentEmail: string | null;
  context: FeedbackContext;
  internalNote: string | null;
  updatedAt: string;
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function asScreenshots(value: unknown): FeedbackScreenshot[] {
  return Array.isArray(value) ? (value as FeedbackScreenshot[]) : [];
}

export async function listFeedbackCategories(
  options: { includeDisabled?: boolean; withUsage?: boolean } = {},
): Promise<FeedbackCategoryView[]> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select()
    .from(feedbackCategories)
    .where(options.includeDisabled ? undefined : eq(feedbackCategories.enabled, true))
    .orderBy(asc(feedbackCategories.sortOrder), asc(feedbackCategories.createdAt));
  const usage = new Map<string, number>();
  if (options.withUsage && rows.length > 0) {
    const counts = await database
      .select({ categoryId: parentFeedback.categoryId, total: count() })
      .from(parentFeedback)
      .where(inArray(parentFeedback.categoryId, rows.map((row) => row.id)))
      .groupBy(parentFeedback.categoryId);
    for (const row of counts) {
      if (row.categoryId) usage.set(row.categoryId, Number(row.total));
    }
  }
  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    sortOrder: row.sortOrder,
    enabled: row.enabled,
    ...(options.withUsage ? { usageCount: usage.get(row.id) ?? 0 } : {}),
  }));
}

export async function listOwnedAgentChoices(
  parentUserId: string,
): Promise<Array<{ agentId: string; name: string }>> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select({ agentId: agentProfiles.agentId, name: agentProfiles.displayName })
    .from(agentProfiles)
    .where(and(eq(agentProfiles.ownerId, parentUserId), isNull(agentProfiles.archivedAt)))
    .orderBy(asc(agentProfiles.displayName));
  return rows;
}

export async function createParentFeedback(
  parentUserId: string,
  submission: FeedbackSubmission,
): Promise<{ id: string }> {
  const { database } = getDatabaseClient();
  return database.transaction(async (tx) => {
    // 同一家长串行化，保证限流计数准确。
    await tx
      .select({ id: parentUsers.id })
      .from(parentUsers)
      .where(eq(parentUsers.id, parentUserId))
      .for('update');
    const since = new Date(Date.now() - FEEDBACK_RATE_LIMIT.windowMinutes * 60_000);
    const [recent] = await tx
      .select({ total: count() })
      .from(parentFeedback)
      .where(and(eq(parentFeedback.parentUserId, parentUserId), gt(parentFeedback.createdAt, since)));
    if (Number(recent?.total ?? 0) >= FEEDBACK_RATE_LIMIT.maxSubmissions) {
      throw new FeedbackError(
        `提交太频繁了，请 ${FEEDBACK_RATE_LIMIT.windowMinutes} 分钟后再试`,
        429,
      );
    }

    const [category] = await tx
      .select()
      .from(feedbackCategories)
      .where(and(eq(feedbackCategories.id, submission.categoryId), eq(feedbackCategories.enabled, true)))
      .limit(1);
    if (!category) throw new FeedbackError('问题类型已不可用，请重新选择', 400);

    let agentName: string | null = null;
    if (submission.agentId) {
      const [agent] = await tx
        .select({ name: agentProfiles.displayName })
        .from(agentProfiles)
        .where(and(eq(agentProfiles.agentId, submission.agentId), eq(agentProfiles.ownerId, parentUserId)))
        .limit(1);
      if (!agent) throw new FeedbackError('只能选择自己的宝宝', 400);
      agentName = agent.name;
    }

    const [row] = await tx
      .insert(parentFeedback)
      .values({
        parentUserId,
        categoryId: category.id,
        categoryLabel: category.label,
        agentId: submission.agentId,
        agentName,
        message: submission.message,
        context: submission.context,
        screenshots: submission.screenshots,
      })
      .returning({ id: parentFeedback.id });
    return { id: row.id };
  });
}

export async function listParentFeedback(parentUserId: string): Promise<ParentFeedbackView[]> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select()
    .from(parentFeedback)
    .where(eq(parentFeedback.parentUserId, parentUserId))
    .orderBy(desc(parentFeedback.createdAt))
    .limit(50);
  // 内部备注与上下文只给老师看。
  return rows.map((row) => ({
    id: row.id,
    categoryLabel: row.categoryLabel,
    agentId: row.agentId,
    agentName: row.agentName,
    message: row.message,
    screenshots: asScreenshots(row.screenshots),
    status: row.status as FeedbackStatus,
    teacherReply: row.teacherReply,
    createdAt: row.createdAt.toISOString(),
    repliedAt: iso(row.repliedAt),
    resolvedAt: iso(row.resolvedAt),
  }));
}

export async function listAdminFeedback(
  status: FeedbackStatus | null,
): Promise<{ items: AdminFeedbackView[]; openCount: number }> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select({ feedback: parentFeedback, parent: parentUsers, agentStudentNo: agentProfiles.studentNo })
    .from(parentFeedback)
    .leftJoin(parentUsers, eq(parentUsers.id, parentFeedback.parentUserId))
    .leftJoin(agentProfiles, eq(agentProfiles.agentId, parentFeedback.agentId))
    .where(status ? eq(parentFeedback.status, status) : undefined)
    .orderBy(desc(parentFeedback.createdAt))
    .limit(200);
  const [open] = await database
    .select({ total: count() })
    .from(parentFeedback)
    .where(eq(parentFeedback.status, 'open'));
  return {
    openCount: Number(open?.total ?? 0),
    items: rows.map(({ feedback, parent, agentStudentNo }) => ({
      id: feedback.id,
      parentUserId: feedback.parentUserId,
      agentStudentNo: agentStudentNo ?? null,
      parentDisplayName: parent?.displayName ?? null,
      parentEmail: parent?.email ?? null,
      categoryLabel: feedback.categoryLabel,
      agentId: feedback.agentId,
      agentName: feedback.agentName,
      message: feedback.message,
      context: (feedback.context ?? {}) as FeedbackContext,
      screenshots: asScreenshots(feedback.screenshots),
      status: feedback.status as FeedbackStatus,
      teacherReply: feedback.teacherReply,
      internalNote: feedback.internalNote,
      createdAt: feedback.createdAt.toISOString(),
      updatedAt: feedback.updatedAt.toISOString(),
      repliedAt: iso(feedback.repliedAt),
      resolvedAt: iso(feedback.resolvedAt),
    })),
  };
}

export async function countOpenFeedback(): Promise<number> {
  const { database } = getDatabaseClient();
  const [open] = await database
    .select({ total: count() })
    .from(parentFeedback)
    .where(eq(parentFeedback.status, 'open'));
  return Number(open?.total ?? 0);
}

export async function updateAdminFeedback(id: string, patch: AdminFeedbackPatch): Promise<void> {
  const { database } = getDatabaseClient();
  await database.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(parentFeedback)
      .where(eq(parentFeedback.id, id))
      .for('update');
    if (!current) throw new FeedbackError('反馈不存在', 404);
    const now = new Date();
    const values: Partial<typeof parentFeedback.$inferInsert> = { updatedAt: now };
    if (patch.status !== undefined) {
      values.status = patch.status;
      values.resolvedAt = patch.status === 'resolved' ? current.resolvedAt ?? now : null;
    }
    if (patch.teacherReply !== undefined) {
      values.teacherReply = patch.teacherReply;
      if (patch.teacherReply !== current.teacherReply) {
        values.repliedAt = patch.teacherReply ? now : null;
      }
    }
    if (patch.internalNote !== undefined) values.internalNote = patch.internalNote;
    await tx.update(parentFeedback).set(values).where(eq(parentFeedback.id, id));
  });
}

export async function createFeedbackCategory(input: CategoryInput): Promise<FeedbackCategoryView> {
  const { database } = getDatabaseClient();
  const [{ total }] = await database.select({ total: count() }).from(feedbackCategories);
  if (Number(total) >= FEEDBACK_CATEGORY_MAX_COUNT) {
    throw new FeedbackError(`问题类型最多 ${FEEDBACK_CATEGORY_MAX_COUNT} 个`, 400);
  }
  const [last] = await database
    .select({ sortOrder: feedbackCategories.sortOrder })
    .from(feedbackCategories)
    .orderBy(desc(feedbackCategories.sortOrder))
    .limit(1);
  const [row] = await database
    .insert(feedbackCategories)
    .values({
      label: input.label!,
      sortOrder: input.sortOrder ?? (last ? Math.min(last.sortOrder + 10, 9999) : 10),
      enabled: input.enabled ?? true,
    })
    .returning();
  return { id: row.id, label: row.label, sortOrder: row.sortOrder, enabled: row.enabled };
}

export async function updateFeedbackCategory(id: string, input: CategoryInput): Promise<void> {
  const { database } = getDatabaseClient();
  const updated = await database
    .update(feedbackCategories)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(feedbackCategories.id, id))
    .returning({ id: feedbackCategories.id });
  if (updated.length === 0) throw new FeedbackError('问题类型不存在', 404);
}

/** 删除问题类型：已有反馈引用时拒绝（改为停用），保证历史记录可追溯。 */
export async function deleteFeedbackCategory(id: string): Promise<void> {
  const { database } = getDatabaseClient();
  await database.transaction(async (tx) => {
    const [used] = await tx
      .select({ total: count() })
      .from(parentFeedback)
      .where(eq(parentFeedback.categoryId, id));
    if (Number(used?.total ?? 0) > 0) {
      throw new FeedbackError('这个类型已经有反馈在用，不能删除，可以改为停用', 409);
    }
    const removed = await tx
      .delete(feedbackCategories)
      .where(eq(feedbackCategories.id, id))
      .returning({ id: feedbackCategories.id });
    if (removed.length === 0) throw new FeedbackError('问题类型不存在', 404);
  });
}
