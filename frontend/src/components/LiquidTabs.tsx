import React, { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

export interface LiquidTabItem<T extends string> {
  id: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface LiquidTabsProps<T extends string> {
  items: ReadonlyArray<LiquidTabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
}

/**
 * Horizontal draggable water-drop Liquid Glass tab rail.
 * Keeps Teochew's crimson accent while adding elastic drag, velocity squish, and spring snap.
 */
export function LiquidTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className = '',
}: LiquidTabsProps<T>) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    lastX: number;
    dragging: boolean;
    pillStartLeft: number;
    pillWidth: number;
    minLeft: number;
    maxLeft: number;
    hoverIndex: number;
  } | null>(null);
  const justDraggedRef = useRef(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const selectedIndex = Math.max(
    0,
    items.findIndex((i) => i.id === value)
  );

  const syncPill = (animate = true) => {
    const rail = railRef.current;
    const pill = pillRef.current;
    if (!rail || !pill) return;
    const activeEl = rail.querySelector('button[role="tab"].active') as HTMLElement | null;
    if (!activeEl || activeEl.offsetWidth === 0) {
      pill.style.opacity = '0';
      return;
    }
    const railRect = rail.getBoundingClientRect();
    const rect = activeEl.getBoundingClientRect();
    const left = rect.left - railRect.left - rail.clientLeft + rail.scrollLeft;
    const top = rect.top - railRect.top - rail.clientTop + rail.scrollTop;
    pill.style.opacity = '1';
    if (!animate) pill.style.transition = 'none';
    pill.style.setProperty('--tpill-x', `${left}px`);
    pill.style.setProperty('--tpill-y', `${top}px`);
    pill.style.setProperty('--tpill-w', `${rect.width}px`);
    pill.style.setProperty('--tpill-h', `${rect.height}px`);
    pill.style.setProperty('--tpill-sx', '1');
    pill.style.setProperty('--tpill-sy', '1');
    if (!animate) {
      void pill.offsetWidth;
      pill.style.removeProperty('transition');
    }
  };

  useLayoutEffect(() => {
    syncPill(true);
  }, [value, items.length]);

  useEffect(() => {
    const onResize = () => syncPill(false);
    window.addEventListener('resize', onResize);
    const id = window.setTimeout(() => syncPill(false), 80);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && railRef.current) {
      ro = new ResizeObserver(() => syncPill(false));
      ro.observe(railRef.current);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      window.clearTimeout(id);
      ro?.disconnect();
    };
  }, [value]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const rail = railRef.current;
    const pill = pillRef.current;
    if (!rail || !pill) return;
    const btns = Array.from(rail.querySelectorAll('button[role="tab"]')) as HTMLElement[];
    if (btns.length < 2) return;
    const hit =
      ((event.target as HTMLElement | null)?.closest('button[role="tab"]') as HTMLElement | null) ||
      btns[selectedIndex] ||
      btns[0];
    const railRect = rail.getBoundingClientRect();
    const hitRect = hit.getBoundingClientRect();
    const lefts = btns.map((el) => el.getBoundingClientRect().left - railRect.left - rail.clientLeft + rail.scrollLeft);
    try {
      rail.setPointerCapture(event.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      dragging: false,
      pillStartLeft: hitRect.left - railRect.left - rail.clientLeft + rail.scrollLeft,
      pillWidth: hitRect.width,
      minLeft: Math.min(...lefts),
      maxLeft: Math.max(...lefts),
      hoverIndex: btns.indexOf(hit),
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    const rail = railRef.current;
    const pill = pillRef.current;
    if (!state || state.pointerId !== event.pointerId || !rail || !pill) return;
    const dx = event.clientX - state.startX;
    const vx = event.clientX - state.lastX;
    state.lastX = event.clientX;
    if (!state.dragging && Math.abs(dx) > 4) {
      state.dragging = true;
      rail.dataset.tabsDragging = 'true';
      pill.dataset.dragging = 'true';
    }
    if (!state.dragging) return;
    event.preventDefault();
    const x = Math.max(state.minLeft, Math.min(state.maxLeft, state.pillStartLeft + dx));
    const vel = Math.min(1, Math.abs(vx) / 14);
    pill.style.opacity = '1';
    pill.style.setProperty('--tpill-x', `${x}px`);
    pill.style.setProperty('--tpill-w', `${state.pillWidth}px`);
    pill.style.setProperty('--tpill-sx', (1.06 + vel * 0.14).toFixed(3));
    pill.style.setProperty('--tpill-sy', (1.05 - vel * 0.07).toFixed(3));

    const railRect = rail.getBoundingClientRect();
    const centerX = x + state.pillWidth / 2;
    const btns = Array.from(rail.querySelectorAll('button[role="tab"]')) as HTMLElement[];
    let closest = selectedIndex;
    let bestDist = Infinity;
    btns.forEach((el, idx) => {
      const r = el.getBoundingClientRect();
      const c = r.left - railRect.left - rail.clientLeft + rail.scrollLeft + r.width / 2;
      const d = Math.abs(c - centerX);
      if (d < bestDist) {
        bestDist = d;
        closest = idx;
      }
    });
    state.hoverIndex = closest;
    setHoverIndex(closest);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    const rail = railRef.current;
    const pill = pillRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (rail?.hasPointerCapture(event.pointerId)) {
      rail.releasePointerCapture(event.pointerId);
    }
    if (rail) delete rail.dataset.tabsDragging;
    if (pill) delete pill.dataset.dragging;
    setHoverIndex(null);
    if (state.dragging) {
      justDraggedRef.current = true;
      window.setTimeout(() => {
        justDraggedRef.current = false;
      }, 120);
      if (state.hoverIndex >= 0 && state.hoverIndex !== selectedIndex) {
        onChange(items[state.hoverIndex].id);
      } else {
        syncPill(true);
      }
    }
  };

  return (
    <div
      ref={railRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`tc-glass-tabs ${className}`}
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
      <div ref={pillRef} className="tabs-liquid-pill" aria-hidden="true" />
      {items.map((item, idx) => {
        const Icon = item.icon;
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={`tc-glass-tab ${active ? 'active' : ''}`}
            data-drop-target={hoverIndex === idx ? 'true' : undefined}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => {
              const map: Record<string, number> = {
                ArrowRight: (idx + 1) % items.length,
                ArrowLeft: (idx + items.length - 1) % items.length,
                Home: 0,
                End: items.length - 1,
              };
              const next = map[event.key];
              if (next === undefined) return;
              event.preventDefault();
              onChange(items[next].id);
            }}
          >
            {Icon && <Icon className="h-4 w-4 shrink-0" />}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
