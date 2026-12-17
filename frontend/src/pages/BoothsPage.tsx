import React, { useEffect, useState } from 'react';
import { Building2, ExternalLink, MapPin, PlayCircle, Search, Sparkles, X } from 'lucide-react';
import { api } from '../services/api';
import { GlassCard } from '../components/GlassCard';
import type { Booth, BoothCategory, BoothZone, Lang } from '../types';

interface Props {
  lang: Lang;
}

function toYoutubeEmbed(url: string | null): string | null {
  if (!url) return null;
  const m = url.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? `https://www.youtube.com/embed/${m[1]}` : null;
}

export const BoothsPage: React.FC<Props> = ({ lang }) => {
  const [categories, setCategories] = useState<BoothCategory[]>([]);
  const [zones, setZones] = useState<BoothZone[]>([]);
  const [booths, setBooths] = useState<Booth[]>([]);
  const [category, setCategory] = useState('');
  const [zone, setZone] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Booth | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getBooths({ category, zone, q: query })
      .then((res) => {
        if (!active) return;
        setCategories(res.categories);
        setZones(res.zones);
        setBooths(res.booths);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [category, zone, query]);

  return (
    <section aria-label={lang === 'zh' ? '虚拟展位与展示' : 'Virtual Exhibition & Showcasing Booths'}>
      <GlassCard className="marquee-hero">
        <div className="badge-row">
          <span className="badge badge-red">
            <Sparkles size={14} />
            {lang === 'zh' ? '模块一 · 虚拟展位展示' : 'Module 1 · Virtual Exhibition'}
          </span>
          <span className="badge">
            {booths.length} {lang === 'zh' ? '个展位在线展示' : 'Active Booths'}
          </span>
        </div>
        <h1>{lang === 'zh' ? '虚拟展位与文化商贸展示厅' : 'Virtual Exhibition & Showcasing Booths'}</h1>
        <div className="marquee-strip">
          <span className="marquee-track">
            {lang === 'zh'
              ? '潮州工夫茶艺 · 非遗美食 · 红头船 AI 创新展区 · 全马潮商企业对接 · 潮剧潮绣工艺体验 · 双威度假酒店 Level 15'
              : 'Teochew Gongfu Tea · Heritage Culinary · Red-Head Boat AI Zone · Business & Trade Hub · Teochew Opera & Craft · Sunway Resort Level 15'}
          </span>
        </div>
      </GlassCard>

      <GlassCard style={{ padding: 18, marginBottom: 18 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 1fr)', gap: 12, marginBottom: 12 }}>
          <div className="floating-field">
            <input
              id="booth-search"
              type="search"
              placeholder=" "
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <label htmlFor="booth-search">
              <Search size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              {lang === 'zh' ? '搜索展位编号、名称、展商或关键词' : 'Search booth code, name, exhibitor, or keyword'}
            </label>
          </div>
        </div>

        <div className="filter-row" role="group" aria-label="Booth categories">
          <button type="button" className={`chip ${category === '' ? 'active' : ''}`} onClick={() => setCategory('')}>
            {lang === 'zh' ? '全部类别' : 'All Categories'}
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`chip ${category === c.code ? 'active' : ''}`}
              onClick={() => setCategory(c.code)}
            >
              {lang === 'zh' ? c.name_zh : c.name_en}
            </button>
          ))}
        </div>

        <div className="filter-row" role="group" aria-label="Booth zones" style={{ marginBottom: 0 }}>
          <button type="button" className={`chip ${zone === '' ? 'active' : ''}`} onClick={() => setZone('')}>
            {lang === 'zh' ? '全部展区' : 'All Zones'}
          </button>
          {zones.map((z) => (
            <button
              key={z.id}
              type="button"
              className={`chip ${zone === z.code ? 'active' : ''}`}
              onClick={() => setZone(z.code)}
            >
              <MapPin size={13} style={{ marginRight: 4, verticalAlign: 'middle' }} />
              {lang === 'zh' ? z.name_zh : z.name_en}
            </button>
          ))}
        </div>
      </GlassCard>

      {loading ? (
        <div className="booths-grid">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="glass-card" style={{ height: 220, opacity: 0.55 }} />
          ))}
        </div>
      ) : booths.length === 0 ? (
        <GlassCard style={{ padding: 32, textAlign: 'center' }}>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {lang === 'zh' ? '未找到符合筛选条件的展位。' : 'No booths matched your filter criteria.'}
          </p>
        </GlassCard>
      ) : (
        <div className="booths-grid">
          {booths.map((b) => (
            <GlassCard
              key={b.id}
              className="booth-card"
              role="button"
              tabIndex={0}
              onClick={() => setSelected(b)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelected(b);
                }
              }}
            >
              <div className="badge-row">
                <span className="badge badge-red">{b.booth_code}</span>
                <span className="badge">{lang === 'zh' ? b.category_name_zh : b.category_name_en}</span>
              </div>
              <h2 style={{ margin: '4px 0 0', fontSize: '1.1rem', lineHeight: 1.35 }}>
                {lang === 'zh' ? b.name_zh : b.name_en}
              </h2>
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55, flex: 1 }}>
                {lang === 'zh' ? b.description_zh : b.description_en}
              </p>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span>
                  <MapPin size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                  {lang === 'zh' ? b.zone_name_zh : b.zone_name_en}
                </span>
                {b.highlights_zh && (
                  <span style={{ color: 'var(--qiu-red)', fontWeight: 600 }}>
                    {lang === 'zh' ? b.highlights_zh : b.highlights_en}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  <Building2 size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {b.exhibitor_org}
                </span>
                <span className="badge badge-red">
                  <PlayCircle size={13} />
                  {lang === 'zh' ? '查看详情' : 'Explore'}
                </span>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {selected && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={selected.name_en} onClick={() => setSelected(null)}>
          <div className="glass-card modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="badge-row" style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="badge badge-red">{selected.booth_code}</span>
                <span className="badge">{lang === 'zh' ? selected.category_name_zh : selected.category_name_en}</span>
                <span className="badge">{lang === 'zh' ? selected.zone_name_zh : selected.zone_name_en}</span>
              </div>
              <button type="button" className="btn btn-pill" onClick={() => setSelected(null)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <h2 style={{ margin: '0 0 8px' }}>{lang === 'zh' ? selected.name_zh : selected.name_en}</h2>
            <p style={{ margin: '0 0 14px', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              {lang === 'zh' ? selected.description_zh : selected.description_en}
            </p>
            {toYoutubeEmbed(selected.video_url) && (
              <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, borderRadius: 16, overflow: 'hidden', marginBottom: 16 }}>
                <iframe
                  src={toYoutubeEmbed(selected.video_url) || ''}
                  title={selected.name_en}
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            )}
            <div className="badge-row" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                <strong>{lang === 'zh' ? '参展机构：' : 'Exhibitor: '}</strong>
                {selected.exhibitor_org || '—'}
                {selected.contact_info ? ` · ${selected.contact_info}` : ''}
              </div>
              {selected.video_url && (
                <a href={selected.video_url} target="_blank" rel="noreferrer" className="btn btn-pill" style={{ textDecoration: 'none' }}>
                  <ExternalLink size={15} />
                  {lang === 'zh' ? '打开视频链接' : 'Open Video'}
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
