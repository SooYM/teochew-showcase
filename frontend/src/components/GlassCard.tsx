import React, { useRef } from 'react';

interface Props extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
}

export const GlassCard: React.FC<Props> = ({ children, className = '', onMouseMove, ...rest }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    onMouseMove?.(e);
    if (!ref.current || rafRef.current !== null) return;
    const rect = ref.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    rafRef.current = window.requestAnimationFrame(() => {
      if (ref.current) {
        ref.current.style.setProperty('--glint-x', `${x.toFixed(1)}%`);
        ref.current.style.setProperty('--glint-y', `${y.toFixed(1)}%`);
      }
      rafRef.current = null;
    });
  };

  return (
    <div ref={ref} className={`glass-card ${className}`.trim()} onMouseMove={handleMove} {...rest}>
      {children}
    </div>
  );
};
