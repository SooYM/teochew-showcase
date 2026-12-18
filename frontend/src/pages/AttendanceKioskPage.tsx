import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  QrCode,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { ApiError, apiGet, apiPostJson } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { RedHeadBoatLoader, RedHeadBoatSpinner } from '../components/AnimatedRedHeadBoat';
import { TranslatedText } from '../components/TranslatedText';
import {
  extractFaceDescriptorFromFile,
  extractFaceDescriptorFromSource,
} from '../utils/faceDescriptor';
import type { AttendanceLog } from '../context/MemberContext';

const ATTENDANCE_SESSIONS = [
  { value: '8月16日 11:30 A.M. 联合开幕典礼', en: 'Aug 16 11:30 A.M. Joint Opening Ceremony' },
  { value: '8月16日 6:30 P.M. 接风宴“潮人之夜”', en: 'Aug 16 6:30 P.M. Welcome Dinner "Teochew Night"' },
  { value: '8月17日 9:30 A.M. 马潮联会全国代表大会', en: 'Aug 17 9:30 A.M. National Delegates Convention' },
  { value: '8月17日 2:00 P.M. 红头船大讲堂：AI', en: 'Aug 17 2:00 P.M. Red-Head Boat Forum: AI' },
  { value: '8月17日 6:30 P.M. 周年纪念联合晚宴', en: 'Aug 17 6:30 P.M. Anniversary Joint Gala Dinner' },
];

interface PersonOption {
  id: number;
  member_code: string;
  display_name: string;
  affiliate_name: string | null;
  face_enrolled: number;
}

interface KioskSummary {
  enrolled_members: number;
  enrolled_delegates: number;
  total_enrolled: number;
  members: PersonOption[];
  delegates: PersonOption[];
}

export function AttendanceKioskPage() {
  const { user } = useAuth();
  const { lang, t } = useLang();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camActive, setCamActive] = useState(false);
  const [sessionName, setSessionName] = useState(ATTENDANCE_SESSIONS[0].value);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [summary, setSummary] = useState<KioskSummary | null>(null);
  const [loadingLogs, setLoadingLogs] = useState(true);

  // On-site Officer Quick Face Enrollment state
  const [enrollTarget, setEnrollTarget] = useState('');
  const [qrInput, setQrInput] = useState('');

  const [result, setResult] = useState<{
    ok: boolean;
    message: string;
    matched?: { name: string; code: string; affiliate: string };
  } | null>(null);

  const loadAll = async () => {
    setLoadingLogs(true);
    try {
      const [lRes, sRes] = await Promise.all([
        apiGet<{ logs: AttendanceLog[] }>('/api/attendance/logs'),
        apiGet<KioskSummary>('/api/attendance/kiosk-summary'),
      ]);
      setLogs(lRes.logs || []);
      setSummary(sRes);
      if (!enrollTarget) {
        if (sRes.members?.length) setEnrollTarget(`member:${sRes.members[0].id}`);
        else if (sRes.delegates?.length) setEnrollTarget(`delegate:${sRes.delegates[0].id}`);
      }
    } catch {
      // ignore
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    void loadAll();
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const startCamera = async () => {
    setResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCamActive(true);
    } catch {
      setResult({
        ok: false,
        message: t(
          '无法开启摄像头，请使用下方“上传人像照”完成人脸补录或签到。',
          'Camera unavailable. Use portrait photo upload below for enrollment or check-in.'
        ),
      });
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCamActive(false);
  };

  const runFaceCheckIn = async (file?: File) => {
    setResult(null);
    setBusy(true);
    try {
      const descriptor = file
        ? await extractFaceDescriptorFromFile(file)
        : videoRef.current && camActive
          ? await extractFaceDescriptorFromSource(videoRef.current)
          : null;
      if (!descriptor) {
        throw new Error(t('请先开启摄像头或上传参会者人像照', 'Start camera or upload attendee portrait first'));
      }
      const res = await apiPostJson<{
        message: string;
        matched_person: { name: string; code: string; affiliate: string };
      }>('/api/attendance/face-checkin', {
        session_name: sessionName,
        descriptor,
      });
      setResult({ ok: true, message: res.message, matched: res.matched_person });
      await loadAll();
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof ApiError ? err.message : err instanceof Error ? err.message : t('识别失败', 'Recognition failed'),
      });
    } finally {
      setBusy(false);
    }
  };

  const runOfficerEnroll = async (file?: File) => {
    if (!enrollTarget) {
      setResult({ ok: false, message: t('请先选择要补录人脸的会员或代表', 'Select a member or delegate first') });
      return;
    }
    const [targetType, rawId] = enrollTarget.split(':');
    setResult(null);
    setBusy(true);
    try {
      const descriptor = file
        ? await extractFaceDescriptorFromFile(file)
        : videoRef.current && camActive
          ? await extractFaceDescriptorFromSource(videoRef.current)
          : null;
      if (!descriptor) {
        throw new Error(t('请先开启摄像头或上传人像照再补录', 'Start camera or choose a portrait photo first'));
      }
      const res = await apiPostJson<{ message: string; summary: KioskSummary }>('/api/attendance/officer-enroll', {
        target_type: targetType,
        target_id: Number(rawId),
        descriptor,
      });
      setSummary(res.summary);
      setResult({ ok: true, message: res.message });
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof ApiError ? err.message : err instanceof Error ? err.message : t('补录失败', 'Enrollment failed'),
      });
    } finally {
      setBusy(false);
    }
  };

  const runQrCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrInput.trim()) return;
    setResult(null);
    setBusy(true);
    try {
      const res = await apiPostJson<{
        message: string;
        matched_person: { name: string; code: string; affiliate: string };
      }>('/api/attendance/qr-checkin', {
        qr_payload: qrInput.trim(),
        session_name: sessionName,
      });
      setQrInput('');
      setResult({ ok: true, message: res.message, matched: res.matched_person });
      await loadAll();
    } catch (err) {
      setResult({ ok: false, message: err instanceof ApiError ? err.message : t('核验失败', 'Verification failed') });
    } finally {
      setBusy(false);
    }
  };

  const totalEnrolled = summary?.total_enrolled ?? 0;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <section data-tour="kiosk-header" className="tc-card mono-enter flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--brand-primary)' }}>
            <ShieldCheck className="h-4 w-4" />
            <span>{t('专职签到工作站 · ATTENDANCE OFFICER KIOSK', 'ATTENDANCE OFFICER FACIAL KIOSK')}</span>
          </div>
          <h1 className="mono-display mt-1 text-2xl font-extrabold sm:text-3xl">
            {t('2027 大会人脸识别签到系统', '2027 Facial Recognition Check-In Station')}
          </h1>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            {t(
              `操作员：${user?.display_name}（${user?.email}） · 已录入人脸库：${summary?.enrolled_members ?? 0} 位会员 + ${summary?.enrolled_delegates ?? 0} 位代表`,
              `Operator: ${user?.display_name} (${user?.email}) · Face DB: ${summary?.enrolled_members ?? 0} members + ${summary?.enrolled_delegates ?? 0} delegates`
            )}
          </p>
        </div>
        <button type="button" onClick={() => void loadAll()} className="tc-btn tc-btn-secondary tc-btn-sm">
          <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
          {t('刷新状态与记录', 'Refresh')}
        </button>
      </section>

      {totalEnrolled === 0 && !loadingLogs && (
        <div
          className="rounded-[12px] border px-4 py-3 text-xs font-semibold leading-relaxed sm:text-sm"
          style={{
            backgroundColor: 'var(--warning-soft)',
            borderColor: 'var(--warning-border)',
            color: 'var(--warning)',
          }}
        >
          {t(
            '提示：当前人脸库共有 0 条已录入记录。请先使用下方“现场快速补录人脸”为参会会员/代表录入人像（或让代表在报名表/个人中心上传），亦可直接使用右侧“会员编号 / 二维码快速签到”。',
            'Notice: 0 face descriptors enrolled yet. Use "On-Site Quick Face Enrollment" below to enroll an attendee first, or use QR / Member Code check-in.'
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Live Kiosk Camera + Face Check-In + On-Site Enrollment */}
        <section data-tour="kiosk-camera" className="tc-card space-y-4 p-5 lg:col-span-6">
          <div>
            <label className="mb-1.5 block text-xs font-bold">{t('当前签到场次', 'Active Session')}</label>
            <select className="tc-input" value={sessionName} onChange={(e) => setSessionName(e.target.value)}>
              {ATTENDANCE_SESSIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {lang === 'en' ? s.en : s.value}
                </option>
              ))}
            </select>
          </div>

          <div
            className="relative flex aspect-video items-center justify-center overflow-hidden rounded-[14px] border-[1.5px]"
            style={{ borderColor: 'var(--border-strong)', backgroundColor: '#141414' }}
          >
            <video ref={videoRef} playsInline muted className={`h-full w-full object-cover ${camActive ? 'block' : 'hidden'}`} />
            {camActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-44 w-44 rounded-full border-2 border-dashed border-[#ffebbc]/80" />
              </div>
            )}
            {!camActive && (
              <div className="px-4 text-center text-xs text-[#fff6df]/80">
                <Camera className="mx-auto mb-2 h-8 w-8" />
                {t('开启签到摄像头，或直接上传参会者人像照进行人脸补录/签到', 'Start camera or upload portrait photo for enrollment or check-in')}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {!camActive ? (
              <button type="button" onClick={startCamera} className="tc-btn tc-btn-secondary tc-btn-sm">
                <Camera className="h-4 w-4" />
                {t('开启摄像头', 'Start Camera')}
              </button>
            ) : (
              <>
                <button type="button" onClick={stopCamera} className="tc-btn tc-btn-secondary tc-btn-sm">
                  {t('关闭摄像头', 'Stop Camera')}
                </button>
                <button
                  type="button"
                  disabled={busy || totalEnrolled === 0}
                  onClick={() => void runFaceCheckIn()}
                  className="tc-btn tc-btn-primary tc-btn-sm"
                >
                  {busy ? <RedHeadBoatSpinner className="h-4 w-4" /> : <ScanFace className="h-4 w-4" />}
                  {t('镜头人脸签到', 'Verify via Camera')}
                </button>
              </>
            )}

            <label
              className={`tc-btn tc-btn-primary tc-btn-sm ${busy || totalEnrolled === 0 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}`}
            >
              {busy ? <RedHeadBoatSpinner className="h-4 w-4" /> : <ScanFace className="h-4 w-4" />}
              <span>{t('上传照片人脸签到', 'Verify via Photo')}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={busy || totalEnrolled === 0}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void runFaceCheckIn(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {/* On-Site Officer Face Enrollment Desk */}
          <div className="space-y-3 rounded-[12px] border p-4" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
            <div className="flex items-center gap-1.5 text-xs font-extrabold">
              <UserPlus className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
              <span>{t('现场快速补录人脸（未提前上传照片的参会者）', 'On-Site Quick Face Enrollment')}</span>
            </div>
            <select
              className="tc-input text-xs"
              value={enrollTarget}
              onChange={(e) => setEnrollTarget(e.target.value)}
            >
              <option value="">{t('— 选择要录入人脸的会员或报名代表 —', '— Select member or delegate —')}</option>
              {(summary?.members || []).map((m) => (
                <option key={`m-${m.id}`} value={`member:${m.id}`}>
                  [{t('会员', 'Member')}] {m.display_name} ({m.member_code}) {m.face_enrolled ? t('✓已录', '✓ Enrolled') : t('· 未录', '· Not Enrolled')}
                </option>
              ))}
              {(summary?.delegates || []).map((d) => (
                <option key={`d-${d.id}`} value={`delegate:${d.id}`}>
                  [{t('代表', 'Delegate')}] {d.display_name} ({d.member_code}) {d.face_enrolled ? t('✓已录', '✓ Enrolled') : t('· 未录', '· Not Enrolled')}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-2">
              {camActive && (
                <button
                  type="button"
                  disabled={busy || !enrollTarget}
                  onClick={() => void runOfficerEnroll()}
                  className="tc-btn tc-btn-secondary tc-btn-sm"
                >
                  {t('镜头补录此人人脸', 'Enroll via Camera')}
                </button>
              )}
              <label className={`tc-btn tc-btn-secondary tc-btn-sm ${busy || !enrollTarget ? 'pointer-events-none opacity-50' : 'cursor-pointer'}`}>
                <span>{t('上传照片补录此人人脸', 'Enroll via Photo')}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={busy || !enrollTarget}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void runOfficerEnroll(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {result && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-[12px] border p-4 text-sm font-semibold"
              style={{
                backgroundColor: result.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                borderColor: result.ok ? 'var(--success-border)' : 'var(--danger-border)',
                color: result.ok ? 'var(--success)' : 'var(--danger)',
              }}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <span>{result.message}</span>
              </div>
              {result.matched && (
                <div className="mt-1.5 text-xs" style={{ color: 'var(--text-primary)' }}>
                  {result.matched.name} · {result.matched.code} · {result.matched.affiliate || '-'}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right: QR Code Check-In Fallback + Live Attendance Logs */}
        <section className="flex flex-col gap-6 lg:col-span-6">
          <form onSubmit={runQrCheckIn} className="tc-card space-y-3 p-5">
            <div className="flex items-center gap-1.5 text-sm font-extrabold">
              <QrCode className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
              <span>{t('会员编号 / 二维码快速签到（备用通道）', 'QR / Member Code Quick Check-In')}</span>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                className="tc-input text-xs"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder={t('扫描红头船二维码或输入会员编号（如 TC27-M0001）', 'Scan QR URL or enter member code (e.g. TC27-M0001)')}
              />
              <button type="submit" disabled={busy || !qrInput.trim()} className="tc-btn tc-btn-primary tc-btn-sm shrink-0">
                {t('立即核验签到', 'Check In')}
              </button>
            </div>
          </form>

          <div className="tc-card flex flex-1 flex-col p-5">
            <h2 className="mb-3 text-base font-extrabold">
              {t('实时签到名录', 'Live Attendance Records')}（{logs.length}）
            </h2>
            <div className="flex-1 space-y-2 overflow-y-auto" style={{ maxHeight: '380px' }}>
              {loadingLogs && logs.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <RedHeadBoatLoader size="sm" label={t('加载中...', 'Loading logs...')} />
                </div>
              ) : logs.length === 0 ? (
                <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t('尚未有任何签到记录', 'No check-ins recorded yet')}
                </div>
              ) : (
                logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2.5 text-xs"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                  >
                    <div>
                      <div className="font-extrabold">
                        {log.display_name}{' '}
                        <span className="font-mono font-semibold" style={{ color: 'var(--brand-primary)' }}>
                          {log.member_code}
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-muted)' }}>
                        {log.affiliate_name ? <TranslatedText text={log.affiliate_name} showBadge={false} /> : '-'} ·{' '}
                        <TranslatedText text={log.session_name} showBadge={false} />
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold" style={{ color: 'var(--success)' }}>
                        {log.similarity_score ? `${(Number(log.similarity_score) * 100).toFixed(1)}%` : 'QR'}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {log.checked_in_at}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
