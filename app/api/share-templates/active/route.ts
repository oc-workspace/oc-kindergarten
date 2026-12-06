import { ownerJson } from '@/lib/agent-moment-route';
import { authenticatedParentUserId } from '@/lib/parent-session';
import { getActiveShareTemplate, ShareTemplateError, shareTemplateErrorStatus } from '@/lib/share-templates';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 当前使用的分享模板（登录用户可读），分享弹层用它实时预览。 */
export async function GET() {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) return ownerJson({ ok: false, error: 'Unauthorized' }, 401);
  try {
    const template = await getActiveShareTemplate();
    return ownerJson({ ok: true, template: { slug: template.slug, name: template.name, body: template.body, version: template.version } });
  } catch (error) {
    if (error instanceof ShareTemplateError) {
      return ownerJson({ ok: false, error: error.message, code: error.code }, shareTemplateErrorStatus(error));
    }
    throw error;
  }
}
