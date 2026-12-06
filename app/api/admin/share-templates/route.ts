import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import {
  createShareTemplate,
  getShareTemplateOverview,
  ShareTemplateError,
  shareTemplateErrorStatus,
} from '@/lib/share-templates';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** 后台：全部分享模板和每一类当前使用哪一套。 */
export async function GET(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  const overview = await getShareTemplateOverview();
  return NextResponse.json({ ok: true, ...overview }, { headers: NO_STORE });
}

/** 后台：新建模板 { slug, kind, name, description, body }。 */
export async function POST(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const input = (body.value ?? {}) as Record<string, unknown>;
  try {
    const template = await createShareTemplate({
      slug: input.slug,
      kind: input.kind,
      name: input.name,
      description: input.description,
      body: input.body,
    });
    return NextResponse.json({ ok: true, template }, { status: 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof ShareTemplateError) {
      return NextResponse.json({ ok: false, error: error.message, code: error.code }, { status: shareTemplateErrorStatus(error) });
    }
    throw error;
  }
}
