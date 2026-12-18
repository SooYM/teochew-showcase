import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Calendar,
  Clock,
  Edit3,
  MapPin,
  MessageSquare,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ApiError, apiDelete, apiPostJson, getCsrfToken } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useEditMode } from '../context/EditModeContext';
import { EntityDetailRagModal, type EntityDetailTarget } from '../components/EntityDetailRagModal';
import { CalendarQuickModal, EditableText } from '../components/EditableText';
import { LiquidTabs } from '../components/LiquidTabs';
import { RedHeadBoatSpinner } from '../components/AnimatedRedHeadBoat';
import { TranslatedText } from '../components/TranslatedText';
import type { ActivityOption, BootstrapData } from '../types';

interface PublicEventsPageProps {
  bootstrap: BootstrapData;
  onNavigate: (path: string) => void;
}

const CN_WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function formatDateToChineseDay(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (Number.isNaN(dt.getTime())) return '';
  return `${mo}月${d}日（${CN_WEEKDAYS[dt.getDay()]}）`;
}

function formatTime24ToDisplay(hhmm: string): string {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '';
  const h24 = Number(m[1]);
  const min = m[2];
  const isPm = h24 >= 12;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}.${min} ${isPm ? 'P.M.' : 'A.M.'}`;
}

function parseChineseDateToIso(dayStr: string): string {
  const m = dayStr.match(/(\d{1,2})月(\d{1,2})日/);
  if (!m) return '2027-08-15';
  const mo = String(Number(m[1])).padStart(2, '0');
  const d = String(Number(m[2])).padStart(2, '0');
  return `2027-${mo}-${d}`;
}

function parseDisplayTimeTo24(timeStr: string): string {
  const m12 = timeStr.match(/(\d{1,2})[.:](\d{2})\s*([AP])\.?M\.?/i);
  if (m12) {
    let h = Number(m12[1]);
    const min = m12[2];
    const ap = m12[3].toUpperCase();
    if (ap === 'P' && h < 12) h += 12;
    if (ap === 'A' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${min}`;
  }
  const m24 = timeStr.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    return `${String(Number(m24[1])).padStart(2, '0')}:${m24[2]}`;
  }
  return '09:00';
}

function parseActivityLabel(label: string): {
  day: string;
  sortKey: number;
  time: string;
  title: string;
} {
  const trimmed = (label || '').trim();
  const full = trimmed.match(
    /^(\d{1,2}月\d{1,2}日(?:（[^）]+）|\([^)]+\))?)\s*([0-9]{1,2}[.:][0-9]{2}\s*(?:[AP]\.?M\.?)?)\s*[-–—]\s*(.+)$/i
  );
  if (full) {
    const dm = full[1].match(/(\d{1,2})月(\d{1,2})日/);
    const sortKey = dm ? Number(dm[1]) * 100 + Number(dm[2]) : 9999;
    return { day: full[1], sortKey, time: full[2].trim(), title: full[3].trim() };
  }
  const dateOnly = trimmed.match(/^(\d{1,2}月\d{1,2}日(?:（[^）]+）|\([^)]+\))?)\s*[-–—]?\s*(.+)$/);
  if (dateOnly) {
    const dm = dateOnly[1].match(/(\d{1,2})月(\d{1,2})日/);
    const sortKey = dm ? Number(dm[1]) * 100 + Number(dm[2]) : 9999;
    return { day: dateOnly[1], sortKey, time: '', title: dateOnly[2].trim() };
  }
  return { day: '大会日程', sortKey: 9999, time: '', title: trimmed };
}

export function PublicEventsPage({ bootstrap, onNavigate }: PublicEventsPageProps) {
  const { user: staff } = useAuth();
  const { editMode } = useEditMode();
  const isAdmin = staff !== null && ['superadmin', 'admin'].includes(staff.role);
  const canInlineEdit = isAdmin && editMode;

  const [selectedDay, setSelectedDay] = useState<string>('all');
  const [activeEntity, setActiveEntity] = useState<EntityDetailTarget | null>(null);
  const [quickCalendar, setQuickCalendar] = useState<{ title: string; rawDateText: string; isTime?: boolean } | null>(null);
  const [activities, setActivities] = useState<ActivityOption[]>(bootstrap.catalog.activities || []);

  // Inline admin schedule editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [formSeq, setFormSeq] = useState<number>(1);
  const [formDateIso, setFormDateIso] = useState('2027-08-15');
  const [formTime24, setFormTime24] = useState('09:00');
  const [formTitleZh, setFormTitleZh] = useState('');
  const [formLabelEn, setFormLabelEn] = useState('');
  const [formExclusive, setFormExclusive] = useState('');
  const [formFeatured, setFormFeatured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [adminMsg, setAdminMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const timeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActivities(bootstrap.catalog.activities || []);
  }, [bootstrap.catalog.activities]);

  const settings = bootstrap.settings || {};
  const hotelPackages = bootstrap.catalog.hotel_packages || [];

  const composedLabelZh = useMemo(() => {
    const dayText = formatDateToChineseDay(formDateIso);
    const timeText = formatTime24ToDisplay(formTime24);
    const title = formTitleZh.trim();
    if (!title) return '';
    if (dayText && timeText) return `${dayText} ${timeText} - ${title}`;
    if (dayText) return `${dayText} - ${title}`;
    return title;
  }, [formDateIso, formTime24, formTitleZh]);

  const triggerNativePicker = (input: HTMLInputElement | null) => {
    if (!input) return;
    input.focus();
    const pickerInput = input as HTMLInputElement & { showPicker?: () => void };
    if (typeof pickerInput.showPicker === 'function') {
      try {
        pickerInput.showPicker();
      } catch {
        // Fallback already focused
      }
    }
  };

  const openCreateActivity = () => {
    const nextSeq = activities.reduce((max, a) => Math.max(max, a.seq || 0), 0) + 1;
    const defaultDate = selectedDay !== 'all' ? parseChineseDateToIso(selectedDay) : '2027-08-15';
    setEditingCode(null);
    setFormSeq(nextSeq);
    setFormDateIso(defaultDate);
    setFormTime24('09:00');
    setFormTitleZh('');
    setFormLabelEn('');
    setFormExclusive('');
    setFormFeatured(false);
    setEditorOpen(true);
  };

  const openEditActivity = (act: ActivityOption & { label_en?: string | null; is_featured?: number }) => {
    const parsed = parseActivityLabel(act.label || '');
    setEditingCode(act.id);
    setFormSeq(act.seq || 1);
    setFormDateIso(parseChineseDateToIso(parsed.day));
    setFormTime24(parsed.time ? parseDisplayTimeTo24(parsed.time) : '09:00');
    setFormTitleZh(parsed.title || act.label || '');
    setFormLabelEn(act.label_en || '');
    setFormExclusive(act.exclusive_group || '');
    setFormFeatured(Boolean(act.is_featured) || ['act_12', 'act_16', 'act_18'].includes(act.id));
    setEditorOpen(true);
  };

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const finalLabel = composedLabelZh.trim();
    if (!finalLabel) return;
    setSaving(true);
    setAdminMsg(null);
    try {
      const payload = {
        seq: Number(formSeq) || 1,
        label_zh: finalLabel,
        label_en: formLabelEn.trim(),
        exclusive_group: formExclusive.trim(),
        is_featured: formFeatured ? 1 : 0,
        is_active: 1,
      };
      const res = editingCode
        ? await apiPostJson<{ activities: ActivityOption[] }>(`/api/admin/activities/${encodeURIComponent(editingCode)}`, payload, 'PUT')
        : await apiPostJson<{ activities: ActivityOption[] }>('/api/admin/activities', payload, 'POST');
      if (res.activities) setActivities(res.activities);
      const newDay = formatDateToChineseDay(formDateIso);
      if (newDay && selectedDay !== 'all' && selectedDay !== newDay) {
        setSelectedDay(newDay);
      }
      setAdminMsg({ ok: true, text: editingCode ? `活动日程已更新（${newDay}）。` : `新活动日程已添加，系统已自动归类至「${newDay}」。` });
      setEditorOpen(false);
    } catch (err) {
      setAdminMsg({ ok: false, text: err instanceof ApiError ? err.message : '保存日程失败' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteActivity = async (act: ActivityOption) => {
    if (!isAdmin) return;
    if (!window.confirm(`确认移除日程「#${act.seq} ${act.label}」吗？`)) return;
    setDeletingCode(act.id);
    setAdminMsg(null);
    try {
      const res = await apiDelete<{ activities: ActivityOption[] }>(`/api/admin/activities/${encodeURIComponent(act.id)}`);
      if (res.activities) setActivities(res.activities);
      setAdminMsg({ ok: true, text: `已移除日程「#${act.seq}」。` });
    } catch (err) {
      setAdminMsg({ ok: false, text: err instanceof ApiError ? err.message : '移除日程失败' });
    } finally {
      setDeletingCode(null);
    }
  };

  const handleUploadActivityImage = async (file: File) => {
    if (!isAdmin || !editingCode) return;
    setUploadingImg(true);
    setAdminMsg(null);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const resp = await fetch(`/api/admin/activities/${encodeURIComponent(editingCode)}/image`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'X-CSRF-Token': getCsrfToken() },
        body: fd,
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.message || '图片上传失败');
      if (data.activities) setActivities(data.activities);
      setAdminMsg({ ok: true, text: '活动配图已上传并实时生效。' });
    } catch (err) {
      setAdminMsg({ ok: false, text: err instanceof Error ? err.message : '图片上传失败' });
    } finally {
      setUploadingImg(false);
    }
  };

  const parsedActivities = useMemo(
    () =>
      activities.map((act) => {
        const parsed = parseActivityLabel(act.label || '');
        return {
          ...act,
          day: parsed.day,
          daySortKey: parsed.sortKey,
          time: parsed.time,
          title: parsed.title,
        };
      }),
    [activities]
  );

  const dayGroups = useMemo(() => {
    const groups: Array<{ day: string; sortKey: number; dayIndex: number; items: typeof parsedActivities }> = [];
    for (const item of parsedActivities) {
      let group = groups.find((g) => g.day === item.day);
      if (!group) {
        group = { day: item.day, sortKey: item.daySortKey, dayIndex: 0, items: [] };
        groups.push(group);
      }
      group.items.push(item);
    }
    groups.sort((a, b) => a.sortKey - b.sortKey);
    return groups.map((g, idx) => ({ ...g, dayIndex: idx + 1 }));
  }, [parsedActivities]);

  const dayTabItems = useMemo(
    () => [
      { id: 'all', label: `全部日程 (${activities.length})` },
      ...dayGroups.map((g) => ({
        id: g.day,
        label: `Day ${g.dayIndex} · ${g.day.replace(/（.*）/, '')}`,
      })),
    ],
    [activities.length, dayGroups]
  );

  const visibleDayGroups =
    selectedDay === 'all' ? dayGroups : dayGroups.filter((g) => g.day === selectedDay);

  const featuredEvents = [
    {
      id: 'act_12',
      seq: 12,
      tag: '重点盛会 01 · 8月16日',
      title: '接风宴“潮人之夜”',
      meta: '6.30 P.M. 入席 · 7.00 P.M. 开席 · Grand Ballroom L15',
    },
    {
      id: 'act_16',
      seq: 16,
      tag: '重点盛会 02 · 8月17日',
      title: '红头船大讲堂：AI',
      meta: '2.00 P.M. 主题论坛 · Lagoon 2, Sunway Resort L15',
    },
    {
      id: 'act_18',
      seq: 18,
      tag: '重点盛会 03 · 8月17日',
      title: '周年纪念联合晚宴',
      meta: '6.30 P.M. 入席 · 7.00 P.M. 开席 · Grand Ballroom L15',
    },
  ];

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onNavigate('/booths')}
          className="tc-btn tc-btn-primary tc-btn-sm"
        >
          <span>浏览虚拟展位</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/gallery')}
          className="tc-btn tc-btn-secondary tc-btn-sm"
        >
          <span>进入精彩图库</span>
        </button>
      </div>

      {/* Convention Overview & 3 Signature Events */}
      <section
        data-tour="events-header"
        className="tc-card mono-enter overflow-hidden p-0"
        style={{ borderColor: 'rgba(197, 161, 90, 0.6)' }}
      >
        <div
          className="px-5 py-5 sm:px-6"
          style={{
            background: 'linear-gradient(135deg, #21545C 0%, #183E44 100%)',
            color: '#F2E9D5',
            borderBottom: '2px solid #C5A15A',
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold"
              style={{ backgroundColor: '#C5A15A', color: '#292824' }}
            >
              <Calendar className="h-4 w-4" />
              <EditableText
                cmsKey="cms_events_eyebrow"
                defaultText="大会活动介绍与参会指南 · 免登录查看"
                label="日程页顶部徽章"
              />
            </span>
            <EditableText
              cmsKey="convention_dates"
              editorType="date"
              defaultText={settings.convention_dates || '2027年8月15日至8月17日'}
              label="大会日期"
              className="text-sm font-bold"
              style={{ color: '#F2E9D5' }}
            />
          </div>
          <h1 className="mono-display mt-2 text-2xl font-extrabold sm:text-3xl" style={{ color: '#FFFFFF' }}>
            <EditableText
              cmsKey="cms_events_hero_title"
              defaultText="2027 马潮联全国代表大会 · 活动介绍与完整日程"
              label="日程页主标题"
            />
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-1 text-sm font-medium" style={{ color: 'rgba(242, 233, 213, 0.9)' }}>
            <span>地点：</span>
            <EditableText
              cmsKey="convention_venue"
              editorType="map"
              mapQueryKey="cms_venue_map_query"
              defaultText={settings.convention_venue || '吉隆坡双威度假酒店 Sunway Resort Hotel'}
              label="大会举办地点"
            />
            <span>· 报名截止：</span>
            <EditableText
              cmsKey="registration_deadline"
              editorType="date"
              defaultText={settings.registration_deadline || '2027年7月15日'}
              label="报名截止日期"
            />
          </p>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {/* 3 Signature Highlight Events */}
          <div data-tour="events-highlights">
            <div className="mb-3 flex items-center gap-2 text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>
              <Sparkles className="h-5 w-5" style={{ color: 'var(--brand-primary)' }} />
              <EditableText
                cmsKey="cms_events_featured_heading"
                defaultText="三大重点盛会（点击查看详情与 AI 问答）"
                label="三大重点盛会标题"
              />
            </div>
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
              {featuredEvents.map((ev) => {
                const matchedAct = activities.find((a) => a.id === ev.id);
                return (
                  <div
                    key={ev.id}
                    role={canInlineEdit ? undefined : 'button'}
                    tabIndex={canInlineEdit ? undefined : 0}
                    onClick={() => {
                      if (canInlineEdit) return;
                      setActiveEntity({
                        kind: 'event',
                        id: ev.id,
                        seq: ev.seq,
                        label: matchedAct?.label || ev.title,
                        image_url: matchedAct?.image_url,
                      });
                    }}
                    onKeyDown={(e) => {
                      if (canInlineEdit) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveEntity({
                          kind: 'event',
                          id: ev.id,
                          seq: ev.seq,
                          label: matchedAct?.label || ev.title,
                          image_url: matchedAct?.image_url,
                        });
                      }
                    }}
                    className={`flex flex-col justify-between gap-2 rounded-[14px] border-2 p-4 text-left transition-transform ${
                      canInlineEdit ? '' : 'cursor-pointer hover:-translate-y-0.5'
                    }`}
                    style={{
                      borderColor: 'var(--accent-gold-border, #C5A15A)',
                      backgroundColor: 'var(--bg-soft)',
                    }}
                  >
                    <div>
                      <span
                        className="inline-block rounded-full px-2.5 py-0.5 text-xs font-extrabold text-white"
                        style={{ backgroundColor: '#ED1C24' }}
                      >
                        <EditableText
                          cmsKey={`cms_events_feat_${ev.id}_tag`}
                          editorType="date"
                          defaultText={ev.tag}
                          label={`${ev.title} 徽章`}
                        />
                      </span>
                      <div className="mt-2 text-lg font-extrabold" style={{ color: 'var(--text-primary)' }}>
                        <EditableText
                          cmsKey={`cms_events_feat_${ev.id}_title`}
                          defaultText={ev.title}
                          label={`${ev.title} 标题`}
                        />
                      </div>
                      <div className="mt-1 flex items-start gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setQuickCalendar({
                              title: ev.title,
                              rawDateText: `${ev.tag} ${ev.meta}`,
                              isTime: true,
                            });
                          }}
                          title="点击查看日历并添加日程提醒"
                          aria-label={`查看 ${ev.title} 日历时间`}
                          className="mt-0.5 shrink-0 cursor-pointer rounded p-0.5 transition-transform hover:scale-110"
                          style={{ color: 'var(--info-teal)' }}
                        >
                          <Clock className="h-3.5 w-3.5" />
                        </button>
                        <EditableText
                          cmsKey={`cms_events_feat_${ev.id}_meta`}
                          editorType="time"
                          defaultText={ev.meta}
                          label={`${ev.title} · ${ev.tag}`}
                        />
                      </div>
                    </div>
                    <div className="mt-1 inline-flex items-center gap-1 text-xs font-extrabold" style={{ color: 'var(--brand-primary-on-soft)' }}>
                      <MessageSquare className="h-3.5 w-3.5" />
                      <EditableText
                        cmsKey="cms_events_feat_cta"
                        defaultText="查看活动详情 / 咨询 AI"
                        label="重点盛会底部提示"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Venue & Accommodation Quick Reference */}
          <div
            className="grid grid-cols-1 gap-4 rounded-[14px] border p-4 md:grid-cols-2"
            style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-extrabold" style={{ color: 'var(--info-teal)' }}>
                <MapPin className="h-4 w-4 shrink-0" />
                <EditableText
                  cmsKey="cms_events_venue_card_title"
                  defaultText="大会主会场信息"
                  label="主会场信息标题"
                />
              </div>
              <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                <EditableText
                  cmsKey="convention_venue"
                  editorType="map"
                  mapQueryKey="cms_venue_map_query"
                  defaultText={settings.convention_venue || '吉隆坡双威度假酒店 Sunway Resort Hotel'}
                  label="大会主会场地址"
                />
              </p>
              <EditableText
                as="p"
                multiline
                cmsKey="cms_events_venue_hosts"
                defaultText="主办单位：雪隆潮州会馆 · 协办单位：巴生滨海潮州会馆、适耕庄潮州会馆、雪兰莪沙白县韩江公会。"
                label="主办与协办单位说明"
                className="text-xs leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-extrabold" style={{ color: 'var(--brand-primary)' }}>
                <Building2 className="h-4 w-4 shrink-0" />
                <EditableText
                  cmsKey="cms_events_hotel_card_title"
                  defaultText="大会指定酒店住宿参考"
                  label="酒店住宿参考标题"
                />
              </div>
              {hotelPackages.length > 0 ? (
                <ul className="space-y-1 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  {hotelPackages.slice(0, 4).map((pkg) => (
                    <li key={pkg.code}>
                      • {pkg.label}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  提供 Sunway Resort（RM597/晚）及 Sunway Pyramid（RM397/晚）大会协议房晚配套，可在报名表勾选。
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Full 18-Item Programme with Liquid Glass Day Switcher */}
      <section data-tour="events-timeline" className="tc-card space-y-5 p-5 sm:p-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold" style={{ color: 'var(--text-primary)' }}>
                  <EditableText
                    cmsKey="cms_events_timeline_title"
                    label="日程时间轴标题"
                    defaultText={`大会完整活动日程（共 ${activities.length} 项）`}
                  />
                </h2>
                {canInlineEdit && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold"
                    style={{ backgroundColor: 'rgba(237, 28, 36, 0.9)', color: '#FFFFFF', border: '1px solid #C5A15A' }}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>编辑模式：点击任意日程即可修改</span>
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                {canInlineEdit
                  ? '编辑模式已开启：直接点击任意活动项目即可编辑日期/时间/标题或上传配图。'
                  : '点击按日期筛选，点击任意项目可查看详细介绍或向大会 AI 提问。'}
              </p>
            </div>
            {canInlineEdit && (
              <button
                type="button"
                onClick={openCreateActivity}
                className="tc-btn tc-btn-primary tc-btn-sm shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>新增日程项目</span>
              </button>
            )}
          </div>
          <div className="w-full max-w-full">
            <LiquidTabs
              items={dayTabItems}
              value={selectedDay}
              onChange={setSelectedDay}
              ariaLabel="按大会日期筛选日程"
            />
          </div>
        </div>

        {adminMsg && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-[12px] border-2 px-4 py-2.5 text-sm font-bold"
            style={{
              borderColor: adminMsg.ok ? 'var(--success)' : 'var(--danger)',
              backgroundColor: adminMsg.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
              color: 'var(--text-primary)',
            }}
          >
            <span>{adminMsg.text}</span>
            <button
              type="button"
              onClick={() => setAdminMsg(null)}
              className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[32px] !px-2"
              aria-label="关闭提示"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="space-y-6">
          {visibleDayGroups.map((group) => (
            <div key={group.day}>
              <div className="mb-3 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setQuickCalendar({
                      title: `DAY ${group.dayIndex} · ${group.day}`,
                      rawDateText: group.day,
                      isTime: false,
                    })
                  }
                  title="点击查看日历并添加到日程"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-extrabold tracking-wide transition-opacity hover:opacity-85"
                  style={{
                    backgroundColor: '#21545C',
                    color: '#F2E9D5',
                    border: '1.5px solid #C5A15A',
                  }}
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>DAY {group.dayIndex} · {group.day}</span>
                </button>
                <div className="h-px flex-1" style={{ backgroundColor: 'var(--accent-gold-border, var(--border-default))' }} />
                <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  共 {group.items.length} 项活动
                </span>
              </div>

              <ol
                className="relative ml-3 space-y-2.5 border-l-2 pl-5 sm:ml-4 sm:pl-6"
                style={{ borderColor: 'rgba(197, 161, 90, 0.55)' }}
              >
                {(() => {
                  type ParsedAct = (typeof parsedActivities)[number];
                  const normalizeSlotTime = (rawTime: string) =>
                    rawTime.trim().toUpperCase().replace(/\s+/g, '').replace(/\./g, ':').replace(/:([AP]):M:?$/, '$1M');

                  const bucketOrder: string[] = [];
                  const buckets = new Map<string, ParsedAct[]>();
                  for (const act of group.items) {
                    const normTime = act.time ? normalizeSlotTime(act.time) : '';
                    const key = act.exclusive_group
                      ? `grp:${act.exclusive_group}`
                      : normTime
                        ? `time:${normTime}`
                        : `id:${act.id}`;
                    if (!buckets.has(key)) {
                      bucketOrder.push(key);
                      buckets.set(key, []);
                    }
                    buckets.get(key)!.push(act);
                  }

                  const slots: Array<
                    | { kind: 'single'; act: ParsedAct }
                    | { kind: 'choice'; time: string; isTour: boolean; items: ParsedAct[] }
                  > = bucketOrder.map((key) => {
                    const list = buckets.get(key)!;
                    if (list.length > 1) {
                      const isTour = list.some(
                        (a) => a.id === 'act_08' || a.id === 'act_09' || a.exclusive_group === 'half_day_tour'
                      );
                      return { kind: 'choice', time: list[0].time || '', isTour, items: list };
                    }
                    return { kind: 'single', act: list[0] };
                  });

                  return slots.map((slot) => {
                    if (slot.kind === 'choice') {
                      const seqLabel = slot.items.map((x) => x.seq).join('/');
                      return (
                        <li key={`choice-${seqLabel}`} className="relative">
                          <span
                            className="absolute -left-[33px] top-3.5 flex h-6 w-6 items-center justify-center rounded-full font-mono text-[9px] font-extrabold shadow-sm sm:-left-[37px]"
                            style={{
                              backgroundColor: '#C5A15A',
                              color: '#292824',
                              border: '2px solid #21545C',
                            }}
                          >
                            {seqLabel}
                          </span>
                          <div
                            className="rounded-[12px] border p-3.5"
                            style={{
                              borderColor: '#C5A15A',
                              backgroundColor: 'var(--accent-gold-soft, rgba(197, 161, 90, 0.14))',
                            }}
                          >
                            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  role="button"
                                  tabIndex={0}
                                  title="点击查看日历并添加到日程"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setQuickCalendar({
                                      title: slot.isTour
                                        ? `双路线半日游 (${group.day})`
                                        : `同时段并行活动 (${group.day} ${slot.time})`,
                                      rawDateText: `${group.day} ${slot.time}`,
                                      isTime: true,
                                    });
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setQuickCalendar({
                                        title: slot.isTour
                                          ? `双路线半日游 (${group.day})`
                                          : `同时段并行活动 (${group.day} ${slot.time})`,
                                        rawDateText: `${group.day} ${slot.time}`,
                                        isTime: true,
                                      });
                                    }
                                  }}
                                  className="cursor-pointer rounded-[8px] px-2.5 py-1 font-mono text-xs font-extrabold underline decoration-dotted underline-offset-2 hover:opacity-85"
                                  style={{
                                    backgroundColor: '#21545C',
                                    color: '#F2E9D5',
                                    border: '1px solid #C5A15A',
                                  }}
                                >
                                  {slot.time}
                                </span>
                                <span
                                  className="rounded-full px-2.5 py-0.5 text-xs font-extrabold"
                                  style={{ backgroundColor: '#C5A15A', color: '#292824' }}
                                >
                                  {slot.isTour
                                    ? '同时段 · 二选一（免收费）'
                                    : slot.items.length === 2
                                      ? '同时段 · 二选一'
                                      : `同时段 · ${slot.items.length}选1`}
                                </span>
                              </div>
                              <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                                每人限选一项
                              </span>
                            </div>
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                              {slot.items.map((act, idx) => (
                                <button
                                  key={act.id}
                                  type="button"
                                  onClick={() => {
                                    if (canInlineEdit) {
                                      openEditActivity(act);
                                      return;
                                    }
                                    setActiveEntity({
                                      kind: 'event',
                                      id: act.id,
                                      seq: act.seq,
                                      label: act.label,
                                      image_url: act.image_url,
                                    });
                                  }}
                                  className={`flex cursor-pointer flex-col justify-between gap-2 rounded-[10px] border p-3 text-left transition-transform hover:-translate-y-0.5 ${
                                    canInlineEdit ? 'outline-2 outline-dashed outline-[#C5A15A] outline-offset-1' : ''
                                  }`}
                                  style={{
                                    borderColor: 'var(--border-strong)',
                                    backgroundColor: 'var(--bg-surface)',
                                  }}
                                >
                                  <div className="flex items-start gap-2.5">
                                    {act.image_url && (
                                      <img
                                        src={act.image_url}
                                        alt={act.title}
                                        className="h-12 w-16 shrink-0 rounded-[6px] border object-cover"
                                        style={{ borderColor: 'var(--border-default)' }}
                                        loading="lazy"
                                      />
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <span
                                        className="mb-1 inline-block rounded-full px-2 py-0.5 text-xs font-extrabold"
                                        style={{ backgroundColor: '#21545C', color: '#F2E9D5' }}
                                      >
                                        选项 {String.fromCharCode(65 + idx)} · #{act.seq}
                                      </span>
                                      <div className="text-sm font-bold leading-snug" style={{ color: 'var(--text-primary)' }}>
                                        <TranslatedText
                                          text={act.title.replace(/（每人只限选择参加其中一个旅游团，免收费）/, '')}
                                          showBadge={false}
                                        />
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                    {canInlineEdit ? (
                                      <span
                                        role="button"
                                        tabIndex={0}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (deletingCode !== act.id) void handleDeleteActivity(act);
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            if (deletingCode !== act.id) void handleDeleteActivity(act);
                                          }
                                        }}
                                        className="tc-btn tc-btn-danger tc-btn-sm !min-h-[34px] !px-2.5 text-xs"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        <span>删除</span>
                                      </span>
                                    ) : (
                                      <span />
                                    )}
                                    <div
                                      className="inline-flex items-center justify-end gap-1 text-xs font-bold"
                                      style={{ color: canInlineEdit ? '#C5A15A' : 'var(--info-teal)' }}
                                    >
                                      {canInlineEdit ? <Edit3 className="h-3.5 w-3.5" /> : <MessageSquare className="h-3.5 w-3.5" />}
                                      <span>{canInlineEdit ? '点击编辑' : '查看详情 / AI'}</span>
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        </li>
                      );
                    }

                    const act = slot.act;
                    const isFeatured = ['act_12', 'act_16', 'act_18'].includes(act.id);
                    return (
                      <li key={act.id} className="relative">
                        <span
                          className="absolute -left-[31px] top-3.5 flex h-5 w-5 items-center justify-center rounded-full font-mono text-[9px] font-extrabold text-white shadow-sm sm:-left-[35px]"
                          style={{
                            backgroundColor: isFeatured ? '#ED1C24' : '#21545C',
                            border: '2px solid #C5A15A',
                          }}
                        >
                          {act.seq}
                        </span>

                        <button
                          type="button"
                          onClick={() => {
                            if (canInlineEdit) {
                              openEditActivity(act);
                              return;
                            }
                            setActiveEntity({
                              kind: 'event',
                              id: act.id,
                              seq: act.seq,
                              label: act.label,
                              image_url: act.image_url,
                            });
                          }}
                          className={`flex w-full cursor-pointer flex-col gap-2 rounded-[12px] border px-3.5 py-3 text-left transition-transform hover:-translate-y-0.5 sm:flex-row sm:items-center sm:justify-between ${
                            canInlineEdit ? 'outline-2 outline-dashed outline-[#C5A15A] outline-offset-1' : ''
                          }`}
                          style={{
                            borderColor: isFeatured ? '#ED1C24' : 'var(--border-default)',
                            backgroundColor: isFeatured ? 'var(--brand-primary-soft)' : 'var(--bg-soft)',
                          }}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                            {act.time && (
                              <span
                                role={canInlineEdit ? undefined : 'button'}
                                tabIndex={canInlineEdit ? undefined : 0}
                                title={canInlineEdit ? undefined : '点击查看日历并添加到日程'}
                                onClick={(e) => {
                                  if (canInlineEdit) return;
                                  e.stopPropagation();
                                  setQuickCalendar({
                                    title: act.title,
                                    rawDateText: `${act.day} ${act.time}`,
                                    isTime: true,
                                  });
                                }}
                                onKeyDown={(e) => {
                                  if (canInlineEdit) return;
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setQuickCalendar({
                                      title: act.title,
                                      rawDateText: `${act.day} ${act.time}`,
                                      isTime: true,
                                    });
                                  }
                                }}
                                className={`shrink-0 rounded-[8px] px-2.5 py-1 font-mono text-xs font-extrabold ${
                                  canInlineEdit ? '' : 'cursor-pointer underline decoration-dotted underline-offset-2 hover:opacity-85'
                                }`}
                                style={{
                                  backgroundColor: isFeatured ? '#ED1C24' : 'var(--bg-surface)',
                                  color: isFeatured ? '#FFFFFF' : 'var(--info-teal)',
                                  border: isFeatured ? '1px solid #C5A15A' : '1px solid var(--border-default)',
                                }}
                              >
                                {act.time}
                              </span>
                            )}
                            {act.image_url && (
                              <img
                                src={act.image_url}
                                alt={act.title}
                                className="h-12 w-16 shrink-0 rounded-[6px] border object-cover"
                                style={{ borderColor: 'var(--border-default)' }}
                                loading="lazy"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {isFeatured && (
                                  <span
                                    className="inline-block rounded-full px-2 py-0.5 text-xs font-extrabold text-white"
                                    style={{ backgroundColor: '#ED1C24' }}
                                  >
                                    重点活动
                                  </span>
                                )}
                                <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                                  <TranslatedText text={act.title} showBadge={false} />
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 self-end sm:self-center">
                            {canInlineEdit ? (
                              <>
                                <span className="inline-flex items-center gap-1 text-xs font-bold" style={{ color: '#C5A15A' }}>
                                  <Edit3 className="h-3.5 w-3.5" />
                                  <span>点击编辑</span>
                                </span>
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (deletingCode !== act.id) void handleDeleteActivity(act);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      if (deletingCode !== act.id) void handleDeleteActivity(act);
                                    }
                                  }}
                                  className="tc-btn tc-btn-danger tc-btn-sm !min-h-[34px] !px-2.5 text-xs"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>{deletingCode === act.id ? '删除中...' : '删除'}</span>
                                </span>
                              </>
                            ) : (
                              <span
                                className="inline-flex shrink-0 items-center gap-1 text-xs font-bold"
                                style={{ color: isFeatured ? '#ED1C24' : 'var(--info-teal)' }}
                              >
                                <MessageSquare className="h-4 w-4" />
                                <span>查看详情</span>
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  });
                })()}
              </ol>
            </div>
          ))}
        </div>
      </section>

      <CalendarQuickModal
        open={quickCalendar !== null}
        onClose={() => setQuickCalendar(null)}
        title={quickCalendar?.title || ''}
        rawDateText={quickCalendar?.rawDateText || ''}
        venue={settings.convention_venue}
        isTime={quickCalendar?.isTime}
      />

      <EntityDetailRagModal target={activeEntity} onClose={() => setActiveEntity(null)} />

      {/* Inline Admin Schedule Create / Edit Modal */}
      {isAdmin &&
        editorOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingCode ? '编辑日程项目' : '新增日程项目'}
            onClick={() => !saving && setEditorOpen(false)}
            className="fixed inset-0 z-[999] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="tc-panel mono-modal-in flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden"
              style={{ boxShadow: 'var(--shadow-modal)' }}
            >
              <div
                className="flex items-center justify-between gap-3 border-b px-5 py-4"
                style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
              >
                <h2 className="flex items-center gap-2 text-lg font-extrabold" style={{ color: 'var(--text-primary)' }}>
                  <Calendar className="h-5 w-5" style={{ color: 'var(--brand-primary)' }} />
                  <span>{editingCode ? `编辑日程 · #${formSeq}` : '新增大会日程项目'}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="tc-btn tc-btn-secondary tc-btn-sm !p-2"
                  aria-label="关闭窗口"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveActivity} className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
                <div className="grid grid-cols-1 items-end gap-3.5 sm:grid-cols-2">
                  {/* Pop-out Date Picker */}
                  <div className="space-y-1.5">
                    <label htmlFor="act-date-picker" className="block text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                      活动日期 *
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="act-date-picker"
                        ref={dateInputRef}
                        type="date"
                        className="tc-input flex-1"
                        value={formDateIso}
                        onChange={(e) => setFormDateIso(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => triggerNativePicker(dateInputRef.current)}
                        className="tc-btn tc-btn-secondary tc-btn-sm shrink-0 !min-h-[46px]"
                        aria-label="弹出日历选择日期"
                        title="弹出日历选择日期"
                      >
                        <Calendar className="h-4 w-4" />
                        <span>日历</span>
                      </button>
                    </div>
                  </div>

                  {/* Pop-out Clock Picker */}
                  <div className="space-y-1.5">
                    <label htmlFor="act-time-picker" className="block text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                      活动时间 *
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="act-time-picker"
                        ref={timeInputRef}
                        type="time"
                        className="tc-input flex-1"
                        value={formTime24}
                        onChange={(e) => setFormTime24(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => triggerNativePicker(timeInputRef.current)}
                        className="tc-btn tc-btn-secondary tc-btn-sm shrink-0 !min-h-[46px]"
                        aria-label="弹出时钟选择时间"
                        title="弹出时钟选择时间"
                      >
                        <Clock className="h-4 w-4" />
                        <span>时钟</span>
                      </button>
                    </div>
                  </div>

                  <p className="-mt-1.5 text-[11px] font-semibold sm:col-span-2" style={{ color: 'var(--text-muted)' }}>
                    支持任意新日期（不限原3天），保存后系统将自动按时间顺序归类并生成对应分日标签。
                  </p>

                  <label className="space-y-1 text-xs font-bold sm:col-span-2" style={{ color: 'var(--text-secondary)' }}>
                    <span>活动名称（中文）*</span>
                    <input
                      className="tc-input"
                      placeholder="例：接风宴“潮人之夜” 或 红头船大讲堂：AI"
                      value={formTitleZh}
                      onChange={(e) => setFormTitleZh(e.target.value)}
                      required
                    />
                  </label>

                  {composedLabelZh && (
                    <div
                      className="rounded-[12px] border px-3.5 py-2.5 text-xs font-bold sm:col-span-2"
                      style={{ borderColor: 'var(--accent-gold-border, var(--border-default))', backgroundColor: 'var(--bg-soft)', color: 'var(--text-primary)' }}
                    >
                      <span style={{ color: 'var(--text-muted)' }}>自动识别并保存为：</span>
                      <span className="ml-1">{composedLabelZh}</span>
                    </div>
                  )}

                  <label className="space-y-1 text-xs font-bold sm:col-span-2" style={{ color: 'var(--text-secondary)' }}>
                    <span>英文名称（选填）</span>
                    <input
                      className="tc-input"
                      placeholder="English label (optional)"
                      value={formLabelEn}
                      onChange={(e) => setFormLabelEn(e.target.value)}
                    />
                  </label>

                  <label className="space-y-1 text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                    <span>日程序号 *</span>
                    <input
                      type="number"
                      min={1}
                      className="tc-input"
                      value={formSeq}
                      onChange={(e) => setFormSeq(Number(e.target.value) || 1)}
                      required
                    />
                  </label>

                  <label className="space-y-1 text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                    <span>互斥分组（选填，如 half_day_tour）</span>
                    <input
                      className="tc-input"
                      placeholder="留空为普通日程"
                      value={formExclusive}
                      onChange={(e) => setFormExclusive(e.target.value)}
                    />
                  </label>

                  <label className="flex items-center gap-2 text-sm font-bold sm:col-span-2" style={{ color: 'var(--text-primary)' }}>
                    <input
                      type="checkbox"
                      checked={formFeatured}
                      onChange={(e) => setFormFeatured(e.target.checked)}
                    />
                    <span>标记为重点盛会（高亮红边展示）</span>
                  </label>
                </div>

                {editingCode && (
                  <div
                    className="space-y-2 rounded-[12px] border p-3.5"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                  >
                    <div className="text-xs font-extrabold" style={{ color: 'var(--text-primary)' }}>
                      直接上传 / 更换此活动配图
                    </div>
                    <label className="tc-btn tc-btn-secondary tc-btn-sm cursor-pointer">
                      {uploadingImg ? <RedHeadBoatSpinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                      <span>{uploadingImg ? '上传图片中...' : '选择活动封面图'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={uploadingImg}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleUploadActivityImage(f);
                        }}
                      />
                    </label>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4" style={{ borderColor: 'var(--border-default)' }}>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditorOpen(false)}
                    className="tc-btn tc-btn-secondary"
                  >
                    取消
                  </button>
                  <button type="submit" disabled={saving} className="tc-btn tc-btn-primary">
                    {saving ? <RedHeadBoatSpinner className="h-4 w-4" /> : <Edit3 className="h-4 w-4" />}
                    <span>{saving ? '保存中...' : editingCode ? '保存日程修改' : '确认新增日程'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </main>
  );
}
