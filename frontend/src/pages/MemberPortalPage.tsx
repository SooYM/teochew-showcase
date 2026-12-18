import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  LogOut,
  QrCode,
  ScanFace,
  ShieldCheck,
  Upload,
  Video,
  VideoOff,
} from 'lucide-react';
import { apiGet, apiPostJson } from '../services/api';
import { useMember } from '../context/MemberContext';
import { useLang } from '../context/LanguageContext';
import { RedHeadBoatQr } from '../components/RedHeadBoatQr';
import { RedHeadBoatLoader, RedHeadBoatSpinner } from '../components/AnimatedRedHeadBoat';
import { CollapsibleSidebar } from '../components/LiquidVerticalNav';
import { DelegateModal } from '../components/DelegateModal';
import { TranslatedText } from '../components/TranslatedText';
import { ConventionRegisterPage } from './ConventionRegisterPage';
import type { BootstrapData, DelegateInput } from '../types';
import {
  compareFaceDescriptors,
  extractFaceDescriptorFromFile,
  extractFaceDescriptorFromSource,
  fuseFaceDescriptors,
  SELF_VERIFY_SIMILARITY_THRESHOLD,
} from '../utils/faceDescriptor';

type PortalTab = 'register' | 'qr';

interface MemberPortalPageProps {
  bootstrap: BootstrapData | null;
  onNavigate: (path: string) => void;
}

export function MemberPortalPage({ bootstrap, onNavigate }: MemberPortalPageProps) {
  const { member, faceEnrolled, attendanceLogs, matchedDelegations, loading, logout, refresh } = useMember();
  const { t } = useLang();

  const [tab, setTab] = useState<PortalTab>('qr');
  const [pendingEditToken, setPendingEditToken] = useState<string | null>(null);
  const [pendingEditDelegateId, setPendingEditDelegateId] = useState<number | null>(null);

  // Privacy-scoped single-delegate self-editor (never exposes other delegates in batch)
  const [selfEditTarget, setSelfEditTarget] = useState<{
    delegateId: number;
    referenceNo: string;
    delegate: DelegateInput;
  } | null>(null);
  const [selfEditBusy, setSelfEditBusy] = useState(false);
  const [selfEditMsg, setSelfEditMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const openSelfDelegateEditor = async (delegateId: number) => {
    setSelfEditBusy(true);
    setSelfEditMsg(null);
    try {
      const res = await apiGet<{
        reference_no: string;
        affiliate_name: string;
        delegate: DelegateInput;
      }>(`/api/member/my-delegation/${delegateId}`);
      setSelfEditTarget({
        delegateId,
        referenceNo: res.reference_no,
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
      setSelfEditMsg({
        ok: false,
        text: err instanceof Error ? err.message : '无法加载个人报名资料',
      });
    } finally {
      setSelfEditBusy(false);
    }
  };

  const handleSaveSelfDelegate = async (updated: DelegateInput) => {
    if (!selfEditTarget) return;
    setSelfEditBusy(true);
    setSelfEditMsg(null);
    try {
      const res = await apiPostJson<{ message: string }>(
        `/api/member/my-delegation/${selfEditTarget.delegateId}`,
        updated,
        'PUT'
      );
      setSelfEditTarget(null);
      setSelfEditMsg({ ok: true, text: res.message || '您的个人报名资料已保存更新。' });
      await refresh();
    } catch (err) {
      setSelfEditMsg({
        ok: false,
        text: err instanceof Error ? err.message : '保存个人报名资料失败',
      });
    } finally {
      setSelfEditBusy(false);
    }
  };

  // Representative bulk-registration approval application state
  const [repAffName, setRepAffName] = useState('');
  const [repNotes, setRepNotes] = useState('');
  const [repBusy, setRepBusy] = useState(false);
  const [repMsg, setRepMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (member) {
      setRepAffName((prev) => prev || member.rep_affiliate_name || member.affiliate_name || '');
      setRepNotes((prev) => prev || member.rep_notes || '');
    }
  }, [member]);

  const handleSubmitRepRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repAffName.trim()) {
      setRepMsg({ ok: false, text: '请选择或填写所属会馆名称。' });
      return;
    }
    setRepBusy(true);
    setRepMsg(null);
    try {
      const res = await apiPostJson<{ message: string }>('/api/member/representative-request', {
        affiliate_name: repAffName.trim(),
        notes: repNotes.trim(),
      });
      setRepMsg({ ok: true, text: res.message || '申请已提交，等待管理员审核。' });
      await refresh();
    } catch (err) {
      setRepMsg({ ok: false, text: err instanceof Error ? err.message : '提交申请失败，请稍后重试' });
    } finally {
      setRepBusy(false);
    }
  };

  // Member Self Face Enrollment (Camera + Photo Upload; attendance taking stays restricted to attendance_officer)
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollMsg, setEnrollMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pendingUploadFace, setPendingUploadFace] = useState<{
    descriptor: number[];
    previewUrl: string;
  } | null>(null);
  const [camActive, setCamActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCamActive(false);
  }, []);

  useEffect(() => {
    if (camActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [camActive]);

  useEffect(() => {
    if (tab !== 'qr') {
      stopCamera();
    }
  }, [tab, stopCamera]);

  useEffect(() => () => {
    stopCamera();
  }, [stopCamera]);

  const startCamera = async () => {
    setEnrollMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setEnrollMsg({
        ok: false,
        text: t('当前浏览器不支持摄像头访问，请改用上传照片录入。', 'Camera unavailable in this browser. Please upload a portrait photo.'),
      });
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCamActive(true);
    } catch {
      setEnrollMsg({
        ok: false,
        text: t('无法开启摄像头，请允许浏览器相机权限或改用上传照片录入。', 'Unable to open camera. Allow browser camera permission or upload a portrait photo.'),
      });
    }
  };

  const clearPendingUploadFace = () => {
    setPendingUploadFace((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  };

  const handleCameraFaceEnroll = async () => {
    if (!videoRef.current || !camActive) return;
    setEnrollMsg(null);
    setEnrollBusy(true);
    try {
      const liveDescriptor = await extractFaceDescriptorFromSource(videoRef.current);

      // If user uploaded a portrait photo first, verify live camera matches the uploaded photo!
      if (pendingUploadFace) {
        const sim = compareFaceDescriptors(pendingUploadFace.descriptor, liveDescriptor);
        if (sim < SELF_VERIFY_SIMILARITY_THRESHOLD) {
          throw new Error(
            t(
              `本人核验未通过（相似度 ${(sim * 100).toFixed(1)}%，需达到 ${(SELF_VERIFY_SIMILARITY_THRESHOLD * 100).toFixed(0)}%）：上传的照片与镜头中的您不是同一人，请上传您本人的清晰单人正面照！`,
              `Self-verification failed (${(sim * 100).toFixed(1)}% match; requires ${(SELF_VERIFY_SIMILARITY_THRESHOLD * 100).toFixed(0)}%): uploaded photo does not match your live camera face.`
            )
          );
        }
        const fused = fuseFaceDescriptors(pendingUploadFace.descriptor, liveDescriptor);
        const res = await apiPostJson<{ message: string }>('/api/attendance/enroll-face', {
          descriptor: fused,
          live_descriptor: liveDescriptor,
          uploaded_descriptor: pendingUploadFace.descriptor,
          face_count: 1,
          self_verified: true,
        });
        setEnrollMsg({
          ok: true,
          text: `${res.message}（${t(`本人核验相似度 ${(sim * 100).toFixed(1)}%`, `Verified ${(sim * 100).toFixed(1)}% match`)}）`,
        });
        clearPendingUploadFace();
        stopCamera();
        await refresh();
        return;
      }

      const res = await apiPostJson<{ message: string }>('/api/attendance/enroll-face', {
        descriptor: liveDescriptor,
        face_count: 1,
        self_verified: true,
      });
      setEnrollMsg({ ok: true, text: res.message });
      stopCamera();
      await refresh();
    } catch (err) {
      setEnrollMsg({
        ok: false,
        text: err instanceof Error ? err.message : t('摄像头提取人脸特征失败，请正对镜头重试', 'Camera capture failed. Face the lens and retry.'),
      });
    } finally {
      setEnrollBusy(false);
    }
  };

  const handleSelfFaceEnroll = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEnrollMsg(null);
    setEnrollBusy(true);
    try {
      // Strictly checks EXACTLY 1 visible, high-confidence frontal human face
      const descriptor = await extractFaceDescriptorFromFile(file);
      const previewUrl = URL.createObjectURL(file);
      clearPendingUploadFace();
      setPendingUploadFace({ descriptor, previewUrl });
      setEnrollMsg({
        ok: true,
        text: t(
          '步骤 1/2 已通过（检测到 1 张清晰单人正面照）。请正对下方镜头点击「核验本人并录入」，确认该照片为您本人。',
          'Step 1/2 passed (1 clear frontal face detected). Face your camera below and click "Verify Self & Enroll" to confirm it is you.'
        ),
      });
      if (!camActive) {
        await startCamera();
      }
    } catch (err) {
      clearPendingUploadFace();
      setEnrollMsg({
        ok: false,
        text: err instanceof Error ? err.message : t('录入人脸特征失败', 'Face enrollment failed'),
      });
    } finally {
      setEnrollBusy(false);
      e.target.value = '';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <RedHeadBoatLoader label={t('正在加载会员中心...', 'Loading Member Hub...')} />
      </div>
    );
  }

  if (!member) {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <section className="tc-card p-6">
          <h2 className="text-lg font-extrabold">{t('请先登录会员账号', 'Member Sign In Required')}</h2>
          <button type="button" onClick={() => onNavigate('/login')} className="tc-btn tc-btn-primary mt-4">
            {t('前往统一登录页', 'Go to Sign In')}
          </button>
        </section>
      </main>
    );
  }

  const qrPayload = `${window.location.origin}/portal?pass=${member.qr_token}&code=${member.member_code}`;
  const effectiveDisplayName =
    (matchedDelegations.length === 1
      ? matchedDelegations[0].name_zh || matchedDelegations[0].name_en
      : '') || member.display_name;

  const portalNavItems: Array<{ id: PortalTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'qr', icon: QrCode, label: t('红头船二维码 & 人脸', 'Boat QR & Face') },
    { id: 'register', icon: ClipboardList, label: member.rep_status === 'approved' ? t('属会报名与付款', 'Registration & Payment') : t('申请属会负责人', 'Representative Access') },
  ];

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 lg:flex-row lg:items-start">
      {/* Unified Minimizable Sticky Sidebar — Exact same architecture as AdminDashboardPage */}
      <CollapsibleSidebar
        title="代表中心导航"
        tourId="portal-tabs"
        items={portalNavItems}
        value={tab}
        onChange={setTab}
      />

      {/* Main Content */}
      <main className="min-w-0 flex-1 space-y-6">
        {/* Member Identity Bar — Maritime Teal (#21545C) Participant Header with Antique Gold (#C5A15A) Trim */}
        <section
          data-tour="portal-header"
          className="tc-surface-participant mono-enter flex flex-wrap items-center justify-between gap-4 rounded-[18px] p-5 sm:p-6"
        >
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider" style={{ color: '#C5A15A' }}>
              <span className="rounded-full px-2 py-0.5 text-[10px]" style={{ backgroundColor: '#ED1C24', color: '#FFFFFF' }}>
                {member.member_code}
              </span>
              <span>
                {member.affiliate_name ? (
                  <TranslatedText text={member.affiliate_name} showBadge={false} />
                ) : (
                  t('大会会员', 'Convention Member')
                )}
              </span>
            </div>
            <h1 className="mono-display mt-1.5 text-2xl font-extrabold" style={{ color: '#FFFFFF' }}>
              {t(`欢迎回来，${effectiveDisplayName}`, `Welcome, ${effectiveDisplayName}`)}
            </h1>
            <p className="mt-0.5 text-xs" style={{ color: 'rgba(242, 233, 213, 0.86)' }}>
              {member.email} · {faceEnrolled ? t('✓ 人脸特征已录入（现场可刷脸签到）', '✓ Face Enrolled') : t('尚未录入人脸', 'Face Not Enrolled')} ·{' '}
              {t(`已签到 ${attendanceLogs.length} 场`, `${attendanceLogs.length} Check-in(s)`)}
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await logout();
              onNavigate('/login');
            }}
            className="tc-btn tc-btn-sm"
            style={{ backgroundColor: '#F2E9D5', color: '#292824', border: '1.5px solid #C5A15A' }}
          >
            <LogOut className="h-4 w-4" />
            {t('退出登录', 'Sign Out')}
          </button>
        </section>

        {/* Tab 0: Association Representative Bulk Registration OR Representative Application Gate */}
      {tab === 'register' && (
        <section data-tour="portal-register" className="mono-enter mono-enter-delay-2 space-y-6">
          {selfEditMsg && (
            <div
              role="status"
              className="rounded-[12px] border-2 px-4 py-3 text-sm font-bold"
              style={{
                borderColor: selfEditMsg.ok ? 'var(--success)' : 'var(--danger)',
                backgroundColor: selfEditMsg.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                color: 'var(--text-primary)',
              }}
            >
              {selfEditMsg.text}
            </div>
          )}
          {member.rep_status === 'approved' ? (
            bootstrap ? (
              <ConventionRegisterPage
                bootstrap={bootstrap}
                onNavigate={onNavigate}
                embedded
                initialEditToken={pendingEditToken}
                initialEditDelegateId={pendingEditDelegateId}
                onEditDelegateOpened={() => setPendingEditDelegateId(null)}
              />
            ) : (
              <div className="flex items-center justify-center py-14">
                <RedHeadBoatLoader label={t('正在加载属会报名系统...', 'Loading registration portal...')} />
              </div>
            )
          ) : (
            <div className="tc-card space-y-5 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold"
                    style={{
                      backgroundColor: member.rep_status === 'pending' ? 'var(--warning-soft)' : 'var(--brand-primary-soft)',
                      color: member.rep_status === 'pending' ? 'var(--warning)' : 'var(--brand-primary-on-soft)',
                    }}
                  >
                    {member.rep_status === 'pending' ? <Clock className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                    <span>
                      {member.rep_status === 'pending'
                        ? '属会负责人申请审核中'
                        : member.rep_status === 'rejected'
                          ? '上次申请未通过 · 可重新提交'
                          : '申请成为属会报名负责人'}
                    </span>
                  </span>
                  <h2 className="mt-2 text-xl font-extrabold" style={{ color: 'var(--text-primary)' }}>
                    申请开通「属会批量报名」负责人权限
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    为保障各属会报名资料准确与安全，批量代表报名功能仅限经管理员核准的<strong>属会报名负责人</strong>使用。请填写您的所属会馆与职务提交审核，获批后即可立即批量填报代表名单。
                  </p>
                </div>
              </div>

              {repMsg && (
                <div
                  role="status"
                  className="rounded-[12px] border-2 px-4 py-3 text-sm font-bold"
                  style={{
                    borderColor: repMsg.ok ? 'var(--success)' : 'var(--danger)',
                    backgroundColor: repMsg.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {repMsg.text}
                </div>
              )}

              {member.rep_status === 'pending' ? (
                <div
                  className="space-y-2 rounded-[14px] border-2 p-4 text-sm"
                  style={{ borderColor: 'var(--warning)', backgroundColor: 'var(--warning-soft)' }}
                >
                  <div className="font-extrabold" style={{ color: 'var(--text-primary)' }}>
                    ⏳ 您的属会负责人申请已提交，正在等待管理员审核
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    申请会馆：<strong>{member.rep_affiliate_name || member.affiliate_name || '-'}</strong>
                    {member.rep_notes ? ` · 职务/备注：${member.rep_notes}` : ''}
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    管理员批准后，刷新页面即可直接在本栏开启「属会批量报名」表单。
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitRepRequest} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="space-y-1.5 text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                      <span>所属会馆（请从马潮联会属会名录选择）*</span>
                      {bootstrap && bootstrap.affiliates.length > 0 ? (
                        <select
                          className="tc-input"
                          value={repAffName}
                          onChange={(e) => setRepAffName(e.target.value)}
                          required
                        >
                          <option value="">— 请选择所属会馆 —</option>
                          {bootstrap.affiliates.map((a) => (
                            <option key={a.id} value={a.name_zh}>
                              {a.name_zh}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="tc-input"
                          placeholder="输入所属潮州会馆名称"
                          value={repAffName}
                          onChange={(e) => setRepAffName(e.target.value)}
                          required
                        />
                      )}
                    </label>
                    <label className="space-y-1.5 text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                      <span>属会职务 / 申请说明（选填）</span>
                      <input
                        className="tc-input"
                        placeholder="例如：总务 / 秘书处 / 青年团代表负责人"
                        value={repNotes}
                        onChange={(e) => setRepNotes(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button type="submit" disabled={repBusy} className="tc-btn tc-btn-primary">
                      {repBusy ? <RedHeadBoatSpinner className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
                      <span>{repBusy ? '提交申请中...' : '提交负责人资格申请（待管理员审核）'}</span>
                    </button>
                  </div>
                </form>
              )}

              {matchedDelegations.length > 0 && (
                <div className="border-t pt-4" style={{ borderColor: 'var(--border-default)' }}>
                  <div className="mb-2 text-xs font-extrabold" style={{ color: 'var(--success)' }}>
                    ✓ 您已被所属会馆批量报名收录（共 {matchedDelegations.length} 条记录），可直接修改个人资料：
                  </div>
                  <div className="space-y-2">
                    {matchedDelegations.map((d) => (
                      <div
                        key={d.delegate_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border p-3 text-xs"
                        style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                      >
                        <div>
                          <strong>{d.name_zh}</strong> · {d.affiliate_name} · <span className="font-mono">{d.reference_no}</span>
                        </div>
                        <button
                          type="button"
                          disabled={selfEditBusy}
                          onClick={() => void openSelfDelegateEditor(d.delegate_id)}
                          className="tc-btn tc-btn-primary tc-btn-sm"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>查看 / 修改本人资料</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Tab 1: Pixel Red-Head Boat QR (ONLY for matched delegates or approved reps) + Face Enrollment */}
      {tab === 'qr' && (
        <section data-tour="portal-qr" className="mono-enter mono-enter-delay-2 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            {matchedDelegations.length > 0 || member.rep_status === 'approved' ? (
              <RedHeadBoatQr
                payload={qrPayload}
                memberCode={member.member_code}
                memberName={effectiveDisplayName}
                affiliateName={member.affiliate_name}
              />
            ) : (
              <div
                className="tc-card space-y-4 border-2 p-6"
                style={{ borderColor: 'var(--warning)' }}
              >
                <div className="flex items-center gap-2 text-base font-extrabold" style={{ color: 'var(--warning)' }}>
                  <QrCode className="h-5 w-5 shrink-0" />
                  <span>尚未匹配到大会报名资料 · 暂未发放红头船入场二维码</span>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  为确保大会签到与入场安全，仅限<strong>已由所属会馆负责人填报的代表</strong>或<strong>经管理员核准的属会负责人</strong>可获取专属红头船入场二维码。
                </p>
                <div
                  className="space-y-1.5 rounded-[12px] border p-4 text-xs leading-relaxed"
                  style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)', color: 'var(--text-secondary)' }}
                >
                  <div>• 当前登录电邮：<strong className="font-mono">{member.email}</strong></div>
                  <div>• 若您是参会代表：请联系所属会馆负责人在大会报名表中为您填写上述电邮，提交后刷新本页即可自动解锁二维码。</div>
                  <div>• 若您是属会报名负责人：请点击下方按钮提交负责人资格申请（待管理员审核批准）。</div>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('register')}
                  className="tc-btn tc-btn-primary tc-btn-sm"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>前往申请成为属会报名负责人</span>
                </button>
              </div>
            )}
          </div>

          <div className="space-y-6 lg:col-span-5">
            {/* Self Face Enrollment Card (Live Camera + Photo Upload; Attendance Kiosk restricted to attendance_officer) */}
            <div className="tc-card space-y-3 p-5">
              <div className="flex items-center gap-2 text-base font-extrabold">
                <Camera className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
                <span>{t('本人人脸特征录入', 'Personal Face Enrollment')}</span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {t(
                  '仅支持单人清晰正面照录入。若通过上传照片录入，系统将开启摄像头进行「本人活体比对」，防止误传他人或随机图片。',
                  'Requires exactly 1 clear frontal face. Uploaded portraits require a quick live camera self-check to confirm the photo is you.'
                )}
              </p>

              {pendingUploadFace && (
                <div
                  className="flex items-center justify-between gap-3 rounded-[12px] border p-3"
                  style={{ borderColor: 'var(--accent-gold, #C5A15A)', backgroundColor: 'var(--bg-soft)' }}
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={pendingUploadFace.previewUrl}
                      alt={t('待核验上传照片', 'Uploaded portrait pending self-verification')}
                      className="h-14 w-14 shrink-0 rounded-[10px] border object-cover"
                      style={{ borderColor: 'var(--border-strong)' }}
                    />
                    <div className="text-xs">
                      <div className="font-extrabold" style={{ color: 'var(--text-primary)' }}>
                        {t('待本人镜头核验（已确认单人正面照）', 'Pending Live Self-Check (1 Face Verified)')}
                      </div>
                      <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {t('请正对摄像头点击「核验本人并录入」完成比对', 'Face the camera and click "Verify Self & Enroll"')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearPendingUploadFace();
                      setEnrollMsg(null);
                    }}
                    className="tc-btn tc-btn-secondary tc-btn-sm shrink-0 text-xs"
                  >
                    {t('取消', 'Cancel')}
                  </button>
                </div>
              )}

              {camActive && (
                <div
                  className="relative overflow-hidden rounded-[12px] border-[1.5px] bg-black"
                  style={{ borderColor: 'var(--border-strong)' }}
                >
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="aspect-[4/3] w-full -scale-x-100 object-cover"
                    aria-label={t('人脸录入实时摄像头画面', 'Live face enrollment camera feed')}
                  />
                  <div
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <div className="h-[68%] w-[46%] rounded-full border-2 border-dashed border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.22)]" />
                  </div>
                </div>
              )}

              {enrollMsg && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-[10px] border px-3 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: enrollMsg.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                    borderColor: enrollMsg.ok ? 'var(--success-border)' : 'var(--danger-border)',
                    color: enrollMsg.ok ? 'var(--success)' : 'var(--danger)',
                  }}
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{enrollMsg.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {!camActive ? (
                  <button
                    type="button"
                    disabled={enrollBusy}
                    onClick={startCamera}
                    className="tc-btn tc-btn-primary tc-btn-sm w-full"
                  >
                    <Video className="h-4 w-4" />
                    <span>{t('开启摄像头录入', 'Use Live Camera')}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={enrollBusy}
                      onClick={handleCameraFaceEnroll}
                      className="tc-btn tc-btn-primary tc-btn-sm w-full"
                    >
                      {enrollBusy ? <RedHeadBoatSpinner className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                      <span>
                        {enrollBusy
                          ? t('正在核验提取...', 'Verifying...')
                          : pendingUploadFace
                            ? t('核验本人并录入', 'Verify Self & Enroll')
                            : t('拍照录入人脸', 'Capture & Enroll')}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={enrollBusy}
                      onClick={stopCamera}
                      className="tc-btn tc-btn-secondary tc-btn-sm w-full"
                    >
                      <VideoOff className="h-4 w-4" />
                      <span>{t('关闭摄像头', 'Close Camera')}</span>
                    </button>
                  </>
                )}

                <label
                  className={`tc-btn tc-btn-secondary tc-btn-sm w-full cursor-pointer ${camActive ? 'sm:col-span-2' : ''}`}
                >
                  {enrollBusy && !camActive ? <RedHeadBoatSpinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                  <span>
                    {enrollBusy && !camActive
                      ? t('正在提取人脸特征...', 'Extracting face descriptor...')
                      : faceEnrolled
                        ? t('上传照片更新人脸', 'Upload New Portrait')
                        : t('上传照片录入人脸', 'Upload Portrait Photo')}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={enrollBusy}
                    onChange={handleSelfFaceEnroll}
                  />
                </label>
              </div>
            </div>

            {/* Auto-Matched Bulk Registration Record (by Email & Phone) */}
            {matchedDelegations.length > 0 && (
              <div className="tc-card space-y-2.5 p-5">
                <div className="flex items-center gap-2 text-sm font-extrabold" style={{ color: 'var(--brand-primary)' }}>
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{t('已自动匹配属会批量报名资料', 'Matched Representative Bulk Registration')}</span>
                </div>
                {matchedDelegations.map((md) => (
                  <div
                    key={md.delegate_id}
                    className="rounded-[10px] border px-3 py-2.5 text-xs"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1 font-extrabold">
                      <span>
                        {md.name_zh} (<TranslatedText text={md.convention_position} showBadge={false} />)
                      </span>
                      <span className="font-mono" style={{ color: 'var(--brand-primary)' }}>{md.reference_no}</span>
                    </div>
                    <div className="mt-1" style={{ color: 'var(--text-muted)' }}>
                      <TranslatedText text={md.affiliate_name} showBadge={false} /> ·{' '}
                      <TranslatedText text={md.accommodation_type} showBadge={false} />
                      {md.hotel_package ? ` · ${md.hotel_package.split('-')[0]} (${t(`${md.nights}晚`, `${md.nights} nights`)})` : ''}
                    </div>
                    <div className="mt-2.5 flex justify-end">
                      <button
                        type="button"
                        disabled={selfEditBusy}
                        onClick={() => {
                          if (member.rep_status === 'approved' && md.edit_token) {
                            setPendingEditToken(md.edit_token);
                            setPendingEditDelegateId(md.delegate_id);
                            setTab('register');
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          } else {
                            void openSelfDelegateEditor(md.delegate_id);
                          }
                        }}
                        className="tc-btn tc-btn-primary tc-btn-sm"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>{t('编辑此报名资料', 'Edit My Details')}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Read-only Personal Attendance History */}
            <div className="tc-card p-5">
              <h3 className="text-sm font-extrabold">
                {t('我的大会签到记录', 'My Attendance History')}（{attendanceLogs.length}）
              </h3>
              <div className="mt-3 space-y-2">
                {attendanceLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                  >
                    <span className="font-bold">{log.session_name}</span>
                    <span style={{ color: 'var(--success)' }}>{log.checked_in_at}</span>
                  </div>
                ))}
                {attendanceLogs.length === 0 && (
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t('暂无签到记录，大会现场请前往签到站刷脸或扫码签到。', 'No check-ins yet. Visit the kiosk on site.')}
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      </main>

      {/* Privacy-Scoped Single-Delegate Edit Modal (never exposes other delegates in the society's batch) */}
      {bootstrap && selfEditTarget && (
        <DelegateModal
          open={true}
          catalog={bootstrap.catalog}
          initial={selfEditTarget.delegate}
          firstDelegate={null}
          index={0}
          onSave={(updated) => void handleSaveSelfDelegate(updated)}
          onCancel={() => setSelfEditTarget(null)}
        />
      )}
    </div>
  );
}
