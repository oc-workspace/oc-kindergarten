import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { SHARE_TEMPLATE_SLUG_PATTERN } from '@/lib/share-template';
import { setActiveShareTemplate, ShareTemplateError, shareTemplateErrorStatus } from '@/lib/share-templates';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 后台：设为当前使用 { slug }。只影响之后生成的分享。 */
export async function POST(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const slug = (body.value as { slug?: unknown } | null)?.slug;
  if (typeof slug !== 'string' || !SHARE_TEMPLATE_SLUG_PATTERN.test(slug)) {
    return NextResponse.json({ ok: false, error: '模板标识不对' }, { status: 400 });
  }
  try {
    const activeSlug = await setActiveShareTemplate(slug);
    return NextResponse.json({ ok: true, activeSlug }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof ShareTemplateError) {
      return NextResponse.json({ ok: false, error: error.message, code: error.code }, { status: shareTemplateErrorStatus(error) });
    }
    throw error;
  }
}
