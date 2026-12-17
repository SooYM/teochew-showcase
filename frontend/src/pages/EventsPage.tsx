import React, { useEffect, useState } from 'react';
import { CalendarDays, Clock, Info, MapPin, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { GlassCard } from '../components/GlassCard';
import type { EventDay, EventItem, EventMetaMap, EventVenue, Lang } from '../types';

interface Props {
  lang: Lang;
}

export const EventsPage: React.FC<Props> = ({ lang }) => {
  const [meta, setMeta] = useState<EventMetaMap>({});
  const [days, setDays] = useState<EventDay[]>([]);
  const [venues, setVenues] = useState<EventVenue[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [activeDay, setActiveDay] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getEvents(activeDay)
      .then((res) => {
        if (!active) return;
        setMeta(res.meta);
        setDays(res.days);
        setVenues(res.venues);
        setEvents(res.events);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeDay]);

  const featured = events.filter((e) => e.is_featured === 1);

  return (
    <section aria-label={lang === 'zh' ? '活动介绍与资讯' : 'Event Introduction & Information'}>
      <GlassCard className="marquee-hero">
        <div className="badge-row">
          <span className="badge badge-red">
            <CalendarDays size={14} />
            {lang === 'zh' ? '模块二 · 活动介绍与资讯' : 'Module 2 · Event Introduction & Information'}
          </span>
          <span className="badge">
            {meta.convention_dates?.[lang] || '15 – 17 August 2027'}
          </span>
        </div>
        <h1>{meta.convention_title?.[lang] || (lang === 'zh' ? '大会活动介绍与完整日程' : 'Event Introduction & Programme')}</h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.94rem' }}>
          <strong>{lang === 'zh' ? '主题：' : 'Theme: '}</strong>
          {meta.convention_theme?.[lang] || '—'} ·{' '}
          <strong>{lang === 'zh' ? '主会场：' : 'Venue: '}</strong>
          {meta.convention_venue?.[lang] || 'Sunway Resort Hotel'}
        </p>
      </GlassCard>

      {meta.spec_status_notice && (
        <GlassCard
          style={{
            padding: '14px 18px',
            marginBottom: 18,
            borderColor: 'rgba(234, 179, 8, 0.55)',
            borderWidth: 1.5,
          }}
        >
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <Info size={18} style={{ color: '#ca8a04', flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: '0.88rem', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>
                {lang === 'zh' ? '规格与排期说明：' : 'Specification Status: '}
              </strong>
              {meta.spec_status_notice[lang]}
            </div>
          </div>
        </GlassCard>
      )}

      {featured.length > 0 && activeDay === '' && (
        <div style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: '1.12rem', margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={18} style={{ color: 'var(--qiu-red)' }} />
            {lang === 'zh' ? '重点盛会亮点' : 'Featured Programme Highlights'}
          </h2>
          <div className="booths-grid">
            {featured.map((ev) => (
              <GlassCard key={ev.id} style={{ padding: 18, borderColor: 'rgba(233, 45, 48, 0.35)' }}>
                <div className="badge-row" style={{ marginBottom: 8 }}>
                  <span className="badge badge-red">{ev.event_code}</span>
                  <span className="badge">
                    <Clock size={12} /> {ev.start_time}
                    {ev.end_time ? ` – ${ev.end_time}` : ''}
                  </span>
                </div>
                <h3 style={{ margin: '0 0 6px', fontSize: '1.04rem' }}>
                  {lang === 'zh' ? ev.title_zh : ev.title_en}
                </h3>
                <p style={{ margin: '0 0 10px', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  {lang === 'zh' ? ev.summary_zh : ev.summary_en}
                </p>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  <MapPin size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {lang === 'zh' ? ev.venue_name_zh : ev.venue_name_en} ({ev.level_label})
                </div>
              </GlassCard>
            ))}
          </div>
        </div>
      )}

      <div className="filter-row" role="tablist" aria-label="Event days">
        <button
          type="button"
          role="tab"
          aria-selected={activeDay === ''}
          className={`chip ${activeDay === '' ? 'active' : ''}`}
          onClick={() => setActiveDay('')}
        >
          {lang === 'zh' ? '全部日程' : 'All Days'}
        </button>
        {days.map((d) => (
          <button
            key={d.id}
            type="button"
            role="tab"
            aria-selected={activeDay === d.day_code}
            className={`chip ${activeDay === d.day_code ? 'active' : ''}`}
            onClick={() => setActiveDay(d.day_code)}
          >
            {lang === 'zh' ? d.label_zh : d.label_en}
          </button>
        ))}
      </div>

      {loading ? (
        <GlassCard style={{ height: 180, opacity: 0.55 }} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 24 }}>
          {events.map((ev) => (
            <GlassCard key={ev.id} style={{ padding: 18 }}>
              <div className="badge-row" style={{ marginBottom: 6 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="badge badge-red">{ev.start_time}{ev.end_time ? ` – ${ev.end_time}` : ''}</span>
                  <span className="badge">{lang === 'zh' ? ev.day_label_zh : ev.day_label_en}</span>
                  <span className="badge">{ev.category_tag}</span>
                </div>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{ev.event_code}</span>
              </div>
              <h3 style={{ margin: '4px 0 6px', fontSize: '1.06rem' }}>
                {lang === 'zh' ? ev.title_zh : ev.title_en}
              </h3>
              <p style={{ margin: '0 0 8px', fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {lang === 'zh' ? ev.summary_zh : ev.summary_en}
              </p>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                <MapPin size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {lang === 'zh' ? ev.venue_name_zh : ev.venue_name_en} · {ev.level_label}
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      <h2 style={{ fontSize: '1.12rem', margin: '0 0 12px' }}>
        {lang === 'zh' ? '会场与地点指引' : 'Venue & Location Directory'}
      </h2>
      <div className="booths-grid">
        {venues.map((v) => (
          <GlassCard key={v.id} style={{ padding: 16 }}>
            <div className="badge-row" style={{ marginBottom: 6 }}>
              <strong>{lang === 'zh' ? v.name_zh : v.name_en}</strong>
              <span className="badge">{v.level_label}</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {lang === 'zh' ? v.address_zh : v.address_en}
            </p>
          </GlassCard>
        ))}
      </div>
    </section>
  );
};
