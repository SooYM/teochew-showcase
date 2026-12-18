/**
 * Screen-Reader Speech Engine & Computer-Use / AI Agent Accessibility Bridge.
 *
 * 1. Reliable Chromium/Edge/Safari chunked Web Speech synthesis (avoids Chromium's
 *    cancel-then-speak race, 200-char utterance drop, and GC-collected utterance bugs).
 * 2. Live machine-readable semantic manifest (`#teochew-agent-manifest` JSON-LD +
 *    `window.__TEOCHEW_AGENT__`) describing every visible block's purpose and actions.
 */

import { apiPostJson } from '../services/api';

export interface AgentBlockInfo {
  index: number;
  selector: string;
  role: string;
  purpose: string;
  heading: string;
  text: string;
}

export interface AgentActionInfo {
  label: string;
  kind: 'button' | 'link' | 'input';
  disabled: boolean;
  selector: string;
}

export interface AgentPageManifest {
  route: string;
  title: string;
  pagePurpose: string;
  blocks: AgentBlockInfo[];
  actions: AgentActionInfo[];
  generatedAt: string;
}

const ROUTE_PURPOSES: Array<{ prefix: string; purpose: string; explanationZh: string; explanationEn: string }> = [
  {
    prefix: '/admin',
    purpose: '大会管理员控制台：查看报名统计图表、审核代表与负责人申请、管理属会与系统设置',
    explanationZh: '这里是管理后台，可查看报名统计、审核代表和修改系统设置。需要查什么？',
    explanationEn: 'Admin dashboard: view stats, review delegates, and manage settings. What would you like to check?',
  },
  {
    prefix: '/events',
    purpose: '大会活动介绍与完整 18 项日程页面：按日期浏览日程、查看重点盛会并添加到日历',
    explanationZh: '这里是活动日程，包含8月15到17日三天共18项议程和三大重点盛会，点日期就能加日历。想看哪一项？',
    explanationEn: 'Events & Schedule: 18 activities from August 15 to 17, plus the 3 signature events. Tap any date for the calendar. Which session interests you?',
  },
  {
    prefix: '/booths',
    purpose: '大会虚拟展位浏览页面：按分类和展区搜索参展摊位并向 AI 导览提问',
    explanationZh: '这里是虚拟展位，可以按分类逛潮州文化、美食、商贸和科技摊位。想找哪类展位？',
    explanationEn: 'Virtual Booths: explore cultural, food, trade, and tech exhibitors. What booth are you looking for?',
  },
  {
    prefix: '/gallery',
    purpose: '大会精彩瞬间图库：自拍或用已录人脸找合照、点代表头像筛选、放大保存与上传合影',
    explanationZh: '这里是大会图库，免登录传自拍就能把有您的合照排在最前，也能点头像找人。要怎么操作？',
    explanationEn: 'Photo Gallery: upload a selfie to find your group photos or filter by delegate avatar. What next?',
  },
  {
    prefix: '/portal',
    purpose: '代表个人中心：查看红头船签到二维码、录入人脸特征及属会批量报名管理',
    explanationZh: '这里是代表个人中心，可查看签到二维码、录入人脸和管理属会报名。想打开哪一项？',
    explanationEn: 'Member Portal: view your check-in QR code, enroll your face, or manage registrations.',
  },
  {
    prefix: '/attendance',
    purpose: '现场刷脸签到工作站：工作人员核验代表身份并记录场次签到',
    explanationZh: '这里是现场签到站，供工作人员扫码或刷脸核验签到。',
    explanationEn: 'Attendance Kiosk for staff QR and face check-in.',
  },
  {
    prefix: '/login',
    purpose: '统一登录与会馆账号注册页面：登录或申请成为属会报名负责人',
    explanationZh: '这里是登录与注册页面，可登录代表或管理员账号。',
    explanationEn: 'Sign in or register a convention account here.',
  },
  {
    prefix: '/',
    purpose: '2027 马潮联全国代表大会官方首页：了解大会资讯、浏览展位日程与在线报名',
    explanationZh: '这里是大会首页，可以逛展位、看日程、找合照或在线报名。想去哪里，或直接提问？',
    explanationEn: 'Convention Home: explore booths, schedule, gallery, or registration. Where would you like to go?',
  },
];

export function getRouteExplanation(path: string, lang: 'zh' | 'en' = 'zh'): string {
  for (const item of ROUTE_PURPOSES) {
    if (item.prefix === '/' ? path === '/' || path === '/register.php' : path.startsWith(item.prefix)) {
      return lang === 'en' ? item.explanationEn : item.explanationZh;
    }
  }
  return lang === 'en' ? '2027 Teochew National Convention Portal.' : '2027 马潮联全国代表大会官方门户。';
}

const TOUR_BLOCK_PURPOSES: Record<string, string> = {
  'explore-booths': '大会虚拟展位快捷预览区，点击可浏览所有参展摊位',
  'explore-events': '大会活动与完整日程快捷预览区，点击查看 18 项活动安排',
  'guest-gate': '属会代表登录与注册入口区',
  'events-header': '大会活动总览与三大重点盛会卡片区',
  'events-highlights': '三大重点盛会区：接风宴潮人之夜、红头船大讲堂、周年纪念联合晚宴',
  'events-timeline': '大会完整 18 项活动时间轴，支持按日期切换与点击添加到日历',
  'booths-header': '虚拟展位搜索与分类筛选区',
  'booths-grid': '参展摊位展示卡片列表区',
  'gallery-guide': '大会图库 3 步使用指南区',
  'gallery-selfie': '自拍找合照智能排序区，免登录上传或拍照即可置顶包含本人的合影',
  'gallery-upload': '大会合影上传区，支持多张上传或现场拍照',
  'gallery-avatars': '代表头像快速筛选区，点击头像仅看该代表合照并框出位置',
};

export function getRoutePurpose(path: string): string {
  for (const item of ROUTE_PURPOSES) {
    if (item.prefix === '/' ? path === '/' || path === '/register.php' : path.startsWith(item.prefix)) {
      return item.purpose;
    }
  }
  return '2027 马潮联全国代表大会官方门户';
}

function getCleanVisibleText(el: Element): string {
  const htmlEl = el as HTMLElement;
  const raw = typeof htmlEl.innerText === 'string' && htmlEl.innerText.trim()
    ? htmlEl.innerText
    : el.textContent || '';
  return raw.replace(/\s+/g, ' ').trim();
}

function describeSelector(el: Element, fallbackIdx: number): string {
  if (el.id) return `#${el.id}`;
  const tour = el.getAttribute('data-tour');
  if (tour) return `[data-tour="${tour}"]`;
  const aria = el.getAttribute('aria-label');
  if (aria) return `${el.tagName.toLowerCase()}[aria-label="${aria.slice(0, 40)}"]`;
  return `${el.tagName.toLowerCase()}:nth-of-type(${fallbackIdx + 1})`;
}

/**
 * Enriches visible page sections with semantic ARIA / data-block-purpose attributes
 * and builds a structured manifest for screen readers and computer-use agents.
 */
export function buildAgentPageManifest(routePath: string): AgentPageManifest {
  const root = document.getElementById('main-content') || document.querySelector('main') || document.body;
  const blocks: AgentBlockInfo[] = [];
  const actions: AgentActionInfo[] = [];

  if (root) {
    const candidates = Array.from(
      root.querySelectorAll('section, article, [data-tour], [data-block-purpose], [role="region"]')
    );
    const seen = new Set<Element>();

    candidates.forEach((el, idx) => {
      if (seen.has(el)) return;
      if (el.getAttribute('aria-hidden') === 'true') return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      seen.add(el);

      const tourId = el.getAttribute('data-tour') || '';
      const headingEl = el.querySelector('h1, h2, h3');
      const heading = headingEl ? getCleanVisibleText(headingEl).slice(0, 80) : '';
      const purpose =
        el.getAttribute('data-block-purpose') ||
        (tourId ? TOUR_BLOCK_PURPOSES[tourId] : '') ||
        el.getAttribute('aria-label') ||
        heading ||
        `内容区块 ${blocks.length + 1}`;

      if (!el.getAttribute('data-block-purpose')) {
        el.setAttribute('data-block-purpose', purpose);
      }
      if (!el.getAttribute('aria-label') && el.tagName.toLowerCase() === 'section') {
        el.setAttribute('aria-label', purpose);
      }

      const text = getCleanVisibleText(el).slice(0, 320);
      if (!text) return;

      blocks.push({
        index: blocks.length + 1,
        selector: describeSelector(el, idx),
        role: el.getAttribute('role') || el.tagName.toLowerCase(),
        purpose,
        heading,
        text,
      });
    });

    // Collect top actionable controls for computer-use agents
    const interactiveEls = Array.from(root.querySelectorAll('button, a[href], input:not([type="hidden"]), select'));
    interactiveEls.slice(0, 60).forEach((el, idx) => {
      if (el.getAttribute('aria-hidden') === 'true') return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      const tag = el.tagName.toLowerCase();
      const label = (
        el.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        (el as HTMLInputElement).placeholder ||
        getCleanVisibleText(el)
      ).slice(0, 60);
      if (!label) return;
      actions.push({
        label,
        kind: tag === 'a' ? 'link' : tag === 'button' ? 'button' : 'input',
        disabled: Boolean((el as HTMLButtonElement).disabled),
        selector: describeSelector(el, idx),
      });
    });
  }

  return {
    route: routePath,
    title: document.title,
    pagePurpose: getRoutePurpose(routePath),
    blocks,
    actions,
    generatedAt: new Date().toISOString(),
  };
}

function cleanTextForNaturalSpeech(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/[#`>•✦🎙️⚡↗]/g, ' ')
    .replace(/[【】\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitIntoSpeechChunks(text: string, maxLen = 220): string[] {
  const clean = cleanTextForNaturalSpeech(text);
  if (!clean) return [];
  const rawSentences = clean.split(/(?<=[。！？.!?\n;；])/);
  const chunks: string[] = [];
  let buf = '';
  for (const s of rawSentences) {
    const part = s.trim();
    if (!part) continue;
    if ((buf + ' ' + part).trim().length <= maxLen) {
      buf = buf ? `${buf} ${part}` : part;
    } else {
      if (buf) chunks.push(buf);
      if (part.length <= maxLen) {
        buf = part;
      } else {
        for (let i = 0; i < part.length; i += maxLen) {
          chunks.push(part.slice(i, i + maxLen));
        }
        buf = '';
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export type VoiceRate = 0.75 | 1 | 1.25 | 1.5;
export type VoiceLocale = 'auto' | 'zh-CN' | 'en-US' | 'ms-MY' | 'zh-HK' | 'ta-IN';

const VOICE_RATE_STORAGE_KEY = 'teochew_voice_rate';
const VOICE_LOCALE_STORAGE_KEY = 'teochew_voice_locale';

const CLIENT_OFFENSIVE_PATTERNS = [
  '操你', '草泥马', '肏', '他妈的', '她妈的', '妈的', '尼玛', '傻逼', '煞笔', '滚蛋', '去死', '死全家',
  '婊子', '贱人', '畜生', '智障', '脑残', '鸡巴', '屌你', '叼你', '扑街', '仆街', '冚家', '干你娘', '靠北',
  'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit', 'bitch', 'asshole', 'bastard',
  'cunt', 'dickhead', 'pussy', 'slut', 'whore', 'retard', 'nigger', 'faggot', 'kill yourself',
  'pukimak', 'kimak', 'lancau', 'lanjiao', 'kanina', 'cheebye', 'bangsat', 'celaka', 'sundal', 'babi', 'bodoh',
];

export function containsOffensiveText(text: string): boolean {
  const lower = text.toLowerCase();
  for (const bad of CLIENT_OFFENSIVE_PATTERNS) {
    if (/^[a-z0-9\s]+$/.test(bad)) {
      if (new RegExp(`\\b${bad.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower)) {
        return true;
      }
    } else if (lower.includes(bad)) {
      return true;
    }
  }
  return false;
}

export function detectSpeechLocale(text: string, preferred: VoiceLocale, fallbackLang: 'zh' | 'en' = 'zh'): string {
  if (preferred !== 'auto') return preferred;
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta-IN';
  if (/[嘅咗喺唔係冇佢啲咩睇㩒撳]|點解|邊度|幾時|幾多|返去|廣東話/.test(text)) return 'zh-HK';
  if (/[\u4E00-\u9FFF]/.test(text)) return 'zh-CN';
  if (/\b(apa|bila|di mana|berapa|bagaimana|tolong|pendaftaran|acara|jadual|gerai|gambar|terima kasih|selamat)\b/i.test(text)) {
    return 'ms-MY';
  }
  if (/[a-zA-Z]{3,}/.test(text)) return 'en-US';
  return fallbackLang === 'en' ? 'en-US' : 'zh-CN';
}

function loadSavedVoiceRate(): VoiceRate {
  try {
    const raw = Number(window.localStorage.getItem(VOICE_RATE_STORAGE_KEY));
    if (raw === 0.75 || raw === 1 || raw === 1.25 || raw === 1.5) return raw;
  } catch {
    // ignore
  }
  return 1;
}

function loadSavedVoiceLocale(): VoiceLocale {
  try {
    const raw = window.localStorage.getItem(VOICE_LOCALE_STORAGE_KEY);
    if (raw === 'auto' || raw === 'zh-CN' || raw === 'en-US' || raw === 'ms-MY' || raw === 'zh-HK' || raw === 'ta-IN') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'auto';
}

class ScreenReaderController {
  private active = false;
  private queue: string[] = [];
  private currentUtterance: SpeechSynthesisUtterance | null = null;
  private startTimer: number | null = null;
  private onCompleteCb: (() => void) | null = null;
  private activeMessageLocale: string = 'zh-CN';
  private preferredVoiceCache = new Map<string, string>();
  private rate: VoiceRate = typeof window !== 'undefined' ? loadSavedVoiceRate() : 1;
  private locale: VoiceLocale = typeof window !== 'undefined' ? loadSavedVoiceLocale() : 'auto';
  private listeners = new Set<(state: { speaking: boolean; currentText: string; rate: VoiceRate; locale: VoiceLocale }) => void>();

  public getRate(): VoiceRate {
    return this.rate;
  }

  public setRate(nextRate: VoiceRate): void {
    this.rate = nextRate;
    try {
      window.localStorage.setItem(VOICE_RATE_STORAGE_KEY, String(nextRate));
    } catch {
      // ignore
    }
    this.emit(this.active, this.currentUtterance?.text || '');
  }

  public getLocale(): VoiceLocale {
    return this.locale;
  }

  public setLocale(nextLocale: VoiceLocale): void {
    this.locale = nextLocale;
    try {
      window.localStorage.setItem(VOICE_LOCALE_STORAGE_KEY, nextLocale);
    } catch {
      // ignore
    }
    this.emit(this.active, this.currentUtterance?.text || '');
  }

  public subscribe(fn: (state: { speaking: boolean; currentText: string; rate: VoiceRate; locale: VoiceLocale }) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit(speaking: boolean, currentText: string) {
    this.listeners.forEach((fn) => fn({ speaking, currentText, rate: this.rate, locale: this.locale }));
  }

  public isSpeaking(): boolean {
    return this.active;
  }

  public stop(): void {
    this.active = false;
    this.queue = [];
    this.currentUtterance = null;
    this.onCompleteCb = null;
    if (this.startTimer !== null) {
      window.clearTimeout(this.startTimer);
      this.startTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.emit(false, '');
  }

  public speakText(text: string, lang: 'zh' | 'en' = 'zh', onComplete?: () => void): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    this.stop();
    const chunks = splitIntoSpeechChunks(text, 220);
    if (chunks.length === 0) return false;
    this.queue = chunks;
    this.active = true;
    this.onCompleteCb = onComplete || null;
    // Detect language ONCE for the entire message so mixed words (e.g. "Google Map", "Sunway") never switch voice tone mid-sentence
    this.activeMessageLocale = detectSpeechLocale(text, this.locale, lang);
    this.emit(true, chunks[0]);
    this.startTimer = window.setTimeout(() => {
      this.startTimer = null;
      this.speakNext(lang);
    }, 60);
    return true;
  }

  public speakElement(target: Element, lang: 'zh' | 'en' = 'zh', onComplete?: () => void): boolean {
    const explanation = buildElementExplanation(target, lang);
    if (!explanation) return false;
    const block =
      target.closest('[data-block-purpose], [data-tour], section, article, .tc-card, li') ||
      target.closest('button, a, h1, h2, h3, p, div') ||
      target;

    document.querySelectorAll('.tc-spoken-active').forEach((el) => el.classList.remove('tc-spoken-active'));
    block.classList.add('tc-spoken-active');
    window.setTimeout(() => block.classList.remove('tc-spoken-active'), 5000);

    return this.speakText(explanation, lang, onComplete);
  }

  public readPage(routePath: string, lang: 'zh' | 'en'): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    this.stop();

    const manifest = buildAgentPageManifest(routePath);
    const segments: string[] = [];
    segments.push(`当前页面：${manifest.pagePurpose}`);

    if (manifest.blocks.length > 0) {
      manifest.blocks.slice(0, 12).forEach((b) => {
        const headingPart = b.heading && b.heading !== b.purpose ? `，标题：${b.heading}` : '';
        segments.push(`第${b.index}个区块，${b.purpose}${headingPart}。${b.text}`);
      });
    } else {
      const root = document.getElementById('main-content') || document.querySelector('main') || document.body;
      const fallbackText = root ? getCleanVisibleText(root).slice(0, 1200) : document.title;
      if (fallbackText) segments.push(fallbackText);
    }

    const chunks: string[] = [];
    segments.forEach((seg) => {
      chunks.push(...splitIntoSpeechChunks(seg, 135));
    });

    if (chunks.length === 0) {
      chunks.push(document.title || '2027 马潮联全国代表大会');
    }

    this.queue = chunks;
    this.active = true;
    this.emit(true, chunks[0]);

    // Defer 60ms after cancel() to prevent Chromium silently dropping the first utterance
    this.startTimer = window.setTimeout(() => {
      this.startTimer = null;
      this.speakNext(lang);
    }, 60);

    return true;
  }

  private pickVoiceForLocale(bcp47: string): SpeechSynthesisVoice | null {
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;
    const lower = bcp47.toLowerCase();
    const cachedName = this.preferredVoiceCache.get(lower);
    if (cachedName) {
      const locked = voices.find((v) => v.name === cachedName);
      if (locked) return locked;
    }
    const prefix = lower.split('-')[0];
    const matching = voices.filter((v) => v.lang.toLowerCase() === lower || v.lang.toLowerCase().startsWith(prefix));
    // Strictly prefer natural neural / online voices over robotic local Desktop voices
    const rankVoice = (v: SpeechSynthesisVoice): number => {
      const n = v.name.toLowerCase();
      const l = v.lang.toLowerCase();
      let score = 0;
      if (l === lower) score += 40;
      if (/online\s*\(natural\)|natural/.test(n)) score += 60;
      else if (/google/.test(n)) score += 50;
      else if (/xiaoxiao|xiaoyi|yunxi|yunjian|aria|jenny|yasmin|osman|hiugaai|wanlung/.test(n)) score += 45;
      if (/desktop|huihui|kangkang|yaoyao|david|zira/.test(n)) score -= 35;
      return score;
    };
    const sorted = [...matching].sort((a, b) => rankVoice(b) - rankVoice(a));
    const preferred = sorted[0] || voices[0] || null;
    if (preferred) {
      this.preferredVoiceCache.set(lower, preferred.name);
    }
    return preferred;
  }

  private speakNext(lang: 'zh' | 'en') {
    if (!this.active || this.queue.length === 0) {
      const doneCb = this.onCompleteCb;
      this.active = false;
      this.currentUtterance = null;
      this.onCompleteCb = null;
      this.emit(false, '');
      if (doneCb) {
        window.setTimeout(doneCb, 320);
      }
      return;
    }
    const text = this.queue.shift()!;
    this.emit(true, text);

    const resolvedLocale = this.activeMessageLocale || detectSpeechLocale(text, this.locale, lang);
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = resolvedLocale;
    utter.rate = this.rate;
    utter.pitch = 1.0;
    utter.volume = 1;
    const voice = this.pickVoiceForLocale(resolvedLocale);
    if (voice) utter.voice = voice;

    utter.onend = () => {
      if (this.active) {
        this.speakNext(lang);
      }
    };
    utter.onerror = (ev) => {
      // Skip cancelled/interrupted errors cleanly; continue next chunk if transient
      if (!this.active || ev.error === 'canceled' || ev.error === 'interrupted') {
        this.active = false;
        this.emit(false, '');
        return;
      }
      this.speakNext(lang);
    };

    // Keep strong reference so Chromium GC does not drop onend
    this.currentUtterance = utter;
    try {
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utter);
    } catch {
      this.active = false;
      this.emit(false, '');
    }
  }
}

export const screenReader = new ScreenReaderController();

interface BrowserSpeechRecognitionResultItem {
  isFinal?: boolean;
  length: number;
  [index: number]: { transcript: string };
}

interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<BrowserSpeechRecognitionResultItem> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

function isNativeSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

function isMediaRecorderSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return Boolean(
    navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      typeof MediaRecorder !== 'undefined'
  );
}

export function isVoiceRecognitionSupported(): boolean {
  return isNativeSpeechRecognitionSupported() || isMediaRecorderSupported();
}

function mapAsrLocale(preferredLocale: VoiceLocale, lang: 'zh' | 'en'): string {
  if (preferredLocale === 'zh-HK') return 'yue-Hant-HK';
  if (preferredLocale !== 'auto') return preferredLocale;
  return lang === 'en' ? 'en-US' : 'zh-CN';
}

function createNativeSpeechRecognizer(
  lang: 'zh' | 'en',
  onTranscript: (text: string) => void,
  onStateChange: (listening: boolean, error?: string) => void,
  onInterim?: (text: string) => void,
  preferredLocale: VoiceLocale = 'auto'
): { start: () => void; stop: () => void } | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const Ctor = (w.SpeechRecognition || w.webkitSpeechRecognition) as (new () => BrowserSpeechRecognition) | undefined;
  if (!Ctor) return null;

  const rec = new Ctor();
  rec.lang = mapAsrLocale(preferredLocale, lang);
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  let dispatchedFinal = false;

  rec.onresult = (ev) => {
    let interimText = '';
    let finalText = '';
    for (let i = 0; i < ev.results.length; i += 1) {
      const res = ev.results[i];
      const text = res?.[0]?.transcript?.trim() || '';
      if (!text) continue;
      if (res.isFinal) {
        finalText += (finalText ? ' ' : '') + text;
      } else {
        interimText += (interimText ? ' ' : '') + text;
      }
    }
    const liveText = (finalText || interimText).trim();
    if (liveText) {
      onInterim?.(liveText);
      window.dispatchEvent(
        new CustomEvent('teochew:voice-interim', {
          detail: { transcript: liveText, isFinal: Boolean(finalText) },
        })
      );
    }
    if (finalText && !dispatchedFinal) {
      dispatchedFinal = true;
      onTranscript(finalText);
    }
  };
  rec.onerror = (ev) => {
    window.dispatchEvent(new CustomEvent('teochew:voice-interim', { detail: { transcript: '', isFinal: true } }));
    const msg =
      ev.error === 'not-allowed'
        ? '请允许浏览器麦克风权限后重试'
        : ev.error === 'no-speech'
          ? '未检测到语音，请再说一次'
          : `语音识别失败 (${ev.error})`;
    onStateChange(false, msg);
  };
  rec.onend = () => {
    window.dispatchEvent(new CustomEvent('teochew:voice-interim', { detail: { transcript: '', isFinal: true } }));
    onStateChange(false);
  };

  return {
    start: () => {
      try {
        onStateChange(true);
        rec.start();
      } catch {
        onStateChange(false, '语音识别启动失败');
      }
    },
    stop: () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
      onStateChange(false);
    },
  };
}

/**
 * Multilingual audio recognizer backed by MediaRecorder + RMS silence detection + /api/voice/transcribe.
 * Supports Mandarin, Cantonese (廣東話), English, Malay, and code-switching in a single auto-detect session
 * across both desktop and mobile browsers (including iOS Safari & Android Chrome).
 */
function createCloudAudioRecognizer(
  lang: 'zh' | 'en',
  onTranscript: (text: string) => void,
  onStateChange: (listening: boolean, error?: string) => void,
  onInterim?: (text: string) => void,
  preferredLocale: VoiceLocale = 'auto'
): { start: () => void; stop: () => void } {
  let mediaRecorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let vadTimer: number | null = null;
  let maxTimer: number | null = null;
  let stopped = false;
  let chunks: Blob[] = [];

  const cleanupMedia = () => {
    if (vadTimer !== null) {
      window.clearInterval(vadTimer);
      vadTimer = null;
    }
    if (maxTimer !== null) {
      window.clearTimeout(maxTimer);
      maxTimer = null;
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => undefined);
      audioCtx = null;
    }
    if (stream) {
      stream.getTracks().forEach((tr) => tr.stop());
      stream = null;
    }
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const comma = res.indexOf(',');
        resolve(comma >= 0 ? res.slice(comma + 1) : res);
      };
      reader.onerror = () => reject(new Error('Audio read failed'));
      reader.readAsDataURL(blob);
    });

  const finishRecording = () => {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      try {
        mediaRecorder.stop();
      } catch {
        cleanupMedia();
        onStateChange(false);
      }
    }
  };

  return {
    start: () => {
      stopped = false;
      chunks = [];
      onStateChange(true);
      onInterim?.(
        lang === 'en'
          ? 'Listening (Mandarin / Cantonese / English)...'
          : '聆听中（自动支持普通话 / 粤语 / English）…'
      );

      void navigator.mediaDevices
        .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
        .then((micStream) => {
          if (stopped) {
            micStream.getTracks().forEach((tr) => tr.stop());
            return;
          }
          stream = micStream;
          const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
          const chosenMime = mimeCandidates.find((m) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)) || '';
          mediaRecorder = chosenMime ? new MediaRecorder(micStream, { mimeType: chosenMime }) : new MediaRecorder(micStream);

          mediaRecorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              chunks.push(ev.data);
            }
          };

          mediaRecorder.onstop = () => {
            const mime = mediaRecorder?.mimeType || chosenMime || 'audio/webm';
            cleanupMedia();
            if (chunks.length === 0) {
              onStateChange(false, lang === 'en' ? 'No speech detected. Try again.' : '未检测到语音，请再说一次');
              return;
            }
            const blob = new Blob(chunks, { type: mime });
            if (blob.size < 800) {
              onStateChange(false, lang === 'en' ? 'No speech detected. Try again.' : '未检测到语音，请再说一次');
              return;
            }

            onInterim?.(lang === 'en' ? 'Recognizing speech...' : '正在识别中/粤/英语音…');
            void blobToBase64(blob)
              .then((audio_base64) =>
                apiPostJson<{ ok: boolean; transcript: string; locale?: string }>('/api/voice/transcribe', {
                  audio_base64,
                  mime_type: mime,
                  locale: preferredLocale,
                })
              )
              .then((res) => {
                window.dispatchEvent(new CustomEvent('teochew:voice-interim', { detail: { transcript: '', isFinal: true } }));
                onStateChange(false);
                const text = (res.transcript || '').trim();
                if (!text) {
                  onStateChange(false, lang === 'en' ? 'No speech detected. Try again.' : '未检测到清晰语音，请再说一次');
                  return;
                }
                onTranscript(text);
              })
              .catch(() => {
                // Seamless fallback to native Web Speech API if backend transcription unavailable
                if (!stopped && isNativeSpeechRecognitionSupported()) {
                  const fallback = createNativeSpeechRecognizer(lang, onTranscript, onStateChange, onInterim, preferredLocale);
                  fallback?.start();
                } else {
                  onStateChange(false, lang === 'en' ? 'Voice recognition unavailable' : '语音识别服务暂不可用');
                }
              });
          };

          mediaRecorder.start(250);

          // RMS silence / Voice Activity Detection (auto-stops 1.3s after user finishes speaking)
          try {
            const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (AudioCtx) {
              audioCtx = new AudioCtx();
              const src = audioCtx.createMediaStreamSource(micStream);
              const analyser = audioCtx.createAnalyser();
              analyser.fftSize = 512;
              src.connect(analyser);
              const buf = new Uint8Array(analyser.fftSize);
              let heardSpeech = false;
              let silentMs = 0;
              const startedAt = Date.now();
              vadTimer = window.setInterval(() => {
                analyser.getByteTimeDomainData(buf);
                let sumSq = 0;
                for (let i = 0; i < buf.length; i += 1) {
                  const v = (buf[i] - 128) / 128;
                  sumSq += v * v;
                }
                const rms = Math.sqrt(sumSq / buf.length);
                if (rms > 0.022) {
                  heardSpeech = true;
                  silentMs = 0;
                } else if (heardSpeech) {
                  silentMs += 120;
                  if (silentMs >= 1300) {
                    finishRecording();
                  }
                } else if (Date.now() - startedAt > 5500) {
                  finishRecording();
                }
              }, 120);
            }
          } catch {
            // fallback to max timer
          }

          maxTimer = window.setTimeout(() => {
            finishRecording();
          }, 9000);
        })
        .catch(() => {
          cleanupMedia();
          onStateChange(false, lang === 'en' ? 'Please allow microphone access' : '请允许浏览器麦克风权限后重试');
        });
    },
    stop: () => {
      stopped = true;
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        finishRecording();
      } else {
        cleanupMedia();
        onStateChange(false);
      }
    },
  };
}

export function createVoiceRecognizer(
  lang: 'zh' | 'en',
  onTranscript: (text: string) => void,
  onStateChange: (listening: boolean, error?: string) => void,
  onInterim?: (text: string) => void,
  preferredLocale: VoiceLocale = 'auto'
): { start: () => void; stop: () => void } | null {
  // In 'auto' mode (or when browser lacks native SpeechRecognition), use multilingual Gemini audio transcription
  // so Mandarin, Cantonese, English, and Malay are all picked up automatically.
  if ((preferredLocale === 'auto' || !isNativeSpeechRecognitionSupported()) && isMediaRecorderSupported()) {
    return createCloudAudioRecognizer(lang, onTranscript, onStateChange, onInterim, preferredLocale);
  }
  return createNativeSpeechRecognizer(lang, onTranscript, onStateChange, onInterim, preferredLocale);
}

/**
 * Builds a concise, human-friendly functional explanation of what a tapped section/tab/control does,
 * instead of dumping raw unformatted page text.
 */
export function buildElementExplanation(target: Element, lang: 'zh' | 'en' = 'zh'): string {
  const block =
    target.closest('[data-block-purpose], [data-tour], section, article, .tc-card, li') ||
    target.closest('button, a, h1, h2, h3, p, div') ||
    target;

  const tourId = block.getAttribute('data-tour') || '';
  const explicitPurpose =
    block.getAttribute('data-block-purpose') ||
    (tourId ? TOUR_BLOCK_PURPOSES[tourId] : '') ||
    block.getAttribute('aria-label') ||
    '';

  const headingEl = block.querySelector('h1, h2, h3');
  const heading = headingEl ? getCleanVisibleText(headingEl).slice(0, 60) : '';

  // Summarize key interactive buttons/tabs inside this block so the user knows what actions they can command
  const actionLabels = Array.from(block.querySelectorAll('button, a[href]'))
    .map((el) => getCleanVisibleText(el).slice(0, 24))
    .filter((t) => t.length >= 2)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .slice(0, 4);

  const snippet = getCleanVisibleText(block).slice(0, 220);

  if (lang === 'en') {
    const parts: string[] = [];
    if (explicitPurpose) parts.push(`This section is ${explicitPurpose}.`);
    else if (heading) parts.push(`This section is about ${heading}.`);
    if (snippet && !snippet.startsWith(explicitPurpose)) {
      parts.push(`Summary: ${snippet.slice(0, 160)}.`);
    }
    if (actionLabels.length > 0) {
      parts.push(`Available actions: ${actionLabels.join(', ')}.`);
    }
    parts.push('What would you like to do next?');
    return parts.join(' ');
  }

  const parts: string[] = [];
  if (explicitPurpose) {
    parts.push(`这个区块的功能是：${explicitPurpose}。`);
  } else if (heading) {
    parts.push(`这里是「${heading}」区域。`);
  }
  if (snippet && snippet !== explicitPurpose) {
    parts.push(`主要内容：${snippet.slice(0, 150)}。`);
  }
  if (actionLabels.length > 0) {
    parts.push(`可操作按钮包括：${actionLabels.join('、')}。`);
  }
  parts.push('请告诉我您下一步想打开哪里，或直接向我提问。');
  return parts.join('');
}

/**
 * Hands-Free Voice Control Numbered Overlay Manager (Apple Voice Control style).
 * Tags visible interactive controls in the viewport with numbered badges (1..N)
 * so users can say "点 5" / "tap 5" or dictate directly into inputs hands-free.
 */
class VoiceOverlayManager {
  private enabled = false;
  private items: Array<{ num: number; el: HTMLElement; label: string }> = [];
  private container: HTMLDivElement | null = null;
  private rafId: number | null = null;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public enable(): void {
    if (this.enabled) {
      this.refresh();
      return;
    }
    this.enabled = true;
    this.attachListeners();
    this.refresh();
  }

  public disable(): void {
    this.enabled = false;
    this.items = [];
    this.detachListeners();
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }

  public getItem(num: number): { el: HTMLElement; label: string } | null {
    const found = this.items.find((i) => i.num === num);
    return found ? { el: found.el, label: found.label } : null;
  }

  public scheduleRefresh = (): void => {
    if (!this.enabled) return;
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      this.refresh();
    });
  };

  private attachListeners(): void {
    window.addEventListener('scroll', this.scheduleRefresh, true);
    window.addEventListener('resize', this.scheduleRefresh);
  }

  private detachListeners(): void {
    window.removeEventListener('scroll', this.scheduleRefresh, true);
    window.removeEventListener('resize', this.scheduleRefresh);
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public refresh(): void {
    if (!this.enabled || typeof document === 'undefined') return;
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'tc-vc-overlay-root';
      this.container.setAttribute('aria-hidden', 'true');
      this.container.className = 'no-print';
      document.body.appendChild(this.container);
    }

    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const rawEls = Array.from(
      document.querySelectorAll<HTMLElement>(
        'button, a[href], input:not([type="hidden"]), textarea, select, [role="button"], [role="tab"], summary'
      )
    );

    const visible: Array<{ num: number; el: HTMLElement; label: string; rect: DOMRect }> = [];
    for (const el of rawEls) {
      if (el.closest('#tc-vc-overlay-root') || el.closest('.tc-spoken-bar')) continue;
      if (el.getAttribute('aria-hidden') === 'true') continue;
      if ((el as HTMLButtonElement).disabled) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12) continue;
      if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;
      const label = (
        getCleanVisibleText(el) ||
        el.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        (el as HTMLInputElement).placeholder ||
        el.tagName.toLowerCase()
      ).slice(0, 40);
      visible.push({ num: visible.length + 1, el, label, rect });
      if (visible.length >= 45) break;
    }

    this.items = visible.map(({ num, el, label }) => ({ num, el, label }));
    this.container.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const item of visible) {
      const badge = document.createElement('span');
      badge.className = 'tc-vc-badge';
      badge.textContent = String(item.num);
      const top = Math.max(2, Math.min(vh - 22, item.rect.top - 6));
      const left = Math.max(2, Math.min(vw - 26, item.rect.left - 4));
      badge.style.top = `${top}px`;
      badge.style.left = `${left}px`;
      frag.appendChild(badge);
    }
    this.container.appendChild(frag);
  }
}

export const voiceOverlay = new VoiceOverlayManager();

/**
 * Sets value on React-controlled <input> / <textarea> cleanly and dispatches native input/change events.
 */
function setReactInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function getFocusedOrNearestInput(): HTMLInputElement | HTMLTextAreaElement | null {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    if (!active.closest('.tc-spoken-bar') && active.type !== 'hidden' && active.type !== 'checkbox' && active.type !== 'radio') {
      return active;
    }
  }
  const candidates = Array.from(
    document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea'
    )
  ).filter((el) => {
    if (el.closest('.tc-spoken-bar') || el.disabled || el.readOnly) return false;
    const r = el.getBoundingClientRect();
    return r.width > 20 && r.height > 16 && r.top >= 0 && r.bottom <= window.innerHeight;
  });
  return candidates[0] || null;
}

function activateElement(el: HTMLElement): void {
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  document.querySelectorAll('.tc-spoken-active').forEach((n) => n.classList.remove('tc-spoken-active'));
  el.classList.add('tc-spoken-active');
  window.setTimeout(() => el.classList.remove('tc-spoken-active'), 2500);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    el.focus();
    el.click();
  } else {
    el.click();
  }
  window.setTimeout(() => voiceOverlay.scheduleRefresh(), 260);
}

function parseSpokenNumber(raw: string): number | null {
  const digits = raw.match(/\d+/);
  if (digits) return parseInt(digits[0], 10);
  const zhMap: Record<string, number> = {
    零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
  };
  const clean = raw.replace(/[^零一二两三四五六七八九十]/g, '');
  if (!clean) return null;
  if (clean.length === 1 && zhMap[clean] !== undefined) return zhMap[clean];
  if (clean.startsWith('十') && clean.length === 2 && zhMap[clean[1]] !== undefined) return 10 + zhMap[clean[1]];
  if (clean.endsWith('十') && clean.length === 2 && zhMap[clean[0]] !== undefined) return zhMap[clean[0]] * 10;
  if (clean.length === 3 && clean[1] === '十' && zhMap[clean[0]] !== undefined && zhMap[clean[2]] !== undefined) {
    return zhMap[clean[0]] * 10 + zhMap[clean[2]];
  }
  return null;
}

/**
 * Computer-Use DOM helper: finds and clicks a visible button, link, or tab matching the spoken label.
 */
export function clickVisibleElementByLabel(spokenLabel: string): { clicked: boolean; label: string } {
  const needle = spokenLabel
    .replace(/^(请|帮我|麻烦)?(点击|点一下|打开|进入|选择|查看|切换到|按|click|open|select|press|tap)\s*/i, '')
    .replace(/[。！？?!\s]+$/g, '')
    .trim()
    .toLowerCase();
  if (!needle || needle.length < 1) {
    return { clicked: false, label: '' };
  }

  const candidates = Array.from(
    document.querySelectorAll('button, a[href], [role="tab"], [role="button"], summary')
  ).filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    if ((el as HTMLButtonElement).disabled) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });

  let bestEl: Element | null = null;
  let bestScore = 0;
  let bestLabel = '';

  for (const el of candidates) {
    const label = (
      getCleanVisibleText(el) ||
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      ''
    ).trim();
    if (!label) continue;
    const lower = label.toLowerCase();
    let score = 0;
    if (lower === needle) score = 100;
    else if (lower.includes(needle)) score = 75 + Math.min(20, needle.length * 3);
    else if (needle.includes(lower) && lower.length >= 2) score = 60 + Math.min(15, lower.length * 3);
    if (score > bestScore) {
      bestScore = score;
      bestEl = el;
      bestLabel = label;
    }
  }

  if (bestEl && bestScore >= 60) {
    bestEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    document.querySelectorAll('.tc-spoken-active').forEach((el) => el.classList.remove('tc-spoken-active'));
    bestEl.classList.add('tc-spoken-active');
    window.setTimeout(() => bestEl?.classList.remove('tc-spoken-active'), 3500);
    (bestEl as HTMLElement).click();
    return { clicked: true, label: bestLabel };
  }
  return { clicked: false, label: '' };
}

export interface VoiceCommandOptions {
  speakFeedback?: boolean;
  onAfterSpeak?: () => void;
  onStopAgent?: () => void;
  onOpenGuide?: () => void;
  onCycleTextScale?: () => void;
}

export function executeVoiceCommand(
  rawTranscript: string,
  navigate: (path: string) => void,
  lang: 'zh' | 'en' = 'zh',
  optionsOrSpeak: boolean | VoiceCommandOptions = true
): { handledAs: 'navigation' | 'action' | 'query' | 'stop'; message: string } {
  const opts: VoiceCommandOptions =
    typeof optionsOrSpeak === 'boolean' ? { speakFeedback: optionsOrSpeak } : optionsOrSpeak;
  const speakFeedback = opts.speakFeedback !== false;
  const q = rawTranscript.trim();
  const lower = q.toLowerCase();

  // 0. Block offensive / profane input immediately
  if (containsOffensiveText(q)) {
    const message =
      lang === 'en'
        ? 'Please keep the conversation respectful. Offensive language is blocked.'
        : '请文明用语。系统已拦截不当或冒犯性词汇。';
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }

  // 1. Stop / exit voice agent loop
  if (/^(停止|停止朗读|关闭朗读|关闭语音|退出语音|退出|不用了|安静|再见|stop\s*listening|stop|cancel|exit|quiet|bye)/i.test(lower)) {
    screenReader.stop();
    voiceOverlay.disable();
    opts.onStopAgent?.();
    return { handledAs: 'stop', message: lang === 'en' ? 'Voice control stopped.' : '已关闭语音操控。' };
  }

  // 1b. Show / Hide numbered badges (Apple Voice Control style)
  if (/显示编号|开启编号|show\s*numbers/i.test(lower)) {
    voiceOverlay.enable();
    const message = lang === 'en' ? 'Showing item numbers.' : '已显示编号，直接说数字即可点击。';
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }
  if (/隐藏编号|关闭编号|hide\s*numbers/i.test(lower)) {
    voiceOverlay.disable();
    const message = lang === 'en' ? 'Numbers hidden.' : '已隐藏编号。';
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }

  // 1c. Close active modal/popup
  if (/关闭弹窗|关掉弹窗|关闭窗口|close\s*(modal|popup|dialog)/i.test(lower)) {
    window.dispatchEvent(new CustomEvent('teochew:route-change', { detail: { path: window.location.pathname } }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    window.setTimeout(() => voiceOverlay.scheduleRefresh(), 220);
    const message = lang === 'en' ? 'Closed popup.' : '已关闭弹窗。';
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }

  // 1d. Tap by Number ("点 5", "点击 12", "tap 3", "click 7", or bare number "5" when overlay is active)
  const tapNumMatch = q.match(/^(?:请|帮我)?(?:点击|点一下|点|按|选择|打开|选|tap|click|press|select|number)?\s*(?:第)?([0-9一二两三四五六七八九十]{1,3})(?:号|个)?$/i);
  if (tapNumMatch && voiceOverlay.isEnabled()) {
    const num = parseSpokenNumber(tapNumMatch[1]);
    if (num !== null && num > 0) {
      const target = voiceOverlay.getItem(num);
      if (target) {
        activateElement(target.el);
        const isInput = target.el instanceof HTMLInputElement || target.el instanceof HTMLTextAreaElement;
        const message = isInput
          ? lang === 'en'
            ? `Focused field ${num}. Speak to dictate text.`
            : `已选中第${num}项输入框，请直接说出要输入的文字。`
          : lang === 'en'
            ? `Tapped ${num}: ${target.label}.`
            : `已点击第${num}项：${target.label}。`;
        if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
        return { handledAs: 'action', message };
      }
    }
  }

  // 1e. Hands-free Text Dictation ("输入 ...", "写 ...", "type ...", "dictate ...", "清空输入", "提交/发送")
  if (/^(清空输入|清除输入|删除文字|清空|clear\s*(text|input|field))$/i.test(lower)) {
    const field = getFocusedOrNearestInput();
    if (field) {
      setReactInputValue(field, '');
      const message = lang === 'en' ? 'Cleared text.' : '已清空输入框。';
      if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
      return { handledAs: 'action', message };
    }
  }
  if (/^(提交|发送|确认提交|回车|submit|send|press\s*enter)$/i.test(lower)) {
    const field = getFocusedOrNearestInput();
    const form = field?.closest('form');
    if (form) {
      const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type="button"])');
      if (submitBtn && !submitBtn.disabled) submitBtn.click();
      else form.requestSubmit?.();
      const message = lang === 'en' ? 'Submitted.' : '已提交。';
      if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
      return { handledAs: 'action', message };
    }
  }
  const dictateMatch = q.match(/^(?:请|帮我)?(?:输入|写上|写|填写|打字|听写|type|dictate|write|enter)\s+(.+)$/i);
  if (dictateMatch) {
    const textToType = dictateMatch[1].trim();
    const field = getFocusedOrNearestInput();
    if (field && textToType) {
      field.focus();
      const nextVal = field.value ? `${field.value} ${textToType}` : textToType;
      setReactInputValue(field, nextVal);
      const message = lang === 'en' ? `Typed: ${textToType}` : `已输入：${textToType}`;
      if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
      return { handledAs: 'action', message };
    }
  }

  // 2. Explain current page purpose & sections
  if (/这页是什么|介绍(一下)?当前|讲解(当前|这个)?页面|有什么功能|what is this page|explain this page/i.test(lower)) {
    const explanation = getRouteExplanation(window.location.pathname, lang);
    if (speakFeedback) screenReader.speakText(explanation, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message: explanation };
  }

  // 3. Scroll & History controls
  if (/返回|返去|上一页|go\s*back|back/i.test(lower) && q.length <= 12) {
    const message = lang === 'en' ? 'Going back.' : '返回上一页。';
    window.history.back();
    window.setTimeout(() => voiceOverlay.scheduleRefresh(), 300);
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }
  if (/前进|下一页|go\s*forward|forward/i.test(lower) && q.length <= 12) {
    const message = lang === 'en' ? 'Going forward.' : '前进到下一页。';
    window.history.forward();
    window.setTimeout(() => voiceOverlay.scheduleRefresh(), 300);
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }
  if (/回到顶部|顶部|最上面|scroll\s*top|top/i.test(lower) && q.length <= 12) {
    const message = lang === 'en' ? 'Scrolled to top.' : '回到顶部。';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => voiceOverlay.scheduleRefresh(), 420);
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }
  if (/到底部|最下面|scroll\s*bottom|bottom/i.test(lower) && q.length <= 12) {
    const message = lang === 'en' ? 'Scrolled to bottom.' : '滚动到底部。';
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    window.setTimeout(() => voiceOverlay.scheduleRefresh(), 420);
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }
  if (/向下滚|往下|下翻|向下碌|碌落去|scroll\s*down/i.test(lower)) {
    const message = lang === 'en' ? 'Scrolling down.' : '向下滚动。';
    window.scrollBy({ top: Math.round(window.innerHeight * 0.72), behavior: 'smooth' });
    window.setTimeout(() => voiceOverlay.scheduleRefresh(), 420);
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }
  if (/向上滚|往上|上翻|向上碌|碌上去|scroll\s*up/i.test(lower)) {
    const message = lang === 'en' ? 'Scrolling up.' : '向上滚动。';
    window.scrollBy({ top: -Math.round(window.innerHeight * 0.72), behavior: 'smooth' });
    window.setTimeout(() => voiceOverlay.scheduleRefresh(), 420);
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }
  if (/打开导览|使用指南|新手引导|open\s*guide/i.test(lower)) {
    const message = lang === 'en' ? 'Opening the interactive page guide.' : '已为您打开页面使用导览。';
    opts.onOpenGuide?.();
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }
  if (/放大字|大字|切换字号|bigger\s*text|text\s*size/i.test(lower)) {
    const message = lang === 'en' ? 'Switched text size.' : '已为您切换页面字体大小。';
    opts.onCycleTextScale?.();
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }

  const navRoutes: Array<{ patterns: RegExp[]; path: string; label: string }> = [
    { patterns: [/日程|活动|时间表|议程|schedule|events?/i], path: '/events', label: '活动日程' },
    { patterns: [/展位|摊位|展会|booth|exhibition/i], path: '/booths', label: '虚拟展位' },
    { patterns: [/图库|照片|合照|相册|自拍|gallery|photos?/i], path: '/gallery', label: '精彩图库' },
    { patterns: [/后台|管理|控制台|admin|dashboard/i], path: '/admin', label: '管理后台' },
    { patterns: [/签到|刷脸|kiosk|attendance/i], path: '/attendance', label: '人脸签到站' },
    { patterns: [/个人中心|我的资料|二维码|portal|profile/i], path: '/portal', label: '代表个人中心' },
    { patterns: [/登录|注册|login|sign\s*in/i], path: '/login', label: '登录与注册' },
    { patterns: [/^(打开|去|前往|回到|带我去)?(首页|主页|报名页|home|register)/i], path: '/', label: '大会首页' },
  ];

  // 4. Explicit Computer-Use DOM click ("点击...", "帮我点...", "选择...", Cantonese "㩒/撳...")
  const explicitClickIntent = /^(请|帮我|麻煩|麻烦|我想|我要|可以|唔該)?(点击|点一下|按一下|按|选择|进入|㩒|撳|click|tap|press|select)\s*/i.test(q);
  // Natural language navigation verbs ("我想看...", "带我去...", "帮我打开...", Cantonese "睇下...", "show me...", "take me to...")
  const naturalNavIntent = /(我想|我要|带我|帮我|给我|请|打开|前往|去|切换|看看|睇下|睇|浏览|找我的|go to|take me|show me|open|view|navigate)/i.test(q);
  // Informational question markers (Mandarin + Cantonese + English)
  const looksLikeQuestion = /[？?]|几点|幾點|什么时候|幾時|几号|幾號|哪里|在哪|邊度|多少|幾多|多少钱|幾多錢|费用|价格|什么|咩|怎么|點樣|點去|點解|如何|为何|为什么|是否|係咪|能否|能不能|有哪|有冇|介绍下|告诉我|请问|唔該問|what|when|where|how|who|why|much|cost|fee|time/i.test(q);

  if (explicitClickIntent && !looksLikeQuestion) {
    const clickRes = clickVisibleElementByLabel(q);
    if (clickRes.clicked) {
      const message =
        lang === 'en'
          ? `Clicked "${clickRes.label}". What would you like to do next?`
          : `已为您点击「${clickRes.label}」。请问接下来需要什么操作？`;
      if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
      return { handledAs: 'action', message };
    }
  }

  // 5. Natural Language Route Navigation + Automatic Destination Explanation
  if (!looksLikeQuestion && (naturalNavIntent || q.length <= 28)) {
    for (const r of navRoutes) {
      if (r.patterns.some((re) => re.test(q))) {
        window.dispatchEvent(new CustomEvent('teochew:route-change', { detail: { path: r.path } }));
        navigate(r.path);
        const destExplanation = getRouteExplanation(r.path, lang);
        if (speakFeedback) {
          screenReader.speakText(destExplanation, lang, opts.onAfterSpeak);
        }
        return { handledAs: 'navigation', message: destExplanation };
      }
    }
    // Fallback: try clicking a visible button/tab on current page if user spoke its label
    const fallbackClick = clickVisibleElementByLabel(q);
    if (fallbackClick.clicked) {
      const message =
        lang === 'en'
          ? `Opened "${fallbackClick.label}". What next?`
          : `已为您操作「${fallbackClick.label}」。还需要其他帮助吗？`;
      if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
      return { handledAs: 'action', message };
    }
  }

  // 5b. If an input/textarea is actively focused and user spoke non-question text, dictate directly into it!
  const focusedEl = document.activeElement;
  if (
    !looksLikeQuestion &&
    (focusedEl instanceof HTMLInputElement || focusedEl instanceof HTMLTextAreaElement) &&
    !focusedEl.closest('.tc-spoken-bar') &&
    focusedEl.type !== 'checkbox' &&
    focusedEl.type !== 'radio'
  ) {
    const nextVal = focusedEl.value ? `${focusedEl.value} ${q}` : q;
    setReactInputValue(focusedEl, nextVal);
    const message = lang === 'en' ? `Dictated: ${q}` : `已听写输入：${q}`;
    if (speakFeedback) screenReader.speakText(message, lang, opts.onAfterSpeak);
    return { handledAs: 'action', message };
  }

  // 6. Forward natural questions to RAG AI Chat (uses DB semantic cache to save tokens!) & speak answer + await feedback
  const message = lang === 'en' ? `Checking AI assistant for: ${q}` : `正在为您查询：${q}`;
  window.dispatchEvent(
    new CustomEvent('teochew:voice-query', {
      detail: { question: q, speakAnswer: true, awaitFeedback: Boolean(opts.onAfterSpeak) },
    })
  );
  return { handledAs: 'query', message };
}

/**
 * Publishes the live semantic manifest into DOM JSON-LD + `window.__TEOCHEW_AGENT__`
 * so computer-use agents, browser automation, and assistive tools can read & operate any page cleanly.
 */
export function syncAgentAccessibilityManifest(
  routePath: string,
  navigateFn?: (path: string) => void
): AgentPageManifest {
  const manifest = buildAgentPageManifest(routePath);

  if (typeof document !== 'undefined') {
    let scriptEl = document.getElementById('teochew-agent-manifest') as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = 'teochew-agent-manifest';
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify(manifest);
  }

  if (typeof window !== 'undefined') {
    const nav = navigateFn || ((p: string) => window.location.assign(p));
    (window as unknown as Record<string, unknown>).__TEOCHEW_AGENT__ = {
      getPageSummary: () => buildAgentPageManifest(window.location.pathname),
      explainCurrentPage: (lang: 'zh' | 'en' = 'zh') => getRouteExplanation(window.location.pathname, lang),
      listBlocks: () => buildAgentPageManifest(window.location.pathname).blocks,
      listActions: () => buildAgentPageManifest(window.location.pathname).actions,
      clickAction: (label: string) => clickVisibleElementByLabel(label),
      runVoiceCommand: (text: string, lang: 'zh' | 'en' = 'zh') => executeVoiceCommand(text, nav, lang, true),
      readAloud: (lang: 'zh' | 'en' = 'zh') => screenReader.readPage(window.location.pathname, lang),
      stopReading: () => screenReader.stop(),
      navigate: nav,
    };
  }

  return manifest;
}
