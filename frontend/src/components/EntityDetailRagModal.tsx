import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot,
  Calendar,
  Clock,
  Edit3,
  ImageIcon,
  MapPin,
  Send,
  Sparkles,
  Store,
  Video,
  X,
} from 'lucide-react';
import { ApiError, apiPostJson } from '../services/api';
import { useLang } from '../context/LanguageContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { TranslatedText } from './TranslatedText';
import { RedHeadBoatSpinner } from './AnimatedRedHeadBoat';
import { CalendarQuickModal } from './EditableText';

export interface BoothDetailTarget {
  kind: 'booth';
  id: number;
  booth_code: string;
  name_zh: string;
  name_en: string;
  zone: string;
  description_zh: string;
  description_en: string;
  highlights_zh: string;
  highlights_en: string;
  image_url?: string | null;
  video_url?: string | null;
}

function getEmbedVideoUrl(rawUrl: string): string | null {
  const u = rawUrl.trim();
  const ytWatch = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/);
  if (ytWatch) return `https://www.youtube.com/embed/${ytWatch[1]}`;
  const vimeo = u.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;
  return null;
}

export interface EventDetailTarget {
  kind: 'event';
  id: string;
  seq: number;
  label: string;
  venue?: string;
  time?: string;
  image_url?: string | null;
}

export type EntityDetailTarget = BoothDetailTarget | EventDetailTarget;

interface ChatTurn {
  question: string;
  answer: string;
  sources: string[];
}

interface EntityDetailRagModalProps {
  target: EntityDetailTarget | null;
  onClose: () => void;
  onAdminEditBooth?: (boothId: number) => void;
}

const EVENT_EXTRAS: Record<string, { timeZh: string; timeEn: string; venue: string }> = {
  act_12: {
    timeZh: '2027年8月16日 · 6:30 P.M. 入席 / 7:00 P.M. 开席',
    timeEn: '16 Aug 2027 · 6:30 P.M. Seating / 7:00 P.M. Start',
    venue: 'Grand Ballroom, Sunway Resort Hotel, Level 15',
  },
  act_16: {
    timeZh: '2027年8月17日 · 2:00 P.M. 主题论坛',
    timeEn: '17 Aug 2027 · 2:00 P.M. Keynote Forum',
    venue: 'Lagoon 2, Sunway Resort Hotel, Level 15',
  },
  act_18: {
    timeZh: '2027年8月17日 · 6:30 P.M. 入席 / 7:00 P.M. 开席',
    timeEn: '17 Aug 2027 · 6:30 P.M. Seating / 7:00 P.M. Start',
    venue: 'Grand Ballroom, Sunway Resort Hotel, Level 15',
  },
};

export function EntityDetailRagModal({ target, onClose, onAdminEditBooth }: EntityDetailRagModalProps) {
  const { lang, t } = useLang();
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useBodyScrollLock(target !== null);

  useEffect(() => {
    setMessages([]);
    setInput('');
    setError('');
    setCalendarOpen(false);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onRoute = () => onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('teochew:route-change', onRoute);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('teochew:route-change', onRoute);
    };
  }, [target, onClose]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (!target) return null;

  const isBooth = target.kind === 'booth';
  const eventExtra = !isBooth ? EVENT_EXTRAS[target.id] : undefined;

  const quickPrompts = isBooth
    ? [
        t('这个展位有什么亮点和体验活动？', 'What are the highlights and activities at this booth?'),
        t('这个展位在酒店哪个位置？', 'Where is this booth located?'),
        t('有关于此展位的专属文档或须知吗？', 'Are there any uploaded documents or guides for this booth?'),
      ]
    : [
        t('这项活动的时间、地点与流程是什么？', 'What is the time, venue, and programme for this event?'),
        t('参加这项活动有哪些注意事项或着装要求？', 'Are there any guidelines or dress code for this event?'),
        t('管理员上传了关于此活动的哪些资料？', 'What admin documents are linked to this event?'),
      ];

  const ask = async (q: string) => {
    const clean = q.trim();
    if (!clean || sending) return;
    setSending(true);
    setError('');
    setInput('');
    try {
      const endpoint = isBooth ? '/api/booths/chat' : '/api/events/chat';
      const body = isBooth
        ? { question: clean, lang, booth_id: target.id }
        : { question: clean, lang, event_id: target.id, event_title: target.label };
      const res = await apiPostJson<{ answer: string; sources: string[] }>(endpoint, body);
      setMessages((prev) => [
        ...prev,
        { question: clean, answer: res.answer, sources: res.sources || [] },
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('AI 助手暂时无法响应，请重试', 'AI assistant unavailable, please retry'));
    } finally {
      setSending(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="tc-panel tc-chat-dialog mono-modal-in flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Header */}
        <div
          className="flex items-start justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold"
                style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' }}
              >
                {isBooth ? <Store className="h-3.5 w-3.5" /> : <Calendar className="h-3.5 w-3.5" />}
                {isBooth
                  ? target.booth_code
                  : t(`大会活动 #${String(target.seq).padStart(2, '0')}`, `Event #${String(target.seq).padStart(2, '0')}`)}
              </span>
              {isBooth && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  <MapPin className="h-3.5 w-3.5" />
                  {target.zone}
                </span>
              )}
            </div>
            <h3 className="mt-1.5 text-lg font-extrabold leading-snug" style={{ color: 'var(--text-primary)' }}>
              {isBooth ? (
                <TranslatedText
                  text={target.name_zh}
                  en={target.name_en && target.name_en !== target.name_zh ? target.name_en : undefined}
                  showBadge={false}
                />
              ) : (
                <TranslatedText text={target.label} />
              )}
            </h3>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isBooth && onAdminEditBooth && (
              <button
                type="button"
                onClick={() => onAdminEditBooth(target.id)}
                className="tc-btn tc-btn-primary tc-btn-sm"
              >
                <Edit3 className="h-4 w-4" />
                <span>编辑展位</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="tc-btn tc-btn-secondary tc-btn-sm shrink-0 !p-2"
              aria-label={t('关闭弹窗', 'Close modal')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
          {isBooth ? (
            /* Virtual Booth 2-Slot Media Stage: Image + Video (with branded placeholders when empty) */
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Slot 1: Virtual Booth Cover Image */}
              <div
                className="overflow-hidden rounded-[12px] border"
                style={{ borderColor: 'var(--accent-gold-border, var(--border-default))', backgroundColor: 'var(--bg-soft)' }}
              >
                <div
                  className="flex items-center justify-between px-3 py-1.5 text-[11px] font-bold"
                  style={{ backgroundColor: '#21545C', color: '#F2E9D5' }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ImageIcon className="h-3.5 w-3.5" style={{ color: '#C5A15A' }} />
                    <span>虚拟展位展示图</span>
                  </span>
                  <span className="opacity-80">{target.image_url ? '已上传' : '图片占位区'}</span>
                </div>
                {target.image_url ? (
                  <img
                    src={target.image_url}
                    alt={target.name_zh}
                    className="aspect-video w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-video flex-col items-center justify-center gap-1.5 border-t border-dashed p-4 text-center" style={{ borderColor: 'var(--border-default)' }}>
                    <ImageIcon className="h-8 w-8 opacity-45" style={{ color: 'var(--info-teal)' }} />
                    <div className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                      展位展示图占位区（16:9）
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      管理员可于后台「展位管理」上传展位照片
                    </div>
                  </div>
                )}
              </div>

              {/* Slot 2: Virtual Booth Promo Video */}
              <div
                className="overflow-hidden rounded-[12px] border"
                style={{ borderColor: 'var(--accent-gold-border, var(--border-default))', backgroundColor: 'var(--bg-soft)' }}
              >
                <div
                  className="flex items-center justify-between px-3 py-1.5 text-[11px] font-bold"
                  style={{ backgroundColor: '#21545C', color: '#F2E9D5' }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Video className="h-3.5 w-3.5" style={{ color: '#C5A15A' }} />
                    <span>虚拟展位宣传视频</span>
                  </span>
                  <span className="opacity-80">{target.video_url ? '可播放' : '视频占位区'}</span>
                </div>
                {target.video_url ? (() => {
                  const embedUrl = getEmbedVideoUrl(target.video_url);
                  if (embedUrl) {
                    return (
                      <iframe
                        src={embedUrl}
                        title={`${target.name_zh} 宣传视频`}
                        className="aspect-video w-full border-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    );
                  }
                  return (
                    <video
                      src={target.video_url}
                      controls
                      playsInline
                      className="aspect-video w-full bg-black object-contain"
                    />
                  );
                })() : (
                  <div className="flex aspect-video flex-col items-center justify-center gap-1.5 border-t border-dashed p-4 text-center" style={{ borderColor: 'var(--border-default)' }}>
                    <Video className="h-8 w-8 opacity-45" style={{ color: 'var(--info-teal)' }} />
                    <div className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                      展位宣传视频占位区（16:9）
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      支持上传 MP4/WebM 或粘贴 YouTube / Vimeo 链接
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            target.image_url && (
              <div className="overflow-hidden rounded-[12px] border" style={{ borderColor: 'var(--border-default)' }}>
                <img
                  src={target.image_url}
                  alt={target.label}
                  className="max-h-56 w-full object-cover"
                />
              </div>
            )
          )}

          {/* Entity Details Card */}
          <div
            className="space-y-2 rounded-[12px] border p-4 text-xs sm:text-sm"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
          >
            {isBooth ? (
              <>
                <p className="leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  <TranslatedText
                    text={target.description_zh}
                    en={target.description_en && target.description_en !== target.description_zh ? target.description_en : undefined}
                  />
                </p>
                {(target.highlights_zh || target.highlights_en) && (
                  <div className="pt-1 text-xs font-bold" style={{ color: 'var(--brand-primary)' }}>
                    ✦{' '}
                    <TranslatedText
                      text={target.highlights_zh}
                      en={target.highlights_en && target.highlights_en !== target.highlights_zh ? target.highlights_en : undefined}
                      showBadge={false}
                    />
                  </div>
                )}
              </>
            ) : (() => {
              const displayTime = eventExtra
                ? lang === 'en'
                  ? eventExtra.timeEn
                  : eventExtra.timeZh
                : target.time || t('2027年8月15日–17日大会期间', '15–17 August 2027 Convention Schedule');
              const displayVenue = eventExtra?.venue || target.venue || 'Sunway Resort Hotel, Kuala Lumpur';
              const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(displayVenue)}`;
              return (
                <div className="space-y-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  <button
                    type="button"
                    onClick={() => setCalendarOpen(true)}
                    title={t('点击查看日历并添加到 Google 日历 / 导出 .ics', 'Click to view calendar and add reminder')}
                    className="flex w-full cursor-pointer items-center gap-1.5 rounded-[8px] px-1.5 py-1 text-left transition-colors hover:bg-black/5 hover:underline dark:hover:bg-white/5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Clock className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--brand-primary)' }} />
                    <span className="font-semibold">{displayTime}</span>
                    <span className="ml-auto text-[11px] font-bold opacity-75" style={{ color: 'var(--brand-primary)' }}>
                      {t('日历 ↗', 'Calendar ↗')}
                    </span>
                  </button>
                  <a
                    href={mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t('点击在 Google Maps 中查看地点', 'Click to open location in Google Maps')}
                    className="flex w-full items-center gap-1.5 rounded-[8px] px-1.5 py-1 text-left transition-colors hover:bg-black/5 hover:underline dark:hover:bg-white/5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--brand-primary)' }} />
                    <span className="font-semibold">{displayVenue}</span>
                    <span className="ml-auto text-[11px] font-bold opacity-75" style={{ color: 'var(--brand-primary)' }}>
                      {t('地图 ↗', 'Map ↗')}
                    </span>
                  </a>
                  <CalendarQuickModal
                    open={calendarOpen}
                    onClose={() => setCalendarOpen(false)}
                    title={target.label}
                    rawDateText={`${target.label} ${displayTime}`}
                    venue={displayVenue}
                    isTime
                  />
                </div>
              );
            })()}
          </div>

          {/* Scoped RAG Chatbot */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <Bot className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
              <span>
                {isBooth
                  ? t('本展位专属 RAG AI 导览助手', 'Dedicated Booth RAG AI Assistant')
                  : t('本活动专属 RAG AI 导览助手', 'Dedicated Event RAG AI Assistant')}
              </span>
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
                style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' }}
              >
                <Sparkles className="h-3 w-3" />
                RAG
              </span>
            </div>

            {messages.length === 0 ? (
              <div className="space-y-2">
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {isBooth
                    ? t('直接询问关于此展位的任何问题（自动检索展位资料与管理员上传的专属文档）：', 'Ask anything about this booth (retrieves booth details and admin-uploaded booth documents):')
                    : t('直接询问关于此活动的任何问题（自动检索活动日程与管理员上传的专属文档）：', 'Ask anything about this event (retrieves event details and admin-uploaded event documents):')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => void ask(qp)}
                      className="rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        borderColor: 'var(--border-default)',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                      }}
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="max-h-64 space-y-3 overflow-y-auto pr-1">
                {messages.map((m, idx) => (
                  <div key={idx} className="space-y-2.5">
                    <div className="flex justify-end">
                      <div className="tc-chat-bubble user max-w-[85%] text-xs font-semibold">
                        <span className="tc-chat-bubble-sender">{t('您', 'You')}</span>
                        <div>{m.question}</div>
                      </div>
                    </div>
                    <div className="flex justify-start">
                      <div className="tc-chat-bubble assistant max-w-[92%] text-xs leading-relaxed">
                        <span className="tc-chat-bubble-sender">
                          {isBooth ? t('展位 AI', 'Booth AI') : t('活动 AI', 'Event AI')}
                        </span>
                        <div className="whitespace-pre-line">{m.answer}</div>
                        {m.sources.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1 border-t pt-1.5" style={{ borderColor: 'var(--border-default)' }}>
                            {m.sources.map((s) => (
                              <span
                                key={s}
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
            )}

            {error && (
              <div
                className="rounded-[10px] border px-3 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--danger-soft)',
                  borderColor: 'var(--danger-border)',
                  color: 'var(--danger)',
                }}
              >
                {error}
              </div>
            )}
          </div>
        </div>

        {/* Chat Input Footer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
          className="flex items-center gap-2 border-t px-4 py-3"
          style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
        >
          <input
            className="tc-input !py-2 text-xs sm:text-sm"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isBooth
                ? t(`询问关于「${target.booth_code}」的问题...`, `Ask about booth ${target.booth_code}...`)
                : t('询问关于此活动的问题...', 'Ask about this event...')
            }
            disabled={sending}
          />
          <button type="submit" disabled={sending || !input.trim()} className="tc-btn tc-btn-primary tc-btn-sm shrink-0">
            {sending ? <RedHeadBoatSpinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
            <span>{t('发送', 'Ask')}</span>
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
