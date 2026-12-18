import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  CopyPlus,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Layers,
  Lock,
  LogIn,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiGet, apiPostMultipart } from '../services/api';
import type { BootstrapData, ConventionRegistration, DelegateInput, RegistrationReceipt } from '../types';
import { ConventionBanner } from '../components/ConventionBanner';
import { EditableText } from '../components/EditableText';
import { RedHeadBoatSpinner } from '../components/AnimatedRedHeadBoat';
import { DelegateModal, computeNights, type RoommateOption } from '../components/DelegateModal';
import { FloatingInput, FloatingTextarea } from '../components/FloatingInput';
import { PublicShowcaseSections } from '../components/PublicShowcaseSections';
import { Reveal } from '../components/Reveal';
import { TranslatedText } from '../components/TranslatedText';
import { useLang } from '../context/LanguageContext';
import { useMember } from '../context/MemberContext';
import { useAuth } from '../context/AuthContext';
import { downloadDelegateTemplate, parseDelegatesCsv } from '../utils/bulkCsv';
import { scanBankSlipAmount } from '../utils/receiptOcr';
import { subscribeLiveSync } from '../utils/liveSync';

interface PendingReceipt {
  file: File;
  previewUrl: string | null;
  isImage: boolean;
  ocrBusy: boolean;
  amountRm: number | null;
  rawText: string;
  note: string;
}

interface ConventionRegisterPageProps {
  bootstrap: BootstrapData;
  onNavigate: (path: string) => void;
  embedded?: boolean;
  initialEditToken?: string | null;
  initialEditDelegateId?: number | null;
  onEditDelegateOpened?: () => void;
}

export function ConventionRegisterPage({
  bootstrap,
  onNavigate,
  embedded = false,
  initialEditToken = null,
  initialEditDelegateId = null,
  onEditDelegateOpened,
}: ConventionRegisterPageProps) {
  const { t } = useLang();
  const { member, loading: memberLoading } = useMember();
  const { user: staff, loading: staffLoading } = useAuth();
  const isAuthenticated = member !== null || staff !== null;
  const registrationOpen = (bootstrap.settings.registration_open ?? '1') === '1';

  const tokenParam = useMemo(() => {
    if (initialEditToken && initialEditToken.trim() !== '') {
      return initialEditToken.trim();
    }
    const params = new URLSearchParams(window.location.search);
    return (params.get('r') || params.get('edit') || '').trim();
  }, [initialEditToken]);

  const [mode, setMode] = useState<'new' | 'edit' | 'invite'>('new');
  const [editToken, setEditToken] = useState('');
  const [editingRefNo, setEditingRefNo] = useState('');
  const [tokenError, setTokenError] = useState('');
  const [myBatches, setMyBatches] = useState<ConventionRegistration[]>([]);
  const [batchesLoading, setBatchesLoading] = useState(false);

  // Section A
  const [affiliateId, setAffiliateId] = useState<string>('');
  const [affiliateName, setAffiliateName] = useState('');
  const [clubRoommates, setClubRoommates] = useState<RoommateOption[]>([]);
  const [contactNameZh, setContactNameZh] = useState('');
  const [contactNameEn, setContactNameEn] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');

  // Section B (Bulk Representative Registration)
  const [delegates, setDelegates] = useState<DelegateInput[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [bulkNotice, setBulkNotice] = useState<{ text: string; warnings: string[] } | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  // Section D & Remarks (Append-only multi-receipt with OCR amount scanning — cannot remove uploaded receipts)
  const [pendingReceipts, setPendingReceipts] = useState<PendingReceipt[]>([]);
  const [savedReceipts, setSavedReceipts] = useState<RegistrationReceipt[]>([]);
  const [receiptLightbox, setReceiptLightbox] = useState<{ url: string; name: string; subtitle?: string } | null>(null);
  const [remarks, setRemarks] = useState('');

  // Submit state
  const [tcAccepted, setTcAccepted] = useState(false);
  const [bankCopied, setBankCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [completed, setCompleted] = useState<{
    registration: ConventionRegistration;
    editUrl: string;
    mode: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const applyMemberDefaults = useCallback(() => {
    if (!member) return;
    const affName = (member.affiliate_name || '').trim();
    if (affName) {
      const matched = bootstrap.affiliates.find((a) => a.name_zh === affName);
      setAffiliateId(matched ? String(matched.id) : '__custom__');
      setAffiliateName(affName);
    }
    setContactNameZh(member.display_name || '');
    setContactNameEn(member.name_en || '');
    setContactPhone(member.phone || '');
    setContactEmail(member.email || '');
  }, [member, bootstrap.affiliates]);

  const loadBatchIntoForm = (r: ConventionRegistration, scrollSelector = '[data-tour="section-a"]') => {
    setCompleted(null);
    setSubmitError('');
    setFieldErrors({});
    setMode('edit');
    setEditToken(r.edit_token);
    setEditingRefNo(r.reference_no);
    const matchedAff = r.affiliate_id
      ? String(r.affiliate_id)
      : bootstrap.affiliates.find((a) => a.name_zh === r.affiliate_name)?.id
        ? String(bootstrap.affiliates.find((a) => a.name_zh === r.affiliate_name)!.id)
        : r.affiliate_name
          ? '__custom__'
          : '';
    setAffiliateId(matchedAff);
    setAffiliateName(r.affiliate_name || '');
    setContactNameZh(r.contact_name_zh || '');
    setContactNameEn(r.contact_name_en || '');
    setContactPhone(r.contact_phone || '');
    setContactEmail(r.contact_email || '');
    setRemarks(r.remarks || '');
    setPendingReceipts([]);
    setSavedReceipts(r.receipts || []);
    setDelegates(
      (r.delegates || []).map((d) => ({
        ...d,
        id_type: d.id_type === 'passport' ? 'passport' : 'ic',
        email: d.email || '',
        affiliate_position: d.affiliate_position || '',
        hotel_package: d.hotel_package || '',
        roommate_name: d.roommate_name || '',
        checkin_date: d.checkin_date || '',
        checkout_date: d.checkout_date || '',
        arrival_flight: d.arrival_flight || '',
        arrival_date: d.arrival_date || '',
        arrival_time: d.arrival_time || '',
        departure_flight: d.departure_flight || '',
        departure_date: d.departure_date || '',
        departure_time: d.departure_time || '',
      }))
    );
    window.setTimeout(() => {
      document.querySelector(scrollSelector)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const [batchNotice, setBatchNotice] = useState('');

  const startNewBatch = () => {
    setCompleted(null);
    setSubmitError('');
    setFieldErrors({});
    setMode('new');
    setEditToken('');
    setEditingRefNo('');
    setDelegates([]);
    setPendingReceipts([]);
    setSavedReceipts([]);
    setRemarks('');
    setTcAccepted(false);
    applyMemberDefaults();
    if (typeof window !== 'undefined' && (window.location.search.includes('edit=') || window.location.search.includes('r='))) {
      const url = new URL(window.location.href);
      url.searchParams.delete('edit');
      url.searchParams.delete('r');
      window.history.replaceState({}, '', url.pathname + url.search);
    }
    setBatchNotice(t('已开启全新报名批次，请直接在下方添加本批次代表。', 'Started a fresh registration batch. Add delegates below.'));
    window.setTimeout(() => {
      const target = affiliateName.trim() ? '[data-tour="section-b"]' : '[data-tour="section-a"]';
      document.querySelector(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const loadMyBatches = useCallback(async () => {
    if (!isAuthenticated) {
      setMyBatches([]);
      return;
    }
    setBatchesLoading(true);
    try {
      const res = await apiGet<{ registrations: ConventionRegistration[] }>('/api/member/registrations');
      setMyBatches(res.registrations || []);
    } catch {
      // ignore
    } finally {
      setBatchesLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadMyBatches();
  }, [loadMyBatches]);

  useEffect(() => {
    if (member && !tokenParam && mode === 'new' && !affiliateName && !contactEmail) {
      applyMemberDefaults();
    }
  }, [member, tokenParam, mode, affiliateName, contactEmail, applyMemberDefaults]);

  // Real-time client-side within-batch duplicate check (mirrors backend DuplicateDelegateDetector)
  const withinBatchDuplicates = useMemo(() => {
    const warnings: string[] = [];
    const seenIds = new Map<string, number>();
    const seenNamePhone = new Map<string, number>();
    delegates.forEach((d, idx) => {
      const num = idx + 1;
      const normId = (d.ic_number || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      const rawDigits = (d.phone || '').replace(/\D+/g, '');
      const normPhone = rawDigits.startsWith('60') && rawDigits.length >= 10 ? '0' + rawDigits.slice(2) : rawDigits;
      const normZh = (d.name_zh || '').trim().replace(/\s+/g, ' ').toLowerCase();
      if (normId) {
        const first = seenIds.get(normId);
        if (first !== undefined) {
          warnings.push(`代表（${num}）${d.name_zh || d.name_en} 与代表（${first}）证件号（${d.ic_number}）重复`);
        } else {
          seenIds.set(normId, num);
        }
      }
      if (normZh && normPhone) {
        const key = `${normZh}|${normPhone}`;
        const first = seenNamePhone.get(key);
        if (first !== undefined) {
          warnings.push(`代表（${num}）${d.name_zh} 与代表（${first}）姓名与手机号重复`);
        } else {
          seenNamePhone.set(key, num);
        }
      }
    });
    return warnings;
  }, [delegates]);

  // Load existing registration or affiliate invite if ?r=<token> present
  useEffect(() => {
    if (!tokenParam) return;
    let active = true;
    apiGet<{
      mode: 'new' | 'edit' | 'invite';
      registration: ConventionRegistration | null;
      affiliate: { id: number; name_zh: string; default_email?: string | null } | null;
    }>(`/api/public/registration?r=${encodeURIComponent(tokenParam)}`)
      .then((res) => {
        if (!active) return;
        setMode(res.mode);
        if (res.mode === 'edit' && res.registration) {
          const r = res.registration;
          setEditToken(r.edit_token);
          setEditingRefNo(r.reference_no || '');
          setAffiliateId(r.affiliate_id ? String(r.affiliate_id) : '');
          setAffiliateName(r.affiliate_name || '');
          setContactNameZh(r.contact_name_zh || '');
          setContactNameEn(r.contact_name_en || '');
          setContactPhone(r.contact_phone || '');
          setContactEmail(r.contact_email || '');
          setRemarks(r.remarks || '');
          setSavedReceipts(r.receipts || []);
          setDelegates(
            (r.delegates || []).map((d) => ({
              ...d,
              id_type: d.id_type === 'passport' ? 'passport' : 'ic',
              email: d.email || '',
              affiliate_position: d.affiliate_position || '',
              hotel_package: d.hotel_package || '',
              checkin_date: d.checkin_date || '',
              checkout_date: d.checkout_date || '',
              arrival_flight: d.arrival_flight || '',
              arrival_date: d.arrival_date || '',
              arrival_time: d.arrival_time || '',
              departure_flight: d.departure_flight || '',
              departure_date: d.departure_date || '',
              departure_time: d.departure_time || '',
            }))
          );
        } else if (res.mode === 'invite' && res.affiliate) {
          setAffiliateId(String(res.affiliate.id));
          setAffiliateName(res.affiliate.name_zh);
          if (res.affiliate.default_email) {
            setContactEmail(res.affiliate.default_email);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setTokenError(err instanceof Error ? err.message : '无法加载原报名记录');
      });
    return () => {
      active = false;
    };
  }, [tokenParam]);

  // Auto-open the specific delegate's detail modal when navigated from a matched delegate card
  useEffect(() => {
    if (!initialEditDelegateId || !editToken || delegates.length === 0) return;
    if (tokenParam && editToken !== tokenParam) return;
    const idx = delegates.findIndex((d) => Number(d.id) === Number(initialEditDelegateId));
    if (idx >= 0) {
      setEditingIndex(idx);
      setModalOpen(true);
      onEditDelegateOpened?.();
    }
  }, [initialEditDelegateId, delegates, editToken, tokenParam, onEditDelegateOpened]);

  // Live Section C calculation
  const summary = useMemo(() => {
    let central = 0;
    let youth = 0;
    let women = 0;
    let observers = 0;
    let banquetACount = 0;
    let banquetBCount = 0;
    let forumAiCount = 0;
    const nightsByCode: Record<string, number> = {};
    const twinGuestsByDate: Record<string, Record<string, number>> = {};
    for (const pkg of bootstrap.catalog.hotel_packages) {
      nightsByCode[pkg.code] = 0;
    }

    const isTwinPkg = (code: string, label: string) =>
      code === 'A2' || code === 'B2' || /twin|双床/i.test(label);

    const expandNightKeys = (checkin?: string, checkout?: string): string[] => {
      if (!checkin || !checkout) return [];
      const n = computeNights(checkin, checkout);
      if (n <= 0) return [];
      const base = new Date(`${checkin}T00:00:00Z`);
      if (Number.isNaN(base.getTime())) return [];
      const keys: string[] = [];
      for (let i = 0; i < n; i++) {
        const dt = new Date(base.getTime() + i * 86400000);
        keys.push(dt.toISOString().slice(0, 10));
      }
      return keys;
    };

    const bookedNamesByPkg: Record<string, Set<string>> = {};
    for (const d of delegates) {
      if ((d.accommodation_type === '选择酒店住宿配套' || d.accommodation_type === '已线上预订酒店') && d.hotel_package) {
        const matched = bootstrap.catalog.hotel_packages.find(
          (p) => d.hotel_package === p.code || d.hotel_package === p.label || d.hotel_package.startsWith(`${p.code}-`)
        );
        if (matched) {
          if (!bookedNamesByPkg[matched.code]) bookedNamesByPkg[matched.code] = new Set();
          if (d.name_zh?.trim()) bookedNamesByPkg[matched.code].add(d.name_zh.trim().toLowerCase());
          if (d.name_en?.trim()) bookedNamesByPkg[matched.code].add(d.name_en.trim().toLowerCase());
        }
      }
    }
    const billedKingPairs = new Set<string>();

    for (const d of delegates) {
      if (d.convention_position === '马潮联会常委') central++;
      else if (d.convention_position === '马潮联青中委') youth++;
      else if (d.convention_position === '马潮联妇中委') women++;
      else if (d.convention_position === '大会列席代表') observers++;

      if (d.activities?.act_12 === '参与') banquetACount++;
      if (d.activities?.act_18 === '参与') banquetBCount++;
      if (d.activities?.act_16 === '参与') forumAiCount++;

      if (
        (d.accommodation_type === '选择酒店住宿配套' || d.accommodation_type === '已线上预订酒店') &&
        d.hotel_package
      ) {
        const matchedPkg = bootstrap.catalog.hotel_packages.find(
          (p) => d.hotel_package === p.code || d.hotel_package === p.label || d.hotel_package.startsWith(`${p.code}-`)
        );
        if (matchedPkg) {
          if (isTwinPkg(matchedPkg.code, matchedPkg.label)) {
            if (!twinGuestsByDate[matchedPkg.code]) twinGuestsByDate[matchedPkg.code] = {};
            for (const nightKey of expandNightKeys(d.checkin_date, d.checkout_date)) {
              twinGuestsByDate[matchedPkg.code][nightKey] =
                (twinGuestsByDate[matchedPkg.code][nightKey] || 0) + 1;
            }
          } else {
            const selfName = (d.name_zh || d.name_en || '').trim().toLowerCase();
            const rmName = (d.roommate_name || '').trim().toLowerCase();
            let skipDup = false;
            if (rmName && selfName && rmName !== selfName && bookedNamesByPkg[matchedPkg.code]?.has(rmName)) {
              const pair = [selfName, rmName].sort();
              const pairKey = `${matchedPkg.code}|${pair[0]}|${pair[1]}`;
              if (billedKingPairs.has(pairKey)) {
                skipDup = true;
              } else {
                billedKingPairs.add(pairKey);
              }
            }
            if (!skipDup) {
              const n = computeNights(d.checkin_date, d.checkout_date);
              nightsByCode[matchedPkg.code] = (nightsByCode[matchedPkg.code] || 0) + n;
            }
          }
        }
      }
    }

    // Twin rooms (A2/B2) hold 2 delegates per full room: pair every 2 booked guests per night into 1 room-night
    for (const [pkgCode, dateCounts] of Object.entries(twinGuestsByDate)) {
      let roomNights = 0;
      for (const count of Object.values(dateCounts)) {
        roomNights += Math.ceil(count / 2);
      }
      nightsByCode[pkgCode] = (nightsByCode[pkgCode] || 0) + roomNights;
    }

    const regFee = observers * bootstrap.catalog.observer_fee_rm;
    let hotelFee = 0;
    for (const pkg of bootstrap.catalog.hotel_packages) {
      hotelFee += (nightsByCode[pkg.code] || 0) * pkg.rate_rm;
    }

    return {
      central,
      youth,
      women,
      observers,
      banquetACount,
      banquetBCount,
      forumAiCount,
      totalDelegates: delegates.length,
      regFee,
      nightsByCode,
      hotelFee,
      grandTotal: regFee + hotelFee,
    };
  }, [delegates, bootstrap.catalog.observer_fee_rm, bootstrap.catalog.hotel_packages]);

  // Fetch privacy-safe list of delegates already registered under the same club for roommate selection
  useEffect(() => {
    const cleanAff = affiliateName.trim();
    if (!cleanAff) {
      setClubRoommates([]);
      return;
    }
    let cancelled = false;
    const fetchRoommates = () => {
      void apiGet<{
        roommates: Array<{
          name_zh: string;
          name_en?: string;
          accommodation_type: string;
          hotel_package?: string;
          checkin_date?: string;
          checkout_date?: string;
          roommate_name?: string;
        }>;
      }>(`/api/public/affiliates/roommates?affiliate_name=${encodeURIComponent(cleanAff)}`)
        .then((res) => {
          if (cancelled) return;
          setClubRoommates(
            (res.roommates || []).map((r) => ({
              name_zh: r.name_zh,
              name_en: r.name_en,
              accommodation_type: r.accommodation_type,
              hotel_package: r.hotel_package || '',
              checkin_date: r.checkin_date || '',
              checkout_date: r.checkout_date || '',
              roommate_name: r.roommate_name || '',
              source: 'club',
            }))
          );
        })
        .catch(() => {
          if (!cancelled) setClubRoommates([]);
        });
    };
    fetchRoommates();
    const unsub = subscribeLiveSync(['registrations', 'all'], fetchRoommates, 10000);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [affiliateName]);

  const mergedRoommateOptions = useMemo<RoommateOption[]>(() => {
    const map = new Map<string, RoommateOption>();
    delegates.forEach((d, idx) => {
      if (editingIndex !== null && idx === editingIndex) return;
      const key = (d.name_zh || '').trim();
      if (!key || d.accommodation_type === '住宿自理') return;
      map.set(key, {
        name_zh: key,
        name_en: d.name_en,
        accommodation_type: d.accommodation_type,
        hotel_package: d.hotel_package,
        checkin_date: d.checkin_date,
        checkout_date: d.checkout_date,
        roommate_name: d.roommate_name,
        source: 'batch',
      });
    });
    for (const r of clubRoommates) {
      const key = (r.name_zh || '').trim();
      if (key && !map.has(key)) {
        map.set(key, r);
      }
    }
    return Array.from(map.values());
  }, [delegates, editingIndex, clubRoommates]);

  const handleAffiliateChange = (val: string) => {
    setAffiliateId(val);
    if (val === '__custom__') {
      setAffiliateName('');
      return;
    }
    const found = bootstrap.affiliates.find((a) => String(a.id) === val);
    if (found) {
      setAffiliateName(found.name_zh);
      if (!contactEmail && found.default_email) {
        setContactEmail(found.default_email);
      }
    } else {
      setAffiliateName('');
    }
  };

  const handleSaveDelegate = (delegate: DelegateInput) => {
    setDelegates((prev) => {
      if (editingIndex === null) return [...prev, delegate];
      const next = [...prev];
      next[editingIndex] = delegate;
      return next;
    });
    setModalOpen(false);
    setEditingIndex(null);
  };

  const handleDuplicateDelegate = (idx: number) => {
    const source = delegates[idx];
    if (!source) return;
    const clone: DelegateInput = {
      ...structuredClone(source),
      name_zh: `${source.name_zh}（复制）`,
      name_en: source.name_en,
      ic_number: '',
      phone: '',
    };
    setDelegates((prev) => [...prev, clone]);
    setEditingIndex(delegates.length);
    setModalOpen(true);
  };

  const handleRemoveDelegate = (idx: number) => {
    setDelegates((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleBatchApplyFromFirst = () => {
    if (delegates.length < 2) return;
    const first = delegates[0];
    setDelegates((prev) =>
      prev.map((d, idx) =>
        idx === 0
          ? d
          : {
              ...d,
              accommodation_type: first.accommodation_type,
              hotel_package: first.hotel_package,
              checkin_date: first.checkin_date,
              checkout_date: first.checkout_date,
              nights: first.nights,
              arrival_flight: first.arrival_flight,
              arrival_date: first.arrival_date,
              arrival_time: first.arrival_time,
              departure_flight: first.departure_flight,
              departure_date: first.departure_date,
              departure_time: first.departure_time,
              activities: { ...first.activities },
              meals: { ...first.meals },
            }
      )
    );
    setBulkNotice({
      text: `已将代表（1）${first.name_zh} 的住宿、航班、活动与膳食安排批量套用至其余 ${delegates.length - 1} 位代表。`,
      warnings: [],
    });
  };

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { delegates: imported, warnings } = parseDelegatesCsv(text, bootstrap.catalog);
      if (imported.length > 0) {
        setDelegates((prev) => [...prev, ...imported]);
        setBulkNotice({
          text: `已成功从 ${file.name} 批量导入 ${imported.length} 位代表（请核对身份证与手机号码后提交）。`,
          warnings,
        });
      } else {
        setBulkNotice({
          text: '未能从 CSV 文件导入任何代表，请检查模板格式。',
          warnings,
        });
      }
    } catch {
      setBulkNotice({ text: '读取 CSV 文件失败，请确认文件为 UTF-8 编码。', warnings: [] });
    } finally {
      e.target.value = '';
    }
  };

  const handleAddReceipts = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const startIdx = pendingReceipts.length;
    const initialEntries: PendingReceipt[] = files.map((file) => {
      const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
      return {
        file,
        previewUrl: isImage ? URL.createObjectURL(file) : null,
        isImage,
        ocrBusy: true,
        amountRm: null,
        rawText: '',
        note: t('正在运行 OCR 识别汇款金额...', 'Running OCR to detect amount...'),
      };
    });
    setPendingReceipts((prev) => [...prev, ...initialEntries]);

    files.forEach(async (file, offset) => {
      const targetIdx = startIdx + offset;
      try {
        const res = await scanBankSlipAmount(file);
        setPendingReceipts((prev) =>
          prev.map((item, idx) =>
            idx === targetIdx
              ? {
                  ...item,
                  ocrBusy: false,
                  amountRm: res.amountRm,
                  rawText: res.rawText,
                  note:
                    res.engine === 'pdf-skipped'
                      ? t('PDF 凭证已附加（图片格式支持自动 OCR 金额识别）', 'PDF attached (image slips support automatic OCR)')
                      : res.amountRm !== null
                        ? t(`OCR 识别金额：RM ${res.amountRm.toFixed(2)}`, `OCR detected: RM ${res.amountRm.toFixed(2)}`)
                        : t('OCR 未检测到明确 RM 金额，已附加原图供秘书处核实', 'No clear RM amount detected; image attached for audit'),
                }
              : item
          )
        );
      } catch {
        setPendingReceipts((prev) =>
          prev.map((item, idx) =>
            idx === targetIdx
              ? { ...item, ocrBusy: false, note: t('OCR 扫描异常，单据仍已附加', 'OCR unavailable; slip attached') }
              : item
          )
        );
      }
    });
  };

  const totalOcrRm = useMemo(() => {
    let sum = 0;
    for (const r of savedReceipts) {
      if (r.ocr_amount_rm !== null && r.ocr_amount_rm !== '') sum += Number(r.ocr_amount_rm);
    }
    for (const p of pendingReceipts) {
      if (p.amountRm !== null) sum += p.amountRm;
    }
    return Number(sum.toFixed(2));
  }, [savedReceipts, pendingReceipts]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setFieldErrors({});

    if (!affiliateName.trim()) {
      setSubmitError(t('请先选择【A】属会名称', 'Please select your association in [A]'));
      return;
    }
    if (delegates.length === 0) {
      setSubmitError(t('请至少在【B】添加一位报名代表', 'Please add at least one delegate in [B]'));
      return;
    }
    if (pendingReceipts.some((r) => r.ocrBusy)) {
      setSubmitError(t('汇款单据 OCR 仍在识别中，请稍候片刻再提交', 'Please wait for receipt OCR scanning to finish'));
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        edit_token: editToken || undefined,
        affiliate_id: affiliateId && affiliateId !== '__custom__' ? Number(affiliateId) : null,
        affiliate_name: affiliateName.trim(),
        contact_name_zh: contactNameZh.trim(),
        contact_name_en: contactNameEn.trim(),
        contact_phone: contactPhone.trim(),
        contact_email: contactEmail.trim(),
        remarks: remarks.trim(),
        delegates,
        receipt_ocr_meta: pendingReceipts.map((r) => ({
          amount_rm: r.amountRm,
          raw_text: r.rawText,
        })),
      };
      const res = await apiPostMultipart<{
        mode: string;
        registration: ConventionRegistration;
        edit_url: string;
      }>(
        '/api/public/registration',
        payload,
        pendingReceipts.map((r) => r.file)
      );

      setPendingReceipts([]);
      setSavedReceipts(res.registration.receipts || []);
      setCompleted({
        registration: res.registration,
        editUrl: `${window.location.origin}${res.edit_url}`,
        mode: res.mode,
      });
      void loadMyBatches();
      requestAnimationFrame(() => {
        document.getElementById('register-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
        setFieldErrors(err.errors);
      } else {
        setSubmitError('提交失败，请检查网络连接后重试');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintReceipt = () => {
    if (!completed) return;
    const reg = completed.registration;
    const esc = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const grandRm = Number(reg.grand_total_rm || 0);
    const ocrRm = Number(reg.receipt_ocr_total_rm || 0);
    const pendingRm = Number(reg.pending_payment_rm ?? Math.max(0, grandRm - ocrRm));
    const overpaidRm = Number(reg.overpaid_rm ?? Math.max(0, ocrRm - grandRm));
    const bankName = bootstrap.settings.bank_name || 'Maybank (MBB)';
    const bankAccName = bootstrap.settings.bank_account_name || 'THE SELANGOR AND KUALA LUMPUR TEO CHEW ASSOCIATION';
    const bankAccNo = bootstrap.settings.bank_account_no || '5140 8445 5047';

    const rowsHtml = (reg.delegates || [])
      .map((d, idx) => {
        const stayBase = d.hotel_package ? `${d.hotel_package.split('-')[0]} (${d.nights || 0}晚)` : d.accommodation_type;
        const stay = d.roommate_name ? `${stayBase} · 同房：${d.roommate_name}` : stayBase;
        return `<tr>
          <td style="text-align:center;font-family:monospace;">${idx + 1}</td>
          <td><strong>${esc(d.name_zh)}</strong>${d.name_en ? ` <span style="color:#555;">(${esc(d.name_en)})</span>` : ''}</td>
          <td>${esc(d.convention_position)}</td>
          <td>${esc(stay)}</td>
        </tr>`;
      })
      .join('');

    const html = `<!doctype html>
<html lang="zh-Hans">
<head>
  <meta charset="utf-8" />
  <title>报名回执 - ${esc(reg.reference_no)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Alibaba PuHuiTi", "Microsoft YaHei", "PingFang SC", sans-serif; color: #1a1a1a; background: #fff; font-size: 12px; line-height: 1.45; }
    .head { border-bottom: 2px solid #ED1C24; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
    .head h1 { margin: 0; font-size: 17px; color: #292824; }
    .head .sub { font-size: 11px; color: #555; margin-top: 2px; }
    .ref { font-family: monospace; font-size: 14px; font-weight: 800; color: #ED1C24; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; border: 1px solid #d4d4d4; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; background: #faf8f3; }
    .lbl { color: #666; }
    .bank { border: 1px solid #21545C; border-left: 4px solid #21545C; border-radius: 6px; padding: 8px 12px; margin-bottom: 12px; font-size: 11.5px; }
    .overpaid { border: 1px solid #c8151c; background: #fef2f2; color: #b51218; border-radius: 6px; padding: 7px 10px; margin-bottom: 12px; font-weight: 700; font-size: 11.5px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #d4d4d4; padding: 5px 7px; text-align: left; }
    th { background: #f2e9d5; font-weight: 700; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    .foot { margin-top: 12px; font-size: 10px; color: #666; text-align: right; }
  </style>
</head>
<body>
  <div class="head">
    <div>
      <h1>2027年 马潮联全国代表大会 · 属会报名回执</h1>
      <div class="sub">主办单位：雪隆潮州会馆 · 15–17 AUG 2027 · Sunway Resort Hotel</div>
    </div>
    <div class="ref">${esc(reg.reference_no)}</div>
  </div>

  <div class="grid">
    <div><span class="lbl">属会名称：</span><strong>${esc(reg.affiliate_name)}</strong></div>
    <div><span class="lbl">主要联系人：</span><strong>${esc(reg.contact_name_zh)} (${esc(reg.contact_phone)})</strong></div>
    <div><span class="lbl">代表总数：</span><strong>${esc(reg.count_total_delegates)} 位</strong></div>
    <div><span class="lbl">报名费（列席）：</span><strong>RM ${Number(reg.registration_fee_rm || 0).toFixed(2)}</strong></div>
    <div><span class="lbl">酒店住宿费：</span><strong>RM ${Number(reg.hotel_fee_rm || 0).toFixed(2)}</strong></div>
    <div><span class="lbl">应收总费用：</span><strong style="color:#ED1C24;">RM ${grandRm.toFixed(2)}</strong></div>
    <div><span class="lbl">OCR 已识别单据：</span><strong>RM ${ocrRm.toFixed(2)}</strong></div>
    <div><span class="lbl">${overpaidRm > 0 ? '多付 / 溢缴：' : '尚欠待付：'}</span><strong style="color:${overpaidRm > 0 ? '#b51218' : pendingRm > 0 ? '#92400e' : '#15803d'};">${overpaidRm > 0 ? `+RM ${overpaidRm.toFixed(2)}` : `RM ${pendingRm.toFixed(2)}`}</strong></div>
  </div>

  ${overpaidRm > 0 ? `<div class="overpaid">提示：检测到多付/溢缴 RM ${overpaidRm.toFixed(2)}（OCR 累计 RM ${ocrRm.toFixed(2)} 超出应付 RM ${grandRm.toFixed(2)}），请联系秘书处核对并安排退款或抵扣。</div>` : ''}

  <div class="bank">
    <strong>官方汇款银行资料（${esc(bankName)}）</strong><br/>
    户名：${esc(bankAccName)} &nbsp;|&nbsp; 账号：<strong style="font-family:monospace;">${esc(bankAccNo)}</strong>
  </div>

  <div style="font-weight:700;margin-bottom:6px;">报名代表名单（共 ${(reg.delegates || []).length} 位）</div>
  <table>
    <thead>
      <tr>
        <th style="width:36px;text-align:center;">#</th>
        <th>姓名（中 / 英）</th>
        <th>大会职位</th>
        <th>住宿 / 酒店</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="foot" style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;">
    <span>打印时间：${new Date().toLocaleString('zh-MY')} · 官方活动报名凭证 · 传媒与数码合作伙伴：Quest International University</span>
    <img src="${window.location.origin}/images/logos/qiu-logo-black.png" alt="QIU" style="height:22px;width:auto;vertical-align:middle;" />
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();

    const removeFrame = () => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    };
    iframe.contentWindow.onafterprint = removeFrame;
    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(removeFrame, 2000);
    }, 150);
  };

  const copyEditLink = async () => {
    if (!completed) return;
    try {
      await navigator.clipboard.writeText(completed.editUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div>
      {!embedded && (
        <ConventionBanner
          settings={bootstrap.settings}
          modeTitle={
            mode === 'edit'
              ? t('修改属会批量报名信息', 'Update Association Bulk Registration')
              : t('大会代表批量在线报名', 'Association Bulk Delegate Registration')
          }
          modeSubtitle={
            mode === 'edit'
              ? t(
                  '已为您带出本属会上一次提交的批量报名资料，修改后提交即可更新。',
                  'Your previous submission is pre-loaded below. Edit and submit to update.'
                )
              : t(
                  '由属会代表统一批量填报所有参会代表（涵盖大会会议、8月16日接风宴、8月17日红头船大讲堂及周年晚宴），一次提交汇总核算。',
                  'Association representatives register all delegates in one batch (covering assemblies, Welcome Banquet, AI Forum, and Anniversary Dinner).'
                )
          }
        />
      )}

      <div className={embedded ? '' : 'mx-auto max-w-5xl px-4 pb-16'}>
        {/* Public Exhibition Booths, Booth AI Guide, Events Schedule & Photos (No Login Required) */}
        {!embedded && <PublicShowcaseSections bootstrap={bootstrap} onNavigate={onNavigate} />}

        {/* Registration Section */}
        <div id="register-section" className="scroll-mt-24">
        {tokenError && (
          <div
            className="mb-6 rounded-[12px] border px-4 py-3 text-sm font-medium"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger-border)',
              color: 'var(--danger)',
            }}
          >
            {tokenError}
          </div>
        )}

        {!registrationOpen && staff !== null && (
          <div
            role="status"
            className="mb-4 rounded-[12px] border-2 px-4 py-3 text-sm font-bold"
            style={{
              backgroundColor: 'var(--warning-soft)',
              borderColor: 'var(--warning)',
              color: 'var(--text-primary)',
            }}
          >
            ⚠️ 当前系统处于「报名已关闭」状态：外部访客与属会账号将看到「报名已关闭」提示，无法提交新报名。
          </div>
        )}

        {!registrationOpen && staff === null ? (
          <section
            data-tour="registration-closed"
            className="tc-card mono-enter overflow-hidden p-0"
            style={{ borderColor: 'var(--danger)' }}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
              style={{
                background: 'linear-gradient(135deg, #21545C 0%, #183E44 100%)',
                color: '#F2E9D5',
                borderBottom: '2px solid #C5A15A',
              }}
            >
              <div>
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold"
                  style={{ backgroundColor: '#ED1C24', color: '#FFFFFF' }}
                >
                  <span>报名通道状态 · 已关闭</span>
                </span>
                <h3 className="mono-display mt-2 text-2xl font-extrabold" style={{ color: '#FFFFFF' }}>
                  {t('大会报名已关闭', 'Convention Registration Is Closed')}
                </h3>
              </div>
            </div>
            <div className="whitespace-pre-line p-6 text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
              <EditableText
                cmsKey="registration_closed_message"
                label="报名已关闭提示语"
                multiline
                defaultText={
                  (bootstrap.settings.registration_closed_message || '').trim() ||
                  t(
                    `2027 年马潮联全国代表大会在线报名通道目前已关闭，暂不接受新的报名提交。\n\n如需协助、核对已提交资料或办理代表替换，请联系大会秘书处：${bootstrap.settings.secretariat_phone || '+603-2078 2492'} / ${bootstrap.settings.secretariat_email || 'ai@qiu.edu.my'}。`,
                    `Online registration for the 2027 FTAM National Convention is currently closed.\n\nFor assistance or enquiries, please contact the Convention Secretariat: ${bootstrap.settings.secretariat_phone || '+603-2078 2492'} / ${bootstrap.settings.secretariat_email || 'ai@qiu.edu.my'}.`
                  )
                }
              />
            </div>
          </section>
        ) : !memberLoading && !staffLoading && !isAuthenticated ? (
          <section
            data-tour="guest-gate"
            className="tc-card mono-enter overflow-hidden p-0"
            style={{ borderColor: 'rgba(197, 161, 90, 0.55)' }}
          >
            {/* Unified Maritime Teal (#21545C) + Antique Gold (#C5A15A) Header Band matching Timeline */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
              style={{
                background: 'linear-gradient(135deg, #21545C 0%, #183E44 100%)',
                color: '#F2E9D5',
                borderBottom: '2px solid #C5A15A',
              }}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wider"
                    style={{ backgroundColor: '#C5A15A', color: '#292824' }}
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    <span>属会代表报名通道</span>
                  </span>
                  <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'rgba(242, 233, 213, 0.86)' }}>
                    ASSOCIATION DELEGATE REGISTRATION
                  </span>
                </div>
                <h3 className="mono-display mt-1.5 text-xl font-extrabold" style={{ color: '#FFFFFF' }}>
                  <EditableText
                    cmsKey="cms_reg_gate_title"
                    label="报名通道标题"
                    defaultText="大会代表批量报名 · 请先登录属会账号"
                  />
                </h3>
              </div>
            </div>

            <div className="flex flex-col items-start justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
              <p className="max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                <EditableText
                  cmsKey="cms_reg_gate_desc"
                  label="报名通道说明文案"
                  multiline
                  defaultText="大会采用「先登录所属会馆 → 批量提交代表」机制：登录后可随时查看过往报名批次与待付款余额、修改已提交批次或新增另一批次报名，系统自动校验证件号与姓名手机以防重复报名。"
                />
              </p>
              <div className="flex shrink-0 flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/login?mode=register&next=/portal')}
                  className="tc-btn tc-btn-primary"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>注册所属会馆账号</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/login?next=/portal')}
                  className="tc-btn tc-btn-secondary"
                >
                  <LogIn className="h-4 w-4" />
                  <span>已有账号 · 立即登录</span>
                </button>
              </div>
            </div>
          </section>
        ) : !memberLoading && !staffLoading && member !== null && staff === null && member.rep_status !== 'approved' ? (
          <section
            data-tour="rep-approval-gate"
            className="tc-card mono-enter overflow-hidden p-0"
            style={{ borderColor: 'rgba(197, 161, 90, 0.55)' }}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
              style={{
                background: 'linear-gradient(135deg, #21545C 0%, #183E44 100%)',
                color: '#F2E9D5',
                borderBottom: '2px solid #C5A15A',
              }}
            >
              <div>
                <h3 className="mono-display text-xl font-extrabold" style={{ color: '#FFFFFF' }}>
                  大会批量报名 · 仅限已核准的属会负责人
                </h3>
              </div>
            </div>
            <div className="flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
              <p className="max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                普通代表账号不可直接提交批量报名。请前往个人中心查看您的<strong>红头船入场二维码</strong>、管理本人资料，或提交<strong>属会报名负责人资格申请</strong>（经管理员审核批准后即可开通批量报名）。
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/portal')}
                className="tc-btn tc-btn-primary shrink-0"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>前往代表个人中心</span>
              </button>
            </div>
          </section>
        ) : completed ? (
          <section className="tc-card tc-print-receipt-only p-6 sm:p-8">
            <div className="flex flex-col items-center text-center">
              <div className="mb-2 hidden print:block">
                <div className="text-lg font-extrabold text-black">2027年 马潮联全国代表大会 · 属会报名回执</div>
                <div className="text-xs text-neutral-600">主办单位：雪隆潮州会馆 · 15–17 AUG 2027 · Sunway Resort Hotel</div>
              </div>
              <CheckCircle2 className="no-print h-14 w-14" style={{ color: 'var(--success)' }} />
              <h3 className="mt-3 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
                {completed.mode === 'updated'
                  ? t('属会批量报名资料已成功更新', 'Association Bulk Registration Updated')
                  : t('属会批量报名已成功提交', 'Association Bulk Registration Submitted')}
              </h3>
              <p className="mt-1.5 text-sm" style={{ color: 'var(--text-muted)' }}>
                请保存下方报名编号及专属修改链接，以便在截止日期前随时查阅、增删代表或补传汇款单据。
              </p>

              <div
                className="mt-6 w-full max-w-xl rounded-[12px] border p-4 text-left"
                style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
              >
                <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>报名编号：</span>
                    <strong className="font-mono">{completed.registration.reference_no}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>属会名称：</span>
                    <strong>
                      <TranslatedText text={completed.registration.affiliate_name} showBadge={false} />
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>主要联系人：</span>
                    <strong>
                      {completed.registration.contact_name_zh}（{completed.registration.contact_phone}）
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>批量报名代表总数：</span>
                    <strong>{completed.registration.count_total_delegates} 位</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>报名费（列席）：</span>
                    <strong>RM {Number(completed.registration.registration_fee_rm || 0).toFixed(2)}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>酒店住宿费：</span>
                    <strong>RM {Number(completed.registration.hotel_fee_rm || 0).toFixed(2)}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>应收总费用：</span>
                    <strong style={{ color: 'var(--brand-primary)' }}>
                      RM {Number(completed.registration.grand_total_rm || 0).toFixed(2)}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {Number(completed.registration.overpaid_rm ?? 0) > 0
                        ? 'OCR 已识别 / 多付溢缴：'
                        : 'OCR 已识别 / 尚欠待付：'}
                    </span>
                    <strong>
                      RM {Number(completed.registration.receipt_ocr_total_rm || 0).toFixed(2)} /{' '}
                      {Number(completed.registration.overpaid_rm ?? 0) > 0 ? (
                        <span style={{ color: 'var(--danger)' }}>
                          +RM {Number(completed.registration.overpaid_rm ?? 0).toFixed(2)}（多付）
                        </span>
                      ) : (
                        <span style={{ color: Number(completed.registration.pending_payment_rm ?? 0) > 0 ? 'var(--warning)' : 'var(--success)' }}>
                          RM {Number(completed.registration.pending_payment_rm ?? 0).toFixed(2)}
                        </span>
                      )}
                    </strong>
                  </div>
                </div>

                <div className="mt-3 border-t pt-3 text-xs" style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}>
                  <div className="font-bold">汇款银行资料（Maybank MBB）</div>
                  <div className="mt-0.5">
                    户名：{bootstrap.settings.bank_account_name || 'THE SELANGOR AND KUALA LUMPUR TEO CHEW ASSOCIATION'} · 账号：
                    <strong className="font-mono">{bootstrap.settings.bank_account_no || '5140 8445 5047'}</strong>
                  </div>
                </div>

                {completed.registration.delegates && completed.registration.delegates.length > 0 && (
                  <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--border-default)' }}>
                    <div className="mb-2 text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                      报名代表名单（共 {completed.registration.delegates.length} 位）
                    </div>
                    <div className="max-h-72 overflow-y-auto rounded-[8px] border print:max-h-none print:overflow-visible" style={{ borderColor: 'var(--border-default)' }}>
                      <table className="w-full border-collapse text-left text-[11px]">
                        <thead>
                          <tr className="border-b" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}>
                            <th className="px-2 py-1.5 font-bold">#</th>
                            <th className="px-2 py-1.5 font-bold">姓名（中 / 英）</th>
                            <th className="px-2 py-1.5 font-bold">大会职位</th>
                            <th className="px-2 py-1.5 font-bold">住宿 / 酒店</th>
                          </tr>
                        </thead>
                        <tbody>
                          {completed.registration.delegates.map((d, idx) => (
                            <tr key={`${d.ic_number}-${idx}`} className="border-b last:border-b-0" style={{ borderColor: 'var(--border-default)' }}>
                              <td className="px-2 py-1 font-mono">{idx + 1}</td>
                              <td className="px-2 py-1">
                                <span className="font-semibold">{d.name_zh}</span>
                                {d.name_en ? <span className="ml-1 opacity-75">({d.name_en})</span> : null}
                              </td>
                              <td className="px-2 py-1">{d.convention_position}</td>
                              <td className="px-2 py-1">
                                {d.hotel_package
                                  ? `${d.hotel_package.split('-')[0]} · ${d.nights || 0}晚`
                                  : d.accommodation_type}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="no-print mt-4 border-t pt-3" style={{ borderColor: 'var(--border-default)' }}>
                  <div className="mb-1 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                    专属修改报名链接（请妥善保存）：
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input className="tc-input font-mono text-xs" value={completed.editUrl} readOnly />
                    <button type="button" onClick={copyEditLink} className="tc-btn tc-btn-secondary tc-btn-sm">
                      <Copy className="h-4 w-4" />
                      {copied ? '已复制' : '复制链接'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="no-print mt-6 flex flex-wrap justify-center gap-3">
                <button type="button" onClick={handlePrintReceipt} className="tc-btn tc-btn-secondary">
                  <Printer className="h-4 w-4" />
                  打印回执
                </button>
                <button
                  type="button"
                  onClick={() => loadBatchIntoForm(completed.registration)}
                  className="tc-btn tc-btn-secondary"
                >
                  <Edit3 className="h-4 w-4" />
                  {t('修改本次批量报名', 'Edit This Batch')}
                </button>
                <button
                  type="button"
                  onClick={startNewBatch}
                  className="tc-btn tc-btn-primary"
                >
                  <Plus className="h-4 w-4" />
                  {t('新增另一批次报名', 'Submit Another Batch')}
                </button>
              </div>
            </div>
          </section>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6" noValidate>
            {/* Association Account & Submitted Batches Switcher */}
            <section className="tc-card p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--brand-primary)' }}>
                    <ShieldCheck className="h-4 w-4" />
                    <span>
                      {member
                        ? `${member.affiliate_name || t('已登录属会', 'Association')} · ${member.display_name}`
                        : `${staff?.display_name || 'Admin'} (${staff?.role})`}
                    </span>
                  </div>
                  <h3 className="mt-1 text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>
                    {t('本属会已提交报名批次', 'Submitted Registration Batches')}（{myBatches.length}）
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t(
                      '可点击任意已提交批次进行修改，或点击「新增另一批次」继续填报；系统自动校验证件号与姓名手机防止重复报名。',
                      'Edit any submitted batch or submit another batch. Duplicate delegates are automatically blocked.'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startNewBatch}
                  className={`tc-btn tc-btn-sm ${mode === 'new' ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                >
                  <Plus className="h-4 w-4" />
                  <span>{t('新增另一批次报名', 'New Batch')}</span>
                </button>
              </div>

              {batchNotice && mode === 'new' && (
                <div
                  role="status"
                  className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--success-soft)',
                    borderColor: 'var(--success-border, var(--success))',
                    color: 'var(--success)',
                  }}
                >
                  <span>{batchNotice}</span>
                  <button type="button" onClick={() => setBatchNotice('')} className="underline">
                    {t('知道了', 'Dismiss')}
                  </button>
                </div>
              )}

              {mode === 'edit' && editingRefNo && (
                <div
                  className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--brand-primary-soft)',
                    borderColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-on-soft)',
                  }}
                >
                  <span>{t(`当前正在编辑批次：${editingRefNo}`, `Currently editing batch: ${editingRefNo}`)}</span>
                  <button type="button" onClick={startNewBatch} className="underline">
                    {t('改回新增新批次', 'Switch to New Batch')}
                  </button>
                </div>
              )}

              {batchesLoading ? (
                <div className="mt-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t('正在加载本属会报名批次...', 'Loading submitted batches...')}
                </div>
              ) : myBatches.length > 0 ? (
                <div className="mt-4 space-y-3">
                  {/* Overall Previous Registrations & Pending Payment Summary */}
                  {(() => {
                    const activeBatches = myBatches.filter((b) => b.status !== 'cancelled');
                    const totalPayable = activeBatches.reduce((sum, b) => sum + Number(b.grand_total_rm || 0), 0);
                    const totalOcrPaid = activeBatches.reduce((sum, b) => sum + Number(b.receipt_ocr_total_rm || 0), 0);
                    const totalPending = activeBatches.reduce((sum, b) => {
                      if (b.status === 'verified') return sum;
                      const g = Number(b.grand_total_rm || 0);
                      const p = Number(b.receipt_ocr_total_rm || 0);
                      return sum + Math.max(0, g - p);
                    }, 0);
                    const totalDel = activeBatches.reduce((sum, b) => sum + Number(b.count_total_delegates || 0), 0);
                    return (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div className="rounded-[12px] border px-3.5 py-2.5" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                            累计已报代表（{activeBatches.length} 批次）
                          </div>
                          <div className="mt-0.5 text-base font-extrabold">{totalDel} 位 · RM {totalPayable.toFixed(2)}</div>
                        </div>
                        <div className="rounded-[12px] border px-3.5 py-2.5" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                            OCR 已识别单据累计
                          </div>
                          <div className="mt-0.5 text-base font-extrabold" style={{ color: 'var(--success)' }}>
                            RM {totalOcrPaid.toFixed(2)}
                          </div>
                        </div>
                        <div
                          className="rounded-[12px] border px-3.5 py-2.5"
                          style={{
                            borderColor: totalPending > 0 ? 'var(--warning-border)' : 'var(--success-border)',
                            backgroundColor: totalPending > 0 ? 'var(--warning-soft)' : 'var(--success-soft)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: totalPending > 0 ? 'var(--warning)' : 'var(--success)' }}>
                            尚欠待付金额（Pending Payment）
                          </div>
                          <div className="mt-0.5 text-base font-extrabold" style={{ color: totalPending > 0 ? 'var(--warning)' : 'var(--success)' }}>
                            {totalPending > 0 ? `RM ${totalPending.toFixed(2)}` : 'RM 0.00（已结清）'}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className={`grid grid-cols-1 gap-2.5 ${myBatches.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                    {myBatches.map((b) => {
                      const isEditingThis = mode === 'edit' && editToken === b.edit_token;
                      const isSingle = myBatches.length === 1;
                      const grand = Number(b.grand_total_rm || 0);
                      const ocrPaid = Number(b.receipt_ocr_total_rm || 0);
                      const pendingAmt =
                        b.status === 'verified' || b.status === 'cancelled' ? 0 : Math.max(0, grand - ocrPaid);
                      const receiptCount = b.receipts?.length ?? 0;
                      const statusLabel =
                        b.status === 'verified'
                          ? '已核实通过'
                          : b.status === 'pending_payment'
                            ? '待补传汇款单'
                            : b.status === 'cancelled'
                              ? '已取消'
                              : '已提交待核实';
                      return (
                        <div
                          key={b.id}
                          className={`flex gap-3 rounded-[12px] border p-3.5 text-xs ${
                            isSingle
                              ? 'flex-col sm:flex-row sm:items-center sm:justify-between'
                              : 'flex-col justify-between'
                          }`}
                          style={{
                            borderColor: isEditingThis ? 'var(--brand-primary)' : 'var(--border-default)',
                            backgroundColor: isEditingThis ? 'var(--brand-primary-soft)' : 'var(--bg-soft)',
                          }}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-extrabold" style={{ color: 'var(--text-primary)' }}>
                                {b.reference_no} · {b.count_total_delegates} 位代表
                              </span>
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                style={{
                                  backgroundColor:
                                    b.status === 'verified' ? 'var(--success-soft)' : 'var(--warning-soft)',
                                  color: b.status === 'verified' ? 'var(--success)' : 'var(--warning)',
                                }}
                              >
                                {statusLabel}
                              </span>
                            </div>
                            <div style={{ color: 'var(--text-muted)' }}>
                              {b.affiliate_name} · 应付 <strong>RM {grand.toFixed(2)}</strong> · 单据 {receiptCount} 张（OCR RM {ocrPaid.toFixed(2)}）
                            </div>
                            <div className="font-bold" style={{ color: pendingAmt > 0 ? 'var(--brand-primary)' : 'var(--success)' }}>
                              {pendingAmt > 0
                                ? `尚欠待付：RM ${pendingAmt.toFixed(2)}`
                                : '本批次待付：RM 0.00'}
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                            {pendingAmt > 0 && (
                              <button
                                type="button"
                                onClick={() => loadBatchIntoForm(b, '[data-tour="section-d"]')}
                                className="tc-btn tc-btn-primary tc-btn-sm"
                              >
                                <Upload className="h-3.5 w-3.5" />
                                <span>补传汇款单 (OCR)</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => loadBatchIntoForm(b)}
                              className="tc-btn tc-btn-secondary tc-btn-sm"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>{isEditingThis ? '编辑中' : '查看 / 编辑'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </section>

            {withinBatchDuplicates.length > 0 && (
              <div
                role="alert"
                className="rounded-[12px] border px-4 py-3 text-xs"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  borderColor: 'var(--warning-border)',
                  color: 'var(--warning)',
                }}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{t('本批次检测到重复代表（提交将被系统拦截）：', 'Duplicate delegates detected in current batch:')}</span>
                </div>
                <ul className="mt-1 list-disc pl-5">
                  {withinBatchDuplicates.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            {submitError && (
              <div
                className="rounded-[12px] border px-4 py-3 text-sm"
                style={{
                  backgroundColor: 'var(--danger-soft)',
                  borderColor: 'var(--danger-border)',
                  color: 'var(--danger)',
                }}
              >
                <div className="font-bold">{submitError}</div>
                {Object.keys(fieldErrors).length > 0 && (
                  <ul className="mt-1.5 list-disc pl-5 text-xs">
                    {Object.entries(fieldErrors).map(([k, msg]) => (
                      <li key={k}>{msg}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Section A */}
            <Reveal>
            <section data-tour="section-a" className="tc-card p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2 border-b pb-3" style={{ borderColor: 'var(--border-default)' }}>
                <div>
                  <h3 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                    {t('【A】属会名称与主要联系人（批量报名负责人）', '[A] Association & Main Contact')}
                  </h3>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t(
                      '由属会指定代表/秘书处统一填报，后续回执与修改链接将以此联系人为准。',
                      'Submitted by the association representative; receipts and edit links use this contact.'
                    )}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  {t('必填项标有 *', 'Required *')}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-semibold">
                    {t('所属会馆 / 属会名称（【附件1】下拉选择或手动输入）', 'Association Name (Select or Enter Manually)')}
                    <span className="text-red-500"> *</span>
                  </label>
                  <select
                    className="tc-input"
                    value={affiliateId}
                    onChange={(e) => handleAffiliateChange(e.target.value)}
                    required
                  >
                    <option value="">{t('— 请选择您所属的会馆 —', '— Select your association —')}</option>
                    {bootstrap.affiliates.map((aff, idx) => (
                      <option key={aff.id} value={String(aff.id)}>
                        {aff.sort_order || idx + 1}. {aff.name_zh}
                      </option>
                    ))}
                    <option value="__custom__">{t('其他会馆（手动输入名称）', 'Other Association (Enter Manually)')}</option>
                  </select>
                  {affiliateId === '__custom__' && (
                    <div className="mt-3">
                      <FloatingInput
                        label={t('请输入您所属的会馆完整名称', 'Enter full association name')}
                        requiredMark
                        value={affiliateName}
                        onChange={(e) => setAffiliateName(e.target.value)}
                        required
                      />
                    </div>
                  )}
                </div>

                <FloatingInput
                  label={t('主要联系人（1）中文姓名', 'Contact (1) Chinese Name')}
                  requiredMark
                  value={contactNameZh}
                  onChange={(e) => setContactNameZh(e.target.value)}
                  required
                />

                <FloatingInput
                  label={t('主要联系人（2）英文姓名（Full English Name）', 'Contact (2) Full English Name')}
                  requiredMark
                  value={contactNameEn}
                  onChange={(e) => setContactNameEn(e.target.value)}
                  required
                />

                <FloatingInput
                  label={t('主要联系人（3）联系手机号码（如 012-3456789）', 'Contact (3) Mobile Number')}
                  requiredMark
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  required
                />

                <FloatingInput
                  type="email"
                  label={t('主要联系人（4）通讯电邮（name@example.com）', 'Contact (4) Email Address')}
                  requiredMark
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  required
                />
              </div>
            </section>
            </Reveal>

            {/* Section B — Bulk Representative Delegate Roster */}
            <Reveal delayMs={60}>
            <section data-tour="section-b" className="tc-card p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--border-default)' }}>
                <div>
                  <h3 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                    {t('【B】报名代表资料（批量填报 · 不限人数）', '[B] Delegates Roster (Bulk · Unlimited)')}
                  </h3>
                  <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t(
                      '*备注：每位代表均需填写个人资料；支持逐位添加、复制沿用、或下载 Excel/CSV 模板一键批量导入。',
                      '*Note: Each delegate requires personal details. Add individually, duplicate, or batch-import via CSV.'
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={downloadDelegateTemplate}
                    className="tc-btn tc-btn-secondary tc-btn-sm"
                    title={t('下载 Excel 兼容 CSV 批量导入模板', 'Download Excel-compatible CSV template')}
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t('下载批量模板', 'CSV Template')}
                  </button>
                  <button
                    type="button"
                    onClick={() => csvInputRef.current?.click()}
                    className="tc-btn tc-btn-secondary tc-btn-sm"
                    title={t('从填妥的 CSV 表格一键导入多位代表', 'Import delegates from CSV')}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    {t('批量导入 CSV', 'Import CSV')}
                  </button>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={handleCsvImport}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setEditingIndex(null);
                      setModalOpen(true);
                    }}
                    className="tc-btn tc-btn-primary tc-btn-sm"
                  >
                    <Plus className="h-4 w-4" />
                    {t('添加报名代表', 'Add Delegate')}
                  </button>
                </div>
              </div>

              {bulkNotice && (
                <div
                  className="mb-4 rounded-[12px] border px-4 py-3 text-xs sm:text-sm"
                  style={{
                    backgroundColor: 'var(--success-soft)',
                    borderColor: 'var(--success-border)',
                    color: 'var(--success)',
                  }}
                >
                  <div className="font-semibold">{bulkNotice.text}</div>
                  {bulkNotice.warnings.length > 0 && (
                    <ul className="mt-1.5 list-disc pl-5 text-xs" style={{ color: 'var(--warning)' }}>
                      {bulkNotice.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {delegates.length >= 2 && (
                <div
                  className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-4 py-2.5"
                  style={{
                    backgroundColor: 'var(--warning-soft)',
                    borderColor: 'var(--warning-border)',
                    color: 'var(--warning)',
                  }}
                >
                  <span className="text-xs font-medium">
                    {t(
                      `批量操作：已添加 ${delegates.length} 位代表，可将代表（1）的住宿、航班、活动与膳食一键套用至全团`,
                      `Bulk action: ${delegates.length} delegates added. Apply Delegate #1's stay, flights, activities & meals to all.`
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={handleBatchApplyFromFirst}
                    className="tc-btn tc-btn-secondary tc-btn-sm"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    {t('全团套用代表（1）行程', 'Apply #1 to All')}
                  </button>
                </div>
              )}

              {delegates.length === 0 ? (
                <div
                  className="flex flex-col items-center justify-center rounded-[12px] border border-dashed px-4 py-10 text-center"
                  style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-soft)' }}
                >
                  <Users className="h-10 w-10" style={{ color: 'var(--text-muted)' }} />
                  <p className="mt-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {t('尚未添加报名代表', 'No Delegates Added Yet')}
                  </p>
                  <p className="mt-1 max-w-md text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t(
                      '您可以点击“添加首位代表”逐位录入，或点击“下载批量模板”在 Excel 填好全团名单后“批量导入 CSV”。',
                      'Click "Add First Delegate" to enter manually, or download the CSV template and batch-import your roster.'
                    )}
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => csvInputRef.current?.click()}
                      className="tc-btn tc-btn-secondary"
                    >
                      <FileSpreadsheet className="h-4 w-4" />
                      {t('批量导入 CSV 名单', 'Import CSV Roster')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingIndex(null);
                        setModalOpen(true);
                      }}
                      className="tc-btn tc-btn-primary"
                    >
                      <Plus className="h-4 w-4" />
                      {t('添加首位代表', 'Add First Delegate')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {delegates.map((d, idx) => {
                    const actCount = Object.values(d.activities).filter((v) => v === '参与').length;
                    return (
                      <div
                        key={`${d.ic_number}-${idx}`}
                        className="flex flex-col justify-between gap-3 rounded-[12px] border p-4 sm:flex-row sm:items-center"
                        style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                              style={{
                                backgroundColor: 'var(--brand-primary-soft)',
                                color: 'var(--brand-primary-on-soft)',
                              }}
                            >
                              {t(`代表（${idx + 1}）`, `Delegate #${idx + 1}`)}
                            </span>
                            <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                              {d.name_zh}
                            </span>
                            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              {d.name_en}
                            </span>
                            <span
                              className="rounded-full border px-2 py-0.5 text-xs font-medium"
                              style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
                            >
                              <TranslatedText text={d.convention_position} showBadge={false} />
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                            <span>
                              {d.id_type === 'passport' ? t('护照', 'Passport') : 'IC'}: {d.ic_number || t('待补填', 'Pending')} (
                              {d.gender === 'Female' ? t('女', 'F') : t('男', 'M')})
                            </span>
                            <span>{t('手机：', 'Phone: ')}{d.phone || t('待补填', 'Pending')}</span>
                            <span>
                              {t('住宿：', 'Stay: ')}
                              <TranslatedText text={d.accommodation_type} showBadge={false} />
                              {d.accommodation_type !== '住宿自理' && d.hotel_package
                                ? ` · ${d.hotel_package.split('-')[0]} (${t(`${computeNights(d.checkin_date, d.checkout_date)}晚`, `${computeNights(d.checkin_date, d.checkout_date)} nights`)})`
                                : ''}
                            </span>
                            <span>{t(`参与活动：${actCount} 项`, `Activities: ${actCount}`)}</span>
                            <span>
                              {t('膳食：', 'Meal: ')}
                              <TranslatedText text={d.meals.diet_type || '荤食'} showBadge={false} />
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDuplicateDelegate(idx)}
                            className="tc-btn tc-btn-secondary tc-btn-sm"
                            title={t('复制此代表的住宿、航班与活动安排，快速添加下一位', 'Duplicate delegate stay, flights & activities')}
                          >
                            <CopyPlus className="h-3.5 w-3.5" />
                            {t('复制', 'Duplicate')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingIndex(idx);
                              setModalOpen(true);
                            }}
                            className="tc-btn tc-btn-secondary tc-btn-sm"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            {t('编辑', 'Edit')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveDelegate(idx)}
                            className="tc-btn tc-btn-danger tc-btn-sm"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {t('删除', 'Remove')}
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingIndex(null);
                        setModalOpen(true);
                      }}
                      className="tc-btn tc-btn-secondary tc-btn-sm"
                    >
                      <Plus className="h-4 w-4" />
                      {t(`继续添加代表（已添加 ${delegates.length} 位）`, `Add Another Delegate (${delegates.length} added)`)}
                    </button>
                  </div>
                </div>
              )}
            </section>
            </Reveal>

            {/* Section C */}
            <Reveal delayMs={80}>
            <section data-tour="section-c" className="tc-card p-5 sm:p-6">
              <div className="mb-4 border-b pb-3" style={{ borderColor: 'var(--border-default)' }}>
                <h3 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                  {t('【C】人数及费用计算', '[C] Headcount & Fee Calculation')}
                </h3>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t(
                    '系统已根据【B】批量代表资料实时汇总人数与应付费用（仅“选择酒店住宿配套”计入房费，共房及自理不重复计费）。',
                    'Real-time headcount and fee summary from [B] (only "Select Hotel Accommodation Package" is billed; shared/self-arranged rooms are excluded).'
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-[12px] border p-4" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                  <h4 className="mb-3 text-sm font-bold">{t('（1）出席人数与（2）报名费', '(1) Attending Headcount & (2) Registration Fee')}</h4>
                  <div className="space-y-2 text-sm">
                    {summary.totalDelegates > 0 && affiliateName.trim() && (
                      <div
                        className="flex items-center justify-between gap-2 rounded-[8px] border px-2.5 py-1.5 text-xs font-bold"
                        style={{
                          borderColor: 'var(--brand-primary)',
                          backgroundColor: 'var(--brand-primary-soft)',
                          color: 'var(--brand-primary-on-soft)',
                        }}
                      >
                        <span>
                          {t('出席属会：', 'Attending Society: ')}
                          <TranslatedText text={affiliateName.trim()} showBadge={false} />
                        </span>
                        <span>{t(`${summary.totalDelegates} 位`, `${summary.totalDelegates}`)}</span>
                      </div>
                    )}
                    {(() => {
                      const attendingRows = bootstrap.catalog.convention_positions
                        .map((pos) => ({
                          label: pos,
                          count: delegates.filter((d) => d.convention_position === pos).length,
                        }))
                        .filter((row) => row.count > 0);
                      if (attendingRows.length === 0) {
                        return (
                          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            {t('暂未添加出席代表', 'No attending delegates added yet')}
                          </div>
                        );
                      }
                      return attendingRows.map((row, idx) => (
                        <div key={row.label} className="flex justify-between gap-2">
                          <span style={{ color: 'var(--text-secondary)' }}>
                            ({idx + 1}) <TranslatedText text={row.label} showBadge={false} />
                          </span>
                          <strong className="shrink-0">{t(`${row.count} 位`, `${row.count}`)}</strong>
                        </div>
                      ));
                    })()}
                    <div className="flex justify-between border-t pt-2" style={{ borderColor: 'var(--border-default)' }}>
                      <span className="font-semibold">{t('总报名人数', 'Total Registered Delegates')}</span>
                      <strong>{t(`${summary.totalDelegates} 位`, `${summary.totalDelegates}`)}</strong>
                    </div>
                    <div className="flex justify-between pt-1">
                      <span className="font-semibold">
                        {t(
                          `报名费（RM150 × ${summary.observers} 位列席代表）`,
                          `Registration Fee (RM150 × ${summary.observers} Observers)`
                        )}
                      </span>
                      <strong style={{ color: 'var(--brand-primary)' }}>
                        RM {summary.regFee.toFixed(2)}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="rounded-[12px] border p-4" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                  <h4 className="mb-3 text-sm font-bold">{t('（3）酒店住宿费', '(3) Hotel Accommodation Fee')}</h4>
                  <div className="space-y-2 text-sm">
                    {bootstrap.catalog.hotel_packages.map((pkg) => {
                      const n = summary.nightsByCode[pkg.code] || 0;
                      const sub = n * pkg.rate_rm;
                      const isTwin = pkg.code === 'A2' || pkg.code === 'B2' || /twin|双床/i.test(pkg.label);
                      return (
                        <div key={pkg.code} className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
                            {pkg.label}
                            {isTwin ? t('（每2人合算1间）', ' (2 guests / room)') : ''}
                          </span>
                          <span className="shrink-0 text-xs sm:text-sm">
                            {t(`${n} 房晚`, `${n} room-nights`)} · <strong>RM {sub.toFixed(2)}</strong>
                          </span>
                        </div>
                      );
                    })}
                    <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {t(
                        '提示：酒店房费按整间房计算；双床房（A2 / B2）每 2 位同晚入住代表自动合并计为 1 间房，选择“与其他同行者共房”免收房费（RM0），不重复计费。',
                        'Note: Hotel rates are per full room. Twin rooms (A2/B2) automatically pair every 2 guests per night into 1 room; "Sharing Room with Companion" is billed RM0.'
                      )}
                    </p>
                    <div className="flex justify-between border-t pt-2" style={{ borderColor: 'var(--border-default)' }}>
                      <span className="font-semibold">{t('酒店住宿费小计', 'Hotel Fee Subtotal')}</span>
                      <strong style={{ color: 'var(--brand-primary)' }}>
                        RM {summary.hotelFee.toFixed(2)}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Featured Events Summary (Unified Banquet A, Forum AI, Banquet B) */}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-[10px] border px-4 py-3 text-xs" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                  <div className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                    {t('8月16日 · 接风宴“潮人之夜”', 'Aug 16 · Welcome Dinner "Teochew Night"')}
                  </div>
                  <div className="mt-1 text-base font-bold">{t(`${summary.banquetACount} 位参与`, `${summary.banquetACount} Attending`)}</div>
                </div>
                <div className="rounded-[10px] border px-4 py-3 text-xs" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                  <div className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                    {t('8月17日 · 红头船大讲堂：AI', 'Aug 17 · Red-Head Boat Forum: AI')}
                  </div>
                  <div className="mt-1 text-base font-bold">{t(`${summary.forumAiCount} 位参与`, `${summary.forumAiCount} Attending`)}</div>
                </div>
                <div className="rounded-[10px] border px-4 py-3 text-xs" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                  <div className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                    {t('8月17日 · 周年纪念联合晚宴', 'Aug 17 · Anniversary Joint Gala Dinner')}
                  </div>
                  <div className="mt-1 text-base font-bold">{t(`${summary.banquetBCount} 位参与`, `${summary.banquetBCount} Attending`)}</div>
                </div>
              </div>

              <div
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border px-5 py-4"
                style={{
                  backgroundColor: 'var(--brand-primary-soft)',
                  borderColor: 'var(--brand-primary)',
                }}
              >
                <div>
                  <div className="text-sm font-bold" style={{ color: 'var(--brand-primary-on-soft)' }}>
                    {t('应付费用总数（报名费 + 酒店住宿费）', 'Grand Total Payable (Registration + Hotel Fees)')}
                  </div>
                  <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {t('汇款银行：', 'Bank: ')}{bootstrap.settings.bank_name || 'Maybank (MBB)'} · {t('户名：', 'Account Name: ')}
                    {bootstrap.settings.bank_account_name || 'THE SELANGOR AND KUALA LUMPUR TEO CHEW ASSOCIATION'} · {t('账号：', 'Account No.: ')}
                    {bootstrap.settings.bank_account_no || '5140 8445 5047'}
                  </div>
                </div>
                <div className="text-2xl font-bold" style={{ color: 'var(--brand-primary)' }}>
                  RM {summary.grandTotal.toFixed(2)}
                </div>
              </div>
            </section>
            </Reveal>

            {/* Section D: Append-Only Multiple Receipts with Automatic OCR Amount Scanning */}
            <Reveal delayMs={100}>
            <section data-tour="section-d" className="tc-card p-5 sm:p-6">
              <div className="mb-4 border-b pb-3" style={{ borderColor: 'var(--border-default)' }}>
                <h3 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                  {t('【D】银行汇款单据（支持分批多张上传 · 自动 OCR 识别金额）', '[D] Bank-In Slips (Multi-Receipt + Auto OCR)')}
                </h3>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  大额汇款可分多次转账并上传多张单据（JPG/PNG/WebP 自动 OCR 识别 RM 金额，另支持 PDF，单张 ≤ 10MB）。可先提交报名（无需立即付款），但未结清款项并经核实前将无法办理大会现场签到；已上传单据永久保留不可删除。
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-3">
                  <label
                    className="flex cursor-pointer flex-col items-center justify-center rounded-[12px] border-2 border-dashed p-5 text-center transition-colors hover:border-[var(--brand-primary)]"
                    style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-soft)' }}
                  >
                    <Upload className="h-7 w-7" style={{ color: 'var(--brand-primary)' }} />
                    <span className="mt-2 text-sm font-semibold">
                      {t('点击附加汇款单据（可一次选多张或分批补传）', 'Click to Append Bank-In Receipt(s)')}
                    </span>
                    <span className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                      JPG / PNG / WebP（自动 OCR 金额）· PDF（≤ 10MB）
                    </span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={handleAddReceipts}
                    />
                  </label>

                  {/* Live OCR Payment Reconciliation Bar (always visible in Section D, with Overpayment Detection) */}
                  {(() => {
                    const diffPending = Math.max(0, Number((summary.grandTotal - totalOcrRm).toFixed(2)));
                    const diffOverpaid = Math.max(0, Number((totalOcrRm - summary.grandTotal).toFixed(2)));
                    return (
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-2 text-center text-xs">
                          <div className="rounded-[10px] border p-2.5" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                            <div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>本批次应付</div>
                            <div className="mt-0.5 font-extrabold">RM {summary.grandTotal.toFixed(2)}</div>
                          </div>
                          <div className="rounded-[10px] border p-2.5" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                            <div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>OCR 已识别</div>
                            <div className="mt-0.5 font-extrabold" style={{ color: diffOverpaid > 0 ? 'var(--danger)' : 'var(--success)' }}>
                              RM {totalOcrRm.toFixed(2)}
                            </div>
                          </div>
                          <div
                            className="rounded-[10px] border p-2.5"
                            style={{
                              borderColor: diffOverpaid > 0 ? 'var(--danger-border)' : diffPending > 0 ? 'var(--warning-border)' : 'var(--success-border)',
                              backgroundColor: diffOverpaid > 0 ? 'var(--danger-soft)' : diffPending > 0 ? 'var(--warning-soft)' : 'var(--success-soft)',
                            }}
                          >
                            <div
                              className="text-[10px] font-semibold"
                              style={{ color: diffOverpaid > 0 ? 'var(--danger)' : diffPending > 0 ? 'var(--warning)' : 'var(--success)' }}
                            >
                              {diffOverpaid > 0 ? '多付 / 溢缴' : '尚欠待付'}
                            </div>
                            <div
                              className="mt-0.5 font-extrabold"
                              style={{ color: diffOverpaid > 0 ? 'var(--danger)' : diffPending > 0 ? 'var(--warning)' : 'var(--success)' }}
                            >
                              {diffOverpaid > 0 ? `+RM ${diffOverpaid.toFixed(2)}` : `RM ${diffPending.toFixed(2)}`}
                            </div>
                          </div>
                        </div>

                        {diffOverpaid > 0 && (
                          <div
                            className="flex items-start gap-2 rounded-[10px] border px-3 py-2 text-xs font-semibold"
                            style={{
                              borderColor: 'var(--danger-border)',
                              backgroundColor: 'var(--danger-soft)',
                              color: 'var(--danger)',
                            }}
                          >
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>
                              检测到多付/溢缴款项 RM {diffOverpaid.toFixed(2)}（OCR 累计 RM {totalOcrRm.toFixed(2)} 超出本批次应付 RM {summary.grandTotal.toFixed(2)}）。请核对单据金额，或提交后联系秘书处安排退款/抵扣。
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Append-only saved & queued receipts list (NO remove button) */}
                  {(savedReceipts.length > 0 || pendingReceipts.length > 0) && (
                    <div className="space-y-2">

                      {savedReceipts.map((r, i) => {
                        const isImg = (r.mime_type || '').startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(r.original_name);
                        const previewSrc = `/api/public/receipts/${r.id}${editToken ? `?token=${encodeURIComponent(editToken)}` : ''}`;
                        const ocrLabel =
                          r.ocr_amount_rm !== null && r.ocr_amount_rm !== ''
                            ? `OCR: RM ${Number(r.ocr_amount_rm).toFixed(2)}`
                            : '已存档（不可删除）';
                        return (
                          <div
                            key={`saved-${r.id}`}
                            className="flex items-center justify-between gap-2.5 rounded-[10px] border px-3 py-2 text-xs"
                            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {isImg && (
                                <button
                                  type="button"
                                  onClick={() => setReceiptLightbox({ url: previewSrc, name: r.original_name, subtitle: ocrLabel })}
                                  className="h-12 w-12 shrink-0 overflow-hidden rounded-[8px] border bg-white transition-transform hover:scale-105"
                                  style={{ borderColor: 'var(--border-strong)' }}
                                  title="点击放大预览汇款单据"
                                >
                                  <img src={previewSrc} alt={r.original_name} className="h-full w-full object-cover" />
                                </button>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 font-bold">
                                  <Lock className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                                  <span className="truncate">
                                    #{i + 1} {r.original_name}
                                  </span>
                                </div>
                                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                  {ocrLabel}
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {isImg ? (
                                <button
                                  type="button"
                                  onClick={() => setReceiptLightbox({ url: previewSrc, name: r.original_name, subtitle: ocrLabel })}
                                  className="tc-btn tc-btn-secondary tc-btn-sm !px-2 !py-1 text-[11px]"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>预览</span>
                                </button>
                              ) : (
                                <a
                                  href={previewSrc}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="tc-btn tc-btn-secondary tc-btn-sm !px-2 !py-1 text-[11px]"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>查看</span>
                                </a>
                              )}
                              <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)' }}>
                                已存档
                              </span>
                            </div>
                          </div>
                        );
                      })}

                      {pendingReceipts.map((p, i) => (
                        <div
                          key={`pending-${i}-${p.file.name}`}
                          className="flex items-center justify-between gap-2.5 rounded-[10px] border px-3 py-2 text-xs"
                          style={{ borderColor: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)' }}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {p.isImage && p.previewUrl && (
                              <button
                                type="button"
                                onClick={() => setReceiptLightbox({ url: p.previewUrl!, name: p.file.name, subtitle: p.note })}
                                className="h-12 w-12 shrink-0 overflow-hidden rounded-[8px] border bg-white transition-transform hover:scale-105"
                                style={{ borderColor: 'var(--brand-primary)' }}
                                title="点击放大预览汇款单据"
                              >
                                <img src={p.previewUrl} alt={p.file.name} className="h-full w-full object-cover" />
                              </button>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-bold">
                                {p.ocrBusy ? (
                                  <RedHeadBoatSpinner className="h-4 w-4" />
                                ) : (
                                  <Lock className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--brand-primary)' }} />
                                )}
                                <span className="truncate">{p.file.name}</span>
                              </div>
                              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                {p.note}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {p.isImage && p.previewUrl && (
                              <button
                                type="button"
                                onClick={() => setReceiptLightbox({ url: p.previewUrl!, name: p.file.name, subtitle: p.note })}
                                className="tc-btn tc-btn-secondary tc-btn-sm !px-2 !py-1 text-[11px]"
                              >
                                <Eye className="h-3 w-3" />
                                <span>预览</span>
                              </button>
                            )}
                            <span className="text-[10px] font-bold" style={{ color: 'var(--brand-primary-on-soft)' }}>
                              待随表提交
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <FloatingTextarea
                    label={t('其他备注（选填：房型、拼房、饮食或接送说明）', 'Additional Remarks (Optional: room sharing, diet, transfers)')}
                    rows={5}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                  />
                </div>
              </div>
            </section>
            </Reveal>

            {/* Payment Account Details (After Item D) — Full Maritime Teal (#21545C) Participant Guide Header */}
            <Reveal delayMs={110}>
            <section className="tc-card overflow-hidden p-0" style={{ borderColor: 'rgba(197, 161, 90, 0.55)' }}>
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 sm:px-6"
                style={{
                  background: 'linear-gradient(135deg, #21545C 0%, #183E44 100%)',
                  color: '#F2E9D5',
                  borderBottom: '2px solid #C5A15A',
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wider"
                    style={{ backgroundColor: '#C5A15A', color: '#292824' }}
                  >
                    汇款指南
                  </span>
                  <h3 className="text-base font-extrabold sm:text-lg" style={{ color: '#FFFFFF' }}>
                    大会官方汇款银行资料（Payment Arrangement）
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(bootstrap.settings.bank_account_no || '5140 8445 5047');
                      setBankCopied(true);
                      setTimeout(() => setBankCopied(false), 2200);
                    } catch {
                      // ignore
                    }
                  }}
                  className="tc-btn tc-btn-sm"
                  style={{ backgroundColor: '#F2E9D5', color: '#292824', border: '1.5px solid #C5A15A' }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{bankCopied ? '已复制账号' : '复制银行账号'}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 p-5 text-sm sm:grid-cols-3 sm:p-6">
                <div className="rounded-[10px] border p-3.5 sm:col-span-3" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                  <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                    {t('收款户名 (Account Name)', 'Account Name')}
                  </div>
                  <div className="mt-0.5 font-extrabold" style={{ color: 'var(--text-primary)' }}>
                    {bootstrap.settings.bank_account_name || 'THE SELANGOR AND KUALA LUMPUR TEO CHEW ASSOCIATION'}
                  </div>
                </div>
                <div className="rounded-[10px] border p-3.5" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                  <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                    {t('银行名称 (Bank)', 'Bank')}
                  </div>
                  <div className="mt-0.5 font-extrabold" style={{ color: 'var(--text-primary)' }}>
                    {bootstrap.settings.bank_name || 'Maybank (MBB)'}
                  </div>
                </div>
                <div className="rounded-[10px] border p-3.5 sm:col-span-2" style={{ borderColor: 'var(--brand-primary)', backgroundColor: 'var(--brand-primary-soft)' }}>
                  <div className="text-xs font-semibold" style={{ color: 'var(--brand-primary-on-soft)' }}>
                    {t('银行账号 (Account Number)', 'Account Number')}
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-extrabold tracking-wider" style={{ color: 'var(--brand-primary)' }}>
                    {bootstrap.settings.bank_account_no || '5140 8445 5047'}
                  </div>
                </div>
              </div>
            </section>
            </Reveal>

            {/* Terms & Conditions (Admin-configurable once finalized by Teochew) */}
            <Reveal delayMs={120}>
            <section className="tc-card p-5 sm:p-6">
              <h3 className="text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>
                {t('报名条款与细则（Terms & Conditions）', 'Terms & Conditions (T&C)')}
              </h3>
              {(bootstrap.settings.terms_and_conditions || '').trim() ? (
                <>
                  <div
                    className="mt-3 max-h-48 overflow-y-auto whitespace-pre-line rounded-[10px] border p-3.5 text-xs leading-relaxed"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)', color: 'var(--text-secondary)' }}
                  >
                    {bootstrap.settings.terms_and_conditions}
                  </div>
                  <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-xs font-semibold sm:text-sm">
                    <input
                      type="checkbox"
                      checked={tcAccepted}
                      onChange={(e) => setTcAccepted(e.target.checked)}
                      className="h-4 w-4 accent-[var(--brand-primary)]"
                    />
                    <span>
                      {t('本人已阅读并同意上述大会报名条款与细则', 'I have read and agree to the Convention Registration Terms & Conditions')}
                    </span>
                  </label>
                </>
              ) : (
                <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t(
                    '大会报名条款与细则（T&C）正由主办方最终核定中，定稿后将由秘书处实时发布于此。',
                    'Terms & Conditions are currently being finalised by the organiser and will be published here once confirmed.'
                  )}
                </p>
              )}
            </section>
            </Reveal>

            {/* Submit Bar */}
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="submit"
                disabled={submitting || (Boolean((bootstrap.settings.terms_and_conditions || '').trim()) && !tcAccepted)}
                className="tc-btn tc-btn-primary px-8 py-3 text-base"
              >
                {submitting
                  ? t('正在提交...', 'Submitting...')
                  : mode === 'edit'
                    ? t(`保存并更新（共 ${delegates.length} 位代表）`, `Save & Update (${delegates.length} Delegates)`)
                    : t(`提交属会批量报名（共 ${delegates.length} 位代表）`, `Submit Bulk Registration (${delegates.length} Delegates)`)}
              </button>
            </div>
          </form>
        )}
        </div>
      </div>

      <DelegateModal
        open={modalOpen}
        index={editingIndex === null ? delegates.length : editingIndex}
        initial={editingIndex === null ? null : delegates[editingIndex]}
        firstDelegate={delegates[0] || null}
        catalog={bootstrap.catalog}
        roommateOptions={mergedRoommateOptions}
        onCancel={() => {
          setModalOpen(false);
          setEditingIndex(null);
        }}
        onSave={handleSaveDelegate}
      />

      {receiptLightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="汇款单据预览"
          onClick={() => setReceiptLightbox(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="tc-panel tc-chat-dialog flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 border-b px-4 py-3" style={{ borderColor: 'var(--border-default)' }}>
              <div className="min-w-0">
                <div className="truncate text-sm font-extrabold">{receiptLightbox.name}</div>
                {receiptLightbox.subtitle && (
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {receiptLightbox.subtitle}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setReceiptLightbox(null)}
                className="tc-btn tc-btn-secondary tc-btn-sm !p-2"
                aria-label="关闭预览"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-black/20 p-4">
              <img
                src={receiptLightbox.url}
                alt={receiptLightbox.name}
                className="max-h-[75vh] max-w-full rounded-[10px] object-contain shadow-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
