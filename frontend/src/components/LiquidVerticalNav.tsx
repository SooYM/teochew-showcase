import React, { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';

export interface LiquidNavItem<T extends string> {
  id: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface LiquidVerticalNavProps<T extends string> {
  items: ReadonlyArray<LiquidNavItem<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  collapsed?: boolean;
}

/**
 * Vertical draggable Liquid Glass sidebar navigation rail (.nav-liquid-pill).
 * Users can click or drag the crimson water-drop pill up and down across nav items.
 */
export function LiquidVerticalNav<T extends string>({
  items,
  value,
  onChange,
  ariaLabel = 'Sidebar navigation',
  collapsed = false,
}: LiquidVerticalNavProps<T>) {
  const navRef = useRef<HTMLElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    lastY: number;
    dragging: boolean;
    pillStartTop: number;
    pillHeight: number;
    minTop: number;
    maxTop: number;
    hoverId: T | null;
  } | null>(null);
  const justDraggedRef = useRef(false);
  const [hoverId, setHoverId] = useState<T | null>(null);

  const syncPill = (animate = true) => {
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!nav || !pill) return;
    const activeEl = nav.querySelector('button[data-nav-id].active') as HTMLElement | null;
    if (!activeEl || activeEl.offsetHeight === 0) {
      pill.style.opacity = '0';
      return;
    }
    const navRect = nav.getBoundingClientRect();
    const rect = activeEl.getBoundingClientRect();
    const top = rect.top - navRect.top + nav.scrollTop;
    pill.style.opacity = '1';
    if (!animate) pill.style.transition = 'none';
    pill.style.setProperty('--pill-y', `${top}px`);
    pill.style.setProperty('--pill-h', `${rect.height}px`);
    pill.style.setProperty('--pill-sx', '1');
    pill.style.setProperty('--pill-sy', '1');
    if (!animate) {
      void pill.offsetWidth;
      pill.style.removeProperty('transition');
    }
  };

  useLayoutEffect(() => {
    syncPill(true);
  }, [value, items.length, collapsed]);

  useEffect(() => {
    const onResize = () => syncPill(false);
    window.addEventListener('resize', onResize);
    const id = window.setTimeout(() => syncPill(false), 120);
    return () => {
      window.removeEventListener('resize', onResize);
      window.clearTimeout(id);
    };
  }, [value, collapsed]);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!nav || !pill) return;
    const hit = (event.target as HTMLElement | null)?.closest('button[data-nav-id]') as HTMLElement | null;
    if (!hit) return;
    const btns = Array.from(nav.querySelectorAll('button[data-nav-id]')) as HTMLElement[];
    if (btns.length < 2) return;
    const navRect = nav.getBoundingClientRect();
    const hitRect = hit.getBoundingClientRect();
    const tops = btns.map((el) => el.getBoundingClientRect().top - navRect.top + nav.scrollTop);
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      dragging: false,
      pillStartTop: hitRect.top - navRect.top + nav.scrollTop,
      pillHeight: hitRect.height,
      minTop: Math.min(...tops),
      maxTop: Math.max(...tops),
      hoverId: (hit.dataset.navId as T) || value,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!state || state.pointerId !== event.pointerId || !nav || !pill) return;
    const dy = event.clientY - state.startY;
    const vy = event.clientY - state.lastY;
    state.lastY = event.clientY;
    if (!state.dragging && Math.abs(dy) > 5) {
      state.dragging = true;
      nav.setPointerCapture(event.pointerId);
      nav.dataset.navDragging = 'true';
      pill.dataset.dragging = 'true';
    }
    if (!state.dragging) return;
    event.preventDefault();
    const y = Math.max(state.minTop, Math.min(state.maxTop, state.pillStartTop + dy));
    const vel = Math.min(1, Math.abs(vy) / 14);
    pill.style.opacity = '1';
    pill.style.setProperty('--pill-y', `${y}px`);
    pill.style.setProperty('--pill-h', `${state.pillHeight}px`);
    pill.style.setProperty('--pill-sx', (1.03 - vel * 0.06).toFixed(3));
    pill.style.setProperty('--pill-sy', (1.06 + vel * 0.16).toFixed(3));

    const navRect = nav.getBoundingClientRect();
    const centerY = y + state.pillHeight / 2;
    const btns = Array.from(nav.querySelectorAll('button[data-nav-id]')) as HTMLElement[];
    let closestId: T = value;
    let bestDist = Infinity;
    btns.forEach((el) => {
      const r = el.getBoundingClientRect();
      const c = r.top - navRect.top + nav.scrollTop + r.height / 2;
      const d = Math.abs(c - centerY);
      if (d < bestDist) {
        bestDist = d;
        closestId = (el.dataset.navId as T) || value;
      }
    });
    state.hoverId = closestId;
    setHoverId(closestId);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (nav?.hasPointerCapture(event.pointerId)) {
      nav.releasePointerCapture(event.pointerId);
    }
    if (nav) delete nav.dataset.navDragging;
    if (pill) delete pill.dataset.dragging;
    setHoverId(null);
    if (state.dragging) {
      justDraggedRef.current = true;
      window.setTimeout(() => {
        justDraggedRef.current = false;
      }, 120);
      if (state.hoverId && state.hoverId !== value) {
        onChange(state.hoverId);
      } else {
        syncPill(true);
      }
    }
  };

  return (
    <nav
      ref={navRef}
      aria-label={ariaLabel}
      className="tc-vnav"
      onDragStart={(e) => e.preventDefault()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClick={(e) => {
        if (justDraggedRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div ref={pillRef} className="nav-liquid-pill" aria-hidden="true" />
      {items.map((item, idx) => {
        const Icon = item.icon;
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            data-nav-id={item.id}
            onClick={() => onChange(item.id)}
            aria-current={active ? 'page' : undefined}
            aria-label={item.label}
            title={collapsed ? item.label : undefined}
            className={`tc-vnav-item ${active ? 'active' : ''} ${collapsed ? 'justify-center !px-0' : ''}`}
            data-drop-target={hoverId === item.id ? 'true' : undefined}
            onKeyDown={(event) => {
              const map: Record<string, number> = {
                ArrowDown: (idx + 1) % items.length,
                ArrowUp: (idx + items.length - 1) % items.length,
                Home: 0,
                End: items.length - 1,
              };
              const next = map[event.key];
              if (next === undefined) return;
              event.preventDefault();
              onChange(items[next].id);
            }}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </button>
        );
      })}
    </nav>
  );
}

interface CollapsibleSidebarProps<T extends string> {
  title: string;
  tourId?: string;
  items: ReadonlyArray<LiquidNavItem<T>>;
  value: T;
  onChange: (next: T) => void;
  staticSidebar?: boolean;
}

/**
 * Shared minimizable Liquid Glass sidebar used by both 管理导航 (/admin) and 代表中心导航 (/portal).
 * Desktop toggles between full labeled rail (lg:w-64) and compact icon rail (lg:w-[76px]); state persists in localStorage.
 */
export function CollapsibleSidebar<T extends string>({
  title,
  tourId,
  items,
  value,
  onChange,
  staticSidebar = false,
}: CollapsibleSidebarProps<T>) {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('teochew_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('teochew_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const activeItem = items.find((i) => i.id === value) || items[0];

  return (
    <aside
      data-tour={tourId}
      className={`tc-panel ${staticSidebar ? 'static overflow-visible' : 'tc-admin-sidebar'} w-full shrink-0 transition-[width,padding] duration-200 lg:self-start ${
        collapsed ? 'px-4 py-2.5 lg:w-[76px] lg:p-2.5' : 'p-4 lg:w-64'
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 ${
          collapsed ? 'mb-0 lg:mb-2.5 lg:justify-center' : 'mb-2.5 px-2'
        }`}
      >
        <div className={`min-w-0 ${collapsed ? 'flex items-center gap-2 lg:hidden' : 'block'}`}>
          <span className="truncate text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            {title}
          </span>
          {collapsed && activeItem && (
            <span
              className="truncate rounded-full px-2.5 py-0.5 text-xs font-bold"
              style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' }}
            >
              {activeItem.label}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={toggle}
          className={`tc-btn tc-btn-secondary tc-btn-sm !min-h-[34px] shrink-0 ${
            collapsed ? 'px-3 lg:!w-[34px] lg:!p-0' : '!w-[34px] !p-0'
          }`}
          title={collapsed ? `展开${title}` : `收起${title}`}
          aria-label={collapsed ? `展开${title}` : `收起${title}`}
          aria-expanded={!collapsed}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4 shrink-0" /> : <PanelLeftClose className="h-4 w-4 shrink-0" />}
          {collapsed && <span className="text-xs font-bold lg:hidden">展开导航</span>}
        </button>
      </div>
      <div className={collapsed ? 'hidden lg:block' : 'block'}>
        <LiquidVerticalNav
          ariaLabel={title}
          items={items}
          value={value}
          onChange={onChange}
          collapsed={collapsed}
        />
      </div>
    </aside>
  );
}
