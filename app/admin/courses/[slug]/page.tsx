import { cookies } from 'next/headers';

import AdminCourseEditor from '@/components/AdminCourseEditor';
import AdminNav from '@/components/AdminNav';
import { ADMIN_SESSION_COOKIE, isAdminSession } from '@/lib/admin-session';

export const dynamic = 'force-dynamic';

export default function AdminCourseEditPage({ params }: { params: { slug: string } }) {
  const isAdmin = isAdminSession(cookies().get(ADMIN_SESSION_COOKIE)?.value);
  const slug = decodeURIComponent(params.slug);
  return (
    <main className="familyShell adminCourseShell">
      <a className="parentBrand familyBrand" href="/">OC Kindergarten</a>
      <AdminNav current="/admin/courses" />
      {isAdmin ? (
        <AdminCourseEditor slug={slug === 'new' ? null : slug} />
      ) : (
        <section className="familySection">
          <h1>课程管理</h1>
          <p>
            这个页面只有老师（管理员）能看。请先打开<a href="/admin/classroom">管理后台</a>验证管理员身份，再回到本页。
          </p>
        </section>
      )}
    </main>
  );
}
