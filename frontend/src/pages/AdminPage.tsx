import React, { useEffect, useState } from 'react';
import { Lock, LogOut, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { GlassCard } from '../components/GlassCard';
import type {
  AdminUser,
  Booth,
  BoothCategory,
  BoothZone,
  EventDay,
  EventItem,
  EventVenue,
  FaceCluster,
  GalleryPhoto,
  Lang,
} from '../types';

interface Props {
  lang: Lang;
  admin: AdminUser | null;
  onAdminChange: (next: AdminUser | null) => void;
}

export const AdminPage: React.FC<Props> = ({ lang, admin, onAdminChange }) => {
  const [email, setEmail] = useState('ai@qiu.edu.my');
  const [password, setPassword] = useState('');
  const [subTab, setSubTab] = useState<'booths' | 'events' | 'gallery'>('booths');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const [booths, setBooths] = useState<Booth[]>([]);
  const [categories, setCategories] = useState<BoothCategory[]>([]);
  const [zones, setZones] = useState<BoothZone[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [days, setDays] = useState<EventDay[]>([]);
  const [venues, setVenues] = useState<EventVenue[]>([]);
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [clusters, setClusters] = useState<FaceCluster[]>([]);

  const [boothForm, setBoothForm] = useState({
    booth_code: '',
    category_id: 1,
    zone_id: 1,
    name_zh: '',
    name_en: '',
    description_zh: '',
    description_en: '',
    exhibitor_org: '',
  });

  const [eventForm, setEventForm] = useState({
    event_code: '',
    day_id: 1,
    venue_id: 1,
    title_zh: '',
    title_en: '',
    summary_zh: '',
    summary_en: '',
    start_time: '10:00',
    end_time: '11:30',
  });

  const loadAll = async () => {
    const [bRes, eRes, gRes] = await Promise.all([api.getBooths(), api.getEvents(), api.getGallery()]);
    setBooths(bRes.booths);
    setCategories(bRes.categories);
    setZones(bRes.zones);
    setEvents(eRes.events);
    setDays(eRes.days);
    setVenues(eRes.venues);
    setPhotos(gRes.photos);
    setClusters(gRes.clusters);
    if (bRes.categories[0]) setBoothForm((f) => ({ ...f, category_id: bRes.categories[0].id }));
    if (bRes.zones[0]) setBoothForm((f) => ({ ...f, zone_id: bRes.zones[0].id }));
    if (eRes.days[0]) setEventForm((f) => ({ ...f, day_id: eRes.days[0].id }));
    if (eRes.venues[0]) setEventForm((f) => ({ ...f, venue_id: eRes.venues[0].id }));
  };

  useEffect(() => {
    if (admin) loadAll().catch(() => undefined);
  }, [admin]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.adminLogin(email, password);
      onAdminChange(res.admin);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  };

  const handleLogout = async () => {
    await api.adminLogout();
    onAdminChange(null);
  };

  if (!admin) {
    return (
      <GlassCard style={{ maxWidth: 460, margin: '24px auto', padding: 24 }}>
        <div className="badge-row" style={{ marginBottom: 10 }}>
          <span className="badge badge-red">
            <Lock size={14} />
            {lang === 'zh' ? '管理员登录' : 'Admin Sign In'}
          </span>
        </div>
        <h1 style={{ margin: '0 0 14px', fontSize: '1.35rem' }}>
          {lang === 'zh' ? '三大模块内容管理后台' : '3-Module Content Manager'}
        </h1>
        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="floating-field">
            <input id="admin-email" type="email" required placeholder=" " value={email} onChange={(e) => setEmail(e.target.value)} />
            <label htmlFor="admin-email">{lang === 'zh' ? '管理员电邮' : 'Admin Email'}</label>
          </div>
          <div className="floating-field">
            <input id="admin-pass" type="password" required placeholder=" " value={password} onChange={(e) => setPassword(e.target.value)} />
            <label htmlFor="admin-pass">{lang === 'zh' ? '密码' : 'Password'}</label>
          </div>
          {error && <p style={{ margin: 0, color: 'var(--qiu-red)', fontSize: '0.86rem', fontWeight: 600 }}>{error}</p>}
          <button type="submit" className="btn btn-primary btn-pill">
            <ShieldCheck size={17} />
            {lang === 'zh' ? '登录管理后台' : 'Sign In'}
          </button>
        </form>
      </GlassCard>
    );
  }

  return (
    <section aria-label="Admin content manager">
      <GlassCard style={{ padding: 18, marginBottom: 16 }}>
        <div className="badge-row">
          <div>
            <strong>{admin.display_name}</strong>{' '}
            <span className="badge badge-red">{admin.role}</span>
          </div>
          <button type="button" className="btn btn-pill" onClick={handleLogout}>
            <LogOut size={16} />
            {lang === 'zh' ? '退出登录' : 'Sign Out'}
          </button>
        </div>
        <div className="filter-row" style={{ marginTop: 12, marginBottom: 0 }}>
          <button type="button" className={`chip ${subTab === 'booths' ? 'active' : ''}`} onClick={() => setSubTab('booths')}>
            {lang === 'zh' ? '展位管理' : 'Manage Booths'} ({booths.length})
          </button>
          <button type="button" className={`chip ${subTab === 'events' ? 'active' : ''}`} onClick={() => setSubTab('events')}>
            {lang === 'zh' ? '活动管理' : 'Manage Events'} ({events.length})
          </button>
          <button type="button" className={`chip ${subTab === 'gallery' ? 'active' : ''}`} onClick={() => setSubTab('gallery')}>
            {lang === 'zh' ? '图库与人物命名' : 'Gallery & Face Labels'} ({photos.length})
          </button>
        </div>
        {status && <p style={{ margin: '10px 0 0', color: '#15803d', fontWeight: 600, fontSize: '0.86rem' }}>{status}</p>}
        {error && <p style={{ margin: '10px 0 0', color: 'var(--qiu-red)', fontWeight: 600, fontSize: '0.86rem' }}>{error}</p>}
      </GlassCard>

      {subTab === 'booths' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <GlassCard style={{ padding: 18 }}>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>{lang === 'zh' ? '新增虚拟展位' : 'Add Virtual Booth'}</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError(null);
                setStatus(null);
                try {
                  await api.createBooth(boothForm);
                  setBoothForm({ ...boothForm, booth_code: '', name_zh: '', name_en: '', description_zh: '', description_en: '', exhibitor_org: '' });
                  setStatus(lang === 'zh' ? '展位已保存。' : 'Booth created.');
                  await loadAll();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed');
                }
              }}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}
            >
              <div className="floating-field">
                <input required placeholder=" " value={boothForm.booth_code} onChange={(e) => setBoothForm({ ...boothForm, booth_code: e.target.value })} />
                <label>{lang === 'zh' ? '展位编号 (如 E01)' : 'Booth Code'}</label>
              </div>
              <div className="floating-field">
                <select value={boothForm.category_id} onChange={(e) => setBoothForm({ ...boothForm, category_id: Number(e.target.value) })}>
                  {categories.map((c) => <option key={c.id} value={c.id}>{lang === 'zh' ? c.name_zh : c.name_en}</option>)}
                </select>
                <label>{lang === 'zh' ? '展位类别' : 'Category'}</label>
              </div>
              <div className="floating-field">
                <select value={boothForm.zone_id} onChange={(e) => setBoothForm({ ...boothForm, zone_id: Number(e.target.value) })}>
                  {zones.map((z) => <option key={z.id} value={z.id}>{lang === 'zh' ? z.name_zh : z.name_en}</option>)}
                </select>
                <label>{lang === 'zh' ? '展区位置' : 'Zone'}</label>
              </div>
              <div className="floating-field">
                <input required placeholder=" " value={boothForm.name_zh} onChange={(e) => setBoothForm({ ...boothForm, name_zh: e.target.value })} />
                <label>{lang === 'zh' ? '中文名称' : 'Name (ZH)'}</label>
              </div>
              <div className="floating-field">
                <input required placeholder=" " value={boothForm.name_en} onChange={(e) => setBoothForm({ ...boothForm, name_en: e.target.value })} />
                <label>{lang === 'zh' ? '英文名称' : 'Name (EN)'}</label>
              </div>
              <div className="floating-field">
                <input placeholder=" " value={boothForm.exhibitor_org} onChange={(e) => setBoothForm({ ...boothForm, exhibitor_org: e.target.value })} />
                <label>{lang === 'zh' ? '参展机构' : 'Exhibitor Org'}</label>
              </div>
              <button type="submit" className="btn btn-primary btn-pill">
                <Plus size={16} />
                {lang === 'zh' ? '保存展位' : 'Add Booth'}
              </button>
            </form>
          </GlassCard>

          <div className="booths-grid">
            {booths.map((b) => (
              <GlassCard key={b.id} style={{ padding: 14 }}>
                <div className="badge-row">
                  <strong>{b.booth_code} · {lang === 'zh' ? b.name_zh : b.name_en}</strong>
                  <button
                    type="button"
                    className="btn btn-danger btn-pill"
                    style={{ minHeight: 34, padding: '0 10px' }}
                    onClick={async () => {
                      await api.deleteBooth(b.id);
                      await loadAll();
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </GlassCard>
            ))}
          </div>
        </div>
      )}

      {subTab === 'events' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <GlassCard style={{ padding: 18 }}>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>{lang === 'zh' ? '新增日程活动' : 'Add Event Item'}</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError(null);
                setStatus(null);
                try {
                  await api.createEvent(eventForm);
                  setEventForm({ ...eventForm, event_code: '', title_zh: '', title_en: '', summary_zh: '', summary_en: '' });
                  setStatus(lang === 'zh' ? '活动已保存。' : 'Event created.');
                  await loadAll();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed');
                }
              }}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}
            >
              <div className="floating-field">
                <input required placeholder=" " value={eventForm.event_code} onChange={(e) => setEventForm({ ...eventForm, event_code: e.target.value })} />
                <label>{lang === 'zh' ? '活动编号 (如 EV-09)' : 'Event Code'}</label>
              </div>
              <div className="floating-field">
                <select value={eventForm.day_id} onChange={(e) => setEventForm({ ...eventForm, day_id: Number(e.target.value) })}>
                  {days.map((d) => <option key={d.id} value={d.id}>{lang === 'zh' ? d.label_zh : d.label_en}</option>)}
                </select>
                <label>{lang === 'zh' ? '日期' : 'Day'}</label>
              </div>
              <div className="floating-field">
                <select value={eventForm.venue_id} onChange={(e) => setEventForm({ ...eventForm, venue_id: Number(e.target.value) })}>
                  {venues.map((v) => <option key={v.id} value={v.id}>{lang === 'zh' ? v.name_zh : v.name_en}</option>)}
                </select>
                <label>{lang === 'zh' ? '地点' : 'Venue'}</label>
              </div>
              <div className="floating-field">
                <input required placeholder=" " value={eventForm.title_zh} onChange={(e) => setEventForm({ ...eventForm, title_zh: e.target.value })} />
                <label>{lang === 'zh' ? '中文标题' : 'Title (ZH)'}</label>
              </div>
              <div className="floating-field">
                <input required placeholder=" " value={eventForm.title_en} onChange={(e) => setEventForm({ ...eventForm, title_en: e.target.value })} />
                <label>{lang === 'zh' ? '英文标题' : 'Title (EN)'}</label>
              </div>
              <div className="floating-field">
                <input required placeholder=" " value={eventForm.start_time} onChange={(e) => setEventForm({ ...eventForm, start_time: e.target.value })} />
                <label>{lang === 'zh' ? '开始时间' : 'Start Time'}</label>
              </div>
              <button type="submit" className="btn btn-primary btn-pill">
                <Plus size={16} />
                {lang === 'zh' ? '保存活动' : 'Add Event'}
              </button>
            </form>
          </GlassCard>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {events.map((ev) => (
              <GlassCard key={ev.id} style={{ padding: 14 }}>
                <div className="badge-row">
                  <span>
                    <strong>{ev.event_code}</strong> · {ev.start_time} · {lang === 'zh' ? ev.title_zh : ev.title_en}
                  </span>
                  <button
                    type="button"
                    className="btn btn-danger btn-pill"
                    style={{ minHeight: 34, padding: '0 10px' }}
                    onClick={async () => {
                      await api.deleteEvent(ev.id);
                      await loadAll();
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </GlassCard>
            ))}
          </div>
        </div>
      )}

      {subTab === 'gallery' && (
        <GlassCard style={{ padding: 18 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>
            {lang === 'zh' ? '人物聚类命名' : 'Rename Face Clusters'}
          </h2>
          {clusters.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh' ? '尚无人物聚类记录。' : 'No face clusters detected yet.'}
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {clusters.map((c) => (
                <div key={c.id} className="badge-row">
                  <span className="badge badge-red">{c.cluster_code} ({c.face_count})</span>
                  <input
                    defaultValue={c.label || ''}
                    placeholder={lang === 'zh' ? '输入人物姓名并按回车' : 'Enter person name + Enter'}
                    style={{
                      flex: 1,
                      minHeight: 40,
                      padding: '0 12px',
                      borderRadius: 10,
                      border: '1px solid var(--border-strong)',
                      background: 'var(--surface-strong)',
                      color: 'var(--text-primary)',
                    }}
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter') {
                        const val = (e.target as HTMLInputElement).value;
                        await api.renameCluster(c.id, val);
                        setStatus(lang === 'zh' ? '人物名称已更新。' : 'Cluster label updated.');
                        await loadAll();
                      }
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}
    </section>
  );
};
