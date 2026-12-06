import { randomInt } from 'node:crypto';

import { and, eq, ne, sql } from 'drizzle-orm';

import { getDatabaseClient } from './db/client';
import { parentUsers } from './db/schema';
import { isReservedName, nameKey, suffixedName } from './name-rules';
import type { ParentProfilePatch } from './parent-profile-contract';

export interface ParentUserView {
  id: string;
  email?: string;
  displayName: string;
  avatarUrl?: string;
  timezone?: string;
  language?: string;
  createdAt: string;
  updatedAt: string;
  /** 昵称撞名被自动改过：原来的名字（家长页提示去改一个喜欢的） */
  autoRenamedFrom?: string;
}

/** 这个邮箱已经属于另一个登录身份：不新建账号，提示用原来的方式登录 */
export class EmailTakenError extends Error {
  constructor() {
    super('这个邮箱已经有账号了，请用原来的方式登录');
  }
}

/** 改昵称时撞名（返回 409） */
export class DisplayNameTakenError extends Error {
  constructor() {
    super('这个昵称已经有人用了，换一个吧');
  }
}

/** Postgres 唯一约束冲突（postgres-js 用 constraint_name，PGlite 用 constraint；drizzle 会包一层 cause） */
export function uniqueViolationConstraint(error: unknown): string | null {
  for (const item of [error, (error as { cause?: unknown } | null)?.cause]) {
    const record = item as { code?: unknown; constraint?: unknown; constraint_name?: unknown } | null | undefined;
    if (record && record.code === '23505') {
      const name = record.constraint_name ?? record.constraint;
      return typeof name === 'string' ? name : '';
    }
  }
  return null;
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  return uniqueViolationConstraint(error) === constraint;
}

export function isDisplayNameUniqueViolation(error: unknown): boolean {
  return isUniqueViolation(error, 'parent_users_display_name_key_uq');
}

interface OidcParentInput {
  issuer: string;
  subject: string;
  email?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
}

type ParentUserRow = typeof parentUsers.$inferSelect;

function rowToView(row: ParentUserRow): ParentUserView {
  return {
    id: row.id,
    ...(row.email ? { email: row.email } : {}),
    displayName: row.displayName,
    ...(row.avatarUrl ? { avatarUrl: row.avatarUrl } : {}),
    ...(row.timezone ? { timezone: row.timezone } : {}),
    ...(row.language ? { language: row.language } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(row.displayNameAutoRenamedFrom ? { autoRenamedFrom: row.displayNameAutoRenamedFrom } : {}),
  };
}

/** 昵称能不能用：保留词、已经被别人用了（exceptParentUserId 是自己，可以保留自己的名字） */
export async function displayNameProblem(name: string, exceptParentUserId?: string): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) return '昵称不能为空';
  if (Array.from(trimmed).length > 48) return '昵称不能超过 48 个字符';
  if (isReservedName(trimmed)) return '这个昵称是保留词，不能用，换一个吧';
  const { database } = getDatabaseClient();
  const rows = await database
    .select({ id: parentUsers.id })
    .from(parentUsers)
    .where(
      exceptParentUserId
        ? and(eq(parentUsers.displayNameKey, nameKey(trimmed)), ne(parentUsers.id, exceptParentUserId))
        : eq(parentUsers.displayNameKey, nameKey(trimmed)),
    )
    .limit(1);
  return rows[0] ? '这个昵称已经有人用了，换一个吧' : null;
}

/** 登录前检查：这个邮箱是不是已经属于另一个登录身份 */
export async function emailBelongsToAnotherIdentity(
  issuerValue: string,
  subject: string,
  email: string | null | undefined,
): Promise<boolean> {
  const normalized = email?.trim();
  if (!normalized) return false;
  const issuer = normalizedIssuer(issuerValue);
  const { database } = getDatabaseClient();
  const rows = await database
    .select({ issuer: parentUsers.oidcIssuer, subject: parentUsers.oidcSubject })
    .from(parentUsers)
    .where(sql`lower(${parentUsers.email}) = lower(${normalized})`)
    .limit(1);
  const owner = rows[0];
  return Boolean(owner && (owner.issuer !== issuer || owner.subject !== subject.trim()));
}

function normalizedIssuer(value: string): string {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('OIDC issuer 必须是 HTTP(S) URL');
  }
  return url.toString().replace(/\/$/, '');
}

function limited(value: string | null | undefined, maxLength: number) {
  const normalized = value?.trim();
  return normalized ? normalized.slice(0, maxLength) : undefined;
}

export async function upsertParentUserFromOidc(
  input: OidcParentInput,
): Promise<ParentUserView> {
  const issuer = normalizedIssuer(input.issuer);
  const subject = input.subject.trim();
  if (!subject || subject.length > 255) {
    throw new Error('OIDC subject 无效');
  }
  const email = limited(input.email, 320);
  const suggestedName =
    limited(input.displayName, 48) ??
    limited(email?.split('@')[0], 48) ??
    '新主人';
  const avatarUrl = limited(input.avatarUrl, 2048);
  const now = new Date();
  const { database } = getDatabaseClient();

  const existing = await database
    .select()
    .from(parentUsers)
    .where(and(eq(parentUsers.oidcIssuer, issuer), eq(parentUsers.oidcSubject, subject)))
    .limit(1);
  if (existing[0]) {
    // 老用户：Casdoor 传来的邮箱变了才更新；新邮箱已经属于别的账号时保留原来的邮箱，不让登录报错
    const current = existing[0];
    const nextEmail = email ?? null;
    if ((current.email ?? null) === nextEmail) return rowToView(current);
    if (nextEmail && (await emailBelongsToAnotherIdentity(issuer, subject, nextEmail))) {
      return rowToView(current);
    }
    try {
      const rows = await database
        .update(parentUsers)
        .set({ email: nextEmail, updatedAt: now })
        .where(eq(parentUsers.id, current.id))
        .returning();
      return rowToView(rows[0] ?? current);
    } catch (error) {
      if (isUniqueViolation(error, 'parent_users_email_lower_uq')) return rowToView(current);
      throw error;
    }
  }

  // 新用户：同一个邮箱已经有账号（换了一种登录方式）时不新建账号
  if (email && (await emailBelongsToAnotherIdentity(issuer, subject, email))) {
    throw new EmailTakenError();
  }
  // 自动带过来的昵称撞名或是保留词：加 4 位随机后缀（撞了再换），家长页提示去改
  const reserved = isReservedName(suggestedName);
  const baseName = reserved ? '新主人' : suggestedName;
  let displayName = baseName;
  let autoRenamedFrom: string | null = reserved ? suggestedName : null;
  if ((await displayNameProblem(displayName)) !== null) {
    displayName = suffixedName(baseName, randomInt(0, 10000));
    autoRenamedFrom = suggestedName;
  }
  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      const rows = await database
        .insert(parentUsers)
        .values({
          oidcIssuer: issuer,
          oidcSubject: subject,
          email,
          displayName,
          displayNameAutoRenamedFrom: autoRenamedFrom,
          avatarUrl,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [parentUsers.oidcIssuer, parentUsers.oidcSubject],
          set: { updatedAt: now },
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error('主人身份写入后未返回记录');
      return rowToView(row);
    } catch (error) {
      if (isUniqueViolation(error, 'parent_users_email_lower_uq')) throw new EmailTakenError();
      if (!isDisplayNameUniqueViolation(error)) throw error;
      // 同时有人注册了同名：换个后缀再试
      displayName = suffixedName(baseName, randomInt(0, 10000));
      autoRenamedFrom = suggestedName;
    }
  }
  throw new Error('主人昵称一直撞名，请稍后再试');
}

export async function getParentUserById(
  parentUserId: string,
): Promise<ParentUserView | null> {
  const { database } = getDatabaseClient();
  const rows = await database
    .select()
    .from(parentUsers)
    .where(eq(parentUsers.id, parentUserId))
    .limit(1);
  return rows[0] ? rowToView(rows[0]) : null;
}

export async function getParentUserByOidcIdentity(
  issuerValue: string,
  subject: string,
): Promise<ParentUserView | null> {
  const issuer = normalizedIssuer(issuerValue);
  const { database } = getDatabaseClient();
  const rows = await database
    .select()
    .from(parentUsers)
    .where(
      and(
        eq(parentUsers.oidcIssuer, issuer),
        eq(parentUsers.oidcSubject, subject),
      ),
    )
    .limit(1);
  return rows[0] ? rowToView(rows[0]) : null;
}

export async function updateParentUserProfile(
  parentUserId: string,
  patch: ParentProfilePatch,
): Promise<ParentUserView | null> {
  const updates: Partial<typeof parentUsers.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.displayName !== undefined) {
    updates.displayName = patch.displayName;
    updates.displayNameAutoRenamedFrom = null;
  }
  if (patch.avatarUrl !== undefined) updates.avatarUrl = patch.avatarUrl;
  if (patch.timezone !== undefined) updates.timezone = patch.timezone;
  if (patch.language !== undefined) updates.language = patch.language;

  const { database } = getDatabaseClient();
  try {
    const rows = await database
      .update(parentUsers)
      .set(updates)
      .where(eq(parentUsers.id, parentUserId))
      .returning();
    return rows[0] ? rowToView(rows[0]) : null;
  } catch (error) {
    if (isDisplayNameUniqueViolation(error)) throw new DisplayNameTakenError();
    throw error;
  }
}
