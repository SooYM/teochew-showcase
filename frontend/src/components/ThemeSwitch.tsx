import React, { useRef } from 'react';
import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types';

interface Props {
  theme: ThemeMode;
  onChange: (next: ThemeMode) => void;
}

export const ThemeSwitch: React.FC<Props> = ({ theme, onChange }) => {
  const startX = useRef<number | null>(null);
  const isDark = theme === 'dark';

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    startX.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) > 16) {
      onChange(dx > 0 ? 'dark' : 'light');
    } else {
      onChange(isDark ? 'light' : 'dark');
    }
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light / Dark' : 'Light / Dark'}
      className="theme-switch"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onChange(isDark ? 'light' : 'dark');
        }
      }}
    >
      <span className="theme-switch-icon" aria-hidden="true">
        <Sun size={16} />
      </span>
      <span className="theme-switch-icon" aria-hidden="true">
        <Moon size={16} />
      </span>
      <span className="theme-switch-thumb" aria-hidden="true">
        {isDark ? <Moon size={16} /> : <Sun size={16} />}
      </span>
    </button>
  );
};
