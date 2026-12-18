import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  PieChart,
  Plus,
  Search,
  Settings,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiGet, apiPostJson } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { AdminRagTab, AdminUsersCrudTab } from '../components/AdminManagementTabs';
import { CollapsibleSidebar } from '../components/LiquidVerticalNav';
import { DelegateModal } from '../components/DelegateModal';
import { TranslatedText } from '../components/TranslatedText';
import type { Affiliate, BootstrapData, ConventionRegistration, DelegateInput, EventRsvpRecord } from '../types';

type AdminTab =
  | 'overview'
  | 'registrations'
  | 'delegates'
  | 'rag'
  | 'users_crud'
  | 'rsvps'
  | 'affiliates'
  | 'settings';

interface DashboardAnalytics {
  total_active_delegates: number;
  committee_breakdown: {
    central_committee: number;
    youth_committee: number;
    women_committee: number;
    observers: number;
  };
  status_breakdown: {
    verified: number;
    submitted: number;
    pending_payment: number;
    cancelled: number;
  };
  hotel_breakdown: {
    A1: number;
    A2: number;
    B1: number;
    B2: number;
  };
  activity_breakdown: Array<{
    code: string;
    seq: number;
    label: string;
    is_featured: boolean;
    delegate_attending: number;
    rsvp_attending: number;
    total_attending: number;
    delegate_rate_pct: number;
  }>;
}

interface AdminDashboardPageProps {
  bootstrap?: BootstrapData | null;
  onNavigate?: (path: string) => void;
  onRefreshBootstrap?: () => void;
}

const STATUS_LABELS: Record<string, { zh: string; en: string; bg: string; color: string }> = {
  submitted: { zh: '已提交待核实', en: 'Submitted (Pending Review)', bg: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' },
  verified: { zh: '已核实通过', en: 'Verified', bg: 'var(--success-soft)', color: 'var(--success)' },
  pending_payment: { zh: '待补传汇款单', en: 'Pending Payment Slip', bg: 'var(--warning-soft)', color: 'var(--warning)' },
  cancelled: { zh: '已取消', en: 'Cancelled', bg: 'var(--danger-soft)', color: 'var(--danger)' },
};

export function AdminDashboardPage({ bootstrap = null, onNavigate, onRefreshBootstrap }: AdminDashboardPageProps) {
  const { user } = useAuth();
  const { lang, t } = useLang();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  // Overview stats
  const [convStats, setConvStats] = useState<Record<string, number>>({});
  const [attendingSocieties, setAttendingSocieties] = useState<
    Array<{ affiliate_name: string; batch_count: number; total_delegates: number; total_observers: number; total_reg_fee_rm: number; total_grand_rm: number }>
  >([]);
  const [eventStats, setEventStats] = useState<
    Record<string, { responses: number; attending_responses: number; headcount: number }>
  >({});
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [activityChartSort, setActivityChartSort] = useState<'count' | 'seq'>('count');

  // Data lists
  const [registrations, setRegistrations] = useState<ConventionRegistration[]>([]);
  const [regSearch, setRegSearch] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState('all');
  const [selectedReg, setSelectedReg] = useState<ConventionRegistration | null>(null);
  const [adminReceiptLightbox, setAdminReceiptLightbox] = useState<{ url: string; name: string; subtitle?: string } | null>(null);
  const [statusEdit, setStatusEdit] = useState('submitted');
  const [notesEdit, setNotesEdit] = useState('');
  useBodyScrollLock(selectedReg !== null);

  const [delegates, setDelegates] = useState<Array<Record<string, unknown>>>([]);
  const [editingDelegateTarget, setEditingDelegateTarget] = useState<{
    delegateId: number;
    delegate: DelegateInput;
  } | null>(null);
  const [delegateEditBusy, setDelegateEditBusy] = useState(false);

  const openAdminDelegateEdit = async (delegateId: number) => {
    setDelegateEditBusy(true);
    try {
      const res = await apiGet<{ delegate: DelegateInput }>(`/api/member/my-delegation/${delegateId}`);
      setEditingDelegateTarget({
        delegateId,
        delegate: {
          ...res.delegate,
          id_type: res.delegate.id_type === 'passport' ? 'passport' : 'ic',
          email: res.delegate.email || '',
          affiliate_position: res.delegate.affiliate_position || '',
          hotel_package: res.delegate.hotel_package || '',
          checkin_date: res.delegate.checkin_date || '',
          checkout_date: res.delegate.checkout_date || '',
          arrival_flight: res.delegate.arrival_flight || '',
          arrival_date: res.delegate.arrival_date || '',
          arrival_time: res.delegate.arrival_time || '',
          departure_flight: res.delegate.departure_flight || '',
          departure_date: res.delegate.departure_date || '',
          departure_time: res.delegate.departure_time || '',
        },
      });
    } catch (err) {
      flash(err instanceof ApiError ? err.message : '无法加载代表资料');
    } finally {
      setDelegateEditBusy(false);
    }
  };

  const saveAdminDelegateEdit = async (updated: DelegateInput) => {
    if (!editingDelegateTarget) return;
    setDelegateEditBusy(true);
    try {
      await apiPostJson(`/api/member/my-delegation/${editingDelegateTarget.delegateId}`, updated, 'PUT');
      setEditingDelegateTarget(null);
      flash('代表资料已保存更新');
      await Promise.all([loadDelegates(), loadOverview()]);
    } catch (err) {
      flash(err instanceof ApiError ? err.message : '保存代表资料失败');
    } finally {
      setDelegateEditBusy(false);
    }
  };
  const [rsvps, setRsvps] = useState<EventRsvpRecord[]>([]);
  const [rsvpFilter, setRsvpFilter] = useState('all');
  const [affiliates, setAffiliates] = useState<Affiliate[]>([]);
  const [newAffName, setNewAffName] = useState('');
  const [newAffRegion, setNewAffRegion] = useState('');
  const [newAffEmail, setNewAffEmail] = useState('');

  const [settings, setSettings] = useState<Record<string, string>>({});
  const [hotelPackages, setHotelPackages] = useState<
    Array<{ id: number; code: string; hotel_name: string; room_type: string; rate_rm: number; is_active: number }>
  >([]);
  const [positions, setPositions] = useState<
    Array<{ id: number; code: string; name_zh: string; name_en: string; fee_rm: number; is_observer: number; is_active: number }>
  >([]);
  const [savingCatalogId, setSavingCatalogId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [showLlmKey, setShowLlmKey] = useState(false);
  const [showGoogleSecret, setShowGoogleSecret] = useState(false);
  const [showFbSecret, setShowFbSecret] = useState(false);
  const [admins, setAdmins] = useState<Array<Record<string, unknown>>>([]);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const loadOverview = useCallback(async () => {
    const res = await apiGet<{
      convention_stats: Record<string, number>;
      event_stats: Record<string, { responses: number; attending_responses: number; headcount: number }>;
      attending_societies?: Array<{ affiliate_name: string; batch_count: number; total_delegates: number; total_observers: number; total_reg_fee_rm: number; total_grand_rm: number }>;
      analytics?: DashboardAnalytics;
    }>('/api/admin/dashboard');
    setConvStats(res.convention_stats || {});
    setEventStats(res.event_stats || {});
    setAttendingSocieties(res.attending_societies || []);
    setAnalytics(res.analytics || null);
  }, []);

  const loadRegistrations = useCallback(async () => {
    const params = new URLSearchParams();
    if (regStatusFilter !== 'all') params.set('status', regStatusFilter);
    if (regSearch.trim()) params.set('q', regSearch.trim());
    const res = await apiGet<{ registrations: ConventionRegistration[] }>(
      `/api/admin/registrations?${params.toString()}`
    );
    setRegistrations(res.registrations || []);
  }, [regSearch, regStatusFilter]);

  const loadDelegates = useCallback(async () => {
    const res = await apiGet<{ delegates: Array<Record<string, unknown>> }>('/api/admin/delegates');
    setDelegates(res.delegates || []);
  }, []);

  const loadRsvps = useCallback(async () => {
    const q = rsvpFilter === 'all' ? '' : `?event_code=${encodeURIComponent(rsvpFilter)}`;
    const res = await apiGet<{ rsvps: EventRsvpRecord[] }>(`/api/admin/event-rsvps${q}`);
    setRsvps(res.rsvps || []);
  }, [rsvpFilter]);

  const loadAffiliates = useCallback(async () => {
    const res = await apiGet<{ affiliates: Affiliate[] }>('/api/admin/affiliates');
    setAffiliates(res.affiliates || []);
  }, []);

  const loadSettings = useCallback(async () => {
    const [res, catRes] = await Promise.all([
      apiGet<{ settings: Record<string, string>; admins: Array<Record<string, unknown>> }>('/api/admin/settings'),
      apiGet<{
        hotel_packages: Array<{ id: number; code: string; hotel_name: string; room_type: string; rate_rm: number; is_active: number }>;
        positions: Array<{ id: number; code: string; name_zh: string; name_en: string; fee_rm: number; is_observer: number; is_active: number }>;
      }>('/api/admin/catalog').catch(() => ({ hotel_packages: [], positions: [] })),
    ]);
    setSettings(res.settings || {});
    setAdmins(res.admins || []);
    setHotelPackages(catRes.hotel_packages || []);
    setPositions(catRes.positions || []);
  }, []);

  const saveHotelPackage = async (pkg: { id: number; code: string; hotel_name: string; room_type: string; rate_rm: number; is_active: number }) => {
    setSavingCatalogId(`hp-${pkg.id}`);
    try {
      const res = await apiPostJson<{ hotel_packages: typeof hotelPackages }>(
        `/api/admin/catalog/hotel-packages/${pkg.id}`,
        pkg,
        'PUT'
      );
      setHotelPackages(res.hotel_packages || []);
      flash(t(`酒店配套 ${pkg.code} 价格已实时更新`, `Hotel package ${pkg.code} rate updated`));
    } catch (err) {
      flash(err instanceof ApiError ? err.message : t('更新失败', 'Update failed'));
    } finally {
      setSavingCatalogId(null);
    }
  };

  const savePositionFee = async (pos: { id: number; code: string; name_zh: string; name_en: string; fee_rm: number; is_observer: number; is_active: number }) => {
    setSavingCatalogId(`pos-${pos.id}`);
    try {
      const res = await apiPostJson<{ positions: typeof positions }>(
        `/api/admin/catalog/positions/${pos.id}`,
        pos,
        'PUT'
      );
      setPositions(res.positions || []);
      flash(t(`职位「${pos.name_zh}」费用已更新`, `Position fee updated`));
    } catch (err) {
      flash(err instanceof ApiError ? err.message : t('更新失败', 'Update failed'));
    } finally {
      setSavingCatalogId(null);
    }
  };

  useEffect(() => {
    setLoading(true);
    const run = async () => {
      try {
        if (tab === 'overview') await loadOverview();
        if (tab === 'registrations') await loadRegistrations();
        if (tab === 'delegates') await loadDelegates();
        if (tab === 'rsvps') await loadRsvps();
        if (tab === 'affiliates') await loadAffiliates();
        if (tab === 'settings') await loadSettings();
      } catch (err) {
        flash(err instanceof ApiError ? err.message : t('加载数据失败', 'Failed to load data'));
      } finally {
        setLoading(false);
      }
    };
    void run();
  }, [tab, loadOverview, loadRegistrations, loadDelegates, loadRsvps, loadAffiliates, loadSettings]);

  const openRegDetail = async (id: number) => {
    try {
      const res = await apiGet<{ registration: ConventionRegistration }>(`/api/admin/registrations/${id}`);
      setSelectedReg(res.registration);
      setStatusEdit(res.registration.status);
      setNotesEdit(res.registration.admin_notes || '');
    } catch (err) {
      flash(err instanceof ApiError ? err.message : t('无法加载详情', 'Unable to load details'));
    }
  };

  const saveRegStatus = async () => {
    if (!selectedReg) return;
    try {
      const res = await apiPostJson<{ registration: ConventionRegistration }>(
        `/api/admin/registrations/${selectedReg.id}/status`,
        { status: statusEdit, admin_notes: notesEdit },
        'POST'
      );
      setSelectedReg(res.registration);
      flash(t('报名状态已更新', 'Registration status updated'));
      void loadRegistrations();
      void loadOverview();
    } catch (err) {
      flash(err instanceof ApiError ? err.message : t('更新失败', 'Update failed'));
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(t(`已复制${label}`, `Copied ${label}`));
    } catch {
      flash(t('复制失败', 'Copy failed'));
    }
  };

  const addAffiliate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAffName.trim()) return;
    try {
      await apiPostJson('/api/admin/affiliates', {
        name_zh: newAffName.trim(),
        region: newAffRegion.trim(),
        default_email: newAffEmail.trim(),
      });
      setNewAffName('');
      setNewAffRegion('');
      setNewAffEmail('');
      flash(t('已新增属会并生成专属链接', 'Affiliate added with invite link'));
      void loadAffiliates();
    } catch (err) {
      flash(err instanceof ApiError ? err.message : t('新增失败', 'Create failed'));
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiPostJson<{ settings: Record<string, string> }>('/api/admin/settings', { settings });
      if (res.settings) {
        setSettings(res.settings);
      }
      onRefreshBootstrap?.();
      flash(t('系统设置与 API Key 配置已保存', 'Settings and API keys saved'));
    } catch (err) {
      flash(err instanceof ApiError ? err.message : t('保存失败', 'Save failed'));
    } finally {
      setSavingSettings(false);
    }
  };

  const createAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPostJson('/api/admin/users', {
        email: newAdminEmail.trim(),
        display_name: newAdminName.trim(),
        password: newAdminPassword,
        role: 'admin',
      });
      setNewAdminEmail('');
      setNewAdminName('');
      setNewAdminPassword('');
      flash(t('管理员账号已创建', 'Admin account created'));
      void loadSettings();
    } catch (err) {
      flash(err instanceof ApiError ? err.message : t('创建失败', 'Create failed'));
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPostJson('/api/auth/change-password', {
        current_password: curPw,
        new_password: newPw,
      });
      setCurPw('');
      setNewPw('');
      flash(t('密码已成功修改', 'Password updated'));
    } catch (err) {
      flash(err instanceof ApiError ? err.message : t('修改密码失败', 'Password change failed'));
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: t('数据概览', 'Overview'), icon: LayoutDashboard },
    { id: 'registrations', label: t('大会报名记录', 'Registrations'), icon: FileSpreadsheet },
    { id: 'delegates', label: t('报名代表名录', 'Delegates Directory'), icon: Users },
    { id: 'rag', label: '大会资料库管理', icon: BookOpen },
    { id: 'users_crud', label: t('用户档案管理', 'User Profiles'), icon: UserCog },
    { id: 'affiliates', label: t('属会名录', 'Affiliates'), icon: Building2 },
    { id: 'rsvps', label: t('独立回执记录', 'Event RSVPs'), icon: CalendarCheck },
    { id: 'settings', label: t('系统设置', 'Settings'), icon: Settings },
  ];

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-6 sm:px-8 sm:py-8 lg:flex-row lg:items-start lg:gap-8">
      {/* Unified Minimizable Sticky Sidebar */}
      <CollapsibleSidebar
        title={t('管理导航', 'Admin Navigation')}
        tourId="admin-sidebar"
        items={navItems}
        value={tab}
        onChange={setTab}
      />

      {/* Main Content */}
      <main className="min-w-0 flex-1 space-y-7 pb-10">
        {toast && (
          <div
            className="flex items-center gap-2 rounded-[12px] border px-4 py-3 text-sm font-semibold"
            style={{
              backgroundColor: 'var(--success-soft)',
              borderColor: 'var(--success-border)',
              color: 'var(--success)',
            }}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{toast}</span>
          </div>
        )}

        {/* Overview Tab */}
        {tab === 'overview' && (
          <section data-tour="admin-overview" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold">{t('2027 大会报名数据概览', '2027 Convention Registration Overview')}</h1>
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                  {t('当前登录：', 'Signed in as: ')}{user?.email}（{user?.role === 'superadmin' ? t('超级管理员', 'Superadmin') : user?.role}）
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href="/api/admin/export?type=registrations" className="tc-btn tc-btn-secondary tc-btn-sm">
                  <Download className="h-4 w-4" />
                  {t('导出报名表 CSV', 'Export Registrations CSV')}
                </a>
                <a href="/api/admin/export?type=delegates" className="tc-btn tc-btn-primary tc-btn-sm">
                  <Download className="h-4 w-4" />
                  {t('导出代表总名录 CSV', 'Export Delegates CSV')}
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 2xl:grid-cols-4">
              <div className="tc-card flex flex-col justify-between p-6">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {t('属会报名单数', 'Affiliate Submissions')}
                </div>
                <div className="mt-2 whitespace-nowrap text-2xl font-extrabold tabular-nums sm:text-[1.75rem]">
                  {convStats.total_registrations ?? 0}
                </div>
                <div className="mt-2 text-xs font-semibold" style={{ color: 'var(--success)' }}>
                  {t(`已核实：${convStats.verified_count ?? 0} 份`, `Verified: ${convStats.verified_count ?? 0}`)}
                </div>
              </div>
              <div className="tc-card flex flex-col justify-between p-6">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {t('大会报名总代表', 'Total Registered Delegates')}
                </div>
                <div className="mt-2 whitespace-nowrap text-2xl font-extrabold tabular-nums sm:text-[1.75rem]">
                  {convStats.total_delegates ?? 0}
                </div>
                <div className="mt-2 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {t(`含列席代表：${convStats.total_observers ?? 0} 位`, `Including Observers: ${convStats.total_observers ?? 0}`)}
                </div>
              </div>
              <div className="tc-card flex flex-col justify-between p-6">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {t('应收费用总额', 'Total Fees Receivable')}
                </div>
                <div
                  className="mt-2 whitespace-nowrap text-2xl font-extrabold tabular-nums sm:text-[1.75rem]"
                  style={{ color: 'var(--brand-primary)' }}
                >
                  RM {Number(convStats.total_fees_rm ?? 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="mt-2 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {t(`已传单据：${convStats.receipt_uploaded_count ?? 0} 份`, `Slips Uploaded: ${convStats.receipt_uploaded_count ?? 0}`)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRegStatusFilter('unpaid');
                  setTab('registrations');
                }}
                className="tc-card flex cursor-pointer flex-col justify-between p-6 text-left transition-transform hover:-translate-y-0.5"
                style={{
                  borderColor: Number(convStats.total_pending_payment_rm ?? 0) > 0 ? 'var(--warning-border)' : undefined,
                }}
              >
                <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  待收欠款总额（点击查看）
                </div>
                <div
                  className="mt-2 whitespace-nowrap text-2xl font-extrabold tabular-nums sm:text-[1.75rem]"
                  style={{ color: Number(convStats.total_pending_payment_rm ?? 0) > 0 ? 'var(--warning)' : 'var(--success)' }}
                >
                  RM {Number(convStats.total_pending_payment_rm ?? 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="mt-2 space-y-0.5 text-xs leading-relaxed">
                  <div style={{ color: 'var(--text-muted)' }}>
                    {Number(convStats.unpaid_batch_count ?? convStats.pending_payment_count ?? 0)} 批次待付款 · OCR 已收{' '}
                    <span className="whitespace-nowrap font-semibold tabular-nums">
                      RM {Number(convStats.total_ocr_paid_rm ?? 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  {Number(convStats.overpaid_batch_count ?? 0) > 0 && (
                    <div className="font-bold" style={{ color: 'var(--danger)' }}>
                      多付溢缴：{Number(convStats.overpaid_batch_count)} 批次（
                      <span className="whitespace-nowrap tabular-nums">
                        +RM {Number(convStats.total_overpaid_rm ?? 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                      ）
                    </div>
                  )}
                </div>
              </button>
            </div>

            <div className="tc-panel p-6 sm:p-7">
              <h2 className="mb-5 text-base font-bold">
                {t('三项重点活动出席总人数（大会代表 + 独立回执）', 'Key Event Attendance (Delegates + Standalone RSVPs)')}
              </h2>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                {[
                  {
                    key: 'banquet_a',
                    convKey: 'banquet_a_delegates',
                    name: t('宴会（A）8月16日 接风宴“潮人之夜”', 'Banquet (A) Aug 16 Welcome Dinner "Teochew Night"'),
                  },
                  {
                    key: 'banquet_b',
                    convKey: 'banquet_b_delegates',
                    name: t('宴会（B）8月17日 周年纪念联合晚宴', 'Banquet (B) Aug 17 Anniversary Gala Dinner'),
                  },
                  {
                    key: 'forum_ai',
                    convKey: 'forum_ai_delegates',
                    name: t('红头船大讲堂：AI（8月17日）', 'Red-Head Boat Forum: AI (Aug 17)'),
                  },
                ].map((ev) => {
                  const st = eventStats[ev.key] || { responses: 0, attending_responses: 0, headcount: 0 };
                  const delCount = Number(convStats[ev.convKey] ?? 0);
                  const combined = delCount + st.headcount;
                  return (
                    <div
                      key={ev.key}
                      className="rounded-[12px] border p-5"
                      style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                    >
                      <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                        {ev.name}
                      </div>
                      <div className="mt-2 text-2xl font-bold">
                        {t(`${combined} 人出席`, `${combined} Attending`)}
                      </div>
                      <div className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                        {t(
                          `大会代表勾选 ${delCount} 人 · 独立回执 ${st.headcount} 人`,
                          `Delegates: ${delCount} · Standalone RSVPs: ${st.headcount}`
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Visual Analytics Charts: Delegate Composition, Registration Status & Hotel Nights */}
            {analytics && (() => {
              const cb = analytics.committee_breakdown;
              const committeeSegments = [
                { key: 'cc', label: '中委代表', value: cb.central_committee, color: '#ED1C24' },
                { key: 'yc', label: '青委代表', value: cb.youth_committee, color: '#21545C' },
                { key: 'wc', label: '妇委代表', value: cb.women_committee, color: '#C5A15A' },
                { key: 'ob', label: '列席代表', value: cb.observers, color: '#64748B' },
              ];
              const committeeTotal = committeeSegments.reduce((s, item) => s + item.value, 0);
              const radius = 52;
              const circumference = 2 * Math.PI * radius;
              let accLen = 0;

              const sb = analytics.status_breakdown;
              const statusRows = [
                { key: 'verified', label: '已核实通过', value: sb.verified, color: '#16A34A' },
                { key: 'submitted', label: '已提交待核实', value: sb.submitted, color: '#ED1C24' },
                { key: 'pending', label: '待补传汇款单', value: sb.pending_payment, color: '#D97706' },
                { key: 'cancelled', label: '已取消', value: sb.cancelled, color: '#6B7280' },
              ];
              const statusTotal = statusRows.reduce((s, r) => s + r.value, 0);

              const hb = analytics.hotel_breakdown;
              const hotelRows = [
                { code: 'A1', label: 'A1 Resort 单/双人', nights: hb.A1, color: '#ED1C24' },
                { code: 'A2', label: 'A2 Resort 联房', nights: hb.A2, color: '#C5A15A' },
                { code: 'B1', label: 'B1 Pyramid 单/双人', nights: hb.B1, color: '#21545C' },
                { code: 'B2', label: 'B2 Pyramid 联房', nights: hb.B2, color: '#3B82F6' },
              ];
              const maxHotelNights = Math.max(1, ...hotelRows.map((h) => h.nights));

              const totalFees = Number(convStats.total_fees_rm ?? 0);
              const totalPaid = Number(convStats.total_ocr_paid_rm ?? 0);
              const paidPct = totalFees > 0 ? Math.min(100, Math.round((totalPaid / totalFees) * 100)) : 0;

              const sortedActivities = [...(analytics.activity_breakdown || [])].sort((a, b) =>
                activityChartSort === 'count' ? b.total_attending - a.total_attending || a.seq - b.seq : a.seq - b.seq
              );
              const maxActAttend = Math.max(1, ...sortedActivities.map((a) => a.total_attending));
              const topSocieties = attendingSocieties.slice(0, 8);
              const maxSocietyDel = Math.max(1, ...topSocieties.map((s) => Number(s.total_delegates || 0)));

              return (
                <>
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    {/* Chart 1: Delegate Committee Composition Donut */}
                    <div className="tc-panel p-5">
                      <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
                        <PieChart className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
                        <span>代表身份结构分布（SVG 环形图）</span>
                      </h2>
                      <div className="flex flex-col items-center gap-5 sm:flex-row">
                        <div className="relative h-36 w-36 shrink-0">
                          <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label="代表身份结构分布图">
                            <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--border-default)" strokeWidth="18" />
                            {committeeTotal > 0 &&
                              committeeSegments.map((seg) => {
                                const segLen = (seg.value / committeeTotal) * circumference;
                                const offset = -accLen;
                                accLen += segLen;
                                if (seg.value <= 0) return null;
                                return (
                                  <circle
                                    key={seg.key}
                                    cx="70"
                                    cy="70"
                                    r={radius}
                                    fill="none"
                                    stroke={seg.color}
                                    strokeWidth="18"
                                    strokeDasharray={`${segLen} ${circumference}`}
                                    strokeDashoffset={offset}
                                  />
                                );
                              })}
                          </svg>
                          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                            <span className="text-2xl font-extrabold" style={{ color: 'var(--text-primary)' }}>
                              {committeeTotal}
                            </span>
                            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                              总代表人数
                            </span>
                          </div>
                        </div>
                        <div className="grid w-full flex-1 grid-cols-2 gap-2.5">
                          {committeeSegments.map((seg) => {
                            const pct = committeeTotal > 0 ? Math.round((seg.value / committeeTotal) * 100) : 0;
                            return (
                              <div
                                key={seg.key}
                                className="rounded-[10px] border p-2.5"
                                style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                              >
                                <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
                                  <span>{seg.label}</span>
                                </div>
                                <div className="mt-1 flex items-baseline justify-between">
                                  <span className="text-lg font-extrabold" style={{ color: 'var(--text-primary)' }}>
                                    {seg.value}
                                  </span>
                                  <span className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                                    {pct}%
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Chart 2: Registration Status & Fee Collection Progress */}
                    <div className="tc-panel flex flex-col justify-between gap-4 p-5">
                      <div>
                        <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
                          <BarChart3 className="h-4 w-4" style={{ color: 'var(--info-teal)' }} />
                          <span>报名审核状态与收款进度</span>
                        </h2>
                        <div className="mb-3 flex h-4 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-soft)' }}>
                          {statusTotal > 0 &&
                            statusRows.map((sr) => {
                              const pct = (sr.value / statusTotal) * 100;
                              if (pct <= 0) return null;
                              return (
                                <div
                                  key={sr.key}
                                  title={`${sr.label}: ${sr.value}`}
                                  style={{ width: `${pct}%`, backgroundColor: sr.color }}
                                />
                              );
                            })}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {statusRows.map((sr) => (
                            <div
                              key={sr.key}
                              className="flex items-center justify-between rounded-[10px] border px-3 py-2 text-xs"
                              style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                            >
                              <span className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-secondary)' }}>
                                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: sr.color }} />
                                {sr.label}
                              </span>
                              <span className="font-extrabold" style={{ color: 'var(--text-primary)' }}>
                                {sr.value} 批
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-[12px] border p-3.5" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                        <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                          <span style={{ color: 'var(--text-secondary)' }}>OCR 汇款单收款完成率</span>
                          <span style={{ color: paidPct >= 80 ? 'var(--success)' : 'var(--brand-primary)' }}>{paidPct}%</span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--border-default)' }}>
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${paidPct}%`,
                              background: 'linear-gradient(90deg, #16A34A 0%, #21545C 100%)',
                            }}
                          />
                        </div>
                        <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                          <span>已核对 OCR：RM {totalPaid.toFixed(2)}</span>
                          <span>总应收：RM {totalFees.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Chart 3: Hotel Package Nights Bar Chart */}
                    <div className="tc-panel p-5">
                      <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
                        <Building2 className="h-4 w-4" style={{ color: 'var(--accent-gold, #C5A15A)' }} />
                        <span>大会指定酒店房晚分布（A1 / A2 / B1 / B2）</span>
                      </h2>
                      <div className="space-y-3">
                        {hotelRows.map((h) => {
                          const pct = Math.round((h.nights / maxHotelNights) * 100);
                          return (
                            <div key={h.code} className="space-y-1">
                              <div className="flex items-center justify-between text-xs font-bold">
                                <span style={{ color: 'var(--text-primary)' }}>{h.label}</span>
                                <span style={{ color: 'var(--text-secondary)' }}>{h.nights} 晚</span>
                              </div>
                              <div className="h-3 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-soft)' }}>
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{ width: `${h.nights > 0 ? Math.max(4, pct) : 0}%`, backgroundColor: h.color }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Chart 4: Top Attending Societies Horizontal Bar Chart */}
                    <div className="tc-panel p-5">
                      <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
                        <Users className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
                        <span>参会属会代表人数排行（Top {topSocieties.length}）</span>
                      </h2>
                      {topSocieties.length === 0 ? (
                        <div className="py-8 text-center text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                          暂无属会报名数据
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {topSocieties.map((s, idx) => {
                            const cnt = Number(s.total_delegates || 0);
                            const pct = Math.round((cnt / maxSocietyDel) * 100);
                            return (
                              <div key={s.affiliate_name} className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs font-bold">
                                  <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                                    {idx + 1}. <TranslatedText text={s.affiliate_name} showBadge={false} />
                                  </span>
                                  <span className="shrink-0" style={{ color: 'var(--brand-primary)' }}>
                                    {cnt} 位
                                  </span>
                                </div>
                                <div className="h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-soft)' }}>
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${cnt > 0 ? Math.max(5, pct) : 0}%`,
                                      background: idx === 0
                                        ? 'linear-gradient(90deg, #ED1C24 0%, #C5A15A 100%)'
                                        : 'linear-gradient(90deg, #21545C 0%, #3B82F6 100%)',
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Per-Event Attendance Breakdown Chart (All Convention Activities) */}
                  <div className="tc-panel p-5">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="flex items-center gap-2 text-base font-bold">
                          <CalendarCheck className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
                          <span>全大会各项活动出席人数分布（共 {sortedActivities.length} 项日程）</span>
                        </h2>
                        <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                          统计全部有效报名代表（{analytics.total_active_delegates} 位）勾选「参与」人数，重点宴会/论坛自动合并独立回执人数。
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActivityChartSort('count')}
                          className={`tc-btn tc-btn-sm ${activityChartSort === 'count' ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                        >
                          按出席人数排序
                        </button>
                        <button
                          type="button"
                          onClick={() => setActivityChartSort('seq')}
                          className={`tc-btn tc-btn-sm ${activityChartSort === 'seq' ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                        >
                          按日程顺序
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {sortedActivities.map((act) => {
                        const widthPct = Math.round((act.total_attending / maxActAttend) * 100);
                        return (
                          <div
                            key={act.code}
                            className="rounded-[12px] border p-3"
                            style={{
                              borderColor: act.is_featured ? 'rgba(237, 28, 36, 0.45)' : 'var(--border-default)',
                              backgroundColor: act.is_featured ? 'var(--brand-primary-soft)' : 'var(--bg-soft)',
                            }}
                          >
                            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                              <div className="flex min-w-0 flex-1 items-center gap-2 font-bold">
                                <span
                                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-extrabold text-white"
                                  style={{ backgroundColor: act.is_featured ? '#ED1C24' : '#21545C' }}
                                >
                                  {act.seq}
                                </span>
                                <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                                  {act.label}
                                </span>
                                {act.is_featured && (
                                  <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white" style={{ backgroundColor: '#ED1C24' }}>
                                    重点盛会
                                  </span>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-2 font-extrabold">
                                <span style={{ color: act.is_featured ? '#ED1C24' : 'var(--info-teal)' }}>
                                  {act.total_attending} 人出席
                                </span>
                                <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}>
                                  代表参与率 {act.delegate_rate_pct}%
                                </span>
                              </div>
                            </div>
                            <div className="h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-surface)' }}>
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${act.total_attending > 0 ? Math.max(3, widthPct) : 0}%`,
                                  background: act.is_featured
                                    ? 'linear-gradient(90deg, #ED1C24 0%, #C5A15A 100%)'
                                    : 'linear-gradient(90deg, #21545C 0%, #4A8F99 100%)',
                                }}
                              />
                            </div>
                            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                              <span>大会代表勾选：{act.delegate_attending} 人</span>
                              {act.rsvp_attending > 0 && <span>含独立回执：+{act.rsvp_attending} 人</span>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              );
            })()}

            {attendingSocieties.length > 0 && (
              <div className="tc-panel p-5">
                <h2 className="mb-3 text-base font-bold">
                  {t(
                    `（1）已出席属会人数与（2）报名费汇总（仅列有出席代表之属会 · 共 ${attendingSocieties.length} 间）`,
                    `(1) Attending Societies Headcount & (2) Registration Fees (Attending Only · ${attendingSocieties.length} Societies)`
                  )}
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b text-xs" style={{ borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}>
                        <th className="py-2 pr-3">{t('出席属会', 'Attending Society')}</th>
                        <th className="py-2 pr-3">{t('批次数', 'Batches')}</th>
                        <th className="py-2 pr-3">{t('出席代表', 'Delegates')}</th>
                        <th className="py-2 pr-3">{t('列席报名费', 'Observer Fee')}</th>
                        <th className="py-2 text-right">{t('总应付费用', 'Grand Total')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attendingSocieties.map((s) => (
                        <tr key={s.affiliate_name} className="border-b" style={{ borderColor: 'var(--border-default)' }}>
                          <td className="py-2 pr-3 font-semibold">
                            <TranslatedText text={s.affiliate_name} showBadge={false} />
                          </td>
                          <td className="py-2 pr-3">{s.batch_count}</td>
                          <td className="py-2 pr-3 font-bold">{t(`${s.total_delegates} 位`, `${s.total_delegates}`)}</td>
                          <td className="py-2 pr-3">RM {Number(s.total_reg_fee_rm).toFixed(2)}</td>
                          <td className="py-2 text-right font-bold" style={{ color: 'var(--brand-primary)' }}>
                            RM {Number(s.total_grand_rm).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Registrations Tab */}
        {tab === 'registrations' && (
          <section data-tour="admin-registrations" className="tc-panel p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">{t('大会报名记录', 'Convention Registrations')}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    className="tc-input !w-56 !py-2 !pl-9"
                    placeholder={t('搜索属会 / 联系人 / 编号', 'Search society / contact / ref')}
                    value={regSearch}
                    onChange={(e) => setRegSearch(e.target.value)}
                  />
                </div>
                <select
                  className="tc-input !w-auto !py-2"
                  value={regStatusFilter}
                  onChange={(e) => setRegStatusFilter(e.target.value)}
                >
                  <option value="all">{t('全部状态', 'All Statuses')}</option>
                  <option value="unpaid">仅看待付款 / 尚欠余额</option>
                  <option value="overpaid">仅看多付 / 溢缴（需核对退款）</option>
                  <option value="submitted">{t('已提交待核实', 'Submitted')}</option>
                  <option value="verified">{t('已核实通过', 'Verified')}</option>
                  <option value="pending_payment">{t('待补传汇款单', 'Pending Payment')}</option>
                  <option value="cancelled">{t('已取消', 'Cancelled')}</option>
                </select>
                <button
                  type="button"
                  onClick={() => setRegStatusFilter((prev) => (prev === 'unpaid' ? 'all' : 'unpaid'))}
                  className={`tc-btn tc-btn-sm ${regStatusFilter === 'unpaid' ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                >
                  {regStatusFilter === 'unpaid' ? '显示全部批次' : '筛选待付款'}
                </button>
                <a href="/api/admin/export?type=registrations" className="tc-btn tc-btn-secondary tc-btn-sm">
                  <Download className="h-4 w-4" />
                  CSV
                </a>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b text-xs" style={{ borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}>
                    <th className="py-2.5 pr-3">{t('编号', 'Ref No.')}</th>
                    <th className="py-2.5 pr-3">{t('属会名称', 'Affiliate Society')}</th>
                    <th className="py-2.5 pr-3">{t('主要联系人', 'Primary Contact')}</th>
                    <th className="py-2.5 pr-3">{t('代表人数', 'Delegates')}</th>
                    <th className="py-2.5 pr-3">应付 / 待付 (RM)</th>
                    <th className="py-2.5 pr-3">{t('状态', 'Status')}</th>
                    <th className="py-2.5 text-right">{t('操作', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {registrations.map((r) => {
                    const st = STATUS_LABELS[r.status] || STATUS_LABELS.submitted;
                    const grandRm = Number(r.grand_total_rm || 0);
                    const ocrRm = Number(r.receipt_ocr_total_rm || 0);
                    const pendingRm =
                      r.pending_payment_rm !== undefined
                        ? Number(r.pending_payment_rm)
                        : r.status === 'verified' || r.status === 'cancelled'
                          ? 0
                          : Math.max(0, grandRm - ocrRm);
                    const overpaidRm =
                      r.overpaid_rm !== undefined
                        ? Number(r.overpaid_rm)
                        : r.status === 'cancelled'
                          ? 0
                          : Math.max(0, ocrRm - grandRm);
                    return (
                      <tr key={r.id} className="border-b" style={{ borderColor: 'var(--border-default)' }}>
                        <td className="py-3 pr-3 font-mono text-xs font-semibold">{r.reference_no}</td>
                        <td className="py-3 pr-3 font-semibold">
                          <TranslatedText text={r.affiliate_name} showBadge={false} />
                        </td>
                        <td className="py-3 pr-3">
                          <div>{r.contact_name_zh}</div>
                          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            {r.contact_phone}
                          </div>
                        </td>
                        <td className="py-3 pr-3">{t(`${r.count_total_delegates} 位`, `${r.count_total_delegates}`)}</td>
                        <td className="py-3 pr-3">
                          <div className="font-semibold">RM {grandRm.toFixed(2)}</div>
                          <div
                            className="text-[11px] font-semibold"
                            style={{ color: overpaidRm > 0 ? 'var(--danger)' : pendingRm > 0 ? 'var(--warning)' : 'var(--success)' }}
                          >
                            {overpaidRm > 0
                              ? `多付 +RM ${overpaidRm.toFixed(2)}（OCR ${ocrRm.toFixed(2)}）`
                              : pendingRm > 0
                                ? `待付 RM ${pendingRm.toFixed(2)}（OCR ${ocrRm.toFixed(2)}）`
                                : r.status === 'cancelled'
                                  ? '已取消'
                                  : '已结清'}
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            style={{ backgroundColor: st.bg, color: st.color }}
                          >
                            {lang === 'en' ? st.en : st.zh}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => openRegDetail(r.id)}
                              className="tc-btn tc-btn-secondary tc-btn-sm"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              {t('详情', 'Details')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                copyText(
                                  `${window.location.origin}/register.php?r=${r.edit_token}`,
                                  t('修改链接', 'Edit Link')
                                )
                              }
                              className="tc-btn tc-btn-secondary tc-btn-sm"
                              title={t('复制属会修改链接', 'Copy Edit Link')}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!loading && registrations.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                        {t('暂无符合条件的报名记录', 'No matching registration records')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Delegates Tab */}
        {tab === 'delegates' && (
          <section className="tc-panel p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">
                {t(`报名代表总名录（${delegates.length} 位）`, `Registered Delegates Directory (${delegates.length})`)}
              </h2>
              <a href="/api/admin/export?type=delegates" className="tc-btn tc-btn-primary tc-btn-sm">
                <Download className="h-4 w-4" />
                {t('导出完整代表 CSV（含18项活动与膳食）', 'Export Full Delegates CSV (incl. 18 Activities & Meals)')}
              </a>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b text-xs" style={{ borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}>
                    <th className="py-2.5 pr-3">{t('报名编号', 'Ref No.')}</th>
                    <th className="py-2.5 pr-3">{t('属会', 'Affiliate')}</th>
                    <th className="py-2.5 pr-3">{t('代表姓名', 'Delegate Name')}</th>
                    <th className="py-2.5 pr-3">{t('大会职位', 'Position')}</th>
                    <th className="py-2.5 pr-3">{t('手机 / 身份证', 'Phone / IC')}</th>
                    <th className="py-2.5 pr-3">{t('住宿安排', 'Accommodation')}</th>
                    <th className="py-2.5 text-right">{t('操作', 'Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {delegates.map((d, idx) => (
                    <tr key={idx} className="border-b" style={{ borderColor: 'var(--border-default)' }}>
                      <td className="py-2.5 pr-3 font-mono text-xs">{String(d.reference_no || '')}</td>
                      <td className="py-2.5 pr-3">
                        <TranslatedText text={String(d.affiliate_name || '')} showBadge={false} />
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold">{String(d.name_zh || '')}</div>
                        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {String(d.name_en || '')} ({String(d.gender || '')})
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <TranslatedText text={String(d.convention_position || '')} showBadge={false} />
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        <div>{String(d.phone || '')}</div>
                        <div style={{ color: 'var(--text-muted)' }}>{String(d.ic_number || '')}</div>
                        {d.email ? (
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--info-teal)' }}>
                            {String(d.email)}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        <div>
                          <TranslatedText text={String(d.accommodation_type || '')} showBadge={false} />
                        </div>
                        {d.hotel_package ? (
                          <div style={{ color: 'var(--text-muted)' }}>
                            {String(d.hotel_package).split('-')[0]} ({t(`${String(d.nights || 0)}晚`, `${String(d.nights || 0)} nights`)})
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={delegateEditBusy}
                          onClick={() => void openAdminDelegateEdit(Number(d.id))}
                          className="tc-btn tc-btn-primary tc-btn-sm"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>{t('编辑', 'Edit')}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!loading && delegates.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                        {t('暂无代表记录', 'No delegate records found')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* RAG Knowledge Base Upload & CRUD Tab */}
        {tab === 'rag' && <AdminRagTab onFlash={flash} />}

        {/* Member & Staff Users CRUD Tab */}
        {tab === 'users_crud' && <AdminUsersCrudTab onFlash={flash} />}

        {/* Event RSVPs Tab */}
        {tab === 'rsvps' && (
          <section className="tc-panel p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">{t('宴会与红头船大讲堂回执', 'Banquet & Red-Head Boat Forum RSVPs')}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="tc-input !w-auto !py-2"
                  value={rsvpFilter}
                  onChange={(e) => setRsvpFilter(e.target.value)}
                >
                  <option value="all">{t('全部活动', 'All Events')}</option>
                  <option value="banquet_a">{t('宴会（A）8月16日 接风宴', 'Banquet (A) Aug 16 Welcome Dinner')}</option>
                  <option value="banquet_b">{t('宴会（B）8月17日 周年晚宴', 'Banquet (B) Aug 17 Anniversary Gala')}</option>
                  <option value="forum_ai">{t('红头船大讲堂：AI', 'Red-Head Boat Forum: AI')}</option>
                </select>
                <a
                  href={`/api/admin/export?type=rsvps${rsvpFilter !== 'all' ? `&event_code=${rsvpFilter}` : ''}`}
                  className="tc-btn tc-btn-secondary tc-btn-sm"
                >
                  <Download className="h-4 w-4" />
                  {t('导出 CSV', 'Export CSV')}
                </a>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead>
                  <tr className="border-b text-xs" style={{ borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}>
                    <th className="py-2.5 pr-3">{t('编号', 'Ref No.')}</th>
                    <th className="py-2.5 pr-3">{t('活动', 'Event')}</th>
                    <th className="py-2.5 pr-3">{t('姓名', 'Name')}</th>
                    <th className="py-2.5 pr-3">{t('代表单位 / 职称', 'Organization / Title')}</th>
                    <th className="py-2.5 pr-3">{t('联系手机', 'Phone')}</th>
                    <th className="py-2.5">{t('出席人数', 'Attendance')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rsvps.map((r) => (
                    <tr key={r.id} className="border-b" style={{ borderColor: 'var(--border-default)' }}>
                      <td className="py-2.5 pr-3 font-mono text-xs">{r.reference_no}</td>
                      <td className="py-2.5 pr-3 text-xs font-semibold">{r.event_code}</td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold">{r.name_zh}</div>
                        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {r.name_en}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        <div>{r.organization}</div>
                        <div style={{ color: 'var(--text-muted)' }}>{r.title}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">{r.phone}</td>
                      <td className="py-2.5 font-semibold">
                        {r.attending ? t(`${r.attendee_count} 人出席`, `${r.attendee_count} Attending`) : t('不出席', 'Not Attending')}
                      </td>
                    </tr>
                  ))}
                  {!loading && rsvps.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                        {t('暂无回执记录', 'No RSVP records found')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Affiliates Tab */}
        {tab === 'affiliates' && (
          <section className="space-y-6">
            {user?.role === 'superadmin' && (
              <form onSubmit={addAffiliate} className="tc-panel p-5">
                <h3 className="mb-3 text-base font-bold">{t('新增属会', 'Add Affiliate Society')}</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <input
                    className="tc-input"
                    placeholder={t('属会中文名称 *', 'Society Name (Chinese) *')}
                    value={newAffName}
                    onChange={(e) => setNewAffName(e.target.value)}
                    required
                  />
                  <input
                    className="tc-input"
                    placeholder={t('州属 / 地区', 'State / Region')}
                    value={newAffRegion}
                    onChange={(e) => setNewAffRegion(e.target.value)}
                  />
                  <input
                    className="tc-input"
                    type="email"
                    placeholder={t('默认电邮（选填）', 'Default Email (optional)')}
                    value={newAffEmail}
                    onChange={(e) => setNewAffEmail(e.target.value)}
                  />
                  <button type="submit" className="tc-btn tc-btn-primary">
                    <Plus className="h-4 w-4" />
                    {t('添加属会', 'Add Affiliate')}
                  </button>
                </div>
              </form>
            )}

            <div className="tc-panel p-5">
              <h2 className="mb-4 text-xl font-bold">
                {t(`属会名录与专属报名链接（${affiliates.length} 间）`, `Affiliate Societies & Invite Links (${affiliates.length})`)}
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs" style={{ borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}>
                      <th className="py-2.5 pr-3">{t('序号', 'No.')}</th>
                      <th className="py-2.5 pr-3">{t('属会名称', 'Affiliate Name')}</th>
                      <th className="py-2.5 pr-3">{t('地区', 'Region')}</th>
                      <th className="py-2.5 text-right">{t('专属预填链接', 'Pre-filled Invite Link')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {affiliates.map((a, idx) => (
                      <tr key={a.id} className="border-b" style={{ borderColor: 'var(--border-default)' }}>
                        <td className="py-2.5 pr-3 font-mono text-xs">{a.sort_order || idx + 1}</td>
                        <td className="py-2.5 pr-3 font-semibold">
                          <TranslatedText text={a.name_zh} en={a.name_en || undefined} showBadge={false} />
                        </td>
                        <td className="py-2.5 pr-3 text-xs">
                          {a.region ? <TranslatedText text={a.region} showBadge={false} /> : '-'}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                `${window.location.origin}/register.php?r=${a.invite_token}`,
                                t(`${a.name_zh}专属链接`, `${a.name_en || a.name_zh} invite link`)
                              )
                            }
                            className="tc-btn tc-btn-secondary tc-btn-sm"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            {t('复制报名链接', 'Copy Invite Link')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* Settings Tab */}
        {tab === 'settings' && (
          <section className="space-y-6">
            {user?.role === 'superadmin' && (
              <form onSubmit={saveSettings} className="tc-panel space-y-4 p-5">
                <h2 className="text-lg font-bold">{t('大会报名与银行汇款设置', 'Convention Registration & Bank Settings')}</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{t('报名截止日期文案', 'Registration Deadline Label')}</label>
                    <input
                      className="tc-input"
                      value={settings.registration_deadline || ''}
                      onChange={(e) => setSettings({ ...settings, registration_deadline: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{t('开放报名状态', 'Registration Status')}</label>
                    <select
                      className="tc-input"
                      value={settings.registration_open || '1'}
                      onChange={(e) => setSettings({ ...settings, registration_open: e.target.value })}
                    >
                      <option value="1">{t('开放报名', 'Open')}</option>
                      <option value="0">{t('已关闭报名', 'Closed')}</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold">
                      {t('报名已关闭提示语（关闭报名时向访客显示）', 'Registration Closed Notice (shown when registration is closed)')}
                    </label>
                    <textarea
                      rows={3}
                      className="tc-input"
                      placeholder="2027 年马潮联全国代表大会在线报名通道目前已关闭，暂不接受新的报名提交。&#10;&#10;如需协助、核对已提交资料或办理代表替换，请联系大会秘书处：+603-2078 2492 / ai@qiu.edu.my。"
                      value={settings.registration_closed_message || ''}
                      onChange={(e) => setSettings({ ...settings, registration_closed_message: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{t('收款银行名称', 'Beneficiary Bank Name')}</label>
                    <input
                      className="tc-input"
                      value={settings.bank_name || ''}
                      onChange={(e) => setSettings({ ...settings, bank_name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{t('收款银行账号', 'Bank Account Number')}</label>
                    <input
                      className="tc-input"
                      value={settings.bank_account_no || ''}
                      onChange={(e) => setSettings({ ...settings, bank_account_no: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold">{t('收款户名', 'Beneficiary Account Name')}</label>
                    <input
                      className="tc-input"
                      value={settings.bank_account_name || ''}
                      onChange={(e) => setSettings({ ...settings, bank_account_name: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold">
                      {t('报名条款与细则（T&C，留空则显示“定稿中”提示）', 'Terms & Conditions (T&C — leave blank while pending final copy)')}
                    </label>
                    <textarea
                      className="tc-input"
                      rows={4}
                      placeholder={t('在此粘贴大会最终核定的条款与细则，保存后将在报名表提交前显示并要求勾选同意...', 'Paste finalized Terms & Conditions here; once saved, delegates must accept before submitting...')}
                      value={settings.terms_and_conditions || ''}
                      onChange={(e) => setSettings({ ...settings, terms_and_conditions: e.target.value })}
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button type="submit" disabled={savingSettings} className="tc-btn tc-btn-primary">
                    {savingSettings ? t('正在保存...', 'Saving...') : t('保存系统设置', 'Save Settings')}
                  </button>
                </div>
              </form>
            )}

            {user?.role === 'superadmin' && hotelPackages.length > 0 && (
              <div className="tc-panel space-y-4 p-5">
                <div>
                  <h2 className="text-lg font-bold">
                    {t('酒店配套与报名费动态定价（3NF 数据库驱动）', 'Live Hotel Package & Fee Pricing (3NF Database-Driven)')}
                  </h2>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t(
                      '直接在此修改酒店房型或每晚价格（RM），全站报名表与费用核算将即时生效，无需改动代码。',
                      'Update hotel room types or nightly rates (RM) directly in MySQL; registration forms and fee calculators update immediately.'
                    )}
                  </p>
                </div>
                <div className="space-y-2.5">
                  {hotelPackages.map((pkg) => (
                    <div
                      key={pkg.id}
                      className="grid grid-cols-1 items-center gap-2 rounded-[10px] border p-3 sm:grid-cols-12"
                      style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                    >
                      <div className="font-mono text-xs font-extrabold sm:col-span-1" style={{ color: 'var(--brand-primary)' }}>
                        {pkg.code}
                      </div>
                      <input
                        className="tc-input !py-1.5 text-xs sm:col-span-4"
                        value={pkg.hotel_name}
                        onChange={(e) =>
                          setHotelPackages((prev) =>
                            prev.map((x) => (x.id === pkg.id ? { ...x, hotel_name: e.target.value } : x))
                          )
                        }
                      />
                      <input
                        className="tc-input !py-1.5 text-xs sm:col-span-3"
                        value={pkg.room_type}
                        onChange={(e) =>
                          setHotelPackages((prev) =>
                            prev.map((x) => (x.id === pkg.id ? { ...x, room_type: e.target.value } : x))
                          )
                        }
                      />
                      <div className="flex items-center gap-1 sm:col-span-2">
                        <span className="text-xs font-bold">RM</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="tc-input !py-1.5 text-xs font-mono font-bold"
                          value={pkg.rate_rm}
                          onChange={(e) =>
                            setHotelPackages((prev) =>
                              prev.map((x) => (x.id === pkg.id ? { ...x, rate_rm: Number(e.target.value) } : x))
                            )
                          }
                        />
                      </div>
                      <div className="flex justify-end sm:col-span-2">
                        <button
                          type="button"
                          disabled={savingCatalogId === `hp-${pkg.id}`}
                          onClick={() => void saveHotelPackage(pkg)}
                          className="tc-btn tc-btn-primary tc-btn-sm w-full"
                        >
                          {savingCatalogId === `hp-${pkg.id}` ? t('保存中...', 'Saving...') : t('更新价格', 'Update')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {positions.filter((p) => p.is_observer === 1).map((obs) => (
                  <div
                    key={obs.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border p-3 text-xs"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                  >
                    <span className="font-bold">
                      {t(`列席代表报名费（${obs.name_zh}）`, `Observer Registration Fee (${obs.name_en || obs.name_zh})`)}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">RM</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="tc-input !w-28 !py-1.5 font-mono text-xs font-bold"
                        value={obs.fee_rm}
                        onChange={(e) =>
                          setPositions((prev) =>
                            prev.map((x) => (x.id === obs.id ? { ...x, fee_rm: Number(e.target.value) } : x))
                          )
                        }
                      />
                      <button
                        type="button"
                        disabled={savingCatalogId === `pos-${obs.id}`}
                        onClick={() => void savePositionFee(obs)}
                        className="tc-btn tc-btn-primary tc-btn-sm"
                      >
                        {savingCatalogId === `pos-${obs.id}` ? t('保存中...', 'Saving...') : t('保存报名费', 'Save Fee')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {user?.role === 'superadmin' && (
              <form onSubmit={saveSettings} className="tc-panel space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-5 w-5" style={{ color: 'var(--brand-primary)' }} />
                    <h2 className="text-lg font-bold">{t('API Key 与第三方登录配置', 'API Keys & OAuth Configuration')}</h2>
                  </div>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' }}
                  >
                    {t('仅超级管理员可见 · 不对外暴露', 'Superadmin Only · Never Public')}
                  </span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t(
                    '在此填写 RAG AI 聊天助手的大模型 API Key（Gemini / OpenAI）以及 Google / Facebook OAuth 凭据。保存后立即生效，优先于服务器 `.env` 配置；密钥存储于数据库，绝不返回至公开接口。',
                    'Configure LLM API keys (Gemini / OpenAI) for the RAG AI Assistant and Google / Facebook OAuth credentials. Saved values take effect immediately and override server `.env`; secrets stay in the database and are never exposed publicly.'
                  )}
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold" htmlFor="cfg-llm-provider">
                      {t('RAG AI 推理引擎', 'RAG AI Inference Engine')}
                    </label>
                    <select
                      id="cfg-llm-provider"
                      className="tc-input"
                      value={settings.llm_provider || 'local'}
                      onChange={(e) => setSettings({ ...settings, llm_provider: e.target.value })}
                    >
                      <option value="local">{t('本地知识库直出（无需 API Key）', 'Local Knowledge Base (No API Key)')}</option>
                      <option value="gemini">Google Gemini API</option>
                      <option value="openai">OpenAI API</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold" htmlFor="cfg-llm-model">
                      {t('AI 模型名称（留空使用默认）', 'AI Model Name (blank for default)')}
                    </label>
                    <input
                      id="cfg-llm-model"
                      className="tc-input"
                      placeholder={
                        settings.llm_provider === 'openai'
                          ? t('默认：gpt-4o-mini', 'Default: gpt-4o-mini')
                          : t('默认：gemini-2.5-flash', 'Default: gemini-2.5-flash')
                      }
                      value={settings.llm_model || ''}
                      onChange={(e) => setSettings({ ...settings, llm_model: e.target.value })}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold" htmlFor="cfg-llm-key">
                      {t('LLM API Key（Gemini / OpenAI）', 'LLM API Key (Gemini / OpenAI)')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="cfg-llm-key"
                        type={showLlmKey ? 'text' : 'password'}
                        autoComplete="off"
                        className="tc-input flex-1 font-mono text-xs"
                        placeholder={t('AIza... 或 sk-...（留空则自动使用本地知识库引擎）', 'AIza... or sk-... (blank uses local engine)')}
                        value={settings.llm_api_key || ''}
                        onChange={(e) => setSettings({ ...settings, llm_api_key: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={() => setShowLlmKey((v) => !v)}
                        className="tc-btn tc-btn-secondary tc-btn-sm shrink-0"
                        aria-label={showLlmKey ? t('隐藏 API Key', 'Hide API Key') : t('显示 API Key', 'Show API Key')}
                      >
                        {showLlmKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold" htmlFor="cfg-google-id">
                      {t('Google OAuth Client ID（选填，留空沿用 .env）', 'Google OAuth Client ID (optional, falls back to .env)')}
                    </label>
                    <input
                      id="cfg-google-id"
                      className="tc-input font-mono text-xs"
                      placeholder="xxxx.apps.googleusercontent.com"
                      value={settings.google_client_id || ''}
                      onChange={(e) => setSettings({ ...settings, google_client_id: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold" htmlFor="cfg-google-secret">
                      Google OAuth Client Secret
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="cfg-google-secret"
                        type={showGoogleSecret ? 'text' : 'password'}
                        autoComplete="off"
                        className="tc-input flex-1 font-mono text-xs"
                        placeholder="GOCSPX-..."
                        value={settings.google_client_secret || ''}
                        onChange={(e) => setSettings({ ...settings, google_client_secret: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={() => setShowGoogleSecret((v) => !v)}
                        className="tc-btn tc-btn-secondary tc-btn-sm shrink-0"
                        aria-label={showGoogleSecret ? t('隐藏 Google Secret', 'Hide Google Secret') : t('显示 Google Secret', 'Show Google Secret')}
                      >
                        {showGoogleSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold" htmlFor="cfg-fb-id">
                      {t('Facebook App ID（选填）', 'Facebook App ID (optional)')}
                    </label>
                    <input
                      id="cfg-fb-id"
                      className="tc-input font-mono text-xs"
                      placeholder="Facebook App ID"
                      value={settings.facebook_app_id || ''}
                      onChange={(e) => setSettings({ ...settings, facebook_app_id: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold" htmlFor="cfg-fb-secret">
                      Facebook App Secret
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="cfg-fb-secret"
                        type={showFbSecret ? 'text' : 'password'}
                        autoComplete="off"
                        className="tc-input flex-1 font-mono text-xs"
                        placeholder="Facebook App Secret"
                        value={settings.facebook_app_secret || ''}
                        onChange={(e) => setSettings({ ...settings, facebook_app_secret: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={() => setShowFbSecret((v) => !v)}
                        className="tc-btn tc-btn-secondary tc-btn-sm shrink-0"
                        aria-label={showFbSecret ? t('隐藏 Facebook Secret', 'Hide Facebook Secret') : t('显示 Facebook Secret', 'Show Facebook Secret')}
                      >
                        {showFbSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2.5 text-xs"
                  style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                >
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {t('Google 回调地址：', 'Google Callback URL: ')}
                    <code className="font-mono font-bold">{`${window.location.origin}/api/member/oauth/google/callback`}</code>
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(`${window.location.origin}/api/member/oauth/google/callback`, t('Google 回调地址', 'Google Callback URL'))}
                    className="tc-btn tc-btn-secondary tc-btn-sm"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {t('复制回调地址', 'Copy Callback URL')}
                  </button>
                </div>

                <div className="flex justify-end">
                  <button type="submit" disabled={savingSettings} className="tc-btn tc-btn-primary">
                    <KeyRound className="h-4 w-4" />
                    {savingSettings ? t('正在保存...', 'Saving...') : t('保存 API Key 配置', 'Save API Key Config')}
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <form onSubmit={handleChangePassword} className="tc-panel space-y-3 p-5">
                <h3 className="text-base font-bold">{t('修改当前账号密码', 'Change Current Password')}</h3>
                <input
                  type="password"
                  className="tc-input"
                  placeholder={t('当前密码', 'Current Password')}
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  required
                />
                <input
                  type="password"
                  className="tc-input"
                  placeholder={t('新密码（至少 10 位字符）', 'New Password (min 10 chars)')}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  minLength={10}
                  required
                />
                <div className="flex justify-end">
                  <button type="submit" className="tc-btn tc-btn-primary tc-btn-sm">
                    {t('更新密码', 'Update Password')}
                  </button>
                </div>
              </form>

              {user?.role === 'superadmin' && (
                <form onSubmit={createAdmin} className="tc-panel space-y-3 p-5">
                  <h3 className="text-base font-bold">{t('新增管理员账号', 'Add Admin Account')}</h3>
                  <input
                    type="email"
                    className="tc-input"
                    placeholder={t('管理员电邮', 'Admin Email')}
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    required
                  />
                  <input
                    className="tc-input"
                    placeholder={t('显示姓名', 'Display Name')}
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    required
                  />
                  <input
                    type="password"
                    className="tc-input"
                    placeholder={t('初始密码（至少 10 位）', 'Initial Password (min 10 chars)')}
                    value={newAdminPassword}
                    onChange={(e) => setNewAdminPassword(e.target.value)}
                    minLength={10}
                    required
                  />
                  <div className="flex justify-end">
                    <button type="submit" className="tc-btn tc-btn-primary tc-btn-sm">
                      {t('创建管理员', 'Create Admin')}
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="tc-panel p-5">
              <h3 className="mb-3 text-base font-bold">{t('现有管理员列表', 'Existing Administrators')}</h3>
              <div className="space-y-2 text-sm">
                {admins.map((a) => (
                  <div
                    key={String(a.id)}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2.5"
                    style={{ borderColor: 'var(--border-default)' }}
                  >
                    <div>
                      <strong>{String(a.display_name)}</strong> · {String(a.email)}
                    </div>
                    <span
                      className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--brand-primary-soft)',
                        color: 'var(--brand-primary-on-soft)',
                      }}
                    >
                      {String(a.role)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Registration Detail Modal */}
      {selectedReg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
          role="dialog"
          aria-modal="true"
        >
          <div className="tc-panel flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b px-5 py-4" style={{ borderColor: 'var(--border-default)' }}>
              <div>
                <h3 className="text-lg font-bold">
                  {selectedReg.reference_no} · <TranslatedText text={selectedReg.affiliate_name} showBadge={false} />
                </h3>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t('联系人：', 'Contact: ')}{selectedReg.contact_name_zh} ({selectedReg.contact_name_en}) · {selectedReg.contact_phone} ·{' '}
                  {selectedReg.contact_email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReg(null)}
                className="tc-btn tc-btn-secondary tc-btn-sm !p-2"
                aria-label={t('关闭详情', 'Close Details')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 text-sm">
              <div className="grid grid-cols-2 gap-3 rounded-[12px] border p-4 sm:grid-cols-4" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                <div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t(`报名费（列席 ${selectedReg.count_observers} 位）`, `Registration Fee (${selectedReg.count_observers} Observers)`)}
                  </div>
                  <div className="font-bold">RM {Number(selectedReg.registration_fee_rm).toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{t('酒店住宿费', 'Hotel Accommodation Fee')}</div>
                  <div className="font-bold">RM {Number(selectedReg.hotel_fee_rm).toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{t('总计费用', 'Grand Total')}</div>
                  <div className="font-bold" style={{ color: 'var(--brand-primary)' }}>
                    RM {Number(selectedReg.grand_total_rm).toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {Number(selectedReg.overpaid_rm ?? 0) > 0 ? '多付 / 溢缴' : '尚欠待付'}
                  </div>
                  <div
                    className="font-bold"
                    style={{
                      color:
                        Number(selectedReg.overpaid_rm ?? 0) > 0
                          ? 'var(--danger)'
                          : Number(selectedReg.pending_payment_rm ?? 0) > 0
                            ? 'var(--warning)'
                            : 'var(--success)',
                    }}
                  >
                    {Number(selectedReg.overpaid_rm ?? 0) > 0
                      ? `+RM ${Number(selectedReg.overpaid_rm ?? 0).toFixed(2)}`
                      : `RM ${Number(selectedReg.pending_payment_rm ?? 0).toFixed(2)}`}
                  </div>
                </div>
              </div>

              {selectedReg.receipts && selectedReg.receipts.length > 0 ? (
                <div className="space-y-2.5 rounded-[10px] border p-3.5" style={{ borderColor: 'var(--border-default)' }}>
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>
                      已上传汇款单据（{selectedReg.receipts.length} 张 · 点击缩略图放大预览）
                    </span>
                    <span style={{ color: 'var(--brand-primary)' }}>
                      OCR 累计：RM {Number(selectedReg.receipt_ocr_total_rm ?? 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {selectedReg.receipts.map((rc, idx) => {
                      const isImg = (rc.mime_type || '').startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(rc.original_name);
                      const fileUrl = `/api/admin/receipts/${rc.id}`;
                      const ocrText =
                        rc.ocr_amount_rm !== null && rc.ocr_amount_rm !== ''
                          ? `OCR RM ${Number(rc.ocr_amount_rm).toFixed(2)}`
                          : '无 OCR 金额';
                      return (
                        <div
                          key={rc.id}
                          className="flex items-center justify-between gap-2.5 rounded-[10px] border p-2.5 text-xs"
                          style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {isImg && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdminReceiptLightbox({
                                    url: fileUrl,
                                    name: rc.original_name,
                                    subtitle: `${ocrText} · ${rc.created_at}`,
                                  })
                                }
                                className="h-12 w-12 shrink-0 overflow-hidden rounded-[8px] border bg-white transition-transform hover:scale-105"
                                style={{ borderColor: 'var(--border-strong)' }}
                                title="点击放大预览"
                              >
                                <img src={fileUrl} alt={rc.original_name} className="h-full w-full object-cover" />
                              </button>
                            )}
                            <div className="min-w-0">
                              <div className="truncate font-bold">
                                #{idx + 1} {rc.original_name}
                              </div>
                              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {ocrText} · {rc.created_at}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {isImg && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdminReceiptLightbox({
                                    url: fileUrl,
                                    name: rc.original_name,
                                    subtitle: `${ocrText} · ${rc.created_at}`,
                                  })
                                }
                                className="tc-btn tc-btn-secondary tc-btn-sm !px-2.5 !py-1"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>预览</span>
                              </button>
                            )}
                            <a
                              href={fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="tc-btn tc-btn-secondary tc-btn-sm !px-2.5 !py-1"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : selectedReg.receipt_stored_name ? (
                <div className="flex items-center justify-between rounded-[10px] border px-4 py-2.5" style={{ borderColor: 'var(--border-default)' }}>
                  <span>{t('汇款单据：', 'Payment Slip: ')}{selectedReg.receipt_original_name}</span>
                  <a
                    href={`/api/admin/registrations/${selectedReg.id}/receipt`}
                    target="_blank"
                    rel="noreferrer"
                    className="tc-btn tc-btn-secondary tc-btn-sm"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t('查看 / 下载单据', 'View / Download Slip')}
                  </a>
                </div>
              ) : null}

              <div>
                <h4 className="mb-2 font-bold">
                  {t(`代表名单（${selectedReg.delegates?.length || 0} 位）`, `Delegates List (${selectedReg.delegates?.length || 0})`)}
                </h4>
                <div className="space-y-2">
                  {(selectedReg.delegates || []).map((d, i) => (
                    <div
                      key={i}
                      className="rounded-[10px] border p-3 text-xs"
                      style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                    >
                      <div className="font-bold">
                        {t(`代表（${i + 1}）`, `Delegate #${i + 1} `)}{d.name_zh} ({d.name_en}) · <TranslatedText text={d.convention_position} showBadge={false} />
                      </div>
                      <div className="mt-1" style={{ color: 'var(--text-muted)' }}>
                        IC: {d.ic_number} · {t('手机：', 'Phone: ')}{d.phone}
                        {d.email ? ` · 电邮：${d.email}` : ''} · {t('住宿：', 'Stay: ')}
                        <TranslatedText text={d.accommodation_type} showBadge={false} />
                        {d.hotel_package ? ` · ${d.hotel_package} (${t(`${d.nights}晚`, `${d.nights} nights`)})` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border-default)' }}>
                <label className="block text-xs font-semibold">{t('审核状态', 'Review Status')}</label>
                <select
                  className="tc-input"
                  value={statusEdit}
                  onChange={(e) => setStatusEdit(e.target.value)}
                >
                  <option value="submitted">{t('已提交待核实', 'Submitted (Pending Review)')}</option>
                  <option value="verified">{t('已核实通过', 'Verified')}</option>
                  <option value="pending_payment">{t('待补传汇款单', 'Pending Payment Slip')}</option>
                  <option value="cancelled">{t('已取消', 'Cancelled')}</option>
                </select>
                <label className="block text-xs font-semibold">{t('内部审核备注', 'Internal Review Notes')}</label>
                <textarea
                  className="tc-input"
                  rows={2}
                  value={notesEdit}
                  onChange={(e) => setNotesEdit(e.target.value)}
                  placeholder={t('记录核实汇款流水号或内部备注', 'Record verified bank reference or internal notes')}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3.5" style={{ borderColor: 'var(--border-default)' }}>
              {selectedReg.edit_token ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = `/?r=${encodeURIComponent(selectedReg.edit_token)}`;
                    setSelectedReg(null);
                    if (onNavigate) {
                      onNavigate(target);
                    } else {
                      window.location.href = target;
                    }
                  }}
                  className="tc-btn tc-btn-secondary"
                >
                  <Edit3 className="h-4 w-4" />
                  <span>{t('编辑完整报名与代表明细', 'Edit Full Registration & Delegates')}</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button type="button" onClick={() => setSelectedReg(null)} className="tc-btn tc-btn-secondary">
                  {t('关闭', 'Close')}
                </button>
                <button type="button" onClick={saveRegStatus} className="tc-btn tc-btn-primary">
                  {t('保存审核状态', 'Save Review Status')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {adminReceiptLightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="汇款单据大图预览"
          onClick={() => setAdminReceiptLightbox(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="tc-panel tc-chat-dialog flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 border-b px-4 py-3" style={{ borderColor: 'var(--border-default)' }}>
              <div className="min-w-0">
                <div className="truncate text-sm font-extrabold">{adminReceiptLightbox.name}</div>
                {adminReceiptLightbox.subtitle && (
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {adminReceiptLightbox.subtitle}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAdminReceiptLightbox(null)}
                className="tc-btn tc-btn-secondary tc-btn-sm !p-2"
                aria-label="关闭预览"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-black/20 p-4">
              <img
                src={adminReceiptLightbox.url}
                alt={adminReceiptLightbox.name}
                className="max-h-[75vh] max-w-full rounded-[10px] object-contain shadow-lg"
              />
            </div>
          </div>
        </div>
      )}
      {bootstrap && editingDelegateTarget && (
        <DelegateModal
          open={true}
          catalog={bootstrap.catalog}
          initial={editingDelegateTarget.delegate}
          firstDelegate={null}
          index={0}
          onSave={(updated) => void saveAdminDelegateEdit(updated)}
          onCancel={() => setEditingDelegateTarget(null)}
        />
      )}
    </div>
  );
}
