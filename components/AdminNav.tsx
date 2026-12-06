/** 管理员页面顶部导航：返回管理后台，以及各个后台页面之间切换（服务器和客户端组件都能用） */
export const ADMIN_PAGES = [
  { href: '/admin/users', icon: '👥', label: '用户管理' },
  { href: '/admin/babies', icon: '🧸', label: '宝宝管理' },
  { href: '/admin/tiers', icon: '🏷', label: '等级设置' },
  { href: '/admin/courses', icon: '📚', label: '课程管理' },
  { href: '/admin/feedback', icon: '💌', label: '家长反馈' },
  { href: '/admin/share-templates', icon: '📣', label: '分享模板' },
] as const;

export type AdminPageHref = (typeof ADMIN_PAGES)[number]['href'];

export default function AdminNav({ current }: { current?: AdminPageHref }) {
  return (
    <nav className="adminNav" aria-label="管理后台导航">
      <a className="adminNavBack" href="/admin/classroom">
        <span aria-hidden="true">←</span> 返回管理后台
      </a>
      <div className="adminNavTabs">
        {ADMIN_PAGES.map((page) =>
          page.href === current ? (
            <span key={page.href} className="adminNavTab isCurrent" aria-current="page">
              <span aria-hidden="true">{page.icon}</span> {page.label}
            </span>
          ) : (
            <a key={page.href} className="adminNavTab" href={page.href}>
              <span aria-hidden="true">{page.icon}</span> {page.label}
            </a>
          ),
        )}
      </div>
    </nav>
  );
}
