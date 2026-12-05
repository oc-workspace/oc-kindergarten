import { NextResponse } from 'next/server';

import { authorizeAdminRequest } from '@/lib/admin-session';
import { hasSameOrigin } from '@/lib/owner-mutation-security';
import {
  archiveAgentsAsAdmin,
  archiveEnrollmentsAsAdmin,
  listPurgeableAgents,
  listPurgeableEnrollments,
  purgeEnrollmentRecords,
  purgeTestAgents,
} from '@/lib/test-agent-purge';
import {
  isTestAgentPurgeEnabled,
  parseTestAgentArchive,
  parseTestAgentPurge,
} from '@/lib/test-agent-purge-contract';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function guard(request: Request): NextResponse | null {
  if (!isTestAgentPurgeEnabled()) {
    return NextResponse.json(
      { ok: false, error: 'Test agent purge is disabled' },
      { status: 404 },
    );
  }
  if (!authorizeAdminRequest(request)) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401 },
    );
  }
  return null;
}

/** Cookie 会话发起的写操作必须同源；Bearer 令牌调用不受浏览器 CSRF 影响。 */
function rejectCrossOrigin(request: Request): NextResponse | null {
  const usesBearer = (request.headers.get('authorization') ?? '').startsWith(
    'Bearer ',
  );
  if (!usesBearer && !hasSameOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: 'Cross-origin request rejected' },
      { status: 403 },
    );
  }
  return null;
}

async function jsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const denied = guard(request);
  if (denied) return denied;
  return NextResponse.json(
    {
      ok: true,
      agents: await listPurgeableAgents(),
      enrollments: await listPurgeableEnrollments(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function DELETE(request: Request) {
  const denied = guard(request);
  if (denied) return denied;
  const crossOrigin = rejectCrossOrigin(request);
  if (crossOrigin) return crossOrigin;
  const parsed = parseTestAgentPurge(await jsonBody(request));
  if (!parsed.ok) {
    return NextResponse.json(
      { ok: false, error: parsed.error },
      { status: 400 },
    );
  }
  const result = await purgeTestAgents(parsed.value.agentIds);
  const enrollmentResult = await purgeEnrollmentRecords(
    parsed.value.enrollmentIds,
  );
  return NextResponse.json({ ok: true, result, enrollmentResult });
}

/** 管理员归档：{ action: 'archive', agentIds?, enrollmentIds? }。归档后才能按规则彻底删除。 */
export async function PATCH(request: Request) {
  const denied = guard(request);
  if (denied) return denied;
  const crossOrigin = rejectCrossOrigin(request);
  if (crossOrigin) return crossOrigin;
  const parsed = parseTestAgentArchive(await jsonBody(request));
  if (!parsed.ok) {
    return NextResponse.json(
      { ok: false, error: parsed.error },
      { status: 400 },
    );
  }
  const result = await archiveAgentsAsAdmin(parsed.value.agentIds);
  const enrollmentResult = await archiveEnrollmentsAsAdmin(parsed.value.enrollmentIds);
  return NextResponse.json({ ok: true, result, enrollmentResult });
}
