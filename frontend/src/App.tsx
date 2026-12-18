import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUp, ShieldAlert } from 'lucide-react';
import { apiGet } from './services/api';
import { ThemeProvider } from './context/ThemeContext';
import { AccessibilityProvider } from './context/AccessibilityContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MemberProvider, useMember } from './context/MemberContext';
import { LanguageProvider, useLang } from './context/LanguageContext';
import { EditModeProvider } from './context/EditModeContext';
import { EditableText } from './components/EditableText';
import { AppHeader } from './components/AppHeader';
import { LiveInfoBar } from './components/LiveInfoBar';
import { OrganiserLogosBar } from './components/OrganiserLogosBar';
import { QiuLogo } from './components/QiuLogo';
import { RedHeadBoatLoader } from './components/AnimatedRedHeadBoat';
import { ensureLiquidDragPhysics } from './components/LiquidThemeSwitch';
import { GuidedTour, type TourStep } from './components/GuidedTour';
import { RagChatWidget } from './components/RagChatWidget';
import { screenReader, syncAgentAccessibilityManifest } from './utils/screenReaderAgent';
import { subscribeLiveSync } from './utils/liveSync';
import { ShowcaseHomePage } from './pages/ShowcaseHomePage';
import { PublicEventsPage } from './pages/PublicEventsPage';
import { PublicBoothsPage } from './pages/PublicBoothsPage';
import { PublicGalleryPage } from './pages/PublicGalleryPage';
import type { BootstrapData } from './types';

function AppShell() {
  const { user: staff, loading: authLoading, markOnboardingDone } = useAuth();
  const { member, loading: memberLoading } = useMember();
  const { t } = useLang();
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [bootError, setBootError] = useState('');
  const [tourOpen, setTourOpen] = useState(false);
  const [showBackTop, setShowBackTop] = useState(false);
  const scrollByPathRef = useRef<Record<string, number>>({});
  const historyStackRef = useRef<string[]>([]);

  useEffect(() => {
    ensureLiquidDragPhysics();
  }, []);

  useEffect(() => {
    const onScroll = () => setShowBackTop(window.scrollY > 320);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onPop = () => {
      const next = window.location.pathname || '/';
      setPath(next);
      const savedY = scrollByPathRef.current[next];
      if (typeof savedY === 'number') {
        requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: 'auto' }));
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const bootstrapHashRef = useRef('');
  const loadBootstrap = (silent = false) => {
    apiGet<BootstrapData>('/api/public/bootstrap')
      .then((data) => {
        // Compare payload excluding rotating csrf_token to avoid unnecessary re-renders / flicker
        const fingerprint = JSON.stringify({
          settings: data.settings,
          affiliates: data.affiliates,
          catalog: data.catalog,
        });
        if (fingerprint !== bootstrapHashRef.current) {
          bootstrapHashRef.current = fingerprint;
          setBootstrap(data);
        }
      })
      .catch((err) => {
        if (!silent) {
          setBootError(err instanceof Error ? err.message : '无法加载系统配置');
        }
      });
  };

  useEffect(() => {
    loadBootstrap(false);
    return subscribeLiveSync(['bootstrap', 'all'], () => loadBootstrap(true), 7000);
  }, []);

  useEffect(() => {
    if (path.startsWith('/admin') && staff && staff.role !== 'attendance_officer' && !staff.onboarding_completed) {
      const timer = window.setTimeout(() => setTourOpen(true), 450);
      return () => window.clearTimeout(timer);
    }
  }, [path, staff]);

  const navigate = (nextPath: string) => {
    const cleanNext = nextPath.split('?')[0] || '/';
    scrollByPathRef.current[path] = window.scrollY;
    if (cleanNext !== path) {
      historyStackRef.current.push(path);
    }
    if (nextPath !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(cleanNext);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goBack = () => {
    scrollByPathRef.current[path] = window.scrollY;
    const prev = historyStackRef.current.pop();
    if (prev && prev !== path) {
      window.history.pushState({}, '', prev);
      setPath(prev);
      const savedY = scrollByPathRef.current[prev];
      requestAnimationFrame(() => {
        window.scrollTo({ top: typeof savedY === 'number' ? savedY : 0, behavior: 'auto' });
      });
      return;
    }
    if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) {
      window.history.back();
      return;
    }
    navigate('/');
  };

  const activeTourSteps: TourStep[] = useMemo(() => {
    if (path.startsWith('/admin')) {
      return [
        {
          selector: '[data-tour="admin-sidebar"]',
          title: t('秘书处管理导航', 'Secretariat Navigation'),
          description: t(
            '在此切换数据概览、报名记录、代表名录、展位管理、RAG 知识库上传、用户档案管理及系统设置。',
            'Switch between Overview, Registrations, Delegates, Booths, RAG Uploads, User Profiles, and Settings.'
          ),
        },
        {
          selector: '[data-tour="admin-overview"]',
          title: t('实时统计与一键导出', 'Live Stats & CSV Export'),
          description: t(
            '查看各属会报名单数、总代表人数、费用总额与重点活动出席人数，支持导出 CSV。',
            'Monitor association registrations, total delegates, fees, and export Excel-ready CSV.'
          ),
        },
        {
          selector: 'main',
          title: t('当前管理工作区', 'Active Management Workspace'),
          description: t(
            '在此审核报名记录、管理展位与 RAG 知识库文档、配置 API Key 或导出代表总名录。',
            'Review registrations, manage booths and RAG documents, configure API keys, or export delegate CSVs here.'
          ),
        },
      ];
    }
    if (path.startsWith('/events')) {
      return [
        {
          selector: '[data-tour="events-header"]',
          title: t('大会活动介绍与会场信息', 'Convention Overview & Venue'),
          description: t(
            '查看 2027 大会日期、双威度假酒店主会场及协议酒店房晚配套，无需登录。',
            'Review convention dates, Sunway Resort Hotel venue details, and hotel packages without signing in.'
          ),
        },
        {
          selector: '[data-tour="events-highlights"]',
          title: t('三大重点盛会', 'Three Signature Events'),
          description: t(
            '点击接风宴“潮人之夜”、红头船大讲堂：AI 或周年联合晚宴，查看详情并向 AI 提问。',
            'Click any signature banquet or forum card to view details and ask the AI assistant.'
          ),
        },
        {
          selector: '[data-tour="events-timeline"]',
          title: t('按日期切换 18 项完整日程', '18-Item Chronological Schedule'),
          description: t(
            '拖动或点击上方日期滑块按 Day 1–3 筛选，点击任意项目即可查看详情或咨询 AI。',
            'Slide or click day tabs to filter activities by day, and click any item for details.'
          ),
        },
      ];
    }
    if (path.startsWith('/booths')) {
      return [
        {
          selector: '[data-tour="booths-filters"]',
          title: t('按分类、展区或关键词找展位', 'Search & Filter Exhibition Booths'),
          description: t(
            '无需登录即可按分类、展区或展位编号筛选全部虚拟展位。',
            'Filter booths by category, foyer zone, or search keywords without signing in.'
          ),
        },
        {
          selector: '[data-tour="booths-grid"]',
          title: t('点击展位看图文视频并问 AI', 'Interactive Booth Showcase & AI'),
          description: t(
            '点击任意展位卡片可放大浏览高清图文与宣传视频，并向该展位专属 AI 小助手咨询。',
            'Open any booth card to view photos/videos and chat with its scoped Booth AI.'
          ),
        },
      ];
    }
    if (path.startsWith('/gallery')) {
      return [
        {
          selector: '[data-tour="gallery-guide"]',
          title: t('大会精彩图库使用指南', 'Event Gallery Quick Guide'),
          description: t(
            '无需登录即可三步上手：自拍置顶您的合照、点代表头像定向框选人物，以及放大保存原图。',
            'No sign-in needed: selfie-sort your photos, tap delegate avatars to highlight faces, and zoom/save originals.'
          ),
        },
        {
          selector: '[data-tour="gallery-selfie"]',
          title: t('免登录自拍 · 置顶我的合照', 'Selfie Auto-Sort'),
          description: t(
            '上传或现场拍一张正面自拍，系统按人脸相似度把包含您的合照排在最前面；已登录且录入人脸的代表会自动置顶。',
            'Upload or capture a selfie to pin your matching photos to the top; enrolled members auto-sort automatically.'
          ),
        },
        {
          selector: '[data-tour="gallery-upload"]',
          title: t('上传大会合影（需登录）', 'Upload Group Photos'),
          description: t(
            '登录后可一次选择多张照片或拍照上传，页面会显示人脸扫描与上传进度条。',
            'Sign in to upload one or multiple photos with live face-indexing progress.'
          ),
        },
        {
          selector: '[data-tour="gallery-avatars"]',
          title: t('点击代表头像 · 仅看此人并框出位置', 'Tap Delegate Avatar to Filter & Box'),
          description: t(
            '点击任意代表头像即可只看该位代表的合影，并在缩略图上框出本人位置；点击「放大查看」时方框自动隐藏。',
            'Tap any delegate avatar to view their photos with their face boxed on thumbnails; boxes disappear when enlarged.'
          ),
        },
        {
          selector: '[data-tour="gallery-grid"]',
          title: t('放大看原图与一键保存', 'Zoom & Save Photos'),
          description: t(
            '点击图片或「放大查看」浏览无框高清原图，点击「保存照片」即可下载保存到手机或电脑。',
            'Tap a photo or Zoom for a clean unobstructed view, and tap Save to download.'
          ),
        },
      ];
    }
    if (path.startsWith('/portal')) {
      return [
        {
          selector: '[data-tour="portal-header"]',
          title: t('会员身份与签到状态', 'Member Identity & Status'),
          description: t(
            '查看您的专属会员编号、所属会馆、人脸录入状态及已签到场次统计。',
            'View your member code, affiliated society, face enrollment status, and check-in count.'
          ),
        },
        {
          selector: '[data-tour="portal-tabs"]',
          title: t('代表中心功能栏', 'Member Hub Tabs'),
          description: t(
            '点击切换「属会报名与付款」与「红头船二维码 & 人脸」；活动日程、虚拟展位与精彩图库请直接点击顶部导航访问。',
            'Switch between Registration & Payment and Boat QR & Face; access Events, Booths, and Gallery directly from the top bar.'
          ),
        },
        {
          selector: '[data-tour="portal-qr"]',
          title: t('红头船二维码与本人人脸录入', 'Boat QR & Face Enrollment'),
          description: t(
            '点击切换 3D 红头船俯视二维码供现场扫码；通过摄像头或上传清晰正面照录入人脸用于刷脸签到及「精彩图库」自动置顶找照。',
            'Pan the 3D Boat QR to top view for scanning, and enroll your face via camera or photo for check-in and automatic gallery sorting.'
          ),
        },
      ];
    }
    if (path.startsWith('/attendance')) {
      return [
        {
          selector: '[data-tour="kiosk-header"]',
          title: t('人脸识别签到工作站', 'Facial Check-In Station'),
          description: t(
            '供大会签到专员及管理员核验参会者身份，实时显示人脸库已录入人数。',
            'Used by Attendance Officers and Admins to verify attendees and monitor enrolled face counts.'
          ),
        },
        {
          selector: '[data-tour="kiosk-camera"]',
          title: t('刷脸签到与现场补录', 'Face Check-In & Quick Enrollment'),
          description: t(
            '选择当前场次后开启摄像头或上传照片核验签到，亦可为未提前录入的代表现场补录人脸。',
            'Choose the active session, verify via camera or photo, or enroll walk-in delegates on site.'
          ),
        },
      ];
    }
    if (path.startsWith('/login')) {
      return [
        {
          selector: '[data-tour="login-card"]',
          title: t('统一登录与会馆注册入口', 'Unified Sign-In & Registration'),
          description: t(
            '使用电邮密码或 Google / Facebook 登录；新用户注册后将引导选择所属会馆并自动匹配批量报名资料。',
            'Sign in with email/password or Google / Facebook. New members select their society to auto-match bulk registrations.'
          ),
        },
      ];
    }
    return [
      {
        selector: '[data-tour="explore-booths"]',
        title: t('免登录浏览参展摊位与 AI 导览', 'Browse Exhibition Booths & AI Guide'),
        description: t(
          '下滑即可自由查看所有参展摊位并向展位 AI 助手提问，无需登录。',
          'Scroll to explore all exhibition booths and ask the Booth AI guide without signing in.'
        ),
      },
      {
        selector: '[data-tour="explore-events"]',
        title: t('大会活动与 18 项完整日程', 'Convention Events & Schedule'),
        description: t(
          '查看大会全部 18 项活动日程及三大重点盛会时间地点。',
          'Inspect all 18 convention activities and signature banquet & forum schedules.'
        ),
      },
      {
        selector: '[data-tour="guest-gate"]',
        title: t('先注册所属会馆 · 再批量报名', 'Register Your Association First'),
        description: t(
          '点击「注册所属会馆账号」或「立即登录」，登录后即可批量填报代表、修改已提交批次并防止重复报名。',
          'Register or sign in with your association account first to submit or edit delegate batches with anti-duplication protection.'
        ),
      },
      {
        selector: '[data-tour="section-a"]',
        title: t('【A】所属会馆与主要联系人', '[A] Association & Main Contact'),
        description: t(
          '选择或输入所属会馆名称，并填写主要联系人的中英文姓名、手机与电邮。',
          'Select or enter your association name and main representative contact details.'
        ),
      },
      {
        selector: '[data-tour="section-b"]',
        title: t('【B】批量填报所有参会代表', '[B] Bulk Delegate Registration'),
        description: t(
          '支持逐位添加、复制沿用、CSV 批量导入及上传代表人脸照；大马 IC 自动识别性别，非大马可选护照。',
          'Add delegates, duplicate, import CSV, and optionally upload portrait photos for facial check-in.'
        ),
      },
      {
        selector: '[data-tour="section-c"]',
        title: t('【C】实时人数、重点活动与费用核算', '[C] Live Headcount & Fee Summary'),
        description: t(
          '系统自动统计列席报名费（RM150）、酒店房晚费用及三项重点活动出席人数。',
          'Automatically calculates RM150 observer fees, hotel room nights, and featured event headcounts.'
        ),
      },
      {
        selector: '[data-tour="section-d"]',
        title: t('【D】上传汇款单据并提交', '[D] Upload Payment Slip & Submit'),
        description: t(
          '支持分批上传多张汇款凭证并自动 OCR 识别金额；提交后可随时重新登录修改或新增批次。',
          'Append multiple payment slips with automatic OCR amount detection; re-login anytime to edit or submit another batch.'
        ),
      },
    ];
  }, [path, t]);

  const handleCloseTour = (completed: boolean) => {
    setTourOpen(false);
    if (completed && path.startsWith('/admin') && staff && !staff.onboarding_completed) {
      void markOnboardingDone();
    }
  };

  const sessionLoading = authLoading || memberLoading;
  const canTakeAttendance =
    staff !== null && ['superadmin', 'admin', 'attendance_officer'].includes(staff.role);
  const canAccessAdmin = staff !== null && staff.role !== 'attendance_officer';

  useEffect(() => {
    screenReader.stop();
    const t1 = window.setTimeout(() => syncAgentAccessibilityManifest(path, navigate), 120);
    const t2 = window.setTimeout(() => syncAgentAccessibilityManifest(path, navigate), 700);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [path, bootstrap, staff, member]);

  return (
    <EditModeProvider
      initialSettings={bootstrap?.settings}
      onSettingsUpdated={(nextSettings) =>
        setBootstrap((prev) => (prev ? { ...prev, settings: nextSettings } : prev))
      }
    >
      <div className="flex min-h-screen flex-col">
        <a href="#main-content" className="sr-skip-link">
          {t('跳至主要内容', 'Skip to main content')}
        </a>
        <div className="sr-only" role="status" aria-live="polite">
          {path.startsWith('/admin')
            ? '当前页面：管理员后台，用于查看大会统计图表、审核报名与管理属会代表。'
            : path.startsWith('/events')
              ? '当前页面：大会活动与完整日程，用于浏览三天议程与会场资讯。'
              : path.startsWith('/booths')
                ? '当前页面：虚拟展位与特色展示，用于浏览参展摊位并咨询 AI。'
                : path.startsWith('/gallery')
                  ? '当前页面：大会精彩瞬间图库，用于浏览合照与自拍找照。'
                  : path.startsWith('/portal')
                    ? '当前页面：代表个人中心，用于查看红头船入场二维码、录入人脸与管理报名。'
                    : '当前页面：2027 马潮联全国代表大会官方首页与在线报名通道。'}
        </div>
        <AppHeader
        currentPath={path}
        onNavigate={navigate}
        onOpenGuide={() => setTourOpen(true)}
      />
      <LiveInfoBar />

      <div id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {path !== '/' && path !== '/register.php' && (
          <div className="no-print mx-auto flex max-w-7xl items-center justify-between px-5 pt-5 sm:px-8">
            <button
              type="button"
              onClick={goBack}
              className="tc-btn tc-btn-secondary tc-btn-sm"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>{t('返回上一页', 'Back')}</span>
            </button>
          </div>
        )}
        {bootError ? (
          <div className="mx-auto max-w-xl px-4 py-16 text-center">
            <div className="tc-card p-6">
              <h2 className="text-lg font-bold text-red-600">{t('系统初始化失败', 'Initialization Failed')}</h2>
              <p className="mt-2 text-sm" style={{ color: 'var(--text-muted)' }}>
                {bootError}
              </p>
            </div>
          </div>
        ) : path.startsWith('/booths') ? (
          <PublicBoothsPage onNavigate={navigate} />
        ) : path.startsWith('/gallery') ? (
          <PublicGalleryPage onNavigate={navigate} onOpenGuide={() => setTourOpen(true)} />
        ) : path.startsWith('/events') ? (
          bootstrap ? (
            <PublicEventsPage bootstrap={bootstrap} onNavigate={navigate} />
          ) : (
            <div className="flex items-center justify-center py-20">
              <RedHeadBoatLoader label={t('正在加载大会活动日程...', 'Loading convention programme...')} />
            </div>
          )
        ) : bootstrap ? (
          <ShowcaseHomePage bootstrap={bootstrap} onNavigate={navigate} />
        ) : (
          <div className="flex items-center justify-center py-20">
            <RedHeadBoatLoader label={t('正在加载大会首页...', 'Loading convention portal...')} />
          </div>
        )}
      </div>

      {/* Footer — Full Maritime Teal (#21545C) Band with Antique Gold (#C5A15A) Trim & Parchment (#F2E9D5) Text */}
      <footer
        className="no-print mt-12 border-t-2 py-9 text-center"
        style={{
          borderColor: '#C5A15A',
          background: 'linear-gradient(145deg, #21545C 0%, #173D43 100%)',
          color: '#F2E9D5',
        }}
      >
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-4 px-4">
          <OrganiserLogosBar variant="footer" />
          <div>
            <div className="mono-display text-base font-extrabold" style={{ color: '#F2E9D5' }}>
              <EditableText
                cmsKey="cms_footer_title"
                label="页脚主标题"
                defaultText={t('2027年 马潮联全国代表大会 · 潮聚雪隆 · 同心致远', '2027 Teochew National Convention · Sunway Resort Hotel')}
              />
            </div>
            <p className="mt-1 text-xs font-medium" style={{ color: 'rgba(242, 233, 213, 0.84)' }}>
              <EditableText
                cmsKey="cms_footer_subtitle"
                label="页脚主办与协办信息"
                defaultText="15–17 AUGUST 2027 · SUNWAY RESORT HOTEL · 主办单位：雪隆潮州会馆 · 协办单位：巴生滨海潮州会馆、适耕庄潮州会馆、雪兰莪沙白县韩江公会"
              />
            </p>
            <div className="mt-3.5 flex justify-center">
              <div
                className="inline-flex flex-wrap items-center justify-center gap-2.5 rounded-full border px-4 py-2 text-xs font-bold"
                style={{
                  borderColor: 'rgba(197, 161, 90, 0.55)',
                  backgroundColor: 'rgba(242, 233, 213, 0.12)',
                  color: '#F2E9D5',
                }}
              >
                <QiuLogo className="h-6 w-auto" forceWhite />
                <span
                  className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white"
                  style={{ backgroundColor: '#e92d30' }}
                >
                  {t('传媒与数码合作伙伴', 'Media & Digital Partner')}
                </span>
                <span>
                  {t(
                    'Quest International University · 2027 全国代表大会官方公开活动平台',
                    'Quest International University · Official Public Convention Portal'
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      </footer>

      <button
        type="button"
        className={`back-to-top no-print ${showBackTop ? 'visible' : ''}`}
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label={t('回到顶部', 'Back to top')}
        title={t('回到顶部', 'Back to top')}
      >
        <ArrowUp className="h-5 w-5" />
      </button>

      <GuidedTour
        open={tourOpen}
        steps={activeTourSteps}
        pageKey={
          path.startsWith('/admin')
            ? 'admin'
            : path.startsWith('/events')
              ? 'events'
              : path.startsWith('/booths')
                ? 'booths'
                : path.startsWith('/gallery')
                  ? 'gallery'
                  : path.startsWith('/portal')
                    ? 'portal'
                    : 'home'
        }
        onClose={handleCloseTour}
      />
      <RagChatWidget />
      </div>
    </EditModeProvider>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <ThemeProvider>
        <AccessibilityProvider>
          <AuthProvider>
            <MemberProvider>
              <AppShell />
            </MemberProvider>
          </AuthProvider>
        </AccessibilityProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}
