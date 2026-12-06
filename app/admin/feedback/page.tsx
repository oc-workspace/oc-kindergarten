import { cookies } from 'next/headers';

import AdminFeedbackBoard from '@/components/AdminFeedbackBoard';
import AdminNav from '@/components/AdminNav';
import { ADMIN_SESSION_COOKIE, isAdminSession } from '@/lib/admin-session';

export const dynamic = 'force-dynamic';

export default function AdminFeedbackPage() {
  const isAdmin = isAdminSession(cookies().get(ADMIN_SESSION_COOKIE)?.value);
  return (
    <main className="familyShell adminFeedbackShell">
      <a className="parentBrand familyBrand" href="/">OC Kindergarten</a>
      <AdminNav current="/admin/feedback" />
      {isAdmin ? (
        <AdminFeedbackBoard />
      ) : (
        <section className="familySection">
          <h1>家长反馈</h1>
          <p>
            这个页面只有老师（管理员）能看。请先打开<a href="/admin/classroom">管理后台</a>验证管理员身份，再回到本页。
          </p>
        </section>
      )}
    </main>
  );
}
