declare global {
  interface Window {
    __showcaseLiquidPhysicsBound?: boolean;
  }
}

/**
 * DELTA Liquid Glass GPU rubber-band drag + velocity stretch on buttons/pills
 * and rAF-throttled per-card cursor specular glint.
 */
export function ensureLiquidDragPhysics(): void {
  if (typeof window === 'undefined' || window.__showcaseLiquidPhysicsBound) return;
  window.__showcaseLiquidPhysicsBound = true;

  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let active: HTMLElement | null = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  const dragSelector = '.btn, .nav-pill';

  window.addEventListener(
    'pointerdown',
    (event) => {
      if (reduced() || event.button !== 0) return;
      const target = (event.target as HTMLElement | null)?.closest(dragSelector) as HTMLElement | null;
      if (!target || target.closest('.theme-switch') || (target as HTMLButtonElement).disabled) return;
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
      const maxDrag = 10;
      const tx = maxDrag * Math.tanh(dx / (maxDrag * 2.2));
      const ty = maxDrag * Math.tanh(dy / (maxDrag * 2.2));
      const deltaX = Math.min(1, Math.abs(vx) / 14);
      const deltaY = Math.min(1, Math.abs(vy) / 14);
      const sx = 1.03 + deltaX * 0.11 - deltaY * 0.05;
      const sy = 1.03 + deltaY * 0.11 - deltaX * 0.05;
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
}
