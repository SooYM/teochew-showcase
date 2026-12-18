import React, { useEffect, useState } from 'react';
import { ArrowDown, Calendar, Clock, ExternalLink, MapPin, MessageSquare, Navigation, X } from 'lucide-react';
import { useLang } from '../context/LanguageContext';
import { useEditMode } from '../context/EditModeContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { EntityDetailRagModal, type EntityDetailTarget } from './EntityDetailRagModal';
import { OrganiserLogosBar } from './OrganiserLogosBar';
import { AnimatedRedHeadBoat } from './AnimatedRedHeadBoat';
import { EditableText } from './EditableText';

interface ConventionBannerProps {
  settings: Record<string, string>;
  modeTitle: string;
  modeSubtitle: string;
}

export function ConventionBanner({
  settings,
  modeTitle,
  modeSubtitle,
}: ConventionBannerProps) {
  const { lang, t } = useLang();
  const { editMode, getCopy } = useEditMode();
  const [activeEvent, setActiveEvent] = useState<EntityDetailTarget | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  useBodyScrollLock(mapOpen);

  useEffect(() => {
    if (!mapOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMapOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mapOpen]);

  const handleFeaturedEventClick = (ev: { id: string; seq: number; title: string }) => {
    setActiveEvent({
      kind: 'event',
      id: ev.id,
      seq: ev.seq,
      label: ev.title,
    });
  };

  const defaultZhTitle =
    '2027年\n马潮联会第88届\n马潮联青第53届\n马潮联妇第27届\n全国代表大会';
  const rawZhTitle = getCopy('convention_title', settings.convention_title || defaultZhTitle);
  const normalizedZh = rawZhTitle.replace(/、/g, '').trim();
  const formattedZhTitle =
    normalizedZh === '2027年 马潮联会第88届马潮联青第53届马潮联妇第27届 全国代表大会' ||
    normalizedZh === defaultZhTitle
      ? defaultZhTitle
      : rawZhTitle;
  const title = t(
    formattedZhTitle,
    '2027 National Convention · 88th FTAM, 53rd Youth & 27th Women Assemblies'
  );
  const titleLines =
    lang === 'zh'
      ? title
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      : [];
  const dates = t(settings.convention_dates || '2027年8月15日至8月17日', '15–17 August 2027');
  const venue = t(
    settings.convention_venue || '吉隆坡双威度假酒店 Sunway Resort Hotel',
    'Sunway Resort Hotel, Kuala Lumpur'
  );
  const venueMapQuery = getCopy(
    'cms_venue_map_query',
    'Sunway Resort Hotel, Persiaran Lagoon, Bandar Sunway, 47500 Subang Jaya, Selangor'
  );
  const deadline = t(settings.registration_deadline || '2027年7月15日', '15 July 2027');

  const featuredEvents = [
    {
      id: 'act_12',
      seq: 12,
      act: t('重点 01 · 8月16日', 'EVENT 01 · 16 AUG'),
      title: t('接风宴“潮人之夜”', 'Welcome Banquet "Teochew Night"'),
      meta: t(
        '6.30 P.M. 入席 · 7.00 P.M. 开席 · Grand Ballroom L15',
        '6.30 P.M. Seating · 7.00 P.M. Start · Grand Ballroom L15'
      ),
    },
    {
      id: 'act_16',
      seq: 16,
      act: t('重点 02 · 8月17日', 'EVENT 02 · 17 AUG'),
      title: t('红头船大讲堂：AI', 'Red-Head Boat Forum: AI'),
      meta: t(
        '2.00 P.M. 主题论坛 · Lagoon 2, Sunway Resort L15',
        '2.00 P.M. Keynote Forum · Lagoon 2, Sunway Resort L15'
      ),
    },
    {
      id: 'act_18',
      seq: 18,
      act: t('重点 03 · 8月17日', 'EVENT 03 · 17 AUG'),
      title: t('周年纪念联合晚宴', 'Joint Anniversary Gala Dinner'),
      meta: t(
        '6.30 P.M. 入席 · 7.00 P.M. 开席 · Grand Ballroom L15',
        '6.30 P.M. Seating · 7.00 P.M. Start · Grand Ballroom L15'
      ),
    },
  ];

  const scrollTo = (selector: string) => {
    document.querySelector(selector)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="mb-8">
      {/* Liquid Glass Atmospheric Hero with Official 5-Colour Teochew Heritage Strip */}
      <section className="tc-hero-glass mono-grain relative overflow-hidden border-b" style={{ borderColor: 'var(--accent-gold-border)' }}>
        {/* Official Ceremonial Signature Red Announcement Ribbon */}
        <div
          className="px-4 py-2 text-center text-[11px] font-extrabold tracking-[0.16em] sm:text-xs"
          style={{
            background: 'linear-gradient(90deg, #C8151C 0%, #ED1C24 50%, #C8151C 100%)',
            color: '#F2E9D5',
            borderBottom: '2px solid #C5A15A',
          }}
        >
          2027 全国代表大会 · 潮聚雪隆 · 同心致远 · 15–17 AUG 2027 · SUNWAY RESORT HOTEL
        </div>
        {/* Subtle Animated Ambient Orbs */}
        <div
          className="mono-orb-a pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #ED1C24 0%, transparent 70%)' }}
          aria-hidden="true"
        />
        <div
          className="mono-orb-b pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full opacity-30 blur-3xl"
          style={{ background: 'radial-gradient(circle, #21545C 0%, transparent 70%)' }}
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-5xl px-4 py-10 sm:py-12">
          <div className="flex flex-col items-center text-center">
            <OrganiserLogosBar variant="hero" />
            <div
              className="mono-enter mb-3 text-xs font-extrabold uppercase tracking-[0.22em]"
              style={{ color: 'var(--info-teal, var(--text-secondary))' }}
            >
              <EditableText
                cmsKey="cms_hero_eyebrow"
                label="首页横幅标语"
                defaultText={t('2027 全国代表大会 · 潮聚雪隆 · 同心致远', '2027 NATIONAL CONVENTION · UNITY & VISION')}
              />
            </div>

            <h1
              className="mono-enter mono-enter-delay-1 mono-display max-w-4xl whitespace-pre-line font-extrabold"
              style={{ color: 'var(--text-primary)' }}
            >
              {editMode || titleLines.length !== 5 ? (
                <span className="block text-2xl leading-snug sm:text-4xl lg:text-[2.75rem]">
                  <EditableText cmsKey="convention_title" multiline label="大会主标题" defaultText={title} />
                </span>
              ) : (
                <span className="flex flex-col items-center">
                  {/* Line 1: Year Crown with Antique Gold Flanking Rules */}
                  <span className="mb-1.5 inline-flex items-center gap-3 text-base font-black tracking-[0.26em] sm:text-xl lg:text-2xl" style={{ color: 'var(--brand-primary)' }}>
                    <span className="h-[1.5px] w-7 sm:w-12" style={{ backgroundColor: 'var(--accent-gold, #C5A15A)' }} aria-hidden="true" />
                    <span>{titleLines[0]}</span>
                    <span className="h-[1.5px] w-7 sm:w-12" style={{ backgroundColor: 'var(--accent-gold, #C5A15A)' }} aria-hidden="true" />
                  </span>
                  {/* Lines 2–4: Three Assemblies in Balanced Ceremonial Stack */}
                  <span className="flex flex-col items-center gap-0.5 text-xl font-extrabold tracking-[0.12em] leading-[1.4] sm:text-2xl lg:text-[1.9rem]">
                    <span>{titleLines[1]}</span>
                    <span>{titleLines[2]}</span>
                    <span>{titleLines[3]}</span>
                  </span>
                  {/* Line 5: Authoritative Grand Convention Climax */}
                  <span
                    className="mt-1.5 text-3xl font-black tracking-[0.18em] leading-tight sm:text-4xl lg:text-[3rem]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {titleLines[4]}
                  </span>
                  <span
                    className="mt-2.5 h-[3px] w-20 rounded-full sm:w-28"
                    style={{ background: 'linear-gradient(90deg, transparent, #C5A15A 25%, #ED1C24 50%, #C5A15A 75%, transparent)' }}
                    aria-hidden="true"
                  />
                </span>
              )}
            </h1>

            <p
              className="mono-enter mono-enter-delay-2 mt-4 max-w-2xl text-sm font-semibold sm:text-base"
              style={{ color: 'var(--text-secondary)' }}
            >
              <EditableText
                cmsKey="cms_hero_subtitle"
                label="首页副标题 / 口号"
                defaultText={t(
                  '2013，我们在这里留下回忆。2027，我们在这里续写未来。我们，等您！',
                  'In 2013, we made memories here. In 2027, we write the future together. See you there!'
                )}
              />
            </p>

            {/* Venue & Date Pills */}
            <div className="mono-enter mono-enter-delay-2 mt-5 flex flex-wrap items-center justify-center gap-3 text-xs font-bold sm:text-sm">
              <span
                className="inline-flex items-center gap-2 rounded-full border-[1.5px] px-4 py-1.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Calendar className="h-4 w-4 shrink-0" style={{ color: 'var(--brand-primary)' }} />
                <EditableText cmsKey="convention_dates" editorType="date" label="大会日期" defaultText={dates} />
              </span>
              <button
                type="button"
                onClick={() => setMapOpen(true)}
                title={t('点击查看酒店地图与导航', 'Click to view hotel map & directions')}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border-[1.5px] px-4 py-1.5 transition-transform hover:-translate-y-0.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--brand-primary)',
                  color: 'var(--text-primary)',
                }}
              >
                <MapPin className="h-4 w-4 shrink-0" style={{ color: 'var(--brand-primary)' }} />
                <EditableText
                  cmsKey="convention_venue"
                  editorType="map"
                  mapQueryKey="cms_venue_map_query"
                  label="大会会场与 Google 地图定位"
                  defaultText={venue}
                />
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-extrabold"
                  style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' }}
                >
                  {t('地图', 'Map')}
                </span>
              </button>
            </div>

            {/* Animated Teochew Red-Head Boat (红头船), KL Skyline & Maritime Teal Waves */}
            <div
              className="mono-enter mono-enter-delay-2 mt-6 w-full overflow-hidden rounded-[20px] border"
              style={{ borderColor: 'var(--accent-gold-border, rgba(197, 161, 90, 0.55))' }}
            >
              <AnimatedRedHeadBoat />
            </div>

            {/* 3 Unified Programme Cards — Exact Brand Guideline Expression: Ceremonial Red (#ED1C24) · Cultural Editorial Parchment (#F2E9D5) · Participant Info Maritime Teal (#21545C) */}
            <div className="mono-enter mono-enter-delay-3 mt-8 grid w-full grid-cols-1 gap-3.5 text-left md:grid-cols-3">
              {featuredEvents.map((ev, idx) => {
                const surfaceClass =
                  idx === 0
                    ? 'tc-surface-ceremonial'
                    : idx === 1
                      ? 'tc-surface-editorial'
                      : 'tc-surface-participant';
                const tagColor = idx === 0 ? '#F2E9D5' : idx === 1 ? '#ED1C24' : '#C5A15A';
                const titleColor = idx === 1 ? '#292824' : '#FFFFFF';
                const metaColor = idx === 0 ? 'rgba(255,255,255,0.88)' : idx === 1 ? '#46433C' : 'rgba(242,233,213,0.88)';
                return (
                  <button
                    key={ev.act}
                    type="button"
                    onClick={() => handleFeaturedEventClick(ev)}
                    className={`${surfaceClass} cursor-pointer rounded-[16px] p-5 text-left transition-transform duration-200 hover:-translate-y-1`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="text-[11px] font-extrabold uppercase tracking-[0.16em]"
                        style={{ color: tagColor }}
                      >
                        {ev.act}
                      </div>
                      <MessageSquare className="h-4 w-4 opacity-90" style={{ color: tagColor }} />
                    </div>
                    <div className="mt-1.5 text-base font-extrabold" style={{ color: titleColor }}>
                      {ev.title}
                    </div>
                    <div className="mt-1 text-xs font-medium" style={{ color: metaColor }}>
                      {ev.meta}
                    </div>
                  </button>
                );
              })}
            </div>

          </div>
        </div>
      </section>

      {/* Form Mode Header + Deadline Pill */}
      <div className="mono-enter mx-auto max-w-5xl px-4 pt-8">
        <div className="flex flex-col items-center text-center">
          <h2 className="mono-display text-2xl font-extrabold sm:text-3xl" style={{ color: 'var(--text-primary)' }}>
            {modeTitle}
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm" style={{ color: 'var(--text-muted)' }}>
            {modeSubtitle}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <div className="tc-deadline-pill inline-flex items-center gap-2 px-4 py-1.5 text-xs font-extrabold sm:text-sm">
              <Clock className="h-4 w-4 shrink-0" />
              <span>{t(`请于 ${deadline} 之前完成报名`, `Registration deadline: ${deadline}`)}</span>
            </div>
            <button
              type="button"
              onClick={() => scrollTo('#register-section')}
              className="no-print tc-btn tc-btn-primary tc-btn-sm"
            >
              <span>{t('直达下方报名', 'Jump to Registration')}</span>
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
      <EntityDetailRagModal target={activeEvent} onClose={() => setActiveEvent(null)} />

      {/* Interactive Hotel Venue Map Modal */}
      {mapOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('酒店地图：吉隆坡双威度假酒店', 'Hotel Map: Sunway Resort Hotel')}
          onClick={() => setMapOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="tc-panel tc-chat-dialog mono-modal-in flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden"
          >
            <div
              className="flex items-start justify-between gap-3 border-b px-5 py-4"
              style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
            >
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--brand-primary)' }}>
                  <MapPin className="h-4 w-4" />
                  <span>{t('大会官方场地 · 酒店地图', 'OFFICIAL VENUE · HOTEL MAP')}</span>
                </div>
                <h3 className="mt-1 text-lg font-extrabold" style={{ color: 'var(--text-primary)' }}>
                  {venue}
                </h3>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                  1, Persiaran Lagoon, Bandar Sunway, 47500 Subang Jaya, Selangor, Malaysia
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapOpen(false)}
                className="tc-btn tc-btn-secondary tc-btn-sm shrink-0 !p-2"
                aria-label={t('关闭地图', 'Close map')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="w-full overflow-hidden bg-black/5">
              <iframe
                title="Convention Venue Map"
                src={`https://maps.google.com/maps?q=${encodeURIComponent(venueMapQuery)}&t=&z=16&ie=UTF8&iwloc=&output=embed`}
                className="h-[380px] w-full border-0 sm:h-[440px]"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3.5"
              style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
            >
              <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                {t('Grand Ballroom & Lagoon 2 · Level 15', 'Grand Ballroom & Lagoon 2 · Level 15')}
              </span>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`https://waze.com/ul?q=${encodeURIComponent(venueMapQuery)}&navigate=yes`}
                  target="_blank"
                  rel="noreferrer"
                  className="tc-btn tc-btn-secondary tc-btn-sm"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>{t('Waze 导航', 'Navigate with Waze')}</span>
                </a>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venueMapQuery)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="tc-btn tc-btn-primary tc-btn-sm"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>{t('在 Google Maps 打开', 'Open in Google Maps')}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
