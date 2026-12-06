// 分享文案模板：后台列表、当前使用哪一套、启用和停用。
import { asc, eq } from 'drizzle-orm';

import { getDatabaseClient } from './db/client';
import { classroomSettings, shareTemplates } from './db/schema';
import {
  DEFAULT_SHARE_TEMPLATE_SLUG,
  SHARE_TEMPLATE_SETTING_KEY,
  SHARE_TEMPLATE_SLUG_PATTERN,
  type ShareRenderRisk,
} from './share-template';

export interface ShareTemplateRecord {
  slug: string;
  name: string;
  description: string;
  body: string;
  renderRisk: ShareRenderRisk;
  enabled: boolean;
  sortOrder: number;
  source: 'repo' | 'editor';
  version: number;
  updatedAt: string;
}

export class ShareTemplateError extends Error {
  constructor(
    readonly code: 'not_found' | 'disabled' | 'in_use' | 'none_available',
    message: string,
  ) {
    super(message);
    this.name = 'ShareTemplateError';
  }
}

export function shareTemplateErrorStatus(error: ShareTemplateError): number {
  return error.code === 'not_found' ? 404 : error.code === 'none_available' ? 503 : 409;
}

type Executor = ReturnType<typeof getDatabaseClient>['database'];

function toRecord(row: typeof shareTemplates.$inferSelect): ShareTemplateRecord {
  return {
    slug: row.slug,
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

export async function listShareTemplates(executor?: Executor): Promise<ShareTemplateRecord[]> {
  const database = executor ?? getDatabaseClient().database;
  const rows = await database
    .select()
    .from(shareTemplates)
    .orderBy(asc(shareTemplates.sortOrder), asc(shareTemplates.slug));
  return rows.map(toRecord);
}

async function readConfiguredSlug(database: Executor): Promise<string | null> {
  const rows = await database
    .select({ value: classroomSettings.value })
    .from(classroomSettings)
    .where(eq(classroomSettings.key, SHARE_TEMPLATE_SETTING_KEY))
    .limit(1);
  const value = rows[0]?.value as { slug?: unknown } | undefined;
  return typeof value?.slug === 'string' && SHARE_TEMPLATE_SLUG_PATTERN.test(value.slug) ? value.slug : null;
}

/** 园长设置的那一套；没设置或已停用时回退到 bunny-inline，再不行用第一套启用的。 */
export function pickActiveTemplate(
  templates: ShareTemplateRecord[],
  configuredSlug: string | null,
): ShareTemplateRecord | null {
  const enabled = templates.filter((template) => template.enabled);
  return (
    enabled.find((template) => template.slug === configuredSlug) ??
    enabled.find((template) => template.slug === DEFAULT_SHARE_TEMPLATE_SLUG) ??
    enabled[0] ??
    null
  );
}

export async function getShareTemplateOverview(executor?: Executor): Promise<{
  templates: ShareTemplateRecord[];
  configuredSlug: string | null;
  activeSlug: string | null;
}> {
  const database = executor ?? getDatabaseClient().database;
  const [templates, configuredSlug] = await Promise.all([
    listShareTemplates(database),
    readConfiguredSlug(database),
  ]);
  return { templates, configuredSlug, activeSlug: pickActiveTemplate(templates, configuredSlug)?.slug ?? null };
}

export async function getActiveShareTemplate(executor?: Executor): Promise<ShareTemplateRecord> {
  const database = executor ?? getDatabaseClient().database;
  const { templates, activeSlug } = await getShareTemplateOverview(database);
  const active = templates.find((template) => template.slug === activeSlug);
  if (!active) throw new ShareTemplateError('none_available', '还没有可用的分享模板，请联系园长');
  return active;
}

export async function setActiveShareTemplate(slug: string): Promise<string> {
  const { database } = getDatabaseClient();
  const rows = await database.select().from(shareTemplates).where(eq(shareTemplates.slug, slug)).limit(1);
  const template = rows[0];
  if (!template) throw new ShareTemplateError('not_found', '没有这套模板');
  if (!template.enabled) throw new ShareTemplateError('disabled', '这套模板已停用，先启用再设为当前使用');
  const value = { slug };
  await database
    .insert(classroomSettings)
    .values({ key: SHARE_TEMPLATE_SETTING_KEY, value })
    .onConflictDoUpdate({ target: classroomSettings.key, set: { value, updatedAt: new Date() } });
  return slug;
}

export async function setShareTemplateEnabled(slug: string, enabled: boolean): Promise<ShareTemplateRecord> {
  const { database } = getDatabaseClient();
  return database.transaction(async (tx) => {
    const rows = await tx.select().from(shareTemplates).where(eq(shareTemplates.slug, slug)).limit(1).for('update');
    if (!rows[0]) throw new ShareTemplateError('not_found', '没有这套模板');
    if (!enabled) {
      const { activeSlug } = await getShareTemplateOverview(tx as unknown as Executor);
      if (activeSlug === slug) {
        throw new ShareTemplateError('in_use', '这套模板正在使用，先把别的模板设为当前使用再停用');
      }
    }
    const updated = await tx
      .update(shareTemplates)
      .set({ enabled, updatedAt: new Date() })
      .where(eq(shareTemplates.slug, slug))
      .returning();
    return toRecord(updated[0]!);
  });
}
