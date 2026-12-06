import { cookies } from 'next/headers';

import AdminBabyBoard from '@/components/AdminBabyBoard';
import AdminInteractionSettings from '@/components/AdminInteractionSettings';
import AdminNameTagBadgeSettings from '@/components/AdminNameTagBadgeSettings';
import AdminNav from '@/components/AdminNav';
import { ADMIN_SESSION_COOKIE, isAdminSession } from '@/lib/admin-session';

export const dynamic = 'force-dynamic';

export default function AdminBabyBoardPage() {
  const isAdmin = isAdminSession(cookies().get(ADMIN_SESSION_COOKIE)?.value);
  return (
    <main className="familyShell adminCourseShell">
      <a className="parentBrand familyBrand" href="/">OC Kindergarten</a>
      <AdminNav current="/admin/babies" />
      {isAdmin ? (
        <>
          <AdminInteractionSettings />
          <AdminNameTagBadgeSettings />
          <AdminBabyBoard />
        </>
      ) : (
        <section className="familySection">
          <h1>宝宝管理</h1>
          <p>
            这个页面只有管理员能看。请先打开<a href="/admin/classroom">管理后台</a>验证管理员身份，再回到本页。
          </p>
        </section>
      )}
    </main>
  );
}
