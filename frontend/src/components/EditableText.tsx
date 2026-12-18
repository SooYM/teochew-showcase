import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bold, Calendar, CalendarPlus, Clock, Download, Edit3, ExternalLink, Highlighter, Italic, MapPin, Palette, RotateCcw, Save, Type, Underline, X } from 'lucide-react';
import { useEditMode } from '../context/EditModeContext';
import { RedHeadBoatSpinner } from './AnimatedRedHeadBoat';

export type EditableFieldType = 'text' | 'multiline' | 'date' | 'time' | 'map';

interface EditableTextProps {
  cmsKey: string;
  defaultText: string;
  as?: 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'div';
  multiline?: boolean;
  editorType?: EditableFieldType;
  mapQueryKey?: string;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}

function extractMapQuery(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  // Extract @lat,lng from pasted Google Maps share URL
  const atMatch = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) return `${atMatch[1]},${atMatch[2]}`;
  const qMatch = s.match(/[?&](?:q|query)=([^&]+)/);
  if (qMatch) {
    try {
      return decodeURIComponent(qMatch[1].replace(/\+/g, ' '));
    } catch {
      return qMatch[1];
    }
  }
  return s;
}

function formatIsoDateCn(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日`;
}

function formatTime24Display(hhmm: string): string {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return hhmm;
  const h24 = Number(m[1]);
  const isPm = h24 >= 12;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}.${m[2]} ${isPm ? 'P.M.' : 'A.M.'}`;
}

function stripRichMarkup(raw: string): string {
  return (raw || '')
    .replace(/\[\/?(?:size|color|hl)(?:=[^\]]+)?\]/g, '')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .replace(/\*/g, '')
    .trim();
}

interface ParsedCalendarInfo {
  year: number;
  month: number;
  startDay: number;
  endDay: number;
  hour?: number;
  minute?: number;
}

function parseCalendarFromText(raw: string): ParsedCalendarInfo {
  const clean = stripRichMarkup(raw);
  let year = 2027;
  let month = 8;
  let startDay = 15;
  let endDay = 15;

  const rangeCn = clean.match(/(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*[至\-–—~]\s*(?:(\d{4})\s*年\s*)?(?:(\d{1,2})\s*月\s*)?(\d{1,2})\s*日/);
  if (rangeCn) {
    if (rangeCn[1]) year = Number(rangeCn[1]);
    month = Number(rangeCn[2]);
    startDay = Number(rangeCn[3]);
    endDay = Number(rangeCn[6]);
  } else {
    const singleCn = clean.match(/(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
    if (singleCn) {
      if (singleCn[1]) year = Number(singleCn[1]);
      month = Number(singleCn[2]);
      startDay = Number(singleCn[3]);
      endDay = startDay;
    } else {
      const iso = clean.match(/(\d{4})-(\d{2})-(\d{2})/);
      if (iso) {
        year = Number(iso[1]);
        month = Number(iso[2]);
        startDay = Number(iso[3]);
        endDay = startDay;
      }
    }
  }

  let hour: number | undefined;
  let minute: number | undefined;
  const t12 = clean.match(/(\d{1,2})[.:](\d{2})\s*([AP])\.?M\.?/i);
  if (t12) {
    let h = Number(t12[1]);
    minute = Number(t12[2]);
    const ap = t12[3].toUpperCase();
    if (ap === 'P' && h < 12) h += 12;
    if (ap === 'A' && h === 12) h = 0;
    hour = h;
  } else {
    const t24 = clean.match(/\b(\d{1,2}):(\d{2})\b/);
    if (t24) {
      hour = Number(t24[1]);
      minute = Number(t24[2]);
    }
  }

  return { year, month, startDay, endDay: Math.max(startDay, endDay), hour, minute };
}

function buildCalendarDates(info: ParsedCalendarInfo): { start: string; end: string } {
  const pad = (n: number) => String(n).padStart(2, '0');
  if (info.hour !== undefined && info.minute !== undefined) {
    const start = `${info.year}${pad(info.month)}${pad(info.startDay)}T${pad(info.hour)}${pad(info.minute)}00`;
    const endHour = Math.min(23, info.hour + 2);
    const end = `${info.year}${pad(info.month)}${pad(info.endDay)}T${pad(endHour)}${pad(info.minute)}00`;
    return { start, end };
  }
  const start = `${info.year}${pad(info.month)}${pad(info.startDay)}`;
  const nextDt = new Date(info.year, info.month - 1, info.endDay + 1);
  const end = `${nextDt.getFullYear()}${pad(nextDt.getMonth() + 1)}${pad(nextDt.getDate())}`;
  return { start, end };
}

function downloadIcsEvent(title: string, info: ParsedCalendarInfo, location: string) {
  const { start, end } = buildCalendarDates(info);
  const isTimed = start.includes('T');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Teochew 2027 National Convention//ZH',
    'BEGIN:VEVENT',
    `SUMMARY:${title.replace(/\r?\n/g, ' ')}`,
    isTimed ? `DTSTART:${start}` : `DTSTART;VALUE=DATE:${start}`,
    isTimed ? `DTEND:${end}` : `DTEND;VALUE=DATE:${end}`,
    `LOCATION:${location.replace(/\r?\n/g, ' ')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `teochew-2027-${info.year}-${info.month}-${info.startDay}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const LUNAR_DAYS = [
  '',
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

function getLunarDateInfo(year: number, month: number, day: number): {
  yearName: string;
  monthName: string;
  dayNum: number;
  dayLabel: string;
  cellLabel: string;
} {
  try {
    const dt = new Date(year, month - 1, day);
    const parts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).formatToParts(dt);
    const yearName = parts.find((p) => (p.type as string) === 'yearName')?.value || '';
    const monthName = parts.find((p) => p.type === 'month')?.value || '';
    const rawDay = parts.find((p) => p.type === 'day')?.value || '1';
    const dayNum = Math.max(1, Math.min(30, parseInt(rawDay, 10) || 1));
    const dayLabel = LUNAR_DAYS[dayNum] || rawDay;
    return {
      yearName,
      monthName,
      dayNum,
      dayLabel,
      cellLabel: dayNum === 1 ? monthName || '初一' : dayLabel,
    };
  } catch {
    return { yearName: '', monthName: '', dayNum: 1, dayLabel: '', cellLabel: '' };
  }
}

export function CalendarQuickModal({
  open,
  onClose,
  title,
  rawDateText,
  venue,
  isTime = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  rawDateText: string;
  venue?: string;
  isTime?: boolean;
}) {
  if (!open || typeof document === 'undefined') return null;
  const parsedCal = parseCalendarFromText(rawDateText);
  const calDates = buildCalendarDates(parsedCal);
  const calEventTitle = `2027 马潮联全国代表大会 · ${stripRichMarkup(title)}`;
  const calVenue = stripRichMarkup(venue || '吉隆坡双威度假酒店 Sunway Resort Hotel');
  const googleCalUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(calEventTitle)}&dates=${encodeURIComponent(`${calDates.start}/${calDates.end}`)}&location=${encodeURIComponent(calVenue)}`;
  const daysInMonth = new Date(parsedCal.year, parsedCal.month, 0).getDate();
  const firstWeekday = new Date(parsedCal.year, parsedCal.month - 1, 1).getDay();
  const startLunar = getLunarDateInfo(parsedCal.year, parsedCal.month, parsedCal.startDay);
  const endLunar = getLunarDateInfo(parsedCal.year, parsedCal.month, parsedCal.endDay);
  const lunarSummary = startLunar.monthName
    ? parsedCal.startDay === parsedCal.endDay
      ? `农历${startLunar.yearName ? `${startLunar.yearName}年` : ''}${startLunar.monthName}${startLunar.dayLabel}`
      : `农历${startLunar.yearName ? `${startLunar.yearName}年` : ''}${startLunar.monthName}${startLunar.dayLabel} – ${endLunar.monthName !== startLunar.monthName ? endLunar.monthName : ''}${endLunar.dayLabel}`
    : '';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="日程日历与提醒"
      onClick={onClose}
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="tc-panel mono-modal-in w-full max-w-md overflow-hidden"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        <div
          className="flex items-center justify-between gap-3 border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
        >
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>
              {isTime ? (
                <Clock className="h-4 w-4 shrink-0" style={{ color: 'var(--brand-primary)' }} />
              ) : (
                <Calendar className="h-4 w-4 shrink-0" style={{ color: 'var(--brand-primary)' }} />
              )}
              <span className="truncate">{stripRichMarkup(title) || '大会日程日历'}</span>
            </h3>
            <p className="mt-0.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {stripRichMarkup(rawDateText)}
            </p>
            {lunarSummary && (
              <p className="mt-0.5 text-[11px] font-bold" style={{ color: '#C5A15A' }}>
                {lunarSummary}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="tc-btn tc-btn-secondary tc-btn-sm !p-2"
            aria-label="关闭日历"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div
            className="rounded-[14px] border p-3.5"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-sm font-extrabold" style={{ color: 'var(--text-primary)' }}>
              <div>
                <span>
                  {parsedCal.year} 年 {parsedCal.month} 月
                </span>
                {startLunar.yearName && (
                  <span className="ml-2 text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                    {startLunar.yearName}年 · {startLunar.monthName}
                  </span>
                )}
              </div>
              <span
                className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' }}
              >
                {parsedCal.startDay === parsedCal.endDay
                  ? `${parsedCal.month}月${parsedCal.startDay}日`
                  : `${parsedCal.month}月${parsedCal.startDay}日 – ${parsedCal.endDay}日`}
                {parsedCal.hour !== undefined && parsedCal.minute !== undefined
                  ? ` · ${String(parsedCal.hour).padStart(2, '0')}:${String(parsedCal.minute).padStart(2, '0')}`
                  : ''}
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
              {['日', '一', '二', '三', '四', '五', '六'].map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1 text-center text-xs font-bold">
              {Array.from({ length: firstWeekday }).map((_, i) => (
                <div key={`empty-${i}`} />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const d = idx + 1;
                const isMarked = d >= parsedCal.startDay && d <= parsedCal.endDay;
                const lunar = getLunarDateInfo(parsedCal.year, parsedCal.month, d);
                return (
                  <div
                    key={d}
                    className="flex min-h-[44px] flex-col items-center justify-center rounded-[12px] py-1 transition-colors"
                    style={
                      isMarked
                        ? {
                            backgroundColor: '#ED1C24',
                            color: '#FFFFFF',
                            border: '1.5px solid #C5A15A',
                            fontWeight: 800,
                          }
                        : { color: 'var(--text-primary)' }
                    }
                    title={lunar.monthName ? `${parsedCal.month}月${d}日 · 农历${lunar.monthName}${lunar.dayLabel}` : undefined}
                  >
                    <span className="leading-tight">{d}</span>
                    {lunar.cellLabel && (
                      <span
                        className="mt-0.5 text-[9.5px] leading-none font-semibold"
                        style={{
                          color: isMarked
                            ? 'rgba(255,255,255,0.92)'
                            : lunar.dayNum === 1
                              ? '#C5A15A'
                              : 'var(--text-muted)',
                        }}
                      >
                        {lunar.cellLabel}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <a
              href={googleCalUrl}
              target="_blank"
              rel="noreferrer"
              className="tc-btn tc-btn-primary tc-btn-sm text-xs"
            >
              <CalendarPlus className="h-4 w-4" />
              <span>添加到 Google 日历</span>
            </a>
            <button
              type="button"
              onClick={() => downloadIcsEvent(calEventTitle, parsedCal, calVenue)}
              className="tc-btn tc-btn-secondary tc-btn-sm text-xs"
            >
              <Download className="h-4 w-4" />
              <span>下载日历文件 (.ics)</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

const SAFE_FONT_SIZES: Record<string, string> = {
  sm: '0.85em',
  md: '1em',
  lg: '1.22em',
  xl: '1.45em',
  '2xl': '1.8em',
};

const SIZE_TAG_ANY_RE = /\[size=(?:sm|md|lg|xl|2xl)\]/;
const SIZE_TAG_FULL_RE = /^\[size=(sm|md|lg|xl|2xl)\]([\s\S]*)\[\/size\]$/;
const COLOR_TAG_ANY_RE = /\[color=(?:default|#[0-9a-fA-F]{6})\]/;
const COLOR_TAG_FULL_RE = /^\[color=(default|#[0-9a-fA-F]{6})\]([\s\S]*)\[\/color\]$/;

function ensureColorTag(value: string, defaultColor = 'default'): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (COLOR_TAG_ANY_RE.test(trimmed)) return value;
  const sizeMatch = trimmed.match(SIZE_TAG_FULL_RE);
  if (sizeMatch && !sizeMatch[2].includes('[size=')) {
    return `[size=${sizeMatch[1]}][color=${defaultColor}]${sizeMatch[2]}[/color][/size]`;
  }
  return `[color=${defaultColor}]${value}[/color]`;
}

function ensureSizeTag(value: string, defaultSize: keyof typeof SAFE_FONT_SIZES = 'md'): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const withSize = SIZE_TAG_ANY_RE.test(trimmed) ? value : `[size=${defaultSize}]${value}[/size]`;
  return ensureColorTag(withSize);
}

function detectOuterSize(value: string): string {
  const m = value.trim().match(SIZE_TAG_FULL_RE);
  return m && !m[2].includes('[size=') ? m[1] : '';
}

function rgbToHex(rgb: string): string {
  const m = rgb.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!m) return '#17171A';
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(Number(m[1]))}${toHex(Number(m[2]))}${toHex(Number(m[3]))}`;
}

const TEXT_COLOR_PRESETS = [
  { hex: '#ED1C24', name: '潮州红' },
  { hex: '#C5A15A', name: '礼仪金' },
  { hex: '#21545C', name: '海韵青' },
  { hex: '#FFFFFF', name: '纯白' },
  { hex: '#17171A', name: '墨黑' },
];

const HIGHLIGHT_COLOR_PRESETS = [
  { hex: '#FEF08A', name: '暖黄高亮' },
  { hex: '#FDE2E2', name: '浅红高亮' },
  { hex: '#CCFBF1', name: '浅青高亮' },
  { hex: '#F3E8C8', name: '礼仪金底' },
  { hex: '#ED1C24', name: '红底白字' },
];

function getContrastInk(hex: string): string {
  const m = hex.match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return '#17171A';
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? '#17171A' : '#FFFFFF';
}

/**
 * XSS-safe inline rich-text renderer supporting **bold**, __underline__, *italic*,
 * [size=sm|md|lg|xl|2xl]...[/size], [color=#RRGGBB]...[/color], and [hl=#RRGGBB]...[/hl]
 * without dangerouslySetInnerHTML.
 */
function renderRichText(text: string, depth = 0): React.ReactNode {
  if (!text || depth > 6) return text;
  const pattern =
    /(\[size=(sm|md|lg|xl|2xl)\]([\s\S]+?)\[\/size\]|\[color=(default|#[0-9a-fA-F]{6})\]([\s\S]+?)\[\/color\]|\[hl=(#[0-9a-fA-F]{6})\]([\s\S]+?)\[\/hl\]|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|\*([^*]+?)\*)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    if (match[2] !== undefined && match[3] !== undefined) {
      const fs = SAFE_FONT_SIZES[match[2]] || '1em';
      parts.push(
        <span
          key={`s-${depth}-${key++}`}
          style={match[2] === 'md' ? { fontSize: fs } : { fontSize: fs, lineHeight: 1.35 }}
        >
          {renderRichText(match[3], depth + 1)}
        </span>
      );
    } else if (match[4] !== undefined && match[5] !== undefined) {
      parts.push(
        <span key={`c-${depth}-${key++}`} style={match[4] === 'default' ? undefined : { color: match[4] }}>
          {renderRichText(match[5], depth + 1)}
        </span>
      );
    } else if (match[6] !== undefined && match[7] !== undefined) {
      parts.push(
        <mark
          key={`h-${depth}-${key++}`}
          style={{
            backgroundColor: match[6],
            color: getContrastInk(match[6]),
            padding: '0.05em 0.32em',
            borderRadius: '5px',
          }}
        >
          {renderRichText(match[7], depth + 1)}
        </mark>
      );
    } else if (match[8] !== undefined) {
      parts.push(<strong key={`b-${depth}-${key++}`}>{renderRichText(match[8], depth + 1)}</strong>);
    } else if (match[9] !== undefined) {
      parts.push(<u key={`u-${depth}-${key++}`}>{renderRichText(match[9], depth + 1)}</u>);
    } else if (match[10] !== undefined) {
      parts.push(<em key={`i-${depth}-${key++}`}>{renderRichText(match[10], depth + 1)}</em>);
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts.length > 0 ? parts : text;
}

/**
 * Drop-in text component backed by live app_settings.
 * In Admin Edit Mode, admins can click to edit as Text, Multiline, Date picker, Clock picker, or Google Maps pinpoint.
 */
export function EditableText({
  cmsKey,
  defaultText,
  as = 'span',
  multiline = false,
  editorType,
  mapQueryKey,
  label,
  className = '',
  style,
}: EditableTextProps) {
  const { editMode, getCopy, saveCopy } = useEditMode();
  const initialMode: EditableFieldType = editorType || (multiline ? 'multiline' : 'text');

  const [open, setOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [activeType, setActiveType] = useState<EditableFieldType>(initialMode);
  const [draft, setDraft] = useState('');
  const [dateStart, setDateStart] = useState('2027-08-15');
  const [dateEnd, setDateEnd] = useState('');
  const [timeDraft, setTimeDraft] = useState('09:00');
  const [mapQueryDraft, setMapQueryDraft] = useState('');
  const [detectedPx, setDetectedPx] = useState<number>(16);
  const [detectedHex, setDetectedHex] = useState<string>('#17171A');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const dateStartRef = useRef<HTMLInputElement | null>(null);
  const dateEndRef = useRef<HTMLInputElement | null>(null);
  const timeRef = useRef<HTMLInputElement | null>(null);
  const textFieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  const wrapSelection = (openTag: string, closeTag = openTag) => {
    const el = textFieldRef.current;
    if (!el) {
      setDraft((prev) => `${prev}${openTag}文字${closeTag}`);
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const hasSelection = end > start;
    const selected = hasSelection ? draft.slice(start, end) : draft || '文字';
    const next = hasSelection
      ? `${draft.slice(0, start)}${openTag}${selected}${closeTag}${draft.slice(end)}`
      : `${openTag}${selected}${closeTag}`;
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const selStart = hasSelection ? start + openTag.length : openTag.length;
      el.setSelectionRange(selStart, selStart + selected.length);
    });
  };

  const applySizeTag = (sz: string) => {
    const el = textFieldRef.current;
    const openTag = `[size=${sz}]`;
    const closeTag = '[/size]';
    if (!el) {
      setDraft((prev) => {
        const m = prev.trim().match(SIZE_TAG_FULL_RE);
        if (m && !m[2].includes('[size=')) return `${openTag}${m[2]}${closeTag}`;
        return `${openTag}${prev || '文字'}${closeTag}`;
      });
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const hasSelection = end > start;
    if (hasSelection) {
      const selected = draft.slice(start, end);
      const selMatch = selected.match(SIZE_TAG_FULL_RE);
      const inner = selMatch && !selMatch[2].includes('[size=') ? selMatch[2] : selected;
      const replaced = `${openTag}${inner}${closeTag}`;
      const next = `${draft.slice(0, start)}${replaced}${draft.slice(end)}`;
      setDraft(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + openTag.length, start + openTag.length + inner.length);
      });
      return;
    }
    const fullMatch = draft.trim().match(SIZE_TAG_FULL_RE);
    const inner = fullMatch && !fullMatch[2].includes('[size=') ? fullMatch[2] : draft || '文字';
    const next = `${openTag}${inner}${closeTag}`;
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(openTag.length, openTag.length + inner.length);
    });
  };

  const applyColorTag = (colorVal: string) => {
    const el = textFieldRef.current;
    const openTag = `[color=${colorVal}]`;
    const closeTag = '[/color]';
    const replaceOuterColor = (raw: string): string => {
      const sizeMatch = raw.trim().match(SIZE_TAG_FULL_RE);
      if (sizeMatch && !sizeMatch[2].includes('[size=')) {
        const inner = sizeMatch[2];
        const colMatch = inner.trim().match(COLOR_TAG_FULL_RE);
        const core = colMatch && !colMatch[2].includes('[color=') ? colMatch[2] : inner;
        return `[size=${sizeMatch[1]}]${openTag}${core}${closeTag}[/size]`;
      }
      const colMatch = raw.trim().match(COLOR_TAG_FULL_RE);
      const core = colMatch && !colMatch[2].includes('[color=') ? colMatch[2] : raw || '文字';
      return `${openTag}${core}${closeTag}`;
    };

    if (!el) {
      setDraft((prev) => replaceOuterColor(prev));
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const hasSelection = end > start;
    if (hasSelection) {
      const selected = draft.slice(start, end);
      const selMatch = selected.match(COLOR_TAG_FULL_RE);
      const inner = selMatch && !selMatch[2].includes('[color=') ? selMatch[2] : selected;
      const replaced = `${openTag}${inner}${closeTag}`;
      setDraft(`${draft.slice(0, start)}${replaced}${draft.slice(end)}`);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + openTag.length, start + openTag.length + inner.length);
      });
      return;
    }
    setDraft((prev) => replaceOuterColor(prev));
  };

  const displayValue = getCopy(cmsKey, defaultText);
  const Tag = as;

  const triggerPicker = (el: HTMLInputElement | null) => {
    if (!el) return;
    el.focus();
    const p = el as HTMLInputElement & { showPicker?: () => void };
    if (typeof p.showPicker === 'function') {
      try {
        p.showPicker();
      } catch {
        // fallback already focused
      }
    }
  };

  const openEditor = (e: React.MouseEvent) => {
    if (!editMode) return;
    e.preventDefault();
    e.stopPropagation();
    const computed = window.getComputedStyle(e.currentTarget);
    const px = Math.round(parseFloat(computed.fontSize) || 16);
    setDetectedPx(px);
    setDetectedHex(rgbToHex(computed.color));
    setActiveType(initialMode);
    setDraft(ensureSizeTag(displayValue));
    setMapQueryDraft(
      (mapQueryKey ? getCopy(mapQueryKey, displayValue) : displayValue).replace(/\[\/?size(?:=[^\]]+)?\]/g, '')
    );
    setErr('');
    setOpen(true);
  };

  const applyDateToDraft = (startIso: string, endIso: string) => {
    const outer = (detectOuterSize(draft) || 'md') as keyof typeof SAFE_FONT_SIZES;
    if (startIso && endIso && endIso >= startIso) {
      const s = formatIsoDateCn(startIso);
      const eM = endIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const sM = startIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const endPart =
        eM && sM && eM[1] === sM[1]
          ? `${Number(eM[2])}月${Number(eM[3])}日`
          : formatIsoDateCn(endIso);
      setDraft(ensureSizeTag(`${s}至${endPart}`, outer));
    } else if (startIso) {
      setDraft(ensureSizeTag(formatIsoDateCn(startIso), outer));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    try {
      const normalizedDraft = draft.trim() ? ensureSizeTag(draft.trim()) : '';
      await saveCopy(cmsKey, normalizedDraft);
      if (activeType === 'map' && mapQueryKey) {
        const cleanQuery = extractMapQuery(mapQueryDraft || normalizedDraft.replace(/\[\/?size(?:=[^\]]+)?\]/g, ''));
        await saveCopy(mapQueryKey, cleanQuery);
      }
      setOpen(false);
    } catch (error) {
      setErr(error instanceof Error ? error.message : '保存失败，请稍后重试');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setErr('');
    try {
      await saveCopy(cmsKey, '');
      if (mapQueryKey) {
        await saveCopy(mapQueryKey, '');
      }
      setOpen(false);
    } catch (error) {
      setErr(error instanceof Error ? error.message : '恢复默认失败');
    } finally {
      setSaving(false);
    }
  };

  const cleanPreviewQuery = extractMapQuery(
    (mapQueryDraft || draft || 'Sunway Resort Hotel, Kuala Lumpur').replace(/\[\/?size(?:=[^\]]+)?\]/g, '')
  );

  const isInteractiveVisitorField =
    !editMode && (initialMode === 'map' || initialMode === 'date' || initialMode === 'time');

  const handleVisitorClick = (e: React.MouseEvent) => {
    if (!isInteractiveVisitorField) return;
    e.preventDefault();
    e.stopPropagation();
    if (initialMode === 'map') {
      const q = extractMapQuery(stripRichMarkup(mapQueryKey ? getCopy(mapQueryKey, displayValue) : displayValue));
      if (q) {
        window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`, '_blank', 'noopener,noreferrer');
      }
      return;
    }
    setCalendarOpen(true);
  };

  const calVenue = stripRichMarkup(getCopy('convention_venue', '吉隆坡双威度假酒店 Sunway Resort Hotel'));

  return (
    <>
      <Tag
        className={`${className} ${
          editMode
            ? 'cursor-pointer rounded-[6px] outline-2 outline-dashed outline-[#C5A15A] outline-offset-2 transition-colors hover:bg-[#C5A15A]/15'
            : isInteractiveVisitorField
              ? 'cursor-pointer underline decoration-dotted underline-offset-4 transition-opacity hover:opacity-80'
              : ''
        }`}
        style={style}
        onClick={editMode ? openEditor : isInteractiveVisitorField ? handleVisitorClick : undefined}
        title={
          editMode
            ? `点击编辑（${label || cmsKey}）`
            : initialMode === 'map'
              ? '点击在 Google 地图中打开位置'
              : initialMode === 'date' || initialMode === 'time'
                ? '点击查看日历并添加到日程'
                : undefined
        }
      >
        {renderRichText(displayValue)}
        {editMode && (
          <Edit3
            className="ml-1.5 inline-block h-3.5 w-3.5 shrink-0 align-middle opacity-85"
            style={{ color: '#C5A15A' }}
            aria-hidden="true"
          />
        )}
      </Tag>

      <CalendarQuickModal
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        title={label || stripRichMarkup(displayValue)}
        rawDateText={`${displayValue} ${label || ''}`}
        venue={calVenue}
        isTime={initialMode === 'time'}
      />

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="编辑页面内容"
            onClick={() => !saving && setOpen(false)}
            className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="tc-panel mono-modal-in flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden"
              style={{ boxShadow: 'var(--shadow-modal)' }}
            >
              <div
                className="flex items-center justify-between gap-3 border-b px-5 py-3.5"
                style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
              >
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>
                    <Edit3 className="h-4 w-4 shrink-0" style={{ color: 'var(--brand-primary)' }} />
                    <span className="truncate">{label || '编辑页面内容'}</span>
                  </h3>
                  <div className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Key: {cmsKey}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="tc-btn tc-btn-secondary tc-btn-sm !p-2"
                  aria-label="关闭窗口"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSave} className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
                {/* Field Type Switcher: Text / Multiline / Date / Clock / Google Map */}
                <div>
                  <div className="mb-1.5 text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                    选择编辑类型：
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'text', label: '单行文字', icon: Type },
                        { id: 'multiline', label: '多行段落', icon: Edit3 },
                        { id: 'date', label: '日期日历', icon: Calendar },
                        { id: 'time', label: '时间时钟', icon: Clock },
                        { id: 'map', label: 'Google 地图定位', icon: MapPin },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = activeType === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setActiveType(opt.id)}
                          className={`tc-btn tc-btn-sm !min-h-[36px] text-xs ${active ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {err && (
                  <div
                    role="alert"
                    className="rounded-[10px] border px-3 py-2 text-xs font-bold"
                    style={{
                      borderColor: 'var(--danger)',
                      backgroundColor: 'var(--danger-soft)',
                      color: 'var(--danger)',
                    }}
                  >
                    {err}
                  </div>
                )}

                {activeType === 'date' && (
                  <div className="space-y-3 rounded-[12px] border p-3.5" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="block text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                          开始日期
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            ref={dateStartRef}
                            type="date"
                            className="tc-input flex-1"
                            value={dateStart}
                            onChange={(e) => {
                              setDateStart(e.target.value);
                              applyDateToDraft(e.target.value, dateEnd);
                            }}
                          />
                          <button type="button" onClick={() => triggerPicker(dateStartRef.current)} className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[46px]">
                            <Calendar className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                          结束日期（选填）
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            ref={dateEndRef}
                            type="date"
                            className="tc-input flex-1"
                            value={dateEnd}
                            onChange={(e) => {
                              setDateEnd(e.target.value);
                              applyDateToDraft(dateStart, e.target.value);
                            }}
                          />
                          <button type="button" onClick={() => triggerPicker(dateEndRef.current)} className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[46px]">
                            <Calendar className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeType === 'time' && (
                  <div className="space-y-2 rounded-[12px] border p-3.5" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                    <label className="block text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                      弹出时钟选择时间
                    </label>
                    <div className="flex gap-2">
                      <input
                        ref={timeRef}
                        type="time"
                        className="tc-input flex-1"
                        value={timeDraft}
                        onChange={(e) => {
                          setTimeDraft(e.target.value);
                          const outer = (detectOuterSize(draft) || 'md') as keyof typeof SAFE_FONT_SIZES;
                          setDraft(ensureSizeTag(formatTime24Display(e.target.value), outer));
                        }}
                      />
                      <button type="button" onClick={() => triggerPicker(timeRef.current)} className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[46px]">
                        <Clock className="h-4 w-4" />
                        <span>时钟</span>
                      </button>
                    </div>
                  </div>
                )}

                {activeType === 'map' && (
                  <div className="space-y-3 rounded-[12px] border p-3.5" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                          Google Maps 地点名称、坐标（如 3.0715,101.6075）或直接粘贴 Google Maps 链接
                        </label>
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanPreviewQuery)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[32px] text-xs"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>打开 Google Maps 选点</span>
                        </a>
                      </div>
                      <input
                        type="text"
                        className="tc-input"
                        placeholder="输入地址、坐标或粘贴 Google Maps 链接..."
                        value={mapQueryDraft}
                        onChange={(e) => {
                          setMapQueryDraft(e.target.value);
                          if (!draft.trim()) setDraft(extractMapQuery(e.target.value));
                        }}
                      />
                    </div>
                    <div className="overflow-hidden rounded-[10px] border" style={{ borderColor: 'var(--border-default)' }}>
                      <iframe
                        title="Google Maps Pinpoint Preview"
                        src={`https://maps.google.com/maps?q=${encodeURIComponent(cleanPreviewQuery)}&t=&z=16&ie=UTF8&iwloc=&output=embed`}
                        className="h-[220px] w-full border-0"
                        loading="lazy"
                        referrerPolicy="no-referrer-when-downgrade"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                      {activeType === 'map' ? '页面显示的地点名称' : '页面显示文案'}
                    </label>
                    <div className="flex items-center gap-1" role="toolbar" aria-label="文字格式工具栏">
                      <button
                        type="button"
                        onClick={() => wrapSelection('**')}
                        className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[30px] !px-2 text-xs"
                        title="粗体 (**文字**)"
                        aria-label="粗体"
                      >
                        <Bold className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => wrapSelection('*')}
                        className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[30px] !px-2 text-xs"
                        title="斜体 (*文字*)"
                        aria-label="斜体"
                      >
                        <Italic className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => wrapSelection('__')}
                        className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[30px] !px-2 text-xs"
                        title="下划线 (__文字__)"
                        aria-label="下划线"
                      >
                        <Underline className="h-3.5 w-3.5" />
                      </button>
                      <span
                        className="rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold"
                        style={{
                          borderColor: 'var(--border-default)',
                          backgroundColor: 'var(--bg-soft)',
                          color: 'var(--text-secondary)',
                        }}
                        title="此文本在页面上的当前显示字号"
                      >
                        当前 {detectedPx}px
                      </span>
                      <select
                        aria-label="选择字号"
                        title="应用字号到选中文字或整段文字"
                        value={detectOuterSize(draft)}
                        onChange={(e) => {
                          const sz = e.target.value;
                          if (sz) applySizeTag(sz);
                        }}
                        className="tc-input !min-h-[30px] !w-auto !py-0.5 !pl-2 !pr-6 text-xs font-bold"
                      >
                        <option value="" disabled>
                          字号 ({detectedPx}px)
                        </option>
                        <option value="sm">小字 ({Math.round(detectedPx * 0.85)}px · 0.85x)</option>
                        <option value="md">标准 ({detectedPx}px · 1.0x)</option>
                        <option value="lg">大字 ({Math.round(detectedPx * 1.22)}px · 1.22x)</option>
                        <option value="xl">特大 ({Math.round(detectedPx * 1.45)}px · 1.45x)</option>
                        <option value="2xl">超大 ({Math.round(detectedPx * 1.8)}px · 1.8x)</option>
                      </select>
                    </div>
                  </div>
                  {/* Text Colour & Highlight Swatch Bar */}
                  <div
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[10px] border px-3 py-2"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                  >
                    <div className="flex items-center gap-1.5">
                      <Palette className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                      <span className="text-[11px] font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                        文字颜色:
                      </span>
                      <button
                        type="button"
                        onClick={() => applyColorTag('default')}
                        title={`恢复主题默认色（当前 ${detectedHex} · [color=default]）`}
                        className="inline-flex h-5 cursor-pointer items-center gap-1 rounded-full border px-1.5 text-[10px] font-bold"
                        style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border"
                          style={{ backgroundColor: detectedHex, borderColor: 'var(--border-default)' }}
                        />
                        <span>默认</span>
                      </button>
                      {TEXT_COLOR_PRESETS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => applyColorTag(c.hex)}
                          title={`文字颜色：${c.name} (${c.hex})`}
                          aria-label={`文字颜色 ${c.name}`}
                          className="h-5 w-5 cursor-pointer rounded-full border transition-transform hover:scale-110"
                          style={{ backgroundColor: c.hex, borderColor: 'var(--border-strong)' }}
                        />
                      ))}
                      <label
                        title="自定义文字颜色"
                        className="inline-flex h-5 cursor-pointer items-center rounded-full border px-1.5 text-[10px] font-bold"
                        style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
                      >
                        <span>自选</span>
                        <input
                          type="color"
                          defaultValue={detectedHex}
                          aria-label="自定义文字颜色"
                          className="sr-only"
                          onChange={(e) => applyColorTag(e.target.value.toUpperCase())}
                        />
                      </label>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Highlighter className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                      <span className="text-[11px] font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                        荧光高亮:
                      </span>
                      {HIGHLIGHT_COLOR_PRESETS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => wrapSelection(`[hl=${c.hex}]`, '[/hl]')}
                          title={`荧光高亮：${c.name} (${c.hex})`}
                          aria-label={`荧光高亮 ${c.name}`}
                          className="h-5 w-5 cursor-pointer rounded-[6px] border transition-transform hover:scale-110"
                          style={{ backgroundColor: c.hex, borderColor: 'var(--border-strong)' }}
                        />
                      ))}
                      <label
                        title="自定义高亮颜色"
                        className="inline-flex h-5 cursor-pointer items-center rounded-full border px-1.5 text-[10px] font-bold"
                        style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
                      >
                        <span>自选</span>
                        <input
                          type="color"
                          defaultValue="#FEF08A"
                          aria-label="自定义高亮颜色"
                          className="sr-only"
                          onChange={(e) => wrapSelection(`[hl=${e.target.value.toUpperCase()}]`, '[/hl]')}
                        />
                      </label>
                    </div>
                  </div>
                  {activeType === 'multiline' ? (
                    <textarea
                      ref={(el) => {
                        textFieldRef.current = el;
                      }}
                      rows={5}
                      className="tc-input"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      autoFocus
                    />
                  ) : (
                    <input
                      ref={(el) => {
                        textFieldRef.current = el;
                      }}
                      type="text"
                      className="tc-input"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      autoFocus={activeType === 'text'}
                    />
                  )}
                  {(draft.includes('**') ||
                    draft.includes('__') ||
                    draft.includes('*') ||
                    draft.includes('[size=') ||
                    draft.includes('[color=') ||
                    draft.includes('[hl=')) && (
                    <div
                      className="whitespace-pre-line rounded-[10px] border px-3 py-2 text-xs leading-relaxed"
                      style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)', color: 'var(--text-primary)' }}
                    >
                      <span className="mr-1.5 font-bold" style={{ color: 'var(--text-muted)' }}>效果预览：</span>
                      {renderRichText(draft)}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3.5" style={{ borderColor: 'var(--border-default)' }}>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleReset()}
                    className="tc-btn tc-btn-secondary tc-btn-sm"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>恢复默认</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setOpen(false)}
                      className="tc-btn tc-btn-secondary tc-btn-sm"
                    >
                      取消
                    </button>
                    <button type="submit" disabled={saving} className="tc-btn tc-btn-primary tc-btn-sm">
                      {saving ? <RedHeadBoatSpinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
                      <span>{saving ? '保存中...' : '保存并立即生效'}</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
