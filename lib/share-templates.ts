// 分享文案模板：后台列表、每类当前使用哪一套、启用和停用、新建、编辑、删除（只做标记）。
import { and, asc, eq, isNull, max } from 'drizzle-orm';

import { getDatabaseClient } from './db/client';
import { classroomSettings, shareTemplates } from './db/schema';
import {
  DEFAULT_SHARE_TEMPLATE_SLUGS,
  SHARE_TEMPLATE_DESCRIPTION_MAX,
  SHARE_TEMPLATE_KINDS,
  SHARE_TEMPLATE_NAME_MAX,
  SHARE_TEMPLATE_NEW_SLUG_PATTERN,
  SHARE_TEMPLATE_SETTING_KEYS,
  SHARE_TEMPLATE_SLUG_PATTERN,
  isShareTemplateKind,
  shareTemplateBodyError,
  type ShareRenderRisk,
  type ShareTemplateKind,
} from './share-template';

export interface ShareTemplateRecord {
  slug: string;
  kind: ShareTemplateKind;
  name: string;
  description: string;
  body: string;
  renderRisk: ShareRenderRisk;
  enabled: boolean;
  sortOrder: number;
  /** repo：部署时从仓库导入，还没在后台改过；editor：后台新建或改过，导入不再覆盖 */
  source: 'repo' | 'editor';
  version: number;
  updatedAt: string;
}

export class ShareTemplateError extends Error {
  constructor(
    readonly code: 'not_found' | 'disabled' | 'in_use' | 'none_available' | 'invalid' | 'conflict',
    message: string,
  ) {
    super(message);
    this.name = 'ShareTemplateError';
  }
}

export function shareTemplateErrorStatus(error: ShareTemplateError): number {
  if (error.code === 'not_found') return 404;
  if (error.code === 'none_available') return 503;
  if (error.code === 'invalid') return 400;
  return 409;
}

type Executor = ReturnType<typeof getDatabaseClient>['database'];

function toRecord(row: typeof shareTemplates.$inferSelect): ShareTemplateRecord {
  return {
    slug: row.slug,
    kind: isShareTemplateKind(row.kind) ? row.kind : 'lesson',
    name: row.name,
    description: row.description,
    body: row.body,
    renderRisk: row.renderRisk === 'medium' ? 'medium' : 'low',
    enabled: row.enabled,
    sortOrder: row.sortOrder,
    source: row.source === 'editor' ? 'editor' : 'repo',
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** 没删除的模板（删除的只留在库里给旧分享对账用）。 */
export async function listShareTemplates(executor?: Executor): Promise<ShareTemplateRecord[]> {
  const database = executor ?? getDatabaseClient().database;
  const rows = await database
    .select()
    .from(shareTemplates)
    .where(isNull(shareTemplates.deletedAt))
    .orderBy(asc(shareTemplates.kind), asc(shareTemplates.sortOrder), asc(shareTemplates.slug));
  return rows.map(toRecord);
}

async function readConfiguredSlugs(database: Executor): Promise<Record<ShareTemplateKind, string | null>> {
  const rows = await database.select({ key: classroomSettings.key, value: classroomSettings.value }).from(classroomSettings);
  const result = { lesson: null, course: null } as Record<ShareTemplateKind, string | null>;
  for (const kind of SHARE_TEMPLATE_KINDS) {
    const value = rows.find((row) => row.key === SHARE_TEMPLATE_SETTING_KEYS[kind])?.value as { slug?: unknown } | undefined;
    result[kind] = typeof value?.slug === 'string' && SHARE_TEMPLATE_SLUG_PATTERN.test(value.slug) ? value.slug : null;
  }
  return result;
}

/** 园长给这一类选的那一套；没设置或已停用时回退到这一类的默认模板，再不行用这一类第一套启用的。 */
export function pickActiveTemplate(
  templates: ShareTemplateRecord[],
  configuredSlug: string | null,
  kind: ShareTemplateKind = 'lesson',
): ShareTemplateRecord | null {
  const enabled = templates.filter((template) => template.enabled && template.kind === kind);
  return (
    enabled.find((template) => template.slug === configuredSlug) ??
    enabled.find((template) => template.slug === DEFAULT_SHARE_TEMPLATE_SLUGS[kind]) ??
    enabled[0] ??
    null
  );
}

export async function getShareTemplateOverview(executor?: Executor): Promise<{
  templates: ShareTemplateRecord[];
  activeSlugs: Record<ShareTemplateKind, string | null>;
}> {
  const database = executor ?? getDatabaseClient().database;
  const [templates, configured] = await Promise.all([listShareTemplates(database), readConfiguredSlugs(database)]);
  const activeSlugs = { lesson: null, course: null } as Record<ShareTemplateKind, string | null>;
  for (const kind of SHARE_TEMPLATE_KINDS) {
    activeSlugs[kind] = pickActiveTemplate(templates, configured[kind], kind)?.slug ?? null;
  }
  return { templates, activeSlugs };
}

export async function getActiveShareTemplate(
  executor?: Executor,
  kind: ShareTemplateKind = 'lesson',
): Promise<ShareTemplateRecord> {
  const database = executor ?? getDatabaseClient().database;
  const { templates, activeSlugs } = await getShareTemplateOverview(database);
  const active = templates.find((template) => template.slug === activeSlugs[kind]);
  if (!active) throw new ShareTemplateError('none_available', '还没有可用的分享模板，请联系园长');
  return active;
}

async function findLiveTemplate(database: Executor, slug: string, lock = false) {
  const query = database
    .select()
    .from(shareTemplates)
    .where(and(eq(shareTemplates.slug, slug), isNull(shareTemplates.deletedAt)))
    .limit(1);
  const rows = lock ? await query.for('update') : await query;
  const row = rows[0];
  if (!row) throw new ShareTemplateError('not_found', '没有这套模板');
  return row;
}

async function assertNotActive(database: Executor, record: ShareTemplateRecord, message: string) {
  const { activeSlugs } = await getShareTemplateOverview(database);
  if (activeSlugs[record.kind] === record.slug) throw new ShareTemplateError('in_use', message);
}

export async function setActiveShareTemplate(slug: string): Promise<string> {
  const { database } = getDatabaseClient();
  const template = toRecord(await findLiveTemplate(database, slug));
  if (!template.enabled) throw new ShareTemplateError('disabled', '这套模板已停用，先启用再设为当前使用');
  const value = { slug };
  await database
    .insert(classroomSettings)
    .values({ key: SHARE_TEMPLATE_SETTING_KEYS[template.kind], value })
    .onConflictDoUpdate({ target: classroomSettings.key, set: { value, updatedAt: new Date() } });
  return slug;
}

export async function setShareTemplateEnabled(slug: string, enabled: boolean): Promise<ShareTemplateRecord> {
  const { database } = getDatabaseClient();
  return database.transaction(async (tx) => {
    const executor = tx as unknown as Executor;
    const record = toRecord(await findLiveTemplate(executor, slug, true));
    if (!enabled) await assertNotActive(executor, record, '这套模板正在使用，先把别的模板设为当前使用再停用');
    const updated = await tx
      .update(shareTemplates)
      .set({ enabled, updatedAt: new Date() })
      .where(eq(shareTemplates.slug, slug))
      .returning();
    return toRecord(updated[0]!);
  });
}

export interface ShareTemplateDraft {
  name: string;
  description: string;
  body: string;
}

function cleanDraft(raw: Partial<Record<keyof ShareTemplateDraft, unknown>>, kind: ShareTemplateKind): ShareTemplateDraft {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const description = typeof raw.description === 'string' ? raw.description.trim() : '';
  // 正文原样保存：只统一换行、去掉结尾的空行，不 trim 每一行
  const body = typeof raw.body === 'string' ? raw.body.replace(/\r\n?/g, '\n').replace(/\n+$/, '') : '';
  if (!name) throw new ShareTemplateError('invalid', '请给模板起个名字');
  if (Array.from(name).length > SHARE_TEMPLATE_NAME_MAX) {
    throw new ShareTemplateError('invalid', `名字最多 ${SHARE_TEMPLATE_NAME_MAX} 个字`);
  }
  if (Array.from(description).length > SHARE_TEMPLATE_DESCRIPTION_MAX) {
    throw new ShareTemplateError('invalid', `说明最多 ${SHARE_TEMPLATE_DESCRIPTION_MAX} 个字`);
  }
  const bodyError = shareTemplateBodyError(body, kind);
  if (bodyError) throw new ShareTemplateError('invalid', bodyError);
  return { name, description, body };
}

/** 后台新建模板：默认启用，排在这一类最后。 */
export async function createShareTemplate(input: {
  slug: unknown;
  kind: unknown;
  name: unknown;
  description?: unknown;
  body: unknown;
}): Promise<ShareTemplateRecord> {
  if (!isShareTemplateKind(input.kind)) throw new ShareTemplateError('invalid', '模板类型不对');
  const kind = input.kind;
  const slug = typeof input.slug === 'string' ? input.slug.trim() : '';
  if (!SHARE_TEMPLATE_NEW_SLUG_PATTERN.test(slug)) {
    throw new ShareTemplateError('invalid', '代号只能用小写字母、数字和连字符，2–40 个字符，例如 my-template');
  }
  const draft = cleanDraft(input, kind);
  const { database } = getDatabaseClient();
  return database.transaction(async (tx) => {
    const existing = await tx.select({ slug: shareTemplates.slug }).from(shareTemplates).where(eq(shareTemplates.slug, slug)).limit(1);
    if (existing[0]) throw new ShareTemplateError('conflict', '这个代号已经用过了（包括删掉的模板），换一个吧');
    const [{ last }] = await tx
      .select({ last: max(shareTemplates.sortOrder) })
      .from(shareTemplates)
      .where(eq(shareTemplates.kind, kind));
    const inserted = await tx
      .insert(shareTemplates)
      .values({
        slug,
        kind,
        name: draft.name,
        description: draft.description,
        body: draft.body,
        renderRisk: 'low',
        enabled: true,
        sortOrder: (last ?? 0) + 10,
        source: 'editor',
        version: 1,
      })
      .returning();
    return toRecord(inserted[0]!);
  });
}

/** 后台编辑：改过的模板以后台为准，部署导入不再覆盖。正文变了版本号加 1；旧分享的文案不受影响。 */
export async function updateShareTemplate(
  slug: string,
  patch: Partial<Record<keyof ShareTemplateDraft, unknown>>,
): Promise<ShareTemplateRecord> {
  const { database } = getDatabaseClient();
  return database.transaction(async (tx) => {
    const current = toRecord(await findLiveTemplate(tx as unknown as Executor, slug, true));
    const draft = cleanDraft(
      {
        name: patch.name ?? current.name,
        description: patch.description ?? current.description,
        body: patch.body ?? current.body,
      },
      current.kind,
    );
    const bodyChanged = draft.body !== current.body;
    if (!bodyChanged && draft.name === current.name && draft.description === current.description) return current;
    const updated = await tx
      .update(shareTemplates)
      .set({
        ...draft,
        source: 'editor',
        version: bodyChanged ? current.version + 1 : current.version,
        updatedAt: new Date(),
      })
      .where(eq(shareTemplates.slug, slug))
      .returning();
    return toRecord(updated[0]!);
  });
}

/** 后台删除：正在用的不能删；只做标记，旧分享不受影响，导入也不会加回来。 */
export async function deleteShareTemplate(slug: string): Promise<void> {
  const { database } = getDatabaseClient();
  await database.transaction(async (tx) => {
    const executor = tx as unknown as Executor;
    const record = toRecord(await findLiveTemplate(executor, slug, true));
    await assertNotActive(executor, record, '这套模板正在使用，先把别的模板设为当前使用再删除');
    const now = new Date();
    await tx
      .update(shareTemplates)
      .set({ deletedAt: now, enabled: false, updatedAt: now })
      .where(eq(shareTemplates.slug, slug));
  });
}
