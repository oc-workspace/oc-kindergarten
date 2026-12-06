'use client';

import { useEffect, useRef, type CSSProperties } from 'react';

import PortalOrInline from '@/components/PortalOrInline';

export interface AgentRingMenuItem {
  id: string;
  icon: string;
  label: string;
  badge?: number;
  disabled?: boolean;
  href?: string;
  onSelect?: () => void;
}

const RING_RADIUS = 74;
const ITEM_HALF = 34;
const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);

/**
 * 点宝宝时弹出的环形菜单（模拟人生那种）。自己的宝宝菜单项多；别人的宝宝有「宝宝档案」，开放了互动的还有「🤝 互动」。
 * 点外面、按 Esc，或开始用 WASD / 方向键走动时自动收起，不影响原来的操控。
 */
export default function AgentRingMenu({
  x,
  y,
  title,
  accentColor,
  items,
  onClose,
}: {
  x: number;
  y: number;
  title: string;
  accentColor: string;
  items: AgentRingMenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === 'escape' || MOVE_KEYS.has(key)) onClose();
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // 菜单整圈都要留在屏幕里
  const margin = RING_RADIUS + ITEM_HALF + 6;
  const centerX = Math.min(Math.max(x, margin), Math.max(margin, window.innerWidth - margin));
  const centerY = Math.min(Math.max(y, margin), Math.max(margin, window.innerHeight - margin));

  return (
    <PortalOrInline target={document.body}>
      <div
        ref={ref}
        className="agentRingMenu"
        role="menu"
        aria-label={`${title} 的菜单`}
        style={{ left: centerX, top: centerY, '--ring-accent': accentColor } as CSSProperties}
      >
        <div className="agentRingMenuHub">{title}</div>
        {items.map((item, index) => {
          const angle = -Math.PI / 2 + (index * 2 * Math.PI) / items.length;
          const style = {
            '--ring-x': `${Math.round(Math.cos(angle) * RING_RADIUS)}px`,
            '--ring-y': `${Math.round(Math.sin(angle) * RING_RADIUS)}px`,
            animationDelay: `${index * 30}ms`,
          } as CSSProperties;
          const badge = item.badge && item.badge > 0 ? (
            <span className="agentRingMenuBadge" aria-label={`${item.badge} 条新动态`}>
              {item.badge > 99 ? '99+' : item.badge}
            </span>
          ) : null;
          const content = (
            <>
              <span className="agentRingMenuIcon" aria-hidden="true">{item.icon}</span>
              <span className="agentRingMenuLabel">{item.label}</span>
              {badge}
            </>
          );
          return item.href ? (
            <a key={item.id} role="menuitem" className="agentRingMenuItem" href={item.href} style={style}>
              {content}
            </a>
          ) : (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className="agentRingMenuItem"
              style={style}
              disabled={item.disabled}
              onClick={item.onSelect}
            >
              {content}
            </button>
          );
        })}
      </div>
    </PortalOrInline>
  );
}
