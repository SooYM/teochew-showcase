import React from 'react';
import { QiuLogo } from './QiuLogo';

interface OrganiserLogosBarProps {
  variant?: 'hero' | 'footer';
}

const SUPPORTING_ORGS = [
  {
    src: '/images/logos/klang.png',
    zh: '巴生滨海潮州会馆',
    en: 'Teochew Association Klang & Coast',
  },
  {
    src: '/images/logos/sekinchan.png',
    zh: '适耕庄潮州会馆',
    en: 'Sekinchan Teochew Association',
  },
  {
    src: '/images/logos/sabak-bernam.png',
    zh: '雪兰莪沙白县韩江公会',
    en: 'Han Kang Daerah Sabak Bernam',
  },
] as const;

/**
 * Official 5-logo brand lockup complying strictly with Teo Chew Convention Visual Identity Guidelines:
 * - 马潮联会 (FTAM): Malaysian Teochew community mark — displayed WITHOUT organiser/supporting label.
 * - 雪隆潮州会馆: Clearly labeled「主办单位」(Main Organiser).
 * - 巴生滨海潮州会馆 / 适耕庄潮州会馆 / 雪兰莪沙白县韩江公会: Clearly labeled「协办单位」(Supporting Organisation).
 */
export function OrganiserLogosBar({ variant = 'hero' }: OrganiserLogosBarProps) {
  const isHero = variant === 'hero';
  const logoBoxClass = isHero
    ? 'h-14 w-14 sm:h-16 sm:w-16'
    : 'h-12 w-12 sm:h-14 sm:w-14';

  return (
    <div
      className={`w-full ${isHero ? 'mono-enter mb-5' : 'mt-1'}`}
      aria-label="大会组织标志"
    >
      <div
        className={`mx-auto flex flex-wrap items-start justify-center gap-4 rounded-[16px] border px-4 py-4 sm:gap-6 sm:px-6 ${
          isHero ? 'max-w-4xl' : 'max-w-5xl'
        }`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--accent-gold-border, var(--border-strong))',
          boxShadow: isHero ? 'var(--glass-shadow)' : 'none',
        }}
      >
        {/* 1. 马潮联会 — Malaysian Teochew community mark (NO organiser/supporting label per guidelines) */}
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="h-[20px]" aria-hidden="true" />
          <div
            className={`${logoBoxClass} flex items-center justify-center overflow-hidden rounded-[12px] border bg-white p-1.5 shadow-sm`}
            style={{ borderColor: 'var(--accent-gold, #C5A15A)' }}
            title="马潮联会 · Federation of Teochew Associations Malaysia"
          >
            <img
              src="/images/logos/ftam.png"
              alt="马潮联会 Federation of Teochew Associations Malaysia"
              className="h-full w-full object-contain"
            />
          </div>
          <span className="whitespace-nowrap text-[11px] font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>
            马潮联会
          </span>
        </div>

        <div
          className="mt-7 hidden h-14 w-px sm:block"
          style={{ backgroundColor: 'var(--border-default)' }}
          aria-hidden="true"
        />

        {/* 2. 主办单位 — 雪隆潮州会馆 */}
        <div className="flex flex-col items-center gap-2 text-center">
          <span
            className="inline-flex h-[20px] items-center rounded-full px-2.5 text-[10px] font-extrabold tracking-wider text-white"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            主办单位
          </span>
          <div
            className={`${logoBoxClass} flex items-center justify-center overflow-hidden rounded-[12px] border bg-white p-1.5 shadow-sm`}
            style={{ borderColor: 'var(--brand-primary)' }}
            title="主办单位：雪隆潮州会馆 (The Selangor and Kuala Lumpur Teo Chew Association)"
          >
            <img
              src="/images/logos/selkl.png"
              alt="主办单位：雪隆潮州会馆"
              className="h-full w-full object-contain"
            />
          </div>
          <span className="whitespace-nowrap text-[11px] font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>
            雪隆潮州会馆
          </span>
        </div>

        <div
          className="mt-7 hidden h-14 w-px sm:block"
          style={{ backgroundColor: 'var(--border-default)' }}
          aria-hidden="true"
        />

        {/* 3–5. 协办单位 — 3 Supporting Organisations (equal-width 3-col grid so pill & boxes align perfectly) */}
        <div className="flex flex-col items-center gap-2">
          <span
            className="inline-flex h-[20px] items-center rounded-full px-2.5 text-[10px] font-extrabold tracking-wider text-white"
            style={{ backgroundColor: 'var(--info-teal-surface, #21545C)' }}
          >
            协办单位
          </span>
          <div className="grid w-full grid-cols-3 items-start gap-2 sm:w-auto sm:gap-5">
            {SUPPORTING_ORGS.map((org) => (
              <div key={org.zh} className="flex min-w-0 flex-col items-center gap-2 text-center">
                <div
                  className={`${logoBoxClass} flex shrink-0 items-center justify-center overflow-hidden rounded-[12px] border bg-white p-1.5 shadow-sm`}
                  style={{ borderColor: 'var(--border-strong)' }}
                  title={`协办单位：${org.zh} (${org.en})`}
                >
                  <img
                    src={org.src}
                    alt={`协办单位：${org.zh}`}
                    className="h-full w-full object-contain"
                  />
                </div>
                <span className="break-words text-[11px] font-semibold leading-tight sm:whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                  {org.zh}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Media & Digital Partner credit — Quest International University (QIU) */}
        <div
          className="flex w-full flex-wrap items-center justify-center gap-3 border-t pt-3 text-center"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <span
            className="inline-flex h-[20px] items-center rounded-full px-2.5 text-[10px] font-extrabold tracking-wider text-white"
            style={{ backgroundColor: '#e92d30' }}
          >
            传媒与数码合作伙伴
          </span>
          <div
            className="inline-flex items-center gap-2.5 rounded-[10px] border px-3 py-1.5"
            style={{
              backgroundColor: 'var(--bg-soft)',
              borderColor: 'var(--border-strong)',
            }}
            title="传媒与数码合作伙伴：Quest International University (QIU)"
          >
            <QiuLogo className={isHero ? 'h-7 w-auto sm:h-8' : 'h-6 w-auto'} />
            <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
              Quest International University
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
