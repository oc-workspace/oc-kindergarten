import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import { setAdminCourseStatus } from '@/lib/course-admin';
import { COURSE_ADMIN_STATUSES, type CourseAdminStatus } from '@/lib/course-editor-contract';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 发布 / 改回草稿 / 下架：{ status } */
export async function POST(request: Request, context: { params: { slug: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const status = (body.value as { status?: unknown } | null)?.status;
  if (!COURSE_ADMIN_STATUSES.includes(status as CourseAdminStatus)) {
    return NextResponse.json({ ok: false, error: '状态只能是草稿、已发布或已下架' }, { status: 400 });
  }
  const result = await setAdminCourseStatus(context.params.slug, status as CourseAdminStatus);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, ...result.value });
}
