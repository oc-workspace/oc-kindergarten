import {
  invalidOwnerMomentId,
  ownerJson,
  ownerMomentErrorResponse,
  protectOwnerMutation,
} from '@/lib/agent-moment-route';
import { createLessonShare, getLessonShareDetails, shareSiteOrigin } from '@/lib/lesson-share';
import { authenticatedParentUserId } from '@/lib/parent-session';
import { parseLessonShareInput } from '@/lib/share-template';
import { ShareTemplateError, shareTemplateErrorStatus } from '@/lib/share-templates';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function errorResponse(error: unknown) {
  if (error instanceof ShareTemplateError) {
    return ownerJson({ ok: false, error: error.message, code: error.code }, shareTemplateErrorStatus(error));
  }
  return ownerMomentErrorResponse(error);
}

/** 分享弹层打开时读取：宝宝名、课程名、默认「做了啥」、星级、主人昵称（供预览）。 */
export async function GET(_request: Request, context: { params: { lessonProgressId: string } }) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) return ownerJson({ ok: false, error: 'Unauthorized' }, 401);
  if (invalidOwnerMomentId(context.params.lessonProgressId)) {
    return ownerJson({ ok: false, error: '没有找到这节课的学习记录' }, 404);
  }
  try {
    const details = await getLessonShareDetails(parentUserId, context.params.lessonProgressId);
    return ownerJson({ ok: true, details });
  } catch (error) {
    const response = errorResponse(error);
    if (response) return response;
    throw error;
  }
}

/** 生成分享：校验归属和合格状态，脱敏，渲染文案，创建并以「凭链接访问」发布成长瞬间。 */
export async function POST(request: Request, context: { params: { lessonProgressId: string } }) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) return ownerJson({ ok: false, error: 'Unauthorized' }, 401);
  if (invalidOwnerMomentId(context.params.lessonProgressId)) {
    return ownerJson({ ok: false, error: '没有找到这节课的学习记录' }, 404);
  }
  const protection = protectOwnerMutation(request, parentUserId, 'lesson-share');
  if (protection) return protection;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return ownerJson({ ok: false, error: '请求体必须是 JSON' }, 400);
  }
  const parsed = parseLessonShareInput(body);
  if (!parsed.ok) return ownerJson({ ok: false, error: parsed.error, code: 'invalid_input' }, 400);
  try {
    const result = await createLessonShare(
      parentUserId,
      context.params.lessonProgressId,
      parsed.value,
      shareSiteOrigin(new URL(request.url).origin),
    );
    return ownerJson({ ok: true, ...result });
  } catch (error) {
    const response = errorResponse(error);
    if (response) return response;
    throw error;
  }
}
