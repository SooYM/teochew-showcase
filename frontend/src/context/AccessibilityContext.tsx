import React, { createContext, useContext, useEffect, useState } from 'react';

export type TextScale = 'standard' | 'large' | 'xlarge';

interface AccessibilityContextValue {
  textScale: TextScale;
  setTextScale: (scale: TextScale) => void;
  cycleTextScale: () => void;
}

const AccessibilityContext = createContext<AccessibilityContextValue | null>(null);

const SCALE_STORAGE_KEY = 'teochew_text_scale';
const SCALE_ORDER: TextScale[] = ['standard', 'large', 'xlarge'];

function getInitialTextScale(): TextScale {
  try {
    const saved = localStorage.getItem(SCALE_STORAGE_KEY);
    if (saved === 'standard' || saved === 'large' || saved === 'xlarge') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'standard';
}

export function AccessibilityProvider({ children }: { children: React.ReactNode }) {
  const [textScale, setTextScaleState] = useState<TextScale>(getInitialTextScale);

  const setTextScale = (next: TextScale) => {
    setTextScaleState(next);
    try {
      localStorage.setItem(SCALE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const cycleTextScale = () => {
    const idx = SCALE_ORDER.indexOf(textScale);
    const next = SCALE_ORDER[(idx + 1) % SCALE_ORDER.length];
    setTextScale(next);
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-text-scale', textScale);
  }, [textScale]);

  return (
    <AccessibilityContext.Provider
      value={{
        textScale,
        setTextScale,
        cycleTextScale,
      }}
    >
      {children}
    </AccessibilityContext.Provider>
  );
}

export function useAccessibility(): AccessibilityContextValue {
  const ctx = useContext(AccessibilityContext);
  if (!ctx) throw new Error('useAccessibility must be used inside AccessibilityProvider');
  return ctx;
}
