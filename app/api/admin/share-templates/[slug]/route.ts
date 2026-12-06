import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { SHARE_TEMPLATE_SLUG_PATTERN } from '@/lib/share-template';
import {
  deleteShareTemplate,
  setShareTemplateEnabled,
  ShareTemplateError,
  shareTemplateErrorStatus,
  updateShareTemplate,
} from '@/lib/share-templates';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };

function errorResponse(error: unknown) {
  if (error instanceof ShareTemplateError) {
    return NextResponse.json({ ok: false, error: error.message, code: error.code }, { status: shareTemplateErrorStatus(error) });
  }
  throw error;
}

function notFound() {
  return NextResponse.json({ ok: false, error: '没有这套模板' }, { status: 404 });
}

/**
 * 后台：改模板。{ enabled } 启用 / 停用（不能停用正在用的）；{ name, description, body } 编辑。
 * 改过的模板以后台为准，部署导入不再覆盖。
 */
export async function PATCH(request: Request, context: { params: { slug: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  if (!SHARE_TEMPLATE_SLUG_PATTERN.test(context.params.slug)) return notFound();
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const input = (body.value ?? {}) as Record<string, unknown>;
  const editing = ['name', 'description', 'body'].some((key) => input[key] !== undefined);
  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') {
    return NextResponse.json({ ok: false, error: 'enabled 必须是 true 或 false' }, { status: 400 });
  }
  if (!editing && input.enabled === undefined) {
    return NextResponse.json({ ok: false, error: '没有要改的内容' }, { status: 400 });
  }
  try {
    let template = editing
      ? await updateShareTemplate(context.params.slug, { name: input.name, description: input.description, body: input.body })
      : null;
    if (typeof input.enabled === 'boolean') template = await setShareTemplateEnabled(context.params.slug, input.enabled);
    return NextResponse.json({ ok: true, template }, { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error);
  }
}

/** 后台：删除模板（正在用的不能删；只做标记，旧分享不受影响）。 */
export async function DELETE(request: Request, context: { params: { slug: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  if (!SHARE_TEMPLATE_SLUG_PATTERN.test(context.params.slug)) return notFound();
  try {
    await deleteShareTemplate(context.params.slug);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error);
  }
}
