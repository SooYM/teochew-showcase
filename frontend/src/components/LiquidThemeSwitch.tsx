import React, {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTheme } from '../context/ThemeContext';
import { useLang } from '../context/LanguageContext';

declare global {
  interface Window {
    __teochewLiquidPhysicsBound?: boolean;
  }
}

/**
 * Attaches GPU rubber-band drag + velocity stretch to Liquid Glass buttons
 * and rAF-throttled per-card cursor specular reflection ([data-glint='true']).
 */
export function ensureLiquidDragPhysics(): void {
  if (typeof window === 'undefined' || window.__teochewLiquidPhysicsBound) return;
  window.__teochewLiquidPhysicsBound = true;

  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let active: HTMLElement | null = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  const dragSelector = '.tc-btn-primary, .tc-btn-secondary, .tc-btn-danger';

  window.addEventListener(
    'pointerdown',
    (event) => {
      if (reduced() || event.button !== 0) return;
      const target = (event.target as HTMLElement | null)?.closest(dragSelector) as HTMLElement | null;
      if (
        !target ||
        target.closest('.liquid-toggle') ||
        target.closest('.tc-glass-tabs') ||
        (target as HTMLButtonElement).disabled
      ) {
        return;
      }
      active = target;
      startX = lastX = event.clientX;
      startY = lastY = event.clientY;
      target.dataset.dragging = 'true';
    },
    { passive: true }
  );

  window.addEventListener(
    'pointermove',
    (event) => {
      if (!active) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      const vx = event.clientX - lastX;
      const vy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      const maxDrag = 11;
      const tx = maxDrag * Math.tanh(dx / (maxDrag * 2.2));
      const ty = maxDrag * Math.tanh(dy / (maxDrag * 2.2));
      const deltaX = Math.min(1, Math.abs(vx) / 14);
      const deltaY = Math.min(1, Math.abs(vy) / 14);
      const sx = 1.04 + deltaX * 0.12 - deltaY * 0.06;
      const sy = 1.04 + deltaY * 0.12 - deltaX * 0.06;
      active.style.setProperty('--drag-x', `${tx.toFixed(2)}px`);
      active.style.setProperty('--drag-y', `${ty.toFixed(2)}px`);
      active.style.setProperty('--drag-sx', sx.toFixed(3));
      active.style.setProperty('--drag-sy', sy.toFixed(3));
    },
    { passive: true }
  );

  const release = () => {
    if (!active) return;
    const el = active;
    active = null;
    delete el.dataset.dragging;
    el.style.removeProperty('--drag-x');
    el.style.removeProperty('--drag-y');
    el.style.removeProperty('--drag-sx');
    el.style.removeProperty('--drag-sy');
  };
  window.addEventListener('pointerup', release, { passive: true });
  window.addEventListener('pointercancel', release, { passive: true });

  // Specular cursor light reflection scoped strictly to hovered Liquid Glass cards & primary/danger controls
  const glintSelector =
    '.tc-card, .tc-panel, .tc-glass-tabs, .tc-chat-bubble, .tc-btn-primary, .tc-btn-danger';
  let lastGlint: HTMLElement | null = null;
  let glintRaf = 0;
  let gx = 0;
  let gy = 0;
  let gTarget: EventTarget | null = null;

  const clearGlint = () => {
    if (lastGlint) {
      delete lastGlint.dataset.glint;
      lastGlint = null;
    }
  };

  window.addEventListener(
    'pointermove',
    (event) => {
      if (reduced() || event.pointerType === 'touch') return;
      gx = event.clientX;
      gy = event.clientY;
      gTarget = event.target;
      if (glintRaf) return;
      glintRaf = requestAnimationFrame(() => {
        glintRaf = 0;
        const hit = (gTarget as HTMLElement | null)?.closest?.(glintSelector) as HTMLElement | null;
        if (lastGlint && lastGlint !== hit) {
          delete lastGlint.dataset.glint;
        }
        lastGlint = hit;
        if (hit) {
          const r = hit.getBoundingClientRect();
          hit.dataset.glint = 'true';
          hit.style.setProperty('--glint-x', `${(gx - r.left).toFixed(1)}px`);
          hit.style.setProperty('--glint-y', `${(gy - r.top).toFixed(1)}px`);
        }
      });
    },
    { passive: true }
  );

  document.addEventListener('pointerleave', clearGlint, { passive: true });
  window.addEventListener('blur', clearGlint, { passive: true });
}

export function LiquidThemeSwitch() {
  const { resolved, setMode } = useTheme();
  const { t } = useLang();
  const dark = resolved === 'dark';

  const [complete, setComplete] = useState<number>(dark ? 100 : 0);
  const [active, setActive] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [delta, setDelta] = useState(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    lastX: number;
    pressTime: number;
    dragging: boolean;
    dragBounds: number;
    current: number;
  } | null>(null);

  useEffect(() => {
    ensureLiquidDragPhysics();
  }, []);

  useEffect(() => {
    if (!dragRef.current) {
      setComplete(dark ? 100 : 0);
    }
  }, [dark]);

  const commit = (nextDark: boolean) => {
    setComplete(nextDark ? 100 : 0);
    setDelta(0);
    setMode(nextDark ? 'dark' : 'light');
    window.setTimeout(() => {
      setActive(false);
      setPressed(false);
    }, 140);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    const startComplete = dark ? 100 : 0;
    const dragBounds = dark ? rect.left - event.clientX : rect.left + rect.width - event.clientX;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      pressTime: Date.now(),
      dragging: false,
      dragBounds: dragBounds || rect.width,
      current: startComplete,
    };
    setActive(true);
    setPressed(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const vx = event.clientX - state.lastX;
    state.lastX = event.clientX;
    if (Math.abs(dx) > 4) state.dragging = true;
    if (!state.dragging) return;
    const ratio = dark ? (dx - state.dragBounds) / (0 - state.dragBounds) : dx / state.dragBounds;
    const clamped = Math.max(0, Math.min(100, ratio * 100));
    state.current = clamped;
    setComplete(clamped);
    setDelta(Math.min(Math.abs(vx), 12));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const quick = Date.now() - state.pressTime <= 160 || !state.dragging;
    commit(quick ? !dark : state.current >= 50);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setActive(true);
      setPressed(true);
      commit(!dark);
    }
  };

  const toggleStyle = { '--complete': complete, '--delta': delta } as CSSProperties;

  return (
    <div className="theme-control-wrap">
      <button
        type="button"
        role="switch"
        className="liquid-toggle"
        aria-label={dark ? t('深色模式（点击或拖动切换浅色）', 'Dark mode (switch to light)') : t('浅色模式（点击或拖动切换深色）', 'Light mode (switch to dark)')}
        aria-checked={dark}
        data-active={active ? 'true' : 'false'}
        data-pressed={pressed ? 'true' : 'false'}
        title={dark ? t('深色模式 — 点击或拖动切浅色', 'Dark mode — tap or drag for Light') : t('浅色模式 — 点击或拖动切深色', 'Light mode — tap or drag for Dark')}
        style={toggleStyle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <span className="liquid-track" aria-hidden="true">
          <svg
            className="liquid-icon liquid-icon-sun"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
          </svg>
          <svg
            className="liquid-icon liquid-icon-moon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        </span>
        <span className="liquid-thumb" aria-hidden="true">
          {dark ? (
            <svg
              className="liquid-thumb-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          ) : (
            <svg
              className="liquid-thumb-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
            </svg>
          )}
        </span>
      </button>
    </div>
  );
}

/**
 * Tap-and-drag Liquid Glass Language Switch (中文 ↔ EN) using the same refractive droplet physics.
 */
export function LiquidLangSwitch() {
  const { lang, setLang, t } = useLang();
  const isEn = lang === 'en';

  const [complete, setComplete] = useState<number>(isEn ? 100 : 0);
  const [active, setActive] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [delta, setDelta] = useState(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    lastX: number;
    pressTime: number;
    dragging: boolean;
    dragBounds: number;
    current: number;
  } | null>(null);

  useEffect(() => {
    if (!dragRef.current) {
      setComplete(isEn ? 100 : 0);
    }
  }, [isEn]);

  const commit = (nextEn: boolean) => {
    setComplete(nextEn ? 100 : 0);
    setDelta(0);
    setLang(nextEn ? 'en' : 'zh');
    window.setTimeout(() => {
      setActive(false);
      setPressed(false);
    }, 140);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    const startComplete = isEn ? 100 : 0;
    const dragBounds = isEn ? rect.left - event.clientX : rect.left + rect.width - event.clientX;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      pressTime: Date.now(),
      dragging: false,
      dragBounds: dragBounds || rect.width,
      current: startComplete,
    };
    setActive(true);
    setPressed(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const vx = event.clientX - state.lastX;
    state.lastX = event.clientX;
    if (Math.abs(dx) > 4) state.dragging = true;
    if (!state.dragging) return;
    const ratio = isEn ? (dx - state.dragBounds) / (0 - state.dragBounds) : dx / state.dragBounds;
    const clamped = Math.max(0, Math.min(100, ratio * 100));
    state.current = clamped;
    setComplete(clamped);
    setDelta(Math.min(Math.abs(vx), 12));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const quick = Date.now() - state.pressTime <= 160 || !state.dragging;
    commit(quick ? !isEn : state.current >= 50);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setActive(true);
      setPressed(true);
      commit(!isEn);
    }
  };

  const toggleStyle = { '--complete': complete, '--delta': delta } as CSSProperties;

  return (
    <div className="theme-control-wrap">
      <button
        type="button"
        role="switch"
        className="liquid-toggle liquid-lang-toggle"
        aria-label={isEn ? t('当前英文（点击或拖动切换中文）', 'English (tap or drag for Chinese)') : t('当前中文（点击或拖动切换英文）', 'Chinese (tap or drag for English)')}
        aria-checked={isEn}
        data-active={active ? 'true' : 'false'}
        data-pressed={pressed ? 'true' : 'false'}
        title={isEn ? t('English — 点击或拖动切中文', 'English — tap or drag for 中文') : t('中文 — 点击或拖动切 EN', '中文 — tap or drag for EN')}
        style={toggleStyle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <span className="liquid-track" aria-hidden="true">
          <span className="liquid-lang-label">中</span>
          <span className="liquid-lang-label">EN</span>
        </span>
        <span className="liquid-thumb" aria-hidden="true">
          <span className="liquid-thumb-text">{isEn ? 'EN' : '中'}</span>
        </span>
      </button>
    </div>
  );
}
