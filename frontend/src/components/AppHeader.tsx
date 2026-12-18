import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  FileText,
  HelpCircle,
  Images,
  KeyRound,
  LogIn,
  LogOut,
  Menu,
  Mic,
  MicOff,
  ScanFace,
  ShieldCheck,
  Store,
  Type,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMember } from '../context/MemberContext';
import { useLang } from '../context/LanguageContext';
import { useAccessibility, type TextScale } from '../context/AccessibilityContext';
import { apiPostJson } from '../services/api';
import { LiquidTabs } from './LiquidTabs';
import { LiquidThemeSwitch } from './LiquidThemeSwitch';
import { AiApiKeyModal } from './AiApiKeyModal';
import {
  createVoiceRecognizer,
  executeVoiceCommand,
  getRouteExplanation,
  isVoiceRecognitionSupported,
  screenReader,
  voiceOverlay,
  type VoiceLocale,
  type VoiceRate,
} from '../utils/screenReaderAgent';

interface AppHeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  onOpenGuide: () => void;
}

export function AppHeader({ currentPath, onNavigate, onOpenGuide }: AppHeaderProps) {
  const { user: staff, logout: logoutStaff } = useAuth();
  const { member, matchedDelegations, logout: logoutMember } = useMember();
  const { lang, t } = useLang();
  const memberDisplayName =
    (matchedDelegations.length === 1
      ? matchedDelegations[0].name_zh || matchedDelegations[0].name_en
      : '') ||
    member?.display_name ||
    '';
  const { textScale, setTextScale, cycleTextScale } = useAccessibility();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [tapReadMode, setTapReadMode] = useState(false);
  const [showNumbers, setShowNumbers] = useState(true);
  const [autoListen, setAutoListen] = useState(true);
  const [voiceRate, setVoiceRate] = useState<VoiceRate>(() => screenReader.getRate());
  const [voiceLocale, setVoiceLocale] = useState<VoiceLocale>(() => screenReader.getLocale());
  const [readingScreen, setReadingScreen] = useState(false);
  const [spokenCaption, setSpokenCaption] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [typedCommand, setTypedCommand] = useState('');
  const voiceRecRef = useRef<{ start: () => void; stop: () => void } | null>(null);
  const autoListenRef = useRef(true);
  const tapReadModeRef = useRef(false);
  const voiceLocaleRef = useRef<VoiceLocale>(voiceLocale);

  useEffect(() => {
    autoListenRef.current = autoListen;
  }, [autoListen]);

  useEffect(() => {
    tapReadModeRef.current = tapReadMode;
  }, [tapReadMode]);

  useEffect(() => {
    voiceLocaleRef.current = voiceLocale;
  }, [voiceLocale]);

  // Manage Apple-Voice-Control-style numbered overlay badges when Voice Control is active
  useEffect(() => {
    if (tapReadMode && showNumbers) {
      voiceOverlay.enable();
      const t1 = window.setTimeout(() => voiceOverlay.refresh(), 250);
      return () => window.clearTimeout(t1);
    }
    voiceOverlay.disable();
  }, [tapReadMode, showNumbers, currentPath]);

  // Notify RagChatWidget whenever live Voice Assistant / Query mode is active so idle "Need help?" popup stays hidden
  useEffect(() => {
    const active = tapReadMode || voiceListening || readingScreen;
    document.documentElement.dataset.voiceActive = active ? '1' : '0';
    window.dispatchEvent(new CustomEvent('teochew:voice-mode-change', { detail: { active } }));
  }, [tapReadMode, voiceListening, readingScreen]);

  useEffect(() => {
    return screenReader.subscribe(({ speaking, currentText, rate, locale }) => {
      setReadingScreen(speaking);
      setSpokenCaption(currentText);
      setVoiceRate(rate);
      setVoiceLocale(locale);
    });
  }, []);

  const startVoiceListen = () => {
    if (!isVoiceRecognitionSupported()) return;
    if (voiceRecRef.current) {
      try {
        voiceRecRef.current.stop();
      } catch {
        // ignore
      }
      voiceRecRef.current = null;
    }
    screenReader.stop();
    setVoiceStatus(
      t(
        '正在等待您的语音反馈… 可说“打开日程”、“点击某按钮”或直接提问',
        'Listening for your feedback... say a tab, button, or question'
      )
    );
    const rec = createVoiceRecognizer(
      lang,
      (transcript) => {
        runAgentCommand(transcript);
      },
      (listening, errMsg) => {
        setVoiceListening(listening);
        if (errMsg) setVoiceStatus(errMsg);
      },
      (interimText) => {
        setVoiceStatus(`🎙️ 「${interimText}」`);
      },
      voiceLocaleRef.current
    );
    voiceRecRef.current = rec;
    rec?.start();
  };

  const maybeAwaitFeedback = () => {
    if (tapReadModeRef.current && autoListenRef.current && isVoiceRecognitionSupported()) {
      startVoiceListen();
    }
  };

  const runAgentCommand = (cmdText: string) => {
    const clean = cmdText.trim();
    if (!clean) return;
    const res = executeVoiceCommand(clean, onNavigate, lang, {
      speakFeedback: true,
      onAfterSpeak: maybeAwaitFeedback,
      onStopAgent: () => {
        setTapReadMode(false);
        setVoiceListening(false);
        voiceRecRef.current?.stop();
        voiceRecRef.current = null;
      },
      onOpenGuide,
      onCycleTextScale: cycleTextScale,
    });
    setVoiceStatus(`「${clean}」→ ${res.message}`);
  };

  // Resume listening automatically after AI RAG assistant finishes speaking a voice-query answer
  useEffect(() => {
    const onAnswerDone = () => {
      maybeAwaitFeedback();
    };
    window.addEventListener('teochew:voice-answer-done', onAnswerDone);
    return () => window.removeEventListener('teochew:voice-answer-done', onAnswerDone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  // Tap-to-Read Mode: explain what the tapped section does, then await user voice feedback
  useEffect(() => {
    if (!tapReadMode) return;
    const onDocClick = (ev: MouseEvent) => {
      const target = ev.target as Element | null;
      if (!target) return;
      if (target.closest('header') || target.closest('.tc-spoken-bar')) return;
      const mainEl = document.getElementById('main-content');
      if (mainEl && !mainEl.contains(target)) return;
      screenReader.speakElement(target, lang, maybeAwaitFeedback);
    };
    document.addEventListener('click', onDocClick, true);
    return () => document.removeEventListener('click', onDocClick, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tapReadMode, lang]);

  const toggleReadScreen = () => {
    if (tapReadMode) {
      setTapReadMode(false);
      voiceOverlay.disable();
      voiceRecRef.current?.stop();
      voiceRecRef.current = null;
      setVoiceListening(false);
      screenReader.stop();
      return;
    }
    setTapReadMode(true);
    tapReadModeRef.current = true;
    if (showNumbers) voiceOverlay.enable();
    const intro = t(
      '语音操控已开启。说出编号即可点击，说“向下滚”、“去日程”或“输入文字”即可免手操作。',
      'Voice Control active. Say a number to tap, scroll, navigate tabs, or dictate text hands-free.'
    );
    setVoiceStatus(intro);
    screenReader.speakText(intro, lang, maybeAwaitFeedback);
  };

  const toggleVoiceCommand = () => {
    if (voiceListening && voiceRecRef.current) {
      voiceRecRef.current.stop();
      voiceRecRef.current = null;
      setVoiceListening(false);
      return;
    }
    if (!isVoiceRecognitionSupported()) {
      setVoiceStatus(t('当前浏览器不支持语音识别，请使用下方输入框或 Chrome / Edge', 'Voice recognition requires Chrome or Edge; you can type commands below'));
      return;
    }
    startVoiceListen();
  };

  const scaleItems: ReadonlyArray<{ id: TextScale; label: string }> = [
    { id: 'standard', label: t('标准', 'Std') },
    { id: 'large', label: t('大字', 'Large') },
    { id: 'xlarge', label: t('特大', 'XL') },
  ];
  const currentScaleLabel =
    scaleItems.find((o) => o.id === textScale)?.label || t('标准', 'Std');

  const isStaffAdmin = staff !== null && staff.role !== 'attendance_officer';
  const canTakeAttendance =
    staff !== null && ['superadmin', 'admin', 'attendance_officer'].includes(staff.role);

  const navClick = (path: string) => {
    setMobileMenuOpen(false);
    window.dispatchEvent(new CustomEvent('teochew:route-change', { detail: { path } }));
    onNavigate(path);
    if (tapReadModeRef.current) {
      const explanation = getRouteExplanation(path, lang);
      setVoiceStatus(explanation);
      screenReader.speakText(explanation, lang, maybeAwaitFeedback);
    }
  };

  const handleUnifiedLogout = async () => {
    setMobileMenuOpen(false);
    // Clear AI chat logs for the active user session before logging out
    try {
      await apiPostJson('/api/chat/clear', {});
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent('teochew:logout'));
    if (staff) await logoutStaff();
    if (member) await logoutMember();
    onNavigate('/');
  };

  const isActive = (prefix: string) =>
    prefix === '/'
      ? currentPath === '/' || currentPath === '/register.php'
      : currentPath.startsWith(prefix);

  return (
    <header
      className="no-print tc-glass-header sticky top-0 z-40"
      style={{ borderBottom: '2px solid rgba(197, 161, 90, 0.55)' }}
    >
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        {/* Left: Official 马潮联会 + 主办单位 雪隆潮州会馆 logos + Title */}
        <button
          type="button"
          onClick={() => navClick('/')}
          className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-[12px] text-left transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[var(--brand-primary)] sm:gap-2.5"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px' }}
        >
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <img
              src="/images/logos/ftam.png"
              alt="马潮联会"
              title="马潮联会"
              className="h-8 w-8 shrink-0 rounded-[10px] border bg-white object-contain p-1 shadow-sm sm:h-9 sm:w-9 2xl:h-10 2xl:w-10"
              style={{ borderColor: 'var(--accent-gold, #C5A15A)' }}
            />
            <img
              src="/images/logos/selkl.png"
              alt="主办单位：雪隆潮州会馆"
              title="主办单位：雪隆潮州会馆"
              className="h-8 w-8 shrink-0 rounded-[10px] border-[1.5px] bg-white object-contain p-1 shadow-sm sm:h-9 sm:w-9 2xl:h-10 2xl:w-10"
              style={{ borderColor: 'var(--brand-primary)' }}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="mono-display truncate text-sm font-extrabold sm:text-base" style={{ color: 'var(--text-primary)' }}>
              {t('2027 马潮联全国代表大会', '2027 Teochew National Convention')}
            </div>
            <div className="hidden truncate text-[11px] font-semibold tracking-[0.04em] sm:block" style={{ color: 'var(--text-muted)' }}>
              主办单位：雪隆潮州会馆 · 15–17 AUG 2027
            </div>
          </div>
        </button>

        {/* Desktop Nav & Utility Controls (unified 44px height, zero right-edge overflow) */}
        <div className="hidden min-w-0 shrink-0 items-center gap-1.5 xl:flex 2xl:gap-2">
          {/* Primary Route Pills (Homepage + 3 Showcase Modules) */}
          <nav className="flex items-center gap-1 2xl:gap-1.5" aria-label="Main navigation">
            <button
              type="button"
              onClick={() => navClick('/')}
              aria-current={isActive('/') ? 'page' : undefined}
              className={`tc-btn tc-btn-sm min-h-[44px] !px-2.5 2xl:!px-3.5 ${isActive('/') ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            >
              <FileText className="h-4 w-4 shrink-0" />
              <span className="leading-none 2xl:hidden">{t('首页', 'Home')}</span>
              <span className="hidden leading-none 2xl:inline">{t('大会首页', 'Home')}</span>
            </button>

            <button
              type="button"
              onClick={() => navClick('/events')}
              aria-current={isActive('/events') ? 'page' : undefined}
              className={`tc-btn tc-btn-sm min-h-[44px] !px-2.5 2xl:!px-3.5 ${isActive('/events') ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            >
              <Calendar className="h-4 w-4 shrink-0" />
              <span className="leading-none 2xl:hidden">{t('日程', 'Events')}</span>
              <span className="hidden leading-none 2xl:inline">{t('活动日程', 'Events')}</span>
            </button>

            <button
              type="button"
              onClick={() => navClick('/booths')}
              aria-current={isActive('/booths') ? 'page' : undefined}
              className={`tc-btn tc-btn-sm min-h-[44px] !px-2.5 2xl:!px-3.5 ${isActive('/booths') ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            >
              <Store className="h-4 w-4 shrink-0" />
              <span className="leading-none 2xl:hidden">{t('展位', 'Booths')}</span>
              <span className="hidden leading-none 2xl:inline">{t('虚拟展位', 'Booths')}</span>
            </button>

            <button
              type="button"
              onClick={() => navClick('/gallery')}
              aria-current={isActive('/gallery') ? 'page' : undefined}
              className={`tc-btn tc-btn-sm min-h-[44px] !px-2.5 2xl:!px-3.5 ${isActive('/gallery') ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            >
              <Images className="h-4 w-4 shrink-0" />
              <span className="leading-none 2xl:hidden">{t('图库', 'Gallery')}</span>
              <span className="hidden leading-none 2xl:inline">{t('精彩图库', 'Gallery')}</span>
            </button>
          </nav>

          {/* Compact Font Size Toggle at xl (1280-1535px), full Liquid Glass Slider at 2xl (1536px+) */}
          <button
            type="button"
            onClick={cycleTextScale}
            className="tc-btn tc-btn-secondary tc-btn-sm min-h-[44px] !px-2.5 2xl:hidden"
            aria-label={t(`调节字号，当前：${currentScaleLabel}`, `Cycle text size (${currentScaleLabel})`)}
            title={t('点击切换：标准 / 大字 / 特大', 'Tap to cycle text size')}
          >
            <Type className="h-4 w-4 shrink-0" />
            <span className="leading-none">{currentScaleLabel}</span>
          </button>
          <div className="hidden 2xl:block">
            <LiquidTabs
              items={scaleItems}
              value={textScale}
              onChange={setTextScale}
              ariaLabel={t('字体大小调节', 'Text size')}
              className="tc-glass-tabs-compact"
            />
          </div>

          {/* Unified Voice Assistant Button (Speak Screen Explanation + Natural Language Voice Query) */}
          {(typeof window !== 'undefined' && ('speechSynthesis' in window || isVoiceRecognitionSupported())) && (
            <button
              type="button"
              onClick={toggleReadScreen}
              aria-pressed={tapReadMode || voiceListening}
              className={`tc-btn tc-btn-sm min-h-[44px] !px-2.5 2xl:!px-3 ${tapReadMode || voiceListening ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
              title={
                tapReadMode
                  ? t('关闭智能语音导览与语音操控', 'Turn off Voice Guide & Assistant')
                  : t('开启智能语音导览（点击任意标签/区块听讲解，并用自然语言语音导航或提问）', 'Enable Voice Guide (tap sections for explanation & speak natural commands/questions)')
              }
              aria-label={tapReadMode ? t('关闭语音助手', 'Disable Voice Guide') : t('开启语音助手', 'Enable Voice Guide')}
            >
              {voiceListening ? (
                <Mic className="h-4 w-4 shrink-0 animate-pulse" />
              ) : tapReadMode ? (
                <VolumeX className="h-4 w-4 shrink-0" />
              ) : (
                <Volume2 className="h-4 w-4 shrink-0" />
              )}
              <span className="hidden leading-none 2xl:inline">
                {voiceListening ? t('聆听中', 'Listening') : tapReadMode ? t('语音开', 'Voice ON') : t('语音助手', 'Voice')}
              </span>
            </button>
          )}

          {/* Right Order: API Key -> Help/Guide -> Theme */}
          <button
            type="button"
            onClick={() => setApiKeyModalOpen(true)}
            className="tc-btn tc-btn-secondary tc-btn-sm min-h-[44px] !px-2.5 2xl:!px-3"
            title={t('配置 AI 助手 API Key', 'Configure AI API Key')}
            aria-label={t('API Key 设置', 'API Key Settings')}
          >
            <KeyRound className="h-4 w-4 shrink-0" />
            <span className="hidden leading-none 2xl:inline">API Key</span>
          </button>

          <button
            type="button"
            onClick={onOpenGuide}
            className="tc-btn tc-btn-secondary tc-btn-sm min-h-[44px] !px-2.5 2xl:!px-3"
            title={t('打开页面使用导览', 'Open page guide')}
            aria-label={t('页面导览', 'Page Guide')}
          >
            <HelpCircle className="h-4 w-4 shrink-0" />
            <span className="hidden leading-none 2xl:inline">{t('导览', 'Guide')}</span>
          </button>

          <LiquidThemeSwitch />
        </div>

        {/* Mobile / Tablet Quick Bar (one-tap Voice Control + Sign In + Menu; Font Size lives solely in Menu drawer) */}
        <div className="flex shrink-0 items-center gap-1.5 xl:hidden">
          <button
            type="button"
            onClick={toggleReadScreen}
            aria-pressed={tapReadMode || voiceListening}
            className={`tc-btn tc-btn-sm min-h-[44px] !px-2.5 ${tapReadMode || voiceListening ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            title={
              tapReadMode
                ? t('关闭智能语音操控', 'Turn off Voice Control')
                : t('开启智能语音操控（支持普通话 / 粤语 / English）', 'Enable Voice Control (Mandarin / Cantonese / English)')
            }
            aria-label={tapReadMode ? t('关闭语音操控', 'Disable Voice Control') : t('开启语音操控', 'Enable Voice Control')}
          >
            {voiceListening ? (
              <Mic className="h-4 w-4 shrink-0 animate-pulse" />
            ) : tapReadMode ? (
              <VolumeX className="h-4 w-4 shrink-0" />
            ) : (
              <Volume2 className="h-4 w-4 shrink-0" />
            )}
            <span className="leading-none">
              {voiceListening ? t('聆听', 'Mic') : tapReadMode ? t('语音开', 'Voice') : t('语音', 'Voice')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="tc-btn tc-btn-secondary tc-btn-sm min-h-[44px] min-w-[44px] !px-2.5"
            aria-label={t('展开菜单', 'Toggle menu')}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Adaptive Mobile / Tablet Drawer */}
      {mobileMenuOpen && (
        <div
          className="mono-modal-in space-y-3 border-t px-4 py-4 xl:hidden"
          style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}
        >
          {/* Elder-Friendly Font Size Slider */}
          <div
            className="space-y-2 rounded-xl border p-3"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-page)' }}
          >
            <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              {t('字体大小（大字与特大自动加深文字对比）', 'Text Size (Large & XL auto-enhance clarity)')}
            </div>
            <LiquidTabs
              items={scaleItems}
              value={textScale}
              onChange={setTextScale}
              ariaLabel={t('字体大小调节', 'Text size')}
              className="tc-glass-tabs-compact tc-glass-tabs-compact-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => navClick('/')}
              className={`tc-btn tc-btn-sm min-h-[44px] ${isActive('/') ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            >
              <FileText className="h-4 w-4" />
              {t('大会首页', 'Home')}
            </button>
            <button
              type="button"
              onClick={() => navClick('/events')}
              className={`tc-btn tc-btn-sm min-h-[44px] ${isActive('/events') ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            >
              <Calendar className="h-4 w-4" />
              {t('活动日程', 'Events')}
            </button>
            <button
              type="button"
              onClick={() => navClick('/booths')}
              className={`tc-btn tc-btn-sm min-h-[44px] ${isActive('/booths') ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            >
              <Store className="h-4 w-4" />
              {t('虚拟展位', 'Booths')}
            </button>
            <button
              type="button"
              onClick={() => navClick('/gallery')}
              className={`tc-btn tc-btn-sm min-h-[44px] ${isActive('/gallery') ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            >
              <Images className="h-4 w-4" />
              {t('精彩图库', 'Gallery')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setApiKeyModalOpen(true);
              }}
              className="tc-btn tc-btn-secondary tc-btn-sm min-h-[44px]"
            >
              <KeyRound className="h-4 w-4" />
              API Key
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenGuide();
              }}
              className="tc-btn tc-btn-secondary tc-btn-sm min-h-[44px]"
            >
              <HelpCircle className="h-4 w-4" />
              {t('页面导览', 'Guide')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                toggleReadScreen();
              }}
              aria-pressed={tapReadMode || voiceListening}
              className={`tc-btn tc-btn-sm min-h-[44px] ${tapReadMode || voiceListening ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            >
              {voiceListening ? <Mic className="h-4 w-4 animate-pulse" /> : tapReadMode ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              {tapReadMode ? t('关闭语音操控', 'Voice OFF') : t('语音操控', 'Voice Control')}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor: 'var(--border-default)' }}>
            <LiquidThemeSwitch />
            {(staff || member) && (
              <button type="button" onClick={handleUnifiedLogout} className="tc-btn tc-btn-danger tc-btn-sm min-h-[44px]">
                <LogOut className="h-4 w-4" />
                {t('退出登录', 'Sign Out')}
              </button>
            )}
          </div>
        </div>
      )}
      {(tapReadMode || voiceListening || voiceStatus) && (
        <div
          role="status"
          aria-live="polite"
          className="tc-spoken-bar no-print border-t px-4 py-2 text-xs font-bold"
          style={{
            borderColor: 'var(--border-default)',
            backgroundColor: 'var(--bg-soft)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {voiceListening ? (
                <Mic className="h-4 w-4 shrink-0 animate-pulse" style={{ color: '#ED1C24' }} />
              ) : (
                <Volume2 className="h-4 w-4 shrink-0" style={{ color: 'var(--brand-primary)' }} />
              )}
              <span className="truncate">
                {voiceListening
                  ? voiceStatus || t('正在等待您的语音反馈…', 'Listening for feedback...')
                  : readingScreen && spokenCaption
                    ? spokenCaption
                    : voiceStatus || t('智能语音导览已开启：点击任意标签或区块听取功能讲解，说完将自动等待您的指令。', 'Voice Agent active: tap any tab or section for an explanation, then speak your next command.')}
              </span>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!typedCommand.trim()) return;
                runAgentCommand(typedCommand);
                setTypedCommand('');
              }}
              className="flex w-full items-center gap-1 sm:w-auto"
            >
              <input
                type="text"
                value={typedCommand}
                onChange={(e) => setTypedCommand(e.target.value)}
                placeholder={t('输入语音/操控指令（如：去日程、点击接风宴）', 'Type command (e.g. Events, ask AI)')}
                className="h-[34px] min-w-0 flex-1 rounded-full border px-3 text-xs font-medium outline-none sm:h-[30px] sm:w-56 sm:flex-none"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                className="tc-btn tc-btn-primary tc-btn-sm !min-h-[34px] shrink-0 text-xs sm:!min-h-[30px]"
              >
                {t('执行', 'Run')}
              </button>
            </form>
            <div className="flex flex-wrap shrink-0 items-center gap-1.5">
              {/* Toggle Numbered Overlay Badges (Voice Control) */}
              <button
                type="button"
                onClick={() => setShowNumbers((v) => !v)}
                aria-pressed={showNumbers}
                className={`tc-btn tc-btn-sm !min-h-[30px] text-xs ${showNumbers ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                title={t('在屏幕按钮与输入框上显示语音编号（说“点 5”即可点击）', 'Show numbered badges on clickable items (say "tap 5")')}
              >
                <span>{showNumbers ? t('编号: 开', 'Numbers: ON') : t('编号: 关', 'Numbers: OFF')}</span>
              </button>
              {/* Multi-Language Voice Selector */}
              <select
                value={voiceLocale}
                onChange={(e) => {
                  const next = e.target.value as VoiceLocale;
                  voiceLocaleRef.current = next;
                  screenReader.setLocale(next);
                  if (voiceListening) {
                    startVoiceListen();
                  }
                }}
                aria-label={t('语音语言', 'Voice language')}
                title={t('选择语音识别与朗读语言（自动模式同时支持普通话/粤语/English/马来语）', 'Select voice language (Auto supports Mandarin, Cantonese, English & Malay)')}
                className="h-[30px] cursor-pointer rounded-full border px-2.5 text-[11px] font-extrabold outline-none"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="auto">{t('语言: 自动 (中/粤/英)', 'Lang: Auto (ZH/YUE/EN)')}</option>
                <option value="zh-CN">中文 (普通话)</option>
                <option value="zh-HK">粤语 (廣東話)</option>
                <option value="en-US">English</option>
                <option value="ms-MY">Bahasa Melayu</option>
                <option value="ta-IN">தமிழ் (Tamil)</option>
              </select>
              {/* Voiceover Pace Selector */}
              <div
                className="inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[11px]"
                style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
                role="group"
                aria-label={t('朗读语速', 'Voiceover pace')}
              >
                <span className="px-1 font-bold" style={{ color: 'var(--text-muted)' }}>
                  {t('语速', 'Pace')}
                </span>
                {([0.75, 1, 1.25, 1.5] as VoiceRate[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => screenReader.setRate(r)}
                    className="cursor-pointer rounded-full px-1.5 py-0.5 font-extrabold transition-colors"
                    style={
                      voiceRate === r
                        ? { backgroundColor: '#ED1C24', color: '#FFFFFF' }
                        : { color: 'var(--text-secondary)' }
                    }
                    title={t(`设置朗读语速为 ${r} 倍`, `Set voice speed to ${r}x`)}
                  >
                    {r}×
                  </button>
                ))}
              </div>
              {isVoiceRecognitionSupported() && (
                <>
                  <button
                    type="button"
                    onClick={() => setAutoListen((v) => !v)}
                    aria-pressed={autoListen}
                    className={`tc-btn tc-btn-sm !min-h-[30px] text-xs ${autoListen ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                    title={t('朗读结束后自动开启麦克风等待您的反馈', 'Auto-listen for voice feedback after speaking')}
                  >
                    <span>{autoListen ? t('自动接听: 开', 'Auto-Listen: ON') : t('自动接听: 关', 'Auto-Listen: OFF')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleVoiceCommand}
                    className={`tc-btn tc-btn-sm !min-h-[30px] text-xs ${voiceListening ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                  >
                    {voiceListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    <span>{voiceListening ? t('停止聆听', 'Stop Mic') : t('说话指令', 'Speak')}</span>
                  </button>
                </>
              )}
              {readingScreen && (
                <button
                  type="button"
                  onClick={() => screenReader.stop()}
                  className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[30px] text-xs"
                >
                  <VolumeX className="h-3.5 w-3.5" />
                  <span>{t('暂停朗读', 'Mute')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setTapReadMode(false);
                  voiceOverlay.disable();
                  setVoiceStatus('');
                  voiceRecRef.current?.stop();
                  screenReader.stop();
                }}
                className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[30px] text-xs"
              >
                <X className="h-3.5 w-3.5" />
                <span>{t('关闭', 'Close')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      <AiApiKeyModal open={apiKeyModalOpen} onClose={() => setApiKeyModalOpen(false)} />
    </header>
  );
}
