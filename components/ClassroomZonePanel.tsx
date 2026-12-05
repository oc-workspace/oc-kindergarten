'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import PortalOrInline from '@/components/PortalOrInline';
import type { ClassroomZoneLink } from '@/lib/classroom-zone-links';

type PanelMode = 'normal' | 'maximized' | 'minimized';

interface PanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_WIDTH = 420;
const MIN_HEIGHT = 320;
const EDGE = 12;

function defaultRect(): PanelRect {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.max(Math.min(MIN_WIDTH, viewportWidth - EDGE * 2), Math.min(1280, Math.round(viewportWidth * 0.92)));
  const height = Math.max(Math.min(MIN_HEIGHT, viewportHeight - EDGE * 2), Math.min(900, Math.round(viewportHeight * 0.88)));
  return {
    x: Math.round((viewportWidth - width) / 2),
    y: Math.max(EDGE, Math.round((viewportHeight - height) / 2)),
    width,
    height,
  };
}

function clampRect(rect: PanelRect): PanelRect {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.min(Math.max(rect.width, Math.min(MIN_WIDTH, viewportWidth - EDGE * 2)), viewportWidth - EDGE * 2);
  const height = Math.min(Math.max(rect.height, Math.min(MIN_HEIGHT, viewportHeight - EDGE * 2)), viewportHeight - EDGE * 2);
  return {
    width,
    height,
    // 标题栏至少留 80px 在屏幕里，方便拖回来
    x: Math.min(Math.max(rect.x, 80 - width), viewportWidth - 80),
    y: Math.min(Math.max(rect.y, 0), viewportHeight - 44),
  };
}

/**
 * 教室里的「游戏面板」：新手学习区、Skill 分享区在这里打开。
 * 可以拖动标题栏移动、拖右下角调整大小、最小化成小条、放大铺满，按 Esc 或 × 关闭。
 */
export default function ClassroomZonePanel({
  zone,
  onClose,
}: {
  zone: ClassroomZoneLink;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<PanelMode>('normal');
  const [rect, setRect] = useState<PanelRect | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ kind: 'move' | 'resize'; startX: number; startY: number; origin: PanelRect } | null>(null);

  useEffect(() => {
    setRect(defaultRect());
    setMode('normal');
  }, [zone.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onResize = () => setRect((current) => (current ? clampRect(current) : current));
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [onClose]);

  const startDrag = useCallback(
    (kind: 'move' | 'resize') => (event: ReactPointerEvent<HTMLElement>) => {
      if (mode !== 'normal' || !rect || event.button !== 0) return;
      if (kind === 'move' && (event.target as Element).closest('button, a')) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = { kind, startX: event.clientX, startY: event.clientY, origin: rect };
      setDragging(true);
    },
    [mode, rect],
  );

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    setRect(
      clampRect(
        drag.kind === 'move'
          ? { ...drag.origin, x: drag.origin.x + dx, y: drag.origin.y + dy }
          : { ...drag.origin, width: drag.origin.width + dx, height: drag.origin.height + dy },
      ),
    );
  }, []);

  const endDrag = useCallback(() => {
    dragRef.current = null;
    setDragging(false);
  }, []);

  if (!rect) return null;

  const style =
    mode === 'normal'
      ? { left: rect.x, top: rect.y, width: rect.width, height: rect.height }
      : undefined;

  return (
    <PortalOrInline target={document.body}>
      <section
        className={`zonePanel is-${zone.id} is-${mode} ${dragging ? 'isDragging' : ''}`}
        style={style}
        role="dialog"
        aria-label={zone.panelTitle}
      >
        <header
          className="zonePanelTitlebar"
          onPointerDown={startDrag('move')}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={(event) => {
            if ((event.target as Element).closest('button, a')) return;
            setMode((current) => (current === 'maximized' ? 'normal' : 'maximized'));
          }}
        >
          <h2 className="zonePanelTitle" onClick={() => mode === 'minimized' && setMode('normal')}>
            {zone.panelTitle}
          </h2>
          <div className="zonePanelControls">
            <a className="zonePanelButton" href={zone.href} target="_blank" rel="noopener noreferrer" title="在新标签页打开">
              ↗
            </a>
            <button
              type="button"
              className="zonePanelButton"
              title={mode === 'minimized' ? '展开' : '缩小'}
              aria-label={mode === 'minimized' ? '展开面板' : '缩小面板'}
              onClick={() => setMode((current) => (current === 'minimized' ? 'normal' : 'minimized'))}
            >
              {mode === 'minimized' ? '▴' : '–'}
            </button>
            <button
              type="button"
              className="zonePanelButton"
              title={mode === 'maximized' ? '还原' : '放大'}
              aria-label={mode === 'maximized' ? '还原面板' : '放大面板'}
              onClick={() => setMode((current) => (current === 'maximized' ? 'normal' : 'maximized'))}
            >
              {mode === 'maximized' ? '❐' : '□'}
            </button>
            <button type="button" className="zonePanelButton isClose" title="关闭（Esc）" aria-label="关闭面板" onClick={onClose}>
              ×
            </button>
          </div>
        </header>
        <div className="zonePanelBody" hidden={mode === 'minimized'}>
          <iframe className="zonePanelFrame" src={zone.href} title={zone.panelTitle} />
          {dragging ? <div className="zonePanelDragShield" /> : null}
        </div>
        {mode === 'normal' ? (
          <span
            className="zonePanelResize"
            aria-hidden="true"
            onPointerDown={startDrag('resize')}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
        ) : null}
      </section>
    </PortalOrInline>
  );
}
