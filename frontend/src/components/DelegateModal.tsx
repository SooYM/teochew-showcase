import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, CheckCircle2, Copy, X } from 'lucide-react';
import { RedHeadBoatSpinner } from './AnimatedRedHeadBoat';
import type { BootstrapData, DelegateInput } from '../types';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { formatMalaysianIc, parseMalaysianIc } from '../utils/malaysianIc';
import { extractFaceDescriptorFromFile } from '../utils/faceDescriptor';
import { useLang } from '../context/LanguageContext';
import { FloatingInput } from './FloatingInput';
import { TranslatedText } from './TranslatedText';

export interface RoommateOption {
  name_zh: string;
  name_en?: string;
  accommodation_type: string;
  hotel_package: string;
  checkin_date?: string;
  checkout_date?: string;
  roommate_name?: string;
  source: 'batch' | 'club';
}

interface DelegateModalProps {
  open: boolean;
  index: number;
  initial: DelegateInput | null;
  firstDelegate: DelegateInput | null;
  catalog: BootstrapData['catalog'];
  roommateOptions?: RoommateOption[];
  onCancel: () => void;
  onSave: (delegate: DelegateInput) => void;
}

const FEATURED_EVENT_DETAILS: Record<string, { zh: string; en: string }> = {
  act_12: {
    zh: '宴会（A）· 6.30 P.M.（入席）/ 7.00 P.M.（准时开席）· Grand Ballroom, Sunway Resort Hotel, Level 15',
    en: 'Banquet (A) · 6.30 P.M. Seating / 7.00 P.M. Start · Grand Ballroom, Sunway Resort Hotel, Level 15',
  },
  act_16: {
    zh: '红头船大讲堂：AI · 2.00 P.M. · Lagoon 2, Sunway Resort Hotel, Level 15',
    en: 'Red-Head Boat Forum: AI · 2.00 P.M. · Lagoon 2, Sunway Resort Hotel, Level 15',
  },
  act_18: {
    zh: '宴会（B）· 6.30 P.M.（入席）/ 7.00 P.M.（准时开席）· Grand Ballroom, Sunway Resort Hotel, Level 15',
    en: 'Banquet (B) · 6.30 P.M. Seating / 7.00 P.M. Start · Grand Ballroom, Sunway Resort Hotel, Level 15',
  },
};

const PHONE_COUNTRY_CODES = [
  { code: '+60', label: '+60 马来西亚' },
  { code: '+65', label: '+65 新加坡' },
  { code: '+86', label: '+86 中国' },
  { code: '+66', label: '+66 泰国' },
  { code: '+62', label: '+62 印尼' },
  { code: '+673', label: '+673 文莱' },
  { code: '+852', label: '+852 香港' },
  { code: '+853', label: '+853 澳门' },
  { code: '+886', label: '+886 台湾' },
  { code: '+61', label: '+61 澳大利亚' },
  { code: '+44', label: '+44 英国' },
  { code: '+1', label: '+1 美加' },
  { code: '+81', label: '+81 日本' },
  { code: '+82', label: '+82 韩国' },
  { code: '+84', label: '+84 越南' },
  { code: '+63', label: '+63 菲律宾' },
  { code: '+64', label: '+64 新西兰' },
  { code: '+33', label: '+33 法国' },
  { code: '+49', label: '+49 德国' },
] as const;

const SORTED_DIAL_CODES = [...PHONE_COUNTRY_CODES].sort((a, b) => b.code.length - a.code.length);

function splitPhoneWithCode(rawPhone: string, idType: 'ic' | 'passport'): { code: string; local: string } {
  const trimmed = (rawPhone || '').trim();
  if (idType === 'ic') {
    if (!trimmed) return { code: '+60', local: '' };
    const withoutPrefix = trimmed.replace(/^\+?60[\s\-]*/, '');
    return { code: '+60', local: withoutPrefix };
  }
  if (!trimmed) return { code: '+65', local: '' };
  for (const item of SORTED_DIAL_CODES) {
    if (trimmed.startsWith(item.code)) {
      return {
        code: item.code,
        local: trimmed.slice(item.code.length).replace(/^[\s\-]+/, ''),
      };
    }
  }
  return { code: '+65', local: trimmed.replace(/^\+/, '') };
}

function combinePhoneWithCode(code: string, local: string): string {
  const cleaned = local.trim();
  if (!cleaned) return '';
  const normalizedLocal = code === '+60' ? cleaned.replace(/^0+/, '') : cleaned;
  return `${code} ${normalizedLocal || cleaned}`;
}

export function createEmptyDelegate(catalog: BootstrapData['catalog']): DelegateInput {
  const activities: Record<string, '参与' | '不参与'> = {};
  for (const act of catalog.activities) {
    activities[act.id] = '不参与';
  }
  const meals: Record<string, string> = {};
  for (const meal of catalog.meals) {
    meals[meal.id] = meal.options[0];
  }
  return {
    name_zh: '',
    name_en: '',
    gender: 'Male',
    id_type: 'ic',
    ic_number: '',
    phone: '',
    email: '',
    affiliate_position: '',
    convention_position: catalog.convention_positions[0] || '马潮联会常委',
    accommodation_type: catalog.accommodation_types[0] || '选择酒店住宿配套',
    hotel_package: catalog.hotel_packages[0]?.label || '',
    roommate_name: '',
    checkin_date: '2027-08-15',
    checkout_date: '2027-08-17',
    nights: 2,
    arrival_flight: '',
    arrival_date: '',
    arrival_time: '',
    departure_flight: '',
    departure_date: '',
    departure_time: '',
    activities,
    meals,
  };
}

export function computeNights(checkin: string, checkout: string): number {
  if (!checkin || !checkout) return 0;
  const d1 = new Date(`${checkin}T00:00:00Z`).getTime();
  const d2 = new Date(`${checkout}T00:00:00Z`).getTime();
  if (Number.isNaN(d1) || Number.isNaN(d2)) return 0;
  return Math.max(0, Math.round((d2 - d1) / 86400000));
}

function extractActivityTimeSlotKey(label: string): string | null {
  const m = label.match(/(\d+月\d+日)[^0-9]*?(\d{1,2})[.:](\d{2})\s*([AP])\.?M\.?/i);
  if (!m) return null;
  return `${m[1]}|${Number(m[2])}:${m[3]}${m[4].toUpperCase()}M`;
}

export function DelegateModal({
  open,
  index,
  initial,
  firstDelegate,
  catalog,
  roommateOptions = [],
  onCancel,
  onSave,
}: DelegateModalProps) {
  const { lang, t } = useLang();
  const [form, setForm] = useState<DelegateInput>(() => initial || createEmptyDelegate(catalog));
  const [phoneCode, setPhoneCode] = useState<string>(() =>
    splitPhoneWithCode(initial?.phone || '', initial?.id_type === 'passport' ? 'passport' : 'ic').code
  );
  const [phoneLocal, setPhoneLocal] = useState<string>(() =>
    splitPhoneWithCode(initial?.phone || '', initial?.id_type === 'passport' ? 'passport' : 'ic').local
  );
  const [error, setError] = useState('');
  const [faceBusy, setFaceBusy] = useState(false);
  const [roommateListOpen, setRoommateListOpen] = useState(false);
  useBodyScrollLock(open);

  const handleFacePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFaceBusy(true);
    try {
      const vec = await extractFaceDescriptorFromFile(file);
      setForm((prev) => ({ ...prev, face_descriptor: vec, face_enrolled: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('人像特征提取失败，请更换清晰正面照', 'Face extraction failed. Upload a clear front portrait.'));
    } finally {
      setFaceBusy(false);
      e.target.value = '';
    }
  };

  useEffect(() => {
    if (open) {
      const next = initial ? structuredClone(initial) : createEmptyDelegate(catalog);
      if (!next.id_type) next.id_type = 'ic';
      const split = splitPhoneWithCode(next.phone || '', next.id_type === 'passport' ? 'passport' : 'ic');
      setPhoneCode(split.code);
      setPhoneLocal(split.local);
      setForm(next);
      setRoommateListOpen(false);
      setError('');
    }
  }, [open, initial, catalog]);

  if (!open) return null;

  const isMalaysianIc = form.id_type === 'ic';
  const icInfo = isMalaysianIc && form.ic_number ? parseMalaysianIc(form.ic_number) : null;
  const isSelfManaged = form.accommodation_type === '住宿自理';
  const nights = isSelfManaged ? 0 : computeNights(form.checkin_date, form.checkout_date);

  const updateField = <K extends keyof DelegateInput>(key: K, value: DelegateInput[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'accommodation_type' && value === '住宿自理') {
        next.hotel_package = '';
        next.roommate_name = '';
        next.checkin_date = '';
        next.checkout_date = '';
        next.nights = 0;
        setRoommateListOpen(false);
      } else if (key === 'accommodation_type' && value !== '住宿自理') {
        if (value !== '与其他同行者共房') {
          next.roommate_name = '';
          setRoommateListOpen(false);
        }
        if (!next.hotel_package) next.hotel_package = catalog.hotel_packages[0]?.label || '';
        if (!next.checkin_date) next.checkin_date = '2027-08-15';
        if (!next.checkout_date) next.checkout_date = '2027-08-17';
        next.nights = computeNights(next.checkin_date, next.checkout_date);
      }
      if (key === 'checkin_date' || key === 'checkout_date') {
        next.nights = computeNights(next.checkin_date, next.checkout_date);
      }
      return next;
    });
  };

  const handleIdTypeChange = (nextType: 'ic' | 'passport') => {
    const nextCode = nextType === 'ic' ? '+60' : phoneCode === '+60' && !phoneLocal.trim() ? '+65' : phoneCode;
    setPhoneCode(nextCode);
    setForm((prev) => ({
      ...prev,
      id_type: nextType,
      ic_number: '',
      phone: combinePhoneWithCode(nextCode, phoneLocal),
    }));
  };

  const handlePhoneCodeChange = (nextCode: string) => {
    setPhoneCode(nextCode);
    setForm((prev) => ({
      ...prev,
      phone: combinePhoneWithCode(nextCode, phoneLocal),
    }));
  };

  const handlePhoneLocalChange = (nextLocal: string) => {
    const sanitized = nextLocal.replace(/[^0-9\-\s()]/g, '').slice(0, 18);
    setPhoneLocal(sanitized);
    setForm((prev) => ({
      ...prev,
      phone: combinePhoneWithCode(phoneCode, sanitized),
    }));
  };

  const handleIcInput = (raw: string) => {
    if (form.id_type === 'ic') {
      const formatted = formatMalaysianIc(raw);
      const parsed = parseMalaysianIc(formatted);
      setForm((prev) => ({
        ...prev,
        ic_number: formatted,
        gender: parsed.valid && parsed.gender ? parsed.gender : prev.gender,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        ic_number: raw.toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 24),
      }));
    }
  };

  const getConflictingActivities = (actId: string) => {
    const target = catalog.activities.find((a) => a.id === actId);
    if (!target) return [];
    const targetSlot = extractActivityTimeSlotKey(target.label);
    const targetGroup = target.exclusive_group || '';
    return catalog.activities.filter((other) => {
      if (other.id === actId) return false;
      if (targetGroup && other.exclusive_group === targetGroup) return true;
      if (targetSlot && extractActivityTimeSlotKey(other.label) === targetSlot) return true;
      return false;
    });
  };

  const setActivity = (actId: string, val: '参与' | '不参与') => {
    setForm((prev) => {
      const nextAct = { ...prev.activities, [actId]: val };
      if (val === '参与') {
        for (const conflict of getConflictingActivities(actId)) {
          nextAct[conflict.id] = '不参与';
        }
      }
      return { ...prev, activities: nextAct };
    });
  };

  const copyFromFirst = () => {
    if (!firstDelegate) return;
    setForm((prev) => ({
      ...prev,
      accommodation_type: firstDelegate.accommodation_type,
      hotel_package: firstDelegate.hotel_package,
      checkin_date: firstDelegate.checkin_date,
      checkout_date: firstDelegate.checkout_date,
      nights: firstDelegate.nights,
      arrival_flight: firstDelegate.arrival_flight,
      arrival_date: firstDelegate.arrival_date,
      arrival_time: firstDelegate.arrival_time,
      departure_flight: firstDelegate.departure_flight,
      departure_date: firstDelegate.departure_date,
      departure_time: firstDelegate.departure_time,
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name_zh.trim()) return setError(t('请填写中文全名', 'Please enter Chinese full name'));
    if (!form.name_en.trim()) return setError(t('请填写英文全名（与身份证/护照相同）', 'Please enter English full name (as per IC/Passport)'));

    let finalGender = form.gender;
    if (form.id_type === 'ic') {
      const parsed = parseMalaysianIc(form.ic_number);
      if (!parsed.valid || !parsed.gender) {
        return setError(parsed.error || t('请填写有效的马来西亚身份证号码（YYMMDD-XX-YYYY）', 'Please enter a valid Malaysian IC (YYMMDD-XX-YYYY)'));
      }
      finalGender = parsed.gender;
    } else {
      if (!/^[A-Z0-9\-]{5,24}$/.test(form.ic_number.trim())) {
        return setError(t('请填写有效的护照号码（5–24 位字母或数字）', 'Please enter a valid Passport No. (5–24 alphanumeric chars)'));
      }
    }

    const combinedPhone = combinePhoneWithCode(phoneCode, phoneLocal);
    if (!phoneLocal.trim() || combinedPhone.replace(/\D/g, '').length < 7) {
      return setError(t('请填写有效的手机号码', 'Please enter a valid mobile number'));
    }
    const cleanEmail = (form.email || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return setError(t('请填写有效的代表个人电邮（必填，用于代表登录后自动绑定资料）', 'Please enter a valid delegate email (required)'));
    }
    if (!isSelfManaged) {
      if (!form.hotel_package) return setError(t('请选择酒店配套', 'Please select a hotel package'));
      if (!form.checkin_date || !form.checkout_date) return setError(t('请选择入住与退房日期', 'Please select check-in and check-out dates'));
      if (form.checkout_date < form.checkin_date) return setError(t('退房日期不能早于入住日期', 'Check-out date cannot be earlier than check-in'));
    }

    onSave({
      ...form,
      name_zh: form.name_zh.trim(),
      name_en: form.name_en.trim(),
      ic_number: form.ic_number.trim(),
      gender: finalGender,
      phone: combinedPhone,
      email: (form.email || '').trim().toLowerCase(),
      affiliate_position: form.affiliate_position.trim(),
      nights,
    });
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delegate-modal-title"
    >
      <div
        className="tc-panel tc-chat-dialog mono-modal-in flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Modal Header */}
        <div
          className="flex items-center justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <div>
            <h3 id="delegate-modal-title" className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
              {initial
                ? t(`编辑代表（${index + 1}）资料`, `Edit Delegate #${index + 1}`)
                : t(`添加报名代表（${index + 1}）`, `Add Delegate #${index + 1}`)}
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t(
                '请完整填写【B】报名代表个人资料、住宿、航班、大会活动（含接风宴、周年晚宴及红头船大讲堂）与膳食安排',
                'Complete delegate personal details, accommodation, flights, convention activities, and meal preferences.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="tc-btn tc-btn-secondary tc-btn-sm !p-2"
            aria-label={t('关闭窗口', 'Close modal')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSave} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
            {error && (
              <div
                className="rounded-[10px] border px-4 py-2.5 text-sm font-medium"
                style={{
                  backgroundColor: 'var(--danger-soft)',
                  borderColor: 'var(--danger-border)',
                  color: 'var(--danger)',
                }}
              >
                {error}
              </div>
            )}

            {firstDelegate && index > 0 && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-4 py-2.5"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  borderColor: 'var(--warning-border)',
                  color: 'var(--warning)',
                }}
              >
                <span className="text-xs font-medium">
                  {t(
                    `可一键沿用首位代表（${firstDelegate.name_zh}）的住宿与航班信息`,
                    `Copy accommodation & flight details from Delegate #1 (${firstDelegate.name_zh})`
                  )}
                </span>
                <button
                  type="button"
                  onClick={copyFromFirst}
                  className="tc-btn tc-btn-secondary tc-btn-sm"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {t('与首位相同', 'Copy from #1')}
                </button>
              </div>
            )}

            {/* 1-7: Personal & Position Details */}
            <div>
              <h4 className="mb-3 text-sm font-bold" style={{ color: 'var(--brand-primary)' }}>
                {t('一、基本个人资料（1–7）', '1. Personal & Role Details (1–7)')}
              </h4>
              <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
                <FloatingInput
                  label={t('（1）中文全名', '(1) Full Chinese Name')}
                  requiredMark
                  value={form.name_zh}
                  onChange={(e) => updateField('name_zh', e.target.value)}
                  required
                />
                <FloatingInput
                  label={t('（2）英文全名（Same as IC / Passport）', '(2) Full English Name (Same as IC / Passport)')}
                  requiredMark
                  value={form.name_en}
                  onChange={(e) => updateField('name_en', e.target.value)}
                  required
                />

                {/* Nationality / ID Type Selector */}
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold">
                    {t('国籍 / 证件类型', 'Nationality / ID Type')} <span className="text-red-500">*</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleIdTypeChange('ic')}
                      className={`tc-btn tc-btn-sm ${isMalaysianIc ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                    >
                      {t('马来西亚公民（身份证 IC）', 'Malaysian Citizen (NRIC)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleIdTypeChange('passport')}
                      className={`tc-btn tc-btn-sm ${!isMalaysianIc ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                    >
                      {t('非马来西亚公民（护照 Passport）', 'Non-Malaysian (Passport)')}
                    </button>
                  </div>
                </div>

                {/* ID Number (Malaysian IC with auto-format & state code, or Passport) */}
                <div>
                  <FloatingInput
                    label={
                      isMalaysianIc
                        ? t('（4）身份证号码（YYMMDD-XX-YYYY）', '(4) Malaysian IC No. (YYMMDD-XX-YYYY)')
                        : t('（4）护照号码（Passport No.）', '(4) Passport Number')
                    }
                    requiredMark
                    className="font-mono"
                    value={form.ic_number}
                    onChange={(e) => handleIcInput(e.target.value)}
                    maxLength={isMalaysianIc ? 14 : 24}
                    required
                  />
                  {isMalaysianIc && icInfo && (
                    <div
                      className="mt-1 px-1 text-xs font-semibold"
                      style={{ color: icInfo.valid ? 'var(--success)' : 'var(--danger)' }}
                    >
                      {icInfo.valid
                        ? t(
                            `州属：${icInfo.state} · 性别已自动识别：${icInfo.gender === 'Female' ? 'Female（女，末位双数）' : 'Male（男，末位单数）'}`,
                            `State: ${icInfo.state} · Auto Gender: ${icInfo.gender}`
                          )
                        : icInfo.error}
                    </div>
                  )}
                </div>

                {/* Gender (Auto-extracted for Malaysian IC, manual for Passport) */}
                <div>
                  {isMalaysianIc ? (
                    <FloatingInput
                      label={t('（3）性别（由身份证末位自动识别）', '(3) Gender (Auto from IC)')}
                      className="font-semibold"
                      value={
                        icInfo?.valid && icInfo.gender
                          ? icInfo.gender === 'Female'
                            ? t('Female（女）', 'Female')
                            : t('Male（男）', 'Male')
                          : t('请输入完整身份证自动识别', 'Enter full IC to auto-detect')
                      }
                      disabled
                    />
                  ) : (
                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        {t('（3）性别', '(3) Gender')} <span className="text-red-500">*</span>
                      </label>
                      <select
                        className="tc-input"
                        value={form.gender}
                        onChange={(e) => updateField('gender', e.target.value as 'Male' | 'Female')}
                      >
                        <option value="Male">{t('Male（男）', 'Male')}</option>
                        <option value="Female">{t('Female（女）', 'Female')}</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-stretch gap-2">
                    {isMalaysianIc ? (
                      <div
                        className="tc-input flex !w-[88px] shrink-0 items-center justify-center font-mono text-xs font-bold"
                        style={{
                          width: '88px',
                          backgroundColor: 'var(--bg-soft)',
                          color: 'var(--text-secondary)',
                        }}
                        title={t('马来西亚身份证自动锁定区号 +60', 'Malaysian IC locks country code +60')}
                      >
                        +60 MY
                      </div>
                    ) : (
                      <select
                        aria-label={t('国际电话区号', 'Country Dial Code')}
                        className="tc-input !w-[144px] shrink-0 !px-2.5 text-xs font-semibold"
                        style={{ width: '144px' }}
                        value={phoneCode}
                        onChange={(e) => handlePhoneCodeChange(e.target.value)}
                      >
                        {PHONE_COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="min-w-0 flex-1">
                      <FloatingInput
                        label={
                          isMalaysianIc
                            ? t('（5）手机号码（如 12-3456789）', '(5) Mobile Number (e.g. 12-3456789)')
                            : t('（5）手机号码', '(5) Mobile Number')
                        }
                        requiredMark
                        value={phoneLocal}
                        onChange={(e) => handlePhoneLocalChange(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                </div>
                <FloatingInput
                  type="email"
                  label={t('（5b）个人电邮（如 name@example.com）', '(5b) Personal Email (e.g. name@example.com)')}
                  requiredMark
                  value={form.email || ''}
                  onChange={(e) => updateField('email', e.target.value)}
                  required
                />
                <FloatingInput
                  label={t('（6）属会职位（如 会长 / 总务）', '(6) Association Position (e.g. President)')}
                  value={form.affiliate_position}
                  onChange={(e) => updateField('affiliate_position', e.target.value)}
                />
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">
                    {t('（7）大会职位', '(7) Convention Position')} <span className="text-red-500">*</span>
                  </label>
                  <select
                    className="tc-input"
                    value={form.convention_position}
                    onChange={(e) => updateField('convention_position', e.target.value)}
                  >
                    {catalog.convention_positions.map((pos, idx) => (
                      <option key={pos} value={pos}>
                        ({idx + 1}) {pos}
                        {pos === '大会列席代表' ? t('（需缴报名费 RM150）', ' (RM150 Observer Fee)') : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Optional Facial Recognition Enrollment Photo during Registration */}
                <div
                  className="rounded-[12px] border p-3.5 sm:col-span-2"
                  style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold">
                        {t(
                          '人脸识别签到人像照（选填 · 亦可登录后于个人中心补录）',
                          'Facial Check-In Portrait Photo (Optional · Can enroll later in Member Hub)'
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {t(
                          '上传代表正面清晰照后自动提取 64 维人脸特征，大会现场签到专员可直接刷脸签到。',
                          'Upload a clear front face portrait to extract a 64-D facial descriptor for on-site check-in.'
                        )}
                      </div>
                    </div>
                    <label className="tc-btn tc-btn-secondary tc-btn-sm cursor-pointer">
                      {faceBusy ? <RedHeadBoatSpinner className="h-4 w-4" /> : <Camera className="h-3.5 w-3.5" />}
                      <span>
                        {faceBusy
                          ? t('正在提取特征...', 'Extracting...')
                          : form.face_enrolled || form.face_descriptor
                            ? t('重新上传人像照', 'Replace Portrait')
                            : t('上传代表人像照', 'Upload Portrait')}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={faceBusy}
                        onChange={handleFacePhotoUpload}
                      />
                    </label>
                  </div>
                  {(form.face_enrolled || form.face_descriptor) && (
                    <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--success)' }}>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{t('已成功提取人脸特征（提交报名后生效）', 'Face descriptor extracted (active after submit)')}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 8-12: Accommodation & Hotel */}
            <div
              className="rounded-[12px] border p-4"
              style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
            >
              <h4 className="mb-3 text-sm font-bold" style={{ color: 'var(--brand-primary)' }}>
                {t('二、住宿与酒店安排（8–12）', '2. Accommodation & Hotel (8–12)')}
              </h4>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">
                    {t('（8）住宿', '(8) Accommodation')} <span className="text-red-500">*</span>
                  </label>
                  <select
                    className="tc-input"
                    value={form.accommodation_type}
                    onChange={(e) => updateField('accommodation_type', e.target.value)}
                  >
                    {catalog.accommodation_types.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                        {opt === '住宿自理'
                          ? t('（无需填写酒店配套、入住日期、退房日期）', ' (No hotel package/dates needed)')
                          : opt === '与其他同行者共房'
                            ? t('（RM0 · 与同房代表合住，不重复收费）', ' (RM0 · Shared room, no extra room charge)')
                            : ''}
                      </option>
                    ))}
                  </select>
                  {form.accommodation_type === '与其他同行者共房' ? (
                    <p
                      className="mt-1.5 rounded-[8px] border px-2.5 py-1.5 text-[11px] font-semibold"
                      style={{
                        borderColor: 'var(--success-border)',
                        backgroundColor: 'var(--success-soft)',
                        color: 'var(--success)',
                      }}
                    >
                      {t(
                        '✓ 此选项房费为 RM 0.00（由同房代表统一支付整间房费，系统不会重复收费）。',
                        '✓ Billed RM 0.00 — covered by your roommate’s full-room booking with zero double charge.'
                      )}
                    </p>
                  ) : form.accommodation_type !== '住宿自理' && /A2|B2|twin|双床/i.test(form.hotel_package || '') ? (
                    <p
                      className="mt-1.5 rounded-[8px] border px-2.5 py-1.5 text-[11px] font-semibold"
                      style={{
                        borderColor: 'var(--accent-gold-border, var(--border-strong))',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {t(
                        '提示：Twin 双床房按整间房计费，系统会自动将每 2 位同晚入住双床房的代表合并为 1 间房，不会重复收取 2 间房费。',
                        'Note: Twin rooms are priced per full room. The system automatically pairs every 2 guests per night into 1 room to prevent double charging.'
                      )}
                    </p>
                  ) : null}
                </div>

                {!isSelfManaged && (
                  <>
                    {/* Unified Searchable Same-Club Roommate Combobox (greyed out until "与其他同行者共房" is selected) */}
                    {(() => {
                      const isSharedRoom = form.accommodation_type === '与其他同行者共房';
                      const selfNameClean = (form.name_zh || '').trim();
                      const allClubOptions = roommateOptions.filter(
                        (r) => r.name_zh.trim() !== '' && r.name_zh.trim() !== selfNameClean
                      );
                      const typed = (form.roommate_name || '').trim();
                      const q = typed.toLowerCase();
                      const matchedOptions = q
                        ? allClubOptions.filter((r) =>
                            `${r.name_zh} ${r.name_en || ''} ${r.hotel_package || ''}`.toLowerCase().includes(q)
                          )
                        : allClubOptions;
                      const exactMatch = q
                        ? allClubOptions.find(
                            (r) =>
                              r.name_zh.trim().toLowerCase() === q ||
                              (r.name_en || '').trim().toLowerCase() === q
                          )
                        : undefined;

                      const applyRoommatePick = (picked: RoommateOption) => {
                        setForm((prev) => {
                          const next: DelegateInput = { ...prev, roommate_name: picked.name_zh };
                          if (picked.hotel_package) next.hotel_package = picked.hotel_package;
                          if (picked.checkin_date) next.checkin_date = picked.checkin_date;
                          if (picked.checkout_date) next.checkout_date = picked.checkout_date;
                          next.nights = computeNights(next.checkin_date, next.checkout_date);
                          return next;
                        });
                        setRoommateListOpen(false);
                      };

                      return (
                        <div className={`relative sm:col-span-2 transition-opacity ${isSharedRoom ? 'opacity-100' : 'opacity-55'}`}>
                          <label className="mb-1 block text-xs font-semibold">
                            {t(
                              '同房代表（直接输入姓名自动匹配同属会名单 · 任选一方付款即可）',
                              'Roommate (Type name to auto-match same association · Either party can pay)'
                            )}
                            {isSharedRoom && (
                              <span className="ml-1 text-[11px] font-bold" style={{ color: 'var(--brand-primary)' }}>
                                {t('建议指定', 'Recommended')}
                              </span>
                            )}
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              className={`tc-input !pr-20 ${!isSharedRoom ? 'cursor-not-allowed' : ''}`}
                              disabled={!isSharedRoom}
                              value={isSharedRoom ? form.roommate_name || '' : ''}
                              onFocus={() => {
                                if (isSharedRoom) setRoommateListOpen(true);
                              }}
                              onBlur={() => {
                                window.setTimeout(() => setRoommateListOpen(false), 160);
                              }}
                              onChange={(e) => {
                                const val = e.target.value;
                                const cleanLow = val.trim().toLowerCase();
                                const autoHit = cleanLow
                                  ? allClubOptions.find(
                                      (r) =>
                                        r.name_zh.trim().toLowerCase() === cleanLow ||
                                        (r.name_en || '').trim().toLowerCase() === cleanLow
                                    )
                                  : undefined;
                                setForm((prev) => {
                                  const next: DelegateInput = {
                                    ...prev,
                                    roommate_name: autoHit ? autoHit.name_zh : val,
                                  };
                                  if (autoHit) {
                                    if (autoHit.hotel_package) next.hotel_package = autoHit.hotel_package;
                                    if (autoHit.checkin_date) next.checkin_date = autoHit.checkin_date;
                                    if (autoHit.checkout_date) next.checkout_date = autoHit.checkout_date;
                                    next.nights = computeNights(next.checkin_date, next.checkout_date);
                                  }
                                  return next;
                                });
                                setRoommateListOpen(true);
                              }}
                              placeholder={
                                !isSharedRoom
                                  ? t('请先在上方选择「与其他同行者共房」后指定同房代表', 'Select "Sharing Room with Companion" above first')
                                  : t('直接输入同房代表姓名自动匹配（如：戴佳颖）…', 'Type roommate name to auto-match...')
                              }
                              aria-label={t('同房代表', 'Roommate')}
                            />
                            {isSharedRoom && (
                              <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
                                {typed && (
                                  <button
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                      updateField('roommate_name', '');
                                      setRoommateListOpen(true);
                                    }}
                                    className="rounded-full px-1.5 py-0.5 text-[11px] font-bold hover:opacity-80"
                                    style={{ backgroundColor: 'var(--bg-soft)', color: 'var(--text-muted)' }}
                                    aria-label={t('清除', 'Clear')}
                                  >
                                    ×
                                  </button>
                                )}
                                <span className="text-[10px] font-bold" style={{ color: exactMatch ? 'var(--success)' : 'var(--text-muted)' }}>
                                  {exactMatch ? '✓ 已匹配' : `${matchedOptions.length}/${allClubOptions.length}`}
                                </span>
                              </div>
                            )}
                          </div>

                          {isSharedRoom && roommateListOpen && matchedOptions.length > 0 && !exactMatch && (
                            <div
                              className="mt-1 max-h-48 overflow-y-auto rounded-[12px] border p-1 shadow-lg"
                              style={{
                                borderColor: 'var(--accent-gold-border, var(--border-strong))',
                                backgroundColor: 'var(--bg-surface)',
                              }}
                            >
                              {matchedOptions.slice(0, 25).map((opt) => {
                                const pkgShort = opt.hotel_package ? opt.hotel_package.split('-')[0] : '';
                                const isPayer =
                                  opt.accommodation_type === '选择酒店住宿配套' ||
                                  opt.accommodation_type === '已线上预订酒店';
                                return (
                                  <button
                                    key={`${opt.source}-${opt.name_zh}`}
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => applyRoommatePick(opt)}
                                    className="flex w-full items-center justify-between gap-2 rounded-[8px] px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--bg-hover)]"
                                    style={{ color: 'var(--text-primary)' }}
                                  >
                                    <span className="truncate font-bold">
                                      {opt.name_zh}
                                      {opt.name_en ? ` (${opt.name_en})` : ''}
                                    </span>
                                    <span className="shrink-0 text-[11px] font-semibold" style={{ color: isPayer ? 'var(--success)' : 'var(--text-muted)' }}>
                                      {pkgShort ? `${pkgShort} · ` : ''}
                                      {isPayer ? t('已订房/付款方', 'Room Payer') : t('共房免付', 'Sharing RM0')}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {isSharedRoom && exactMatch && (
                            <p className="mt-1 text-[11px] font-semibold" style={{ color: 'var(--success)' }}>
                              {t(
                                `✓ 已自动匹配同属会代表「${exactMatch.name_zh}」并同步房型与入住退房日期`,
                                `✓ Auto-matched "${exactMatch.name_zh}" and synced room package & stay dates`
                              )}
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold">
                        {t('（9）酒店配套（Check-in 4 p.m. / Check-out 12 p.m.）', '(9) Hotel Package (Check-in 4 p.m. / Check-out 12 p.m.)')}
                        <span className="text-red-500"> *</span>
                      </label>
                      <select
                        className="tc-input"
                        value={form.hotel_package}
                        onChange={(e) => updateField('hotel_package', e.target.value)}
                      >
                        {catalog.hotel_packages.map((pkg) => (
                          <option key={pkg.code} value={pkg.label}>
                            {pkg.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        {t('（10）入住日期', '(10) Check-in Date')} <span className="text-red-500">*</span>
                      </label>
                      <select
                        className="tc-input"
                        value={form.checkin_date}
                        onChange={(e) => updateField('checkin_date', e.target.value)}
                      >
                        {Object.entries(catalog.checkin_dates).map(([val, label]) => (
                          <option key={val} value={val}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        {t('（11）退房日期', '(11) Check-out Date')} <span className="text-red-500">*</span>
                      </label>
                      <select
                        className="tc-input"
                        value={form.checkout_date}
                        onChange={(e) => updateField('checkout_date', e.target.value)}
                      >
                        {Object.entries(catalog.checkout_dates).map(([val, label]) => (
                          <option key={val} value={val}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold">
                        {t('（12）天数（晚）（自动计算）', '(12) Total Nights (Auto-calculated)')}
                      </label>
                      <input className="tc-input font-semibold" value={t(`${nights} 晚`, `${nights} night(s)`)} disabled />
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* 13: Flight Information */}
            <div>
              <h4 className="mb-3 text-sm font-bold" style={{ color: 'var(--brand-primary)' }}>
                {t('三、（13）航班资料（选填）', '3. (13) Flight Information (Optional)')}
              </h4>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="flex items-end">
                  <FloatingInput
                    label={t('抵达 · 班机编号（如 MH1234）', 'Arrival · Flight No. (e.g. MH1234)')}
                    value={form.arrival_flight}
                    onChange={(e) => updateField('arrival_flight', e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">{t('抵达 · 抵达日期', 'Arrival · Date')}</label>
                  <input
                    type="date"
                    className="tc-input"
                    value={form.arrival_date}
                    onChange={(e) => updateField('arrival_date', e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">{t('抵达 · 抵达时间', 'Arrival · Time')}</label>
                  <input
                    type="time"
                    className="tc-input"
                    value={form.arrival_time}
                    onChange={(e) => updateField('arrival_time', e.target.value)}
                  />
                </div>
                <div className="flex items-end">
                  <FloatingInput
                    label={t('回程 · 班机编号（如 MH1235）', 'Departure · Flight No. (e.g. MH1235)')}
                    value={form.departure_flight}
                    onChange={(e) => updateField('departure_flight', e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">{t('回程 · 回程日期', 'Departure · Date')}</label>
                  <input
                    type="date"
                    className="tc-input"
                    value={form.departure_date}
                    onChange={(e) => updateField('departure_date', e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">{t('回程 · 回程时间', 'Departure · Time')}</label>
                  <input
                    type="time"
                    className="tc-input"
                    value={form.departure_time}
                    onChange={(e) => updateField('departure_time', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* 14: 18 Activities (includes Banquet A, Banquet B, Forum AI unified) */}
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold" style={{ color: 'var(--brand-primary)' }}>
                  {t(
                    '四、（14）活动安排（18 项 · 含接风宴、红头船大讲堂、周年晚宴）',
                    '4. (14) Programme & Activities (18 Items · incl. Banquets & AI Forum)'
                  )}
                </h4>
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t(
                    '注：半日游（A）与半日游（B）每人只限选择其一（免收费）',
                    'Note: Half-Day Tour (A) and (B) are mutually exclusive (Complimentary)'
                  )}
                </span>
              </div>
              <div className="space-y-2">
                {catalog.activities.map((act) => {
                  const val = form.activities[act.id] || '不参与';
                  const featuredDetail = FEATURED_EVENT_DETAILS[act.id];
                  return (
                    <div
                      key={act.id}
                      className="flex flex-col justify-between gap-2 rounded-[10px] border px-3.5 py-2.5 sm:flex-row sm:items-center"
                      style={{
                        borderColor: featuredDetail ? 'var(--brand-primary)' : 'var(--border-default)',
                        backgroundColor: featuredDetail ? 'var(--brand-primary-soft)' : 'var(--bg-soft)',
                      }}
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs leading-relaxed sm:text-sm" style={{ color: 'var(--text-primary)' }}>
                          {featuredDetail && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                              style={{ backgroundColor: 'var(--brand-primary)' }}
                            >
                              {t('重点活动', 'Featured')}
                            </span>
                          )}
                          <span>
                            ({act.seq}) <TranslatedText text={act.label} showBadge={false} />
                          </span>
                        </div>
                        {featuredDetail && (
                          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--brand-primary-on-soft)' }}>
                            {lang === 'en' ? featuredDetail.en : featuredDetail.zh}
                          </div>
                        )}
                        {(() => {
                          const conflicts = getConflictingActivities(act.id);
                          if (conflicts.length === 0) return null;
                          const joinedConflict = conflicts.find((c) => form.activities[c.id] === '参与');
                          return (
                            <div
                              className="mt-0.5 text-[11px] font-semibold"
                              style={{ color: joinedConflict ? 'var(--warning)' : 'var(--text-muted)' }}
                            >
                              {joinedConflict
                                ? t(
                                    `同时段冲突：已选择 (${joinedConflict.seq})，点击「参与」将自动取消 (${joinedConflict.seq})`,
                                    `Same time slot as (#${joinedConflict.seq}); clicking Join will switch automatically`
                                  )
                                : t(
                                    `同时段仅限择一参与（与 (${conflicts.map((c) => c.seq).join(' / ')}) 同一时段）`,
                                    `Mutually exclusive same-time slot with #${conflicts.map((c) => c.seq).join(' / ')}`
                                  )}
                            </div>
                          );
                        })()}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {(['参与', '不参与'] as const).map((opt) => {
                          const active = val === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setActivity(act.id, opt)}
                              className="rounded-full border px-3 py-1 text-xs font-semibold transition-colors"
                              style={{
                                backgroundColor: active
                                  ? opt === '参与'
                                    ? 'var(--brand-primary)'
                                    : 'var(--bg-hover)'
                                  : 'var(--bg-surface)',
                                borderColor: active
                                  ? opt === '参与'
                                    ? 'var(--brand-primary)'
                                    : 'var(--border-strong)'
                                  : 'var(--border-default)',
                                color: active
                                  ? opt === '参与'
                                    ? '#ffffff'
                                    : 'var(--text-primary)'
                                  : 'var(--text-muted)',
                                cursor: 'pointer',
                              }}
                            >
                              {opt === '参与' ? t('参与', 'Join') : t('不参与', 'Skip')}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 15: 5 Meals */}
            <div>
              <h4 className="mb-3 text-sm font-bold" style={{ color: 'var(--brand-primary)' }}>
                {t('五、（15）膳食安排', '5. (15) Meal Preferences')}
              </h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {catalog.meals.map((meal, idx) => (
                  <div key={meal.id}>
                    <label className="mb-1 block text-xs font-semibold">
                      ({idx + 1}) <TranslatedText text={meal.label} showBadge={false} />
                    </label>
                    <select
                      className="tc-input"
                      value={form.meals[meal.id] || meal.options[0]}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          meals: { ...prev.meals, [meal.id]: e.target.value },
                        }))
                      }
                    >
                      {meal.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Modal Footer: Secondary before Primary */}
          <div
            className="flex items-center justify-end gap-3 border-t px-5 py-3.5"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
          >
            <button type="button" onClick={onCancel} className="tc-btn tc-btn-secondary">
              {t('取消', 'Cancel')}
            </button>
            <button type="submit" className="tc-btn tc-btn-primary">
              {t('确认保存代表资料', 'Save Delegate')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
