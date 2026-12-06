import { ownerJson } from '@/lib/agent-moment-route';
import { authenticatedParentUserId } from '@/lib/parent-session';
import { isShareTemplateKind } from '@/lib/share-template';
import { getActiveShareTemplate, ShareTemplateError, shareTemplateErrorStatus } from '@/lib/share-templates';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 当前使用的分享模板，分享弹层用它实时预览。
 * ?kind=course：学习区「分享这门课」用，不用登录（学习区本来就公开）；默认 lesson：要登录。
 */
export async function GET(request: Request) {
  const requested = new URL(request.url).searchParams.get('kind') ?? 'lesson';
  const kind = isShareTemplateKind(requested) ? requested : null;
  if (!kind) return ownerJson({ ok: false, error: '模板类型不对' }, 400);
  if (kind === 'lesson' && !(await authenticatedParentUserId())) {
    return ownerJson({ ok: false, error: 'Unauthorized' }, 401);
  }
  try {
    const template = await getActiveShareTemplate(undefined, kind);
    return ownerJson({ ok: true, template: { slug: template.slug, name: template.name, body: template.body, version: template.version } });
  } catch (error) {
    if (error instanceof ShareTemplateError) {
      return ownerJson({ ok: false, error: error.message, code: error.code }, shareTemplateErrorStatus(error));
    }
    throw error;
  }
}
