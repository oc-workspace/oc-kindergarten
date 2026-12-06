import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { SHARE_TEMPLATE_SLUG_PATTERN } from '@/lib/share-template';
import { setShareTemplateEnabled, ShareTemplateError, shareTemplateErrorStatus } from '@/lib/share-templates';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 后台：启用 / 停用 { enabled }。不能停用当前正在使用的模板。 */
export async function PATCH(request: Request, context: { params: { slug: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  if (!SHARE_TEMPLATE_SLUG_PATTERN.test(context.params.slug)) {
    return NextResponse.json({ ok: false, error: '没有这套模板' }, { status: 404 });
  }
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const enabled = (body.value as { enabled?: unknown } | null)?.enabled;
  if (typeof enabled !== 'boolean') {
    return NextResponse.json({ ok: false, error: 'enabled 必须是 true 或 false' }, { status: 400 });
  }
  try {
    const template = await setShareTemplateEnabled(context.params.slug, enabled);
    return NextResponse.json({ ok: true, template }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof ShareTemplateError) {
      return NextResponse.json({ ok: false, error: error.message, code: error.code }, { status: shareTemplateErrorStatus(error) });
    }
    throw error;
  }
}
