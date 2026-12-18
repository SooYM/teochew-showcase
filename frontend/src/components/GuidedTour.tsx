import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Volume2, VolumeX, X } from 'lucide-react';
import { useLang } from '../context/LanguageContext';
import { useEditMode } from '../context/EditModeContext';
import { EditableText } from './EditableText';

export interface TourStep {
  selector: string;
  title: string;
  description: string;
}

interface GuidedTourProps {
  open: boolean;
  steps: TourStep[];
  pageKey?: string;
  onClose: (completed: boolean) => void;
}

export function GuidedTour({ open, steps, pageKey = 'page', onClose }: GuidedTourProps) {
  const { lang, t } = useLang();
  const { getCopy } = useEditMode();
  const [availableSteps, setAvailableSteps] = useState<TourStep[]>([]);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [speaking, setSpeaking] = useState(false);

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

  useEffect(() => {
    if (!open) stopSpeaking();
    return () => stopSpeaking();
  }, [open, index]);

  useEffect(() => {
    if (!open) return;
    const valid = steps.filter((s) => document.querySelector(s.selector) !== null);
    setAvailableSteps(valid.length > 0 ? valid : steps);
    setIndex(0);
  }, [open, steps]);

  useEffect(() => {
    if (!open || availableSteps.length === 0) return;
    const step = availableSteps[index];
    if (!step) return;

    const updatePosition = () => {
      const el = document.querySelector(step.selector);
      if (!el) {
        setRect(null);
        return;
      }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const r = el.getBoundingClientRect();
      setRect(r);
    };

    updatePosition();
    const timer = window.setTimeout(updatePosition, 260);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose(false);
      if (e.key === 'ArrowRight') {
        if (index < availableSteps.length - 1) setIndex((i) => i + 1);
        else onClose(true);
      }
      if (e.key === 'ArrowLeft' && index > 0) setIndex((i) => i - 1);
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, availableSteps, index, onClose]);

  if (!open || availableSteps.length === 0) return null;
  const current = availableSteps[index];
  if (!current) return null;

  const safePageKey = pageKey.replace(/[^a-z0-9_]/gi, '').toLowerCase() || 'page';
  const titleKey = `cms_tour_${safePageKey}_step${index + 1}_title`;
  const descKey = `cms_tour_${safePageKey}_step${index + 1}_desc`;
  const resolvedTitle = getCopy(titleKey, current.title);
  const resolvedDesc = getCopy(descKey, current.description);

  const toggleSpeakStep = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speaking) {
      stopSpeaking();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(
      `${t(`步骤 ${index + 1}`, `Step ${index + 1}`)}：${resolvedTitle}。${resolvedDesc}`
    );
    utter.lang = lang === 'en' ? 'en-US' : 'zh-CN';
    utter.rate = 0.95;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const pad = 8;
  const top = rect ? Math.max(8, rect.top - pad) : 80;
  const left = rect ? Math.max(8, rect.left - pad) : 16;
  const width = rect ? Math.min(window.innerWidth - 16, rect.width + pad * 2) : 320;
  const height = rect ? rect.height + pad * 2 : 80;

  const cardWidth = Math.min(360, window.innerWidth - 24);
  const placeBelow = !rect || rect.bottom + 210 < window.innerHeight;
  const cardTop = rect
    ? placeBelow
      ? Math.min(window.innerHeight - 220, Math.max(16, rect.bottom + 16))
      : Math.max(16, rect.top - 210)
    : Math.max(80, Math.round((window.innerHeight - 220) / 2));
  const cardLeft = rect
    ? Math.max(12, Math.min(window.innerWidth - cardWidth - 12, rect.left))
    : Math.max(12, Math.round((window.innerWidth - cardWidth) / 2));

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-label={t(`使用导览：${current.title}`, `Page Guide: ${current.title}`)}
    >
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 bg-black/55 transition-opacity"
        onClick={() => onClose(false)}
      />

      {/* Active element highlight ring */}
      {rect && (
        <div
          className="pointer-events-none fixed rounded-[14px] transition-all duration-200"
          style={{
            top,
            left,
            width,
            height,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.52), 0 0 0 3px #3b82f6',
            zIndex: 51,
          }}
        />
      )}

      {/* Popover card */}
      <div
        className="tc-panel fixed z-[52] p-5"
        style={{
          top: cardTop,
          left: cardLeft,
          width: cardWidth,
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <span
              className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--brand-primary-soft)',
                color: 'var(--brand-primary-on-soft)',
              }}
            >
              {t(`步骤 ${index + 1} / ${availableSteps.length}`, `Step ${index + 1} / ${availableSteps.length}`)}
            </span>
            <h3 className="mt-1.5 text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              <EditableText cmsKey={titleKey} label={`导览步骤 ${index + 1} 标题`} defaultText={current.title} />
            </h3>
          </div>
          <div className="flex items-center gap-1">
            {typeof window !== 'undefined' && 'speechSynthesis' in window && (
              <button
                type="button"
                onClick={toggleSpeakStep}
                className={`tc-btn tc-btn-sm !p-1.5 ${speaking ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                aria-label={speaking ? t('停止朗读步骤', 'Stop reading step') : t('朗读此步骤', 'Read step aloud')}
                title={speaking ? t('停止朗读', 'Stop reading') : t('语音朗读此步骤说明', 'Read this step aloud')}
              >
                {speaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => onClose(false)}
              className="tc-btn tc-btn-secondary tc-btn-sm !p-1.5"
              aria-label={t('关闭导览', 'Close guide')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <p className="mb-4 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          <EditableText
            cmsKey={descKey}
            label={`导览步骤 ${index + 1} 说明`}
            multiline
            defaultText={current.description}
          />
        </p>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onClose(true)}
            className="tc-btn tc-btn-secondary tc-btn-sm"
          >
            {t('跳过导览', 'Skip')}
          </button>
          <div className="flex items-center gap-2">
            {index > 0 && (
              <button
                type="button"
                onClick={() => setIndex((i) => i - 1)}
                className="tc-btn tc-btn-secondary tc-btn-sm"
              >
                <ChevronLeft className="h-4 w-4" />
                {t('上一步', 'Back')}
              </button>
            )}
            {index < availableSteps.length - 1 ? (
              <button
                type="button"
                onClick={() => setIndex((i) => i + 1)}
                className="tc-btn tc-btn-primary tc-btn-sm"
              >
                {t('下一步', 'Next')}
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onClose(true)}
                className="tc-btn tc-btn-primary tc-btn-sm"
              >
                {t('完成导览', 'Finish')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
