import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import {
  deleteAdminCourse,
  getAdminCourse,
  listAdminSkillOptions,
  updateAdminCourse,
} from '@/lib/course-admin';
import {
  COURSE_ADMIN_STATUSES,
  parseCourseDraft,
  type CourseAdminStatus,
} from '@/lib/course-editor-contract';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request, context: { params: { slug: string } }) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  const [course, skillOptions] = await Promise.all([
    getAdminCourse(context.params.slug),
    listAdminSkillOptions(),
  ]);
  if (!course) return NextResponse.json({ ok: false, error: '找不到这门课程' }, { status: 404 });
  return NextResponse.json(
    { ok: true, course, skills: skillOptions },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/** 保存修改：{ ...课程字段, status?: 'draft' | 'published' | 'archived' }。课程标识以网址为准，不能改。 */
export async function PUT(request: Request, context: { params: { slug: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  if (typeof body.value !== 'object' || body.value === null || Array.isArray(body.value)) {
    return NextResponse.json({ ok: false, error: '请求体必须是对象' }, { status: 400 });
  }
  const input: Record<string, unknown> = {
    ...(body.value as Record<string, unknown>),
    slug: context.params.slug,
  };
  const statusInput = input.status;
  if (statusInput !== undefined && !COURSE_ADMIN_STATUSES.includes(statusInput as CourseAdminStatus)) {
    return NextResponse.json({ ok: false, error: '状态只能是草稿、已发布或已下架' }, { status: 400 });
  }
  const skillOptions = await listAdminSkillOptions();
  const parsed = parseCourseDraft(input, {
    knownSkillSlugs: new Set(skillOptions.map((skill) => skill.slug)),
  });
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: parsed.errors[0], errors: parsed.errors }, { status: 400 });
  }
  const result = await updateAdminCourse(
    context.params.slug,
    parsed.value,
    statusInput as CourseAdminStatus | undefined,
  );
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, ...result.value });
}

export async function DELETE(request: Request, context: { params: { slug: string } }) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const result = await deleteAdminCourse(context.params.slug);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, ...result.value });
}
