import { cookies } from 'next/headers';

import AdminNav from '@/components/AdminNav';
import AdminShareTemplates from '@/components/AdminShareTemplates';
import { ADMIN_SESSION_COOKIE, isAdminSession } from '@/lib/admin-session';

export const dynamic = 'force-dynamic';

export default function AdminShareTemplatesPage() {
  const isAdmin = isAdminSession(cookies().get(ADMIN_SESSION_COOKIE)?.value);
  return (
    <main className="familyShell adminCourseShell">
      <a className="parentBrand familyBrand" href="/">OC Kindergarten</a>
      <AdminNav current="/admin/share-templates" />
      {isAdmin ? (
        <AdminShareTemplates />
      ) : (
        <section className="familySection">
          <h1>分享模板</h1>
          <p>
            这个页面只有管理员能看。请先打开<a href="/admin/classroom">管理后台</a>验证管理员身份，再回到本页。
          </p>
        </section>
      )}
    </main>
  );
}
