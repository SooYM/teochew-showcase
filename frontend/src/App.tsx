import React, { useEffect, useState } from 'react';
import { ArrowUp, CalendarDays, Globe, Images, Menu, ShieldCheck, Store, X } from 'lucide-react';
import { api } from './services/api';
import { ThemeSwitch } from './components/ThemeSwitch';
import { BoothsPage } from './pages/BoothsPage';
import { EventsPage } from './pages/EventsPage';
import { GalleryPage } from './pages/GalleryPage';
import { AdminPage } from './pages/AdminPage';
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

  useEffect(() => {
    api.getSession().then((res) => setAdmin(res.admin)).catch(() => undefined);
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

  const navigate = (next: ActiveTab) => {
    setTab(next);
    setMobileMenuOpen(false);
    const targetPath = next === 'booths' ? '/booths' : `/${next}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const qiuLogo = theme === 'dark' ? '/images/logos/qiu-logo-white.png' : '/images/logos/qiu-logo-black.png';

  return (
    <div className="app-shell">
      {/* Desktop Header */}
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
            className="btn btn-pill"
            onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
            title="Switch language"
          >
            <Globe size={16} />
            {lang === 'zh' ? 'EN' : '中文'}
          </button>
          <button
            type="button"
            className="btn btn-pill"
            onClick={() => setScale(scale === 'normal' ? 'large' : scale === 'large' ? 'xl' : 'normal')}
            title="Text size"
          >
            {scale === 'normal' ? 'A' : scale === 'large' ? 'A+' : 'A++'}
          </button>
          <ThemeSwitch theme={theme} onChange={setTheme} />
          <button
            type="button"
            className={`btn btn-pill ${tab === 'admin' ? 'btn-primary' : ''}`}
            onClick={() => navigate('admin')}
            title={lang === 'zh' ? '管理员后台' : 'Admin'}
          >
            <ShieldCheck size={16} />
            {admin ? (lang === 'zh' ? '后台' : 'Admin') : lang === 'zh' ? '管理' : 'Admin'}
          </button>
        </div>
      </header>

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
          borderTop: '1px solid var(--border)',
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
            <strong>{lang === 'zh' ? '显示与管理' : 'Display & Admin'}</strong>
            <button type="button" className="btn btn-pill" onClick={() => setMobileMenuOpen(false)}>
              <X size={16} />
            </button>
          </div>
          <div className="badge-row">
            <span>{lang === 'zh' ? '深浅主题' : 'Theme'}</span>
            <ThemeSwitch theme={theme} onChange={setTheme} />
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-pill" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}>
              <Globe size={16} />
              {lang === 'zh' ? 'Switch to English' : '切换中文'}
            </button>
            <button
              type="button"
              className="btn btn-pill"
              onClick={() => setScale(scale === 'normal' ? 'large' : scale === 'large' ? 'xl' : 'normal')}
            >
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
