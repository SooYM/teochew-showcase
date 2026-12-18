import React, { createContext, useContext, useState } from 'react';

export type Lang = 'zh' | 'en';

interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (zh: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);
const STORAGE_KEY = 'teochew_lang';

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  // Per organiser specification: registration portal is Chinese-only (names remain bilingual Chinese + English)
  const [lang] = useState<Lang>('zh');

  const setLang = (_next: Lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, 'zh');
    } catch {
      // ignore
    }
  };

  const t = (zh: string, _en: string) => zh;

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLang(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLang must be used inside LanguageProvider');
  return ctx;
}
