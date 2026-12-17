import type { ActiveTab, Lang } from '../types';

export type VoiceRate = 0.85 | 1.0 | 1.15;
export type VoiceLocale = 'auto' | 'zh-CN' | 'en-GB' | 'yue-HK' | 'ms-MY';

type Listener = (state: {
  speaking: boolean;
  muted: boolean;
  rate: VoiceRate;
  locale: VoiceLocale;
  caption: string;
}) => void;

class VoiceoverController {
  private speaking = false;
  private muted = false;
  private rate: VoiceRate = 1.0;
  private locale: VoiceLocale = 'auto';
  private caption = '';
  private listeners = new Set<Listener>();
  private queue: string[] = [];
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private afterCallback: (() => void) | null = null;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => this.listeners.delete(fn);
  }

  snapshot() {
    return {
      speaking: this.speaking,
      muted: this.muted,
      rate: this.rate,
      locale: this.locale,
      caption: this.caption,
    };
  }

  private emit() {
    const snap = this.snapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  setMuted(next: boolean) {
    this.muted = next;
    if (next) this.stop();
    this.emit();
  }

  setRate(next: VoiceRate) {
    this.rate = next;
    this.emit();
  }

  setLocale(next: VoiceLocale) {
    this.locale = next;
    this.emit();
  }

  stop() {
    this.queue = [];
    this.afterCallback = null;
    this.speaking = false;
    this.caption = '';
    this.activeUtterance = null;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    this.emit();
  }

  speak(text: string, lang: Lang = 'zh', onDone?: () => void) {
    const cleaned = text
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/[*#`>•]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned || this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onDone?.();
      return;
    }

    this.stop();
    this.afterCallback = onDone || null;
    const chunks = cleaned.split(/(?<=[。！？.!?\n])/).map((s) => s.trim()).filter(Boolean);
    this.queue = chunks.length > 0 ? chunks : [cleaned];
    this.speaking = true;
    this.emit();

    window.setTimeout(() => this.pump(lang), 60);
  }

  private pump(lang: Lang) {
    const next = this.queue.shift();
    if (!next) {
      const cb = this.afterCallback;
      this.speaking = false;
      this.caption = '';
      this.activeUtterance = null;
      this.afterCallback = null;
      this.emit();
      cb?.();
      return;
    }
    this.caption = next;
    this.emit();

    const u = new SpeechSynthesisUtterance(next);
    u.rate = this.rate;
    u.lang =
      this.locale !== 'auto'
        ? this.locale
        : lang === 'en'
          ? 'en-GB'
          : 'zh-CN';
    u.onend = () => this.pump(lang);
    u.onerror = () => this.pump(lang);
    this.activeUtterance = u;
    window.speechSynthesis.speak(u);
  }
}

export const voiceover = new VoiceoverController();

export function isVoiceRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function createVoiceRecognizer(
  lang: Lang,
  onResult: (transcript: string) => void,
  onState: (listening: boolean, error?: string) => void,
  locale: VoiceLocale = 'auto'
): { start: () => void; stop: () => void } | null {
  if (!isVoiceRecognitionSupported()) return null;
  const w = window as unknown as Record<string, new () => {
    lang: string;
    interimResults: boolean;
    maxAlternatives: number;
    onstart: (() => void) | null;
    onend: (() => void) | null;
    onerror: ((e: { error?: string }) => void) | null;
    onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    start: () => void;
    stop: () => void;
  }>;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  const rec = new Ctor();
  rec.lang = locale !== 'auto' ? locale : lang === 'en' ? 'en-GB' : 'zh-CN';
  rec.interimResults = false;
  rec.maxAlternatives = 1;

  rec.onstart = () => onState(true);
  rec.onend = () => onState(false);
  rec.onerror = (e) => onState(false, e?.error || 'voice_error');
  rec.onresult = (e) => {
    const text = e.results?.[0]?.[0]?.transcript?.trim() || '';
    if (text) onResult(text);
  };

  return {
    start: () => {
      try {
        rec.start();
      } catch {
        onState(false);
      }
    },
    stop: () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    },
  };
}

class NumberedVoiceOverlay {
  private map = new Map<number, HTMLElement>();
  private badges: HTMLElement[] = [];

  enable() {
    this.clear();
    const els = Array.from(document.querySelectorAll<HTMLElement>('main button, main [role="button"], header button'));
    let idx = 1;
    for (const el of els) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 16 || rect.height < 16 || rect.bottom < 0 || rect.top > window.innerHeight) continue;
      this.map.set(idx, el);
      const badge = document.createElement('span');
      badge.className = 'voice-badge-num';
      badge.textContent = String(idx);
      badge.style.left = `${Math.max(4, rect.left - 6)}px`;
      badge.style.top = `${Math.max(4, rect.top - 8)}px`;
      document.body.appendChild(badge);
      this.badges.push(badge);
      idx++;
      if (idx > 25) break;
    }
  }

  clickNumber(num: number): boolean {
    const target = this.map.get(num);
    if (!target) return false;
    target.click();
    return true;
  }

  clear() {
    this.badges.forEach((b) => b.remove());
    this.badges = [];
    this.map.clear();
  }
}

export const voiceOverlay = new NumberedVoiceOverlay();

export function executeVoiceCommand(
  raw: string,
  lang: Lang,
  handlers: {
    navigate: (tab: ActiveTab) => void;
    toggleTheme: () => void;
    cycleScale: () => void;
    askAi: (question: string) => void;
  }
): string {
  const lower = raw.toLowerCase();

  const numMatch = lower.match(/(?:click|tap|press|点|点击|按)\s*(\d+)/);
  if (numMatch) {
    const n = Number(numMatch[1]);
    if (voiceOverlay.clickNumber(n)) {
      const msg = lang === 'zh' ? `已点击编号 ${n}` : `Clicked item ${n}`;
      voiceover.speak(msg, lang);
      return msg;
    }
  }

  if (/(展位|摊位|booth|exhibition)/.test(lower)) {
    handlers.navigate('booths');
    const msg = lang === 'zh' ? '已切换到虚拟展位模块' : 'Switched to Virtual Booths';
    voiceover.speak(msg, lang);
    return msg;
  }
  if (/(活动|日程|资讯|event|schedule)/.test(lower)) {
    handlers.navigate('events');
    const msg = lang === 'zh' ? '已切换到活动介绍与资讯模块' : 'Switched to Events & Information';
    voiceover.speak(msg, lang);
    return msg;
  }
  if (/(图库|照片|合照|gallery|photo)/.test(lower)) {
    handlers.navigate('gallery');
    const msg = lang === 'zh' ? '已切换到智能照片图库模块' : 'Switched to Smart Photo Gallery';
    voiceover.speak(msg, lang);
    return msg;
  }
  if (/(深色|浅色|夜间|dark|light|theme)/.test(lower)) {
    handlers.toggleTheme();
    const msg = lang === 'zh' ? '已切换深浅色主题' : 'Toggled theme mode';
    voiceover.speak(msg, lang);
    return msg;
  }
  if (/(大字|字号|放大|font|text size)/.test(lower)) {
    handlers.cycleScale();
    const msg = lang === 'zh' ? '已调整文字大小' : 'Adjusted text size';
    voiceover.speak(msg, lang);
    return msg;
  }

  handlers.askAi(raw);
  return lang === 'zh' ? '已转交 AI 助手解答' : 'Forwarded to AI Assistant';
}
