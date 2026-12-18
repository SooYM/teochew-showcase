import React, { useEffect, useState } from 'react';
import { useLang, type Lang } from '../context/LanguageContext';

interface TranslationEntry {
  translated: string;
  provider: 'google' | 'original';
  detected_source?: string;
}

const MEMORY_CACHE = new Map<string, TranslationEntry>();
const STORAGE_PREFIX = 'tc_gt_v1_';

function hasChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

function hasLatinWords(text: string): boolean {
  return /[A-Za-z]{3,}/.test(text);
}

function needsGoogleTranslate(text: string, target: Lang): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (target === 'en') return hasChinese(trimmed);
  return !hasChinese(trimmed) && hasLatinWords(trimmed);
}

function readCached(target: Lang, text: string): TranslationEntry | null {
  const key = `${target}|${text}`;
  const mem = MEMORY_CACHE.get(key);
  if (mem) return mem;
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + key);
    if (raw) {
      const parsed = JSON.parse(raw) as TranslationEntry;
      if (parsed && typeof parsed.translated === 'string') {
        MEMORY_CACHE.set(key, parsed);
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCached(target: Lang, text: string, entry: TranslationEntry): void {
  const key = `${target}|${text}`;
  MEMORY_CACHE.set(key, entry);
  try {
    sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // ignore quota errors
  }
}

type PendingResolver = (entry: TranslationEntry) => void;
const pendingBuckets: Record<Lang, Map<string, PendingResolver[]>> = {
  en: new Map(),
  zh: new Map(),
};
const flushTimers: Record<Lang, number | null> = { en: null, zh: null };

async function flushBucket(target: Lang): Promise<void> {
  flushTimers[target] = null;
  const bucket = pendingBuckets[target];
  if (bucket.size === 0) return;

  const entries = Array.from(bucket.entries());
  bucket.clear();

  // Chunk into batches of 25
  for (let i = 0; i < entries.length; i += 25) {
    const slice = entries.slice(i, i + 25);
    const texts = slice.map(([t]) => t);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ target, texts }),
      });
      const data = await res.json().catch(() => ({}));
      const map = (data?.translations ?? {}) as Record<string, TranslationEntry>;
      for (const [orig, resolvers] of slice) {
        const hit = map[orig];
        const entry: TranslationEntry =
          hit && typeof hit.translated === 'string'
            ? {
                translated: hit.translated,
                provider: hit.provider === 'google' ? 'google' : 'original',
                detected_source: hit.detected_source,
              }
            : { translated: orig, provider: 'original' };
        if (entry.provider === 'google') {
          writeCached(target, orig, entry);
        }
        resolvers.forEach((fn) => fn(entry));
      }
    } catch {
      for (const [orig, resolvers] of slice) {
        resolvers.forEach((fn) => fn({ translated: orig, provider: 'original' }));
      }
    }
  }
}

export function requestGoogleTranslate(text: string, target: Lang): Promise<TranslationEntry> {
  const trimmed = text.trim();
  if (!needsGoogleTranslate(trimmed, target)) {
    return Promise.resolve({ translated: trimmed, provider: 'original' });
  }
  const cached = readCached(target, trimmed);
  if (cached) {
    return Promise.resolve(cached);
  }
  return new Promise((resolve) => {
    const bucket = pendingBuckets[target];
    const list = bucket.get(trimmed) ?? [];
    list.push(resolve);
    bucket.set(trimmed, list);
    if (flushTimers[target] === null) {
      flushTimers[target] = window.setTimeout(() => {
        void flushBucket(target);
      }, 35);
    }
  });
}

export function useGoogleTranslate(
  text: string | null | undefined,
  explicitAlt?: string | null
): { text: string; translatedByGoogle: boolean; loading: boolean } {
  const { lang } = useLang();
  const raw = (text ?? '').trim();
  const alt = (explicitAlt ?? '').trim();

  const shouldTranslate = !alt && needsGoogleTranslate(raw, lang);
  const initialCached = shouldTranslate ? readCached(lang, raw) : null;

  const [state, setState] = useState<{
    source: string;
    target: Lang;
    translated: string;
    provider: 'google' | 'original';
    loading: boolean;
  }>(() => ({
    source: raw,
    target: lang,
    translated: alt || initialCached?.translated || raw,
    provider: initialCached?.provider ?? 'original',
    loading: shouldTranslate && !initialCached,
  }));

  useEffect(() => {
    if (alt) {
      setState({ source: raw, target: lang, translated: alt, provider: 'original', loading: false });
      return;
    }
    if (!shouldTranslate) {
      setState({ source: raw, target: lang, translated: raw, provider: 'original', loading: false });
      return;
    }
    const cached = readCached(lang, raw);
    if (cached) {
      setState({
        source: raw,
        target: lang,
        translated: cached.translated,
        provider: cached.provider,
        loading: false,
      });
      return;
    }
    let alive = true;
    setState((prev) => ({ ...prev, source: raw, target: lang, loading: true }));
    requestGoogleTranslate(raw, lang).then((entry) => {
      if (!alive) return;
      setState({
        source: raw,
        target: lang,
        translated: entry.translated,
        provider: entry.provider,
        loading: false,
      });
    });
    return () => {
      alive = false;
    };
  }, [raw, alt, lang, shouldTranslate]);

  return {
    text: alt || (state.source === raw && state.target === lang ? state.translated : raw),
    translatedByGoogle:
      !alt && state.source === raw && state.target === lang && state.provider === 'google',
    loading: state.loading,
  };
}

interface TranslatedTextProps {
  text: string | null | undefined;
  /** Optional explicit English override when lang === 'en' */
  en?: string | null;
  /** Optional explicit Chinese override when lang === 'zh' */
  zh?: string | null;
  /** Show subtle "Translated by Google" / "Google 翻译" indicator badge */
  showBadge?: boolean;
  className?: string;
  as?: 'span' | 'p' | 'div';
}

export const TranslatedText: React.FC<TranslatedTextProps> = ({
  text,
  en,
  zh,
  showBadge = true,
  className = '',
  as: Tag = 'span',
}) => {
  const { lang } = useLang();
  const explicit = lang === 'en' ? en : zh;
  const { text: rendered, translatedByGoogle } = useGoogleTranslate(text, explicit);

  if (!rendered) return null;

  return (
    <Tag className={className}>
      {rendered}
      {showBadge && translatedByGoogle && (
        <span
          title={lang === 'en' ? `Original: ${text ?? ''}` : `原文：${text ?? ''}`}
          className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50/90 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 align-middle dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300"
        >
          <span aria-hidden="true">G</span>
          {lang === 'en' ? 'Google Translate' : 'Google 翻译'}
        </span>
      )}
    </Tag>
  );
};
