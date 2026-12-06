import { NextResponse } from 'next/server';

import { guardAdminRequest, readJsonBody } from '@/lib/admin-request-guard';
import {
  createAdminCourse,
  listAdminCourses,
  listAdminSkillOptions,
} from '@/lib/course-admin';
import { parseCourseDraft } from '@/lib/course-editor-contract';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 后台课程列表，附带可关联的 Skill。 */
export async function GET(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: false });
  if (rejected) return rejected;
  const [courseList, skillOptions] = await Promise.all([listAdminCourses(), listAdminSkillOptions()]);
  return NextResponse.json(
    { ok: true, courses: courseList, skills: skillOptions },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/** 新建课程：{ ...课程字段, publish: boolean } */
export async function POST(request: Request) {
  const rejected = guardAdminRequest(request, { mutation: true });
  if (rejected) return rejected;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const skillOptions = await listAdminSkillOptions();
  const parsed = parseCourseDraft(body.value, {
    knownSkillSlugs: new Set(skillOptions.map((skill) => skill.slug)),
  });
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: parsed.errors[0], errors: parsed.errors }, { status: 400 });
  }
  const publish = (body.value as { publish?: unknown }).publish === true;
  const result = await createAdminCourse(parsed.value, publish ? 'published' : 'draft');
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, ...result.value }, { status: 201 });
}
