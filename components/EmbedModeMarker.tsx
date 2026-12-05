'use client';

import { useEffect } from 'react';

const EMBEDDED_SECTIONS = ['/learn', '/skills'];

function staysInPanel(pathname: string): boolean {
  if (pathname.startsWith('/api/skills/')) return true;
  return EMBEDDED_SECTIONS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * 学习区、Skill 分享区被教室面板用 iframe 打开时：
 * - 给 <html> 加 data-embedded，样式据此隐藏「回教室」之类的入口；
 * - 指向学习区以外的站内链接（教室、我的宝宝团）改成在整个页面打开，避免面板里再套一个教室。
 */
export default function EmbedModeMarker() {
  useEffect(() => {
    let embedded = false;
    try {
      embedded = window.self !== window.top;
    } catch {
      embedded = true;
    }
    if (!embedded) return;
    document.documentElement.dataset.embedded = '1';

    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a');
      if (!anchor || anchor.target) return;
      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) {
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        return;
      }
      if (!staysInPanel(url.pathname)) anchor.target = '_top';
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}
