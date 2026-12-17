import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  CalendarDays,
  Globe,
  Images,
  Menu,
  Mic,
  MicOff,
  ShieldCheck,
  Store,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from './services/api';
import { ThemeSwitch } from './components/ThemeSwitch';
import { RagChatWidget } from './components/RagChatWidget';
import { BoothsPage } from './pages/BoothsPage';
import { EventsPage } from './pages/EventsPage';
import { GalleryPage } from './pages/GalleryPage';
import { AdminPage } from './pages/AdminPage';
import { ensureLiquidDragPhysics } from './utils/liquidPhysics';
import {
  createVoiceRecognizer,
  executeVoiceCommand,
  isVoiceRecognitionSupported,
  voiceover,
  voiceOverlay,
  type VoiceLocale,
  type VoiceRate,
} from './utils/voiceEngine';
import type { ActiveTab, AdminUser, Lang, TextScale, ThemeMode } from './types';

function readInitialTab(): ActiveTab {
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/events')) return 'events';
  if (path.startsWith('/gallery')) return 'gallery';
  if (path.startsWith('/admin')) return 'admin';
  return 'booths';
}

export const App: React.FC = () => {
  const [tab, setTab] = useState<ActiveTab>(readInitialTab);
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('teochew_showcase_lang') === 'en' ? 'en' : 'zh'));
  const [theme, setTheme] = useState<ThemeMode>(() =>
    document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
  );
  const [scale, setScale] = useState<TextScale>(() => {
    const s = localStorage.getItem('teochew_showcase_scale');
    return s === 'large' || s === 'xl' ? s : 'normal';
  });
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showTop, setShowTop] = useState(false);

  // Sound Control & Voiceover State
  const [voiceMode, setVoiceMode] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [speechState, setSpeechState] = useState(() => voiceover.snapshot());
  const voiceRecRef = useRef<{ start: () => void; stop: () => void } | null>(null);

  useEffect(() => {
    ensureLiquidDragPhysics();
    api.getSession().then((res) => setAdmin(res.admin)).catch(() => undefined);
    return voiceover.subscribe(setSpeechState);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('teochew_showcase_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-scale', scale);
    localStorage.setItem('teochew_showcase_scale', scale);
  }, [scale]);

  useEffect(() => {
    localStorage.setItem('teochew_showcase_lang', lang);
    document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : 'en-GB';
  }, [lang]);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 280);
    const onPop = () => setTab(readInitialTab());
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  // Voice Control numbered overlay & tap-to-read voiceover
  useEffect(() => {
    if (!voiceMode) {
      voiceOverlay.clear();
      return;
    }
    const timer = window.setTimeout(() => voiceOverlay.enable(), 220);
    const onTap = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target || target.closest('.voice-dock')) return;
      const block = target.closest('h1, h2, h3, .booth-card, .glass-card, button') as HTMLElement | null;
      const text = block?.innerText?.trim();
      if (text) {
        voiceover.speak(text.slice(0, 220), lang);
      }
    };
    document.addEventListener('click', onTap, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', onTap, true);
      voiceOverlay.clear();
    };
  }, [voiceMode, tab, lang]);

  const navigate = (next: ActiveTab) => {
    setTab(next);
    setMobileMenuOpen(false);
    const targetPath = next === 'booths' ? '/booths' : `/${next}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cycleScale = () => setScale((s) => (s === 'normal' ? 'large' : s === 'large' ? 'xl' : 'normal'));

  const readCurrentPage = () => {
    if (speechState.speaking) {
      voiceover.stop();
      return;
    }
    const main = document.querySelector('main');
    const summary = main?.innerText?.replace(/\s+/g, ' ').trim().slice(0, 420) || '';
    if (summary) {
      voiceover.setMuted(false);
      voiceover.speak(summary, lang);
    }
  };

  const toggleVoiceListen = () => {
    if (voiceListening) {
      voiceRecRef.current?.stop();
      setVoiceListening(false);
      return;
    }
    voiceover.stop();
    const rec = createVoiceRecognizer(
      lang,
      (transcript) => {
        const res = executeVoiceCommand(transcript, lang, {
          navigate,
          toggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
          cycleScale,
          askAi: (question) =>
            window.dispatchEvent(new CustomEvent('showcase:ask-ai', { detail: { question } })),
        });
        setVoiceStatus(`「${transcript}」→ ${res}`);
      },
      (isOn, err) => {
        setVoiceListening(isOn);
        if (err) setVoiceStatus(err);
      },
      speechState.locale
    );
    voiceRecRef.current = rec;
    rec?.start();
  };

  const qiuLogo = theme === 'dark' ? '/images/logos/qiu-logo-white.png' : '/images/logos/qiu-logo-black.png';

  return (
    <div className="app-shell">
      {/* Desktop Liquid Glass Header */}
      <header className="glass-chrome app-header">
        <div className="brand-group">
          <div className="brand-logos">
            <img src="/images/logos/ftam.png" alt="Teochew Association" />
            <img src={qiuLogo} alt="Quest International University (QIU)" />
          </div>
          <div className="brand-title">
            <strong>{lang === 'zh' ? '2027 马潮联展演与图库' : 'Teochew 2027 Showcase'}</strong>
            <span>{lang === 'zh' ? '虚拟展位 · 活动资讯 · 智能图库' : 'Booths · Events · Smart Gallery'}</span>
          </div>
        </div>

        <nav className="module-nav" aria-label="Main modules">
          <button type="button" className={`nav-pill ${tab === 'booths' ? 'active' : ''}`} onClick={() => navigate('booths')}>
            <Store size={16} />
            {lang === 'zh' ? '虚拟展位' : 'Booths'}
          </button>
          <button type="button" className={`nav-pill ${tab === 'events' ? 'active' : ''}`} onClick={() => navigate('events')}>
            <CalendarDays size={16} />
            {lang === 'zh' ? '活动资讯' : 'Events'}
          </button>
          <button type="button" className={`nav-pill ${tab === 'gallery' ? 'active' : ''}`} onClick={() => navigate('gallery')}>
            <Images size={16} />
            {lang === 'zh' ? '智能图库' : 'Gallery'}
          </button>
        </nav>

        <div className="header-controls">
          <button
            type="button"
            className={`btn btn-pill ${voiceMode ? 'btn-teal' : ''}`}
            onClick={() => {
              const next = !voiceMode;
              setVoiceMode(next);
              if (next) {
                voiceover.setMuted(false);
                voiceover.speak(
                  lang === 'zh'
                    ? '语音导览与声控模式已开启。点击页面任意区域可朗读，或按麦克风说出模块名称。'
                    : 'Voiceover and Sound Control enabled. Tap any section to read aloud, or use the microphone for voice commands.',
                  lang
                );
              } else {
                voiceover.stop();
              }
            }}
            title={lang === 'zh' ? '语音导览与声控' : 'Voiceover & Sound Control'}
          >
            {voiceMode ? <Mic size={16} /> : <Volume2 size={16} />}
            {lang === 'zh' ? '语音' : 'Voice'}
          </button>

          <button
            type="button"
            className="btn btn-pill"
            onClick={() => voiceover.setMuted(!speechState.muted)}
            title={speechState.muted ? 'Unmute sound' : 'Mute sound'}
            aria-label={speechState.muted ? 'Unmute sound' : 'Mute sound'}
          >
            {speechState.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>

          <button type="button" className="btn btn-pill" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')} title="Language">
            <Globe size={16} />
            {lang === 'zh' ? 'EN' : '中文'}
          </button>
          <button type="button" className="btn btn-pill" onClick={cycleScale} title="Text size">
            {scale === 'normal' ? 'A' : scale === 'large' ? 'A+' : 'A++'}
          </button>
          <ThemeSwitch theme={theme} onChange={setTheme} />
          <button
            type="button"
            className={`btn btn-pill ${tab === 'admin' ? 'btn-primary' : ''}`}
            onClick={() => navigate('admin')}
          >
            <ShieldCheck size={16} />
            {lang === 'zh' ? '管理' : 'Admin'}
          </button>
        </div>
      </header>

      {/* Sound Control & Voiceover HUD Dock */}
      {voiceMode && (
        <div className="glass-chrome voice-dock" role="region" aria-label="Voiceover and Sound Control">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span className="badge badge-red">
              {lang === 'zh' ? '语音导览 & 声控已开启' : 'Voiceover & Sound Control Active'}
            </span>
            <button type="button" className="btn btn-teal btn-pill" onClick={readCurrentPage}>
              {speechState.speaking ? <VolumeX size={16} /> : <Volume2 size={16} />}
              {speechState.speaking
                ? lang === 'zh'
                  ? '停止朗读'
                  : 'Stop Reading'
                : lang === 'zh'
                  ? '朗读本页'
                  : 'Read Page'}
            </button>
            {isVoiceRecognitionSupported() && (
              <button
                type="button"
                className={`btn btn-pill ${voiceListening ? 'btn-primary' : ''}`}
                onClick={toggleVoiceListen}
              >
                {voiceListening ? <MicOff size={16} /> : <Mic size={16} />}
                {voiceListening
                  ? lang === 'zh'
                    ? '聆听中...'
                    : 'Listening...'
                  : lang === 'zh'
                    ? '语音指令'
                    : 'Voice Command'}
              </button>
            )}
            <select
              aria-label="Speech rate"
              value={speechState.rate}
              onChange={(e) => voiceover.setRate(Number(e.target.value) as VoiceRate)}
              style={{ minHeight: 38, padding: '0 10px', borderRadius: 999, border: '1px solid var(--border-strong)', background: 'var(--surface-strong)', color: 'var(--text-primary)' }}
            >
              <option value={0.85}>0.85x {lang === 'zh' ? '慢速' : 'Slow'}</option>
              <option value={1}>1.0x {lang === 'zh' ? '标准' : 'Normal'}</option>
              <option value={1.15}>1.15x {lang === 'zh' ? '较快' : 'Fast'}</option>
            </select>
            <select
              aria-label="Voice language"
              value={speechState.locale}
              onChange={(e) => voiceover.setLocale(e.target.value as VoiceLocale)}
              style={{ minHeight: 38, padding: '0 10px', borderRadius: 999, border: '1px solid var(--border-strong)', background: 'var(--surface-strong)', color: 'var(--text-primary)' }}
            >
              <option value="auto">{lang === 'zh' ? '自动语言' : 'Auto'}</option>
              <option value="zh-CN">中文 (普通话)</option>
              <option value="yue-HK">粤语 / 广东话</option>
              <option value="en-GB">English (UK)</option>
              <option value="ms-MY">Bahasa Melayu</option>
            </select>
          </div>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            {speechState.caption || voiceStatus || (lang === 'zh' ? '点击页面文字朗读，或说出编号如“点击 3”' : 'Tap any card to hear it, or say "Click 3"')}
          </div>
        </div>
      )}

      <main>
        {tab === 'booths' && <BoothsPage lang={lang} />}
        {tab === 'events' && <EventsPage lang={lang} />}
        {tab === 'gallery' && <GalleryPage lang={lang} admin={admin} />}
        {tab === 'admin' && <AdminPage lang={lang} admin={admin} onAdminChange={setAdmin} />}
      </main>

      <footer
        style={{
          marginTop: 32,
          paddingTop: 16,
          borderTop: '1px solid var(--border-strong)',
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          fontSize: '0.78rem',
          color: 'var(--text-muted)',
        }}
      >
        <span>
          {lang === 'zh'
            ? '马来西亚潮州公会联合会 · 雪隆潮州会馆 · 传媒与数码合作伙伴 Quest International University (QIU)'
            : 'Federation of Teochew Associations Malaysia · Digital Partner: Quest International University (QIU)'}
        </span>
        <span>
          {lang === 'zh'
            ? '最终交付排期与规格待潮州会馆团队确认'
            : 'Final delivery timeline pending Teochew Association specification confirmation'}
        </span>
      </footer>

      <RagChatWidget lang={lang} activeTab={tab} />

      {showTop && (
        <button
          type="button"
          className="glass-chrome back-to-top"
          aria-label="Back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ArrowUp size={20} />
        </button>
      )}

      {/* Mobile Bottom Sheet */}
      {mobileMenuOpen && (
        <div className="glass-chrome mobile-sheet" role="dialog" aria-label="Menu">
          <div className="badge-row">
            <strong>{lang === 'zh' ? '显示、语音与管理' : 'Display, Voice & Admin'}</strong>
            <button type="button" className="btn btn-pill" onClick={() => setMobileMenuOpen(false)}>
              <X size={16} />
            </button>
          </div>
          <div className="badge-row">
            <span>{lang === 'zh' ? '深浅主题' : 'Theme'}</span>
            <ThemeSwitch theme={theme} onChange={setTheme} />
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className={`btn btn-pill ${voiceMode ? 'btn-teal' : ''}`} onClick={() => setVoiceMode((v) => !v)}>
              <Volume2 size={16} />
              {lang === 'zh' ? '语音导览与声控' : 'Voiceover & Sound'}
            </button>
            <button type="button" className="btn btn-pill" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}>
              <Globe size={16} />
              {lang === 'zh' ? 'Switch to English' : '切换中文'}
            </button>
            <button type="button" className="btn btn-pill" onClick={cycleScale}>
              {lang === 'zh' ? '字号：' : 'Text: '}
              {scale.toUpperCase()}
            </button>
            <button type="button" className="btn btn-primary btn-pill" onClick={() => navigate('admin')}>
              <ShieldCheck size={16} />
              {lang === 'zh' ? '管理员后台' : 'Admin Manager'}
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom-Only 4-Item Bar (<768px) */}
      <nav className="glass-chrome mobile-bottom-bar" aria-label="Mobile navigation">
        <button type="button" className={`mobile-nav-btn ${tab === 'booths' ? 'active' : ''}`} onClick={() => navigate('booths')}>
          <Store size={18} />
          <span>{lang === 'zh' ? '展位' : 'Booths'}</span>
        </button>
        <button type="button" className={`mobile-nav-btn ${tab === 'events' ? 'active' : ''}`} onClick={() => navigate('events')}>
          <CalendarDays size={18} />
          <span>{lang === 'zh' ? '活动' : 'Events'}</span>
        </button>
        <button type="button" className={`mobile-nav-btn ${tab === 'gallery' ? 'active' : ''}`} onClick={() => navigate('gallery')}>
          <Images size={18} />
          <span>{lang === 'zh' ? '图库' : 'Gallery'}</span>
        </button>
        <button type="button" className={`mobile-nav-btn ${mobileMenuOpen ? 'active' : ''}`} onClick={() => setMobileMenuOpen((v) => !v)}>
          <Menu size={18} />
          <span>{lang === 'zh' ? '菜单' : 'Menu'}</span>
        </button>
      </nav>
    </div>
  );
};
