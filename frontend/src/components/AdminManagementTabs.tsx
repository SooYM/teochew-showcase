import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Download,
  Edit3,
  Images,
  Plus,
  Store,
  Trash2,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import { ApiError, apiDelete, apiGet, apiPostJson, getCsrfToken } from '../services/api';
import { useLang } from '../context/LanguageContext';
import { TranslatedText } from './TranslatedText';
import { RedHeadBoatLoader, RedHeadBoatSpinner } from './AnimatedRedHeadBoat';
import { ONNX_CATEGORIES } from '../utils/onnxRecommender';

interface FlashFn {
  (msg: string): void;
}

/* ==================== 1. BOOTHS CRUD TAB ==================== */
interface AdminBooth {
  id: number;
  booth_code: string;
  name_zh: string;
  name_en: string;
  category: string;
  zone: string;
  description_zh: string;
  description_en: string;
  highlights_zh: string;
  highlights_en: string;
  image_url?: string | null;
  video_url?: string | null;
  external_video_url?: string | null;
  is_active: number;
}

interface AdminActivity {
  id: string;
  seq: number;
  label: string;
  image_url?: string | null;
}

export function AdminBoothsTab({ onFlash }: { onFlash: FlashFn }) {
  const { lang, t } = useLang();
  const [booths, setBooths] = useState<AdminBooth[]>([]);
  const [activities, setActivities] = useState<AdminActivity[]>([]);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [code, setCode] = useState('');
  const [nameZh, setNameZh] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [category, setCategory] = useState<string>('tea_heritage');
  const [zone, setZone] = useState('Grand Ballroom Foyer · Zone A');
  const [descZh, setDescZh] = useState('');
  const [descEn, setDescEn] = useState('');
  const [hlZh, setHlZh] = useState('');
  const [hlEn, setHlEn] = useState('');
  const [videoUrl, setVideoUrl] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [bRes, cRes] = await Promise.all([
        apiGet<{ booths: AdminBooth[] }>('/api/admin/booths'),
        apiGet<{ activities?: AdminActivity[] }>('/api/admin/catalog').catch(() => ({ activities: [] })),
      ]);
      setBooths(bRes.booths || []);
      setActivities(cRes.activities || []);
    } finally {
      setLoading(false);
    }
  };

  const uploadEntityImage = async (kind: 'booth' | 'activity', key: string | number, file: File) => {
    const tag = `${kind}-${key}`;
    setUploadingKey(tag);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const url = kind === 'booth' ? `/api/admin/booths/${key}/image` : `/api/admin/activities/${key}/image`;
      const resp = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'X-CSRF-Token': getCsrfToken() },
        body: fd,
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.message || t('图片上传失败', 'Image upload failed'));
      if (kind === 'booth' && data.booths) setBooths(data.booths);
      if (kind === 'activity' && data.activities) setActivities(data.activities);
      onFlash(t('封面图片已上传并实时生效', 'Cover image uploaded'));
    } catch (err) {
      onFlash(err instanceof Error ? err.message : t('图片上传失败', 'Image upload failed'));
    } finally {
      setUploadingKey(null);
    }
  };

  const uploadBoothVideo = async (boothId: number, file: File) => {
    const tag = `boothvid-${boothId}`;
    setUploadingKey(tag);
    try {
      const fd = new FormData();
      fd.append('video', file);
      const resp = await fetch(`/api/admin/booths/${boothId}/video`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'X-CSRF-Token': getCsrfToken() },
        body: fd,
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.message || '视频上传失败');
      if (data.booths) setBooths(data.booths);
      onFlash('虚拟展位宣传视频已上传并实时生效');
    } catch (err) {
      onFlash(err instanceof Error ? err.message : '视频上传失败');
    } finally {
      setUploadingKey(null);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setCode('');
    setNameZh('');
    setNameEn('');
    setCategory('tea_heritage');
    setZone('Grand Ballroom Foyer · Zone A');
    setDescZh('');
    setDescEn('');
    setHlZh('');
    setHlEn('');
    setVideoUrl('');
  };

  const startEdit = (b: AdminBooth) => {
    setEditingId(b.id);
    setCode(b.booth_code);
    setNameZh(b.name_zh);
    setNameEn(b.name_en);
    setCategory(b.category);
    setZone(b.zone);
    setDescZh(b.description_zh);
    setDescEn(b.description_en);
    setHlZh(b.highlights_zh);
    setHlEn(b.highlights_en);
    setVideoUrl(b.external_video_url || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        booth_code: code.trim(),
        name_zh: nameZh.trim(),
        name_en: nameEn.trim() || nameZh.trim(),
        category,
        zone: zone.trim(),
        description_zh: descZh.trim(),
        description_en: descEn.trim() || descZh.trim(),
        highlights_zh: hlZh.trim(),
        highlights_en: hlEn.trim() || hlZh.trim(),
        video_url: videoUrl.trim(),
        is_active: 1,
      };
      const res = editingId
        ? await apiPostJson<{ booths: AdminBooth[] }>(`/api/admin/booths/${editingId}`, payload, 'PUT')
        : await apiPostJson<{ booths: AdminBooth[] }>('/api/admin/booths', payload, 'POST');
      setBooths(res.booths || []);
      onFlash(editingId ? t('展位资料已更新', 'Booth updated') : t('新展位已添加', 'Booth created'));
      resetForm();
    } catch (err) {
      onFlash(err instanceof ApiError ? err.message : t('操作失败', 'Operation failed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm(t('确认删除此展位？', 'Delete this booth?'))) return;
    setBusy(true);
    try {
      const res = await apiDelete<{ booths: AdminBooth[] }>(`/api/admin/booths/${id}`);
      setBooths(res.booths || []);
      onFlash(t('展位已删除', 'Booth deleted'));
    } catch (err) {
      onFlash(err instanceof ApiError ? err.message : t('删除失败', 'Delete failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-6">
      <form onSubmit={handleSave} className="tc-panel space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-extrabold">
            <Store className="h-5 w-5" style={{ color: 'var(--brand-primary)' }} />
            <span>{editingId ? t('编辑展位', 'Edit Booth') : t('新增大会展位', 'Add Convention Booth')}</span>
          </h2>
          {editingId && (
            <button type="button" onClick={resetForm} className="tc-btn tc-btn-secondary tc-btn-sm">
              {t('取消编辑', 'Cancel Edit')}
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input className="tc-input" placeholder={t('展位编号（如 E01）*', 'Booth Code (e.g. E01) *')} value={code} onChange={(e) => setCode(e.target.value)} required />
          <input className="tc-input" placeholder={t('展位中文名称 *', 'Booth Name (Chinese) *')} value={nameZh} onChange={(e) => setNameZh(e.target.value)} required />
          <input className="tc-input" placeholder={t('英文展位名称（选填，留空将自动 Google 翻译）', 'English Booth Name (optional, Google Translate fallback)')} value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
          <select className="tc-input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {ONNX_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {lang === 'en' ? `${c.en} (${c.zh})` : `${c.zh} (${c.en})`}
              </option>
            ))}
          </select>
          <input className="tc-input sm:col-span-2" placeholder={t('展区位置（Zone）*', 'Hall / Zone Location *')} value={zone} onChange={(e) => setZone(e.target.value)} required />
          <textarea className="tc-input sm:col-span-3" rows={2} placeholder={t('中文简介 *', 'Description (Chinese) *')} value={descZh} onChange={(e) => setDescZh(e.target.value)} required />
          <textarea className="tc-input sm:col-span-3" rows={2} placeholder={t('英文简介（选填，留空时英文模式将使用 Google Translate）', 'Description (English, optional — uses Google Translate if blank)')} value={descEn} onChange={(e) => setDescEn(e.target.value)} />
          <input className="tc-input sm:col-span-2" placeholder={t('亮点标签（中）', 'Highlights (Chinese)')} value={hlZh} onChange={(e) => setHlZh(e.target.value)} />
          <input className="tc-input sm:col-span-2" placeholder="宣传视频链接（选填：YouTube / Vimeo / MP4 URL）" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
          <button type="submit" disabled={busy} className="tc-btn tc-btn-primary">
            {busy ? <RedHeadBoatSpinner className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            <span>{editingId ? t('保存展位修改', 'Save Changes') : t('添加展位', 'Add Booth')}</span>
          </button>
        </div>
      </form>

      <div className="tc-panel p-5">
        <h3 className="mb-4 text-base font-extrabold">{t(`展位列表（${booths.length}）`, `Booth Directory (${booths.length})`)}</h3>
        {loading ? (
          <div className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>{t('加载中...', 'Loading...')}</div>
        ) : (
          <div className="space-y-2.5">
            {booths.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border p-3.5 text-sm" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {b.image_url && (
                    <img
                      src={b.image_url}
                      alt={b.name_zh}
                      className="h-14 w-20 shrink-0 rounded-[8px] border object-cover"
                      style={{ borderColor: 'var(--border-default)' }}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-extrabold">
                      <span className="mr-2 font-mono text-xs" style={{ color: 'var(--brand-primary)' }}>{b.booth_code}</span>
                      <TranslatedText
                        text={b.name_zh}
                        en={b.name_en && b.name_en !== b.name_zh ? b.name_en : undefined}
                        showBadge={lang === 'en'}
                      />
                    </div>
                    <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {b.zone} · {t('分类', 'Category')}: {b.category}
                    </div>
                    {b.description_zh && (
                      <p className="mt-1 line-clamp-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        <TranslatedText
                          text={b.description_zh}
                          en={b.description_en && b.description_en !== b.description_zh ? b.description_en : undefined}
                        />
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  <label className="tc-btn tc-btn-secondary tc-btn-sm cursor-pointer">
                    {uploadingKey === `booth-${b.id}` ? <RedHeadBoatSpinner className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
                    <span>{b.image_url ? t('更换图片', 'Replace Image') : t('上传图片', 'Upload Image')}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={uploadingKey === `booth-${b.id}`}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void uploadEntityImage('booth', b.id, f);
                      }}
                    />
                  </label>
                  <label className="tc-btn tc-btn-secondary tc-btn-sm cursor-pointer">
                    {uploadingKey === `boothvid-${b.id}` ? <RedHeadBoatSpinner className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
                    <span>{b.video_url ? '更换视频' : '上传视频'}</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm"
                      className="sr-only"
                      disabled={uploadingKey === `boothvid-${b.id}`}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void uploadBoothVideo(b.id, f);
                      }}
                    />
                  </label>
                  <button type="button" onClick={() => startEdit(b)} className="tc-btn tc-btn-secondary tc-btn-sm">
                    <Edit3 className="h-3.5 w-3.5" />
                    {t('编辑', 'Edit')}
                  </button>
                  <button type="button" onClick={() => void handleDelete(b.id)} className="tc-btn tc-btn-danger tc-btn-sm">
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('删除', 'Delete')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Event Cover Images (Optional per-event upload) */}
      {activities.length > 0 && (
        <div className="tc-panel p-5">
          <h3 className="mb-1 text-base font-extrabold">
            {t(`大会活动封面图管理（选填 · ${activities.length} 项）`, `Convention Event Cover Images (Optional · ${activities.length})`)}
          </h3>
          <p className="mb-4 text-xs" style={{ color: 'var(--text-muted)' }}>
            {t('为任意活动上传封面图（JPG/PNG/WebP），将自动显示于首页日程卡片及活动弹窗。', 'Upload an optional cover image (JPG/PNG/WebP) for any event to display on the home schedule and event modal.')}
          </p>
          <div className="space-y-2">
            {activities.map((act) => (
              <div
                key={act.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border p-3 text-xs"
                style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {act.image_url && (
                    <img
                      src={act.image_url}
                      alt={act.label}
                      className="h-11 w-16 shrink-0 rounded-[6px] border object-cover"
                      style={{ borderColor: 'var(--border-default)' }}
                    />
                  )}
                  <div className="min-w-0 flex-1 font-semibold">
                    <span className="mr-1.5 font-mono font-extrabold" style={{ color: 'var(--brand-primary)' }}>
                      #{String(act.seq).padStart(2, '0')}
                    </span>
                    <TranslatedText text={act.label} showBadge={false} />
                  </div>
                </div>
                <label className="tc-btn tc-btn-secondary tc-btn-sm shrink-0 cursor-pointer">
                  {uploadingKey === `activity-${act.id}` ? <RedHeadBoatSpinner className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
                  <span>{act.image_url ? t('更换图片', 'Replace Image') : t('上传图片', 'Upload Image')}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={uploadingKey === `activity-${act.id}`}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void uploadEntityImage('activity', act.id, f);
                    }}
                  />
                </label>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* ==================== 2. RAG KNOWLEDGE BASE UPLOAD & CRUD TAB ==================== */
interface RagDoc {
  id: number;
  doc_key: string;
  title_zh: string;
  title_en: string;
  visibility: 'public' | 'member' | 'admin';
  tags: string;
  content_zh: string;
  content_en: string;
}

export function AdminRagTab({ onFlash }: { onFlash: FlashFn }) {
  const { lang, t } = useLang();
  const [docs, setDocs] = useState<RagDoc[]>([]);
  const [booths, setBooths] = useState<AdminBooth[]>([]);
  const [events, setEvents] = useState<Array<{ id: string; seq: number; label: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [titleZh, setTitleZh] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'member' | 'admin'>('public');
  const [targetScope, setTargetScope] = useState<string>('general');
  const [tags, setTags] = useState('');
  const [contentZh, setContentZh] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [ragRes, boothRes, bootRes] = await Promise.all([
        apiGet<{ docs: RagDoc[] }>('/api/admin/rag'),
        apiGet<{ booths: AdminBooth[] }>('/api/admin/booths').catch(() => ({ booths: [] })),
        apiGet<{ catalog?: { activities?: Array<{ id: string; seq: number; label: string }> } }>('/api/public/bootstrap').catch(() => ({ catalog: { activities: [] } })),
      ]);
      setDocs(ragRes.docs || []);
      setBooths(boothRes.booths || []);
      setEvents(bootRes.catalog?.activities || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const reset = () => {
    setEditingId(null);
    setTitleZh('');
    setVisibility('public');
    setTargetScope('general');
    setTags('');
    setContentZh('');
    setUploadFile(null);
  };

  const buildScopedTags = (rawTags: string, scope: string): string => {
    const cleaned = rawTags
      .replace(/\b(?:booth:\d+|event:[a-z0-9_]+)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (scope === 'general') return cleaned;
    if (scope.startsWith('booth:')) {
      const id = Number(scope.slice(6));
      const b = booths.find((x) => x.id === id);
      const extra = b ? `${scope} ${b.booth_code}` : scope;
      return `${extra} ${cleaned}`.trim();
    }
    return `${scope} ${cleaned}`.trim();
  };

  const extractScopeFromTags = (rawTags: string): string => {
    const m = rawTags.match(/\b(booth:\d+|event:[a-z0-9_]+)\b/i);
    return m ? m[1].toLowerCase() : 'general';
  };

  const describeScope = (rawTags: string): string | null => {
    const sc = extractScopeFromTags(rawTags);
    if (sc === 'general') return null;
    if (sc.startsWith('booth:')) {
      const id = Number(sc.slice(6));
      const b = booths.find((x) => x.id === id);
      return b ? t(`展位：${b.booth_code} ${b.name_zh}`, `Booth: ${b.booth_code} ${b.name_en || b.name_zh}`) : sc;
    }
    if (sc.startsWith('event:')) {
      const eid = sc.slice(6);
      const ev = events.find((x) => x.id === eid);
      return ev ? t(`活动 #${ev.seq}`, `Event #${ev.seq}`) : sc;
    }
    return sc;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const mergedTags = buildScopedTags(tags, targetScope);
    try {
      if (!editingId && uploadFile) {
        const fd = new FormData();
        fd.append('rag_file', uploadFile);
        fd.append('payload', JSON.stringify({ title_zh: titleZh, visibility, tags: mergedTags }));
        const resp = await fetch('/api/admin/rag', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { Accept: 'application/json', 'X-CSRF-Token': getCsrfToken() },
          body: fd,
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) throw new Error(data.message || t('上传失败', 'Upload failed'));
        setDocs(data.docs || []);
        onFlash(t('RAG 知识文档文件已上传并生效', 'RAG document uploaded and indexed'));
        reset();
      } else {
        const payload = {
          title_zh: titleZh.trim(),
          title_en: titleZh.trim(),
          visibility,
          tags: mergedTags,
          content_zh: contentZh.trim(),
          content_en: contentZh.trim(),
        };
        const res = editingId
          ? await apiPostJson<{ docs: RagDoc[] }>(`/api/admin/rag/${editingId}`, payload, 'PUT')
          : await apiPostJson<{ docs: RagDoc[] }>('/api/admin/rag', payload, 'POST');
        setDocs(res.docs || []);
        onFlash(editingId ? t('RAG 知识文档已更新', 'RAG document updated') : t('新 RAG 知识文档已添加', 'RAG document added'));
        reset();
      }
    } catch (err) {
      onFlash(err instanceof Error ? err.message : t('保存失败', 'Save failed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm(t('确认删除此 RAG 知识库文档？', 'Delete this RAG knowledge document?'))) return;
    try {
      const res = await apiDelete<{ docs: RagDoc[] }>(`/api/admin/rag/${id}`);
      setDocs(res.docs || []);
      onFlash(t('文档已删除', 'Document deleted'));
    } catch (err) {
      onFlash(err instanceof ApiError ? err.message : t('删除失败', 'Delete failed'));
    }
  };

  return (
    <section className="space-y-6">
      <form onSubmit={handleSave} className="tc-panel space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-extrabold">
            <BookOpen className="h-5 w-5" style={{ color: 'var(--brand-primary)' }} />
            <span>{editingId ? t('编辑 RAG 知识文档', 'Edit RAG Knowledge Document') : t('上传 / 新增 RAG 知识库文档', 'Upload / Add RAG Knowledge Document')}</span>
          </h2>
          {editingId && (
            <button type="button" onClick={reset} className="tc-btn tc-btn-secondary tc-btn-sm">
              {t('取消编辑', 'Cancel Edit')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input className="tc-input" placeholder={t('文档标题 *', 'Document Title *')} value={titleZh} onChange={(e) => setTitleZh(e.target.value)} required={!uploadFile} />
          <select className="tc-input" value={targetScope} onChange={(e) => setTargetScope(e.target.value)} aria-label={t('关联展位或活动', 'Link to Booth or Event')}>
            <option value="general">{t('全大会通用知识库', 'General Convention Knowledge')}</option>
            {booths.length > 0 && (
              <optgroup label={t('绑定特定展位（点开展位弹窗 AI 专属引用）', 'Link to Specific Booth')}>
                {booths.map((b) => (
                  <option key={`b-${b.id}`} value={`booth:${b.id}`}>
                    [{b.booth_code}] {lang === 'en' ? b.name_en || b.name_zh : b.name_zh}
                  </option>
                ))}
              </optgroup>
            )}
            {events.length > 0 && (
              <optgroup label={t('绑定特定大会活动（点开活动弹窗 AI 专属引用）', 'Link to Specific Event')}>
                {events.map((ev) => (
                  <option key={`e-${ev.id}`} value={`event:${ev.id}`}>
                    #{String(ev.seq).padStart(2, '0')} {ev.label.slice(0, 38)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <select className="tc-input" value={visibility} onChange={(e) => setVisibility(e.target.value as 'public' | 'member' | 'admin')}>
            <option value="public">{t('公开（访客 / 会员 / 管理员可见）', 'Public (Guests / Members / Admins)')}</option>
            <option value="member">{t('仅登录会员及管理员可见', 'Members & Admins Only')}</option>
            <option value="admin">{t('仅管理员 / 超级管理员可见', 'Admins / Superadmins Only')}</option>
          </select>
          <input className="tc-input" placeholder={t('检索关键词（空格分隔）', 'Search Keywords (space separated)')} value={tags} onChange={(e) => setTags(e.target.value)} />
        </div>

        {!editingId && (
          <label className="flex cursor-pointer items-center justify-between rounded-[12px] border border-dashed px-4 py-3 text-xs" style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-soft)' }}>
            <span className="inline-flex items-center gap-2 font-semibold">
              <Upload className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
              {uploadFile
                ? t(`已选文件：${uploadFile.name}`, `Selected file: ${uploadFile.name}`)
                : t('可选：直接上传 TXT / MD / JSON / CSV 知识文件（≤ 2MB）', 'Optional: Upload TXT / MD / JSON / CSV file (≤ 2MB)')}
            </span>
            <input
              type="file"
              accept=".txt,.md,.json,.csv"
              className="sr-only"
              onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
            />
          </label>
        )}

        <textarea
          className="tc-input"
          rows={4}
          placeholder={
            uploadFile
              ? t('（已选择文件上传，可直接提交）', '(File selected — ready to submit)')
              : t('输入知识库正文内容，AI 助手将按权限检索并引用...', 'Enter knowledge base content for AI retrieval...')
          }
          value={contentZh}
          onChange={(e) => setContentZh(e.target.value)}
          required={!uploadFile}
        />

        <div className="flex justify-end">
          <button type="submit" disabled={busy} className="tc-btn tc-btn-primary">
            {busy ? <RedHeadBoatSpinner className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            <span>{editingId ? t('保存文档', 'Save Document') : uploadFile ? t('上传并索引文档', 'Upload & Index') : t('添加到 RAG 知识库', 'Add to RAG Knowledge Base')}</span>
          </button>
        </div>
      </form>

      <div className="tc-panel p-5">
        <h3 className="mb-4 text-base font-extrabold">{t(`现有 RAG 知识库文档（${docs.length}）`, `RAG Knowledge Base Documents (${docs.length})`)}</h3>
        {loading ? (
          <div className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>{t('加载中...', 'Loading...')}</div>
        ) : (
          <div className="space-y-2.5">
            {docs.map((d) => (
              <div key={d.id} className="flex flex-wrap items-start justify-between gap-3 rounded-[12px] border p-3.5 text-xs" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm">
                      <TranslatedText
                        text={d.title_zh}
                        en={d.title_en && d.title_en !== d.title_zh ? d.title_en : undefined}
                        showBadge={lang === 'en'}
                      />
                    </strong>
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase" style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' }}>
                      {d.visibility}
                    </span>
                    {describeScope(d.tags) && (
                      <span className="rounded-full border px-2 py-0.5 text-[10px] font-bold" style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}>
                        {describeScope(d.tags)}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                    <TranslatedText
                      text={d.content_zh}
                      en={d.content_en && d.content_en !== d.content_zh ? d.content_en : undefined}
                    />
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(d.id);
                      setTitleZh(d.title_zh);
                      setVisibility(d.visibility);
                      setTargetScope(extractScopeFromTags(d.tags));
                      setTags(d.tags);
                      setContentZh(d.content_zh);
                      setUploadFile(null);
                    }}
                    className="tc-btn tc-btn-secondary tc-btn-sm"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    {t('编辑', 'Edit')}
                  </button>
                  <button type="button" onClick={() => void handleDelete(d.id)} className="tc-btn tc-btn-danger tc-btn-sm">
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('删除', 'Delete')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/* ==================== 3. USER PROFILES CRUD TAB (MEMBERS & STAFF) ==================== */
interface MemberRow {
  id: number;
  member_code: string;
  email: string;
  display_name: string;
  name_en: string;
  phone: string;
  affiliate_name: string;
  rep_status?: 'none' | 'pending' | 'approved' | 'rejected';
  rep_affiliate_name?: string | null;
  rep_notes?: string | null;
  rep_requested_at?: string | null;
  oauth_provider: string | null;
  is_active: number;
  face_enrolled: number;
}

interface StaffRow {
  id: number;
  email: string;
  display_name: string;
  role: 'superadmin' | 'admin' | 'attendance_officer' | 'viewer';
  is_active: number;
}

export function AdminUsersCrudTab({ onFlash }: { onFlash: FlashFn }) {
  const { t } = useLang();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Member CRUD form
  const [editMemberId, setEditMemberId] = useState<number | null>(null);
  const [mEmail, setMEmail] = useState('');
  const [mName, setMName] = useState('');
  const [mNameEn, setMNameEn] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mAff, setMAff] = useState('');
  const [mPass, setMPass] = useState('');

  // Staff CRUD form
  const [editStaffId, setEditStaffId] = useState<number | null>(null);
  const [sEmail, setSEmail] = useState('');
  const [sName, setSName] = useState('');
  const [sRole, setSRole] = useState<StaffRow['role']>('attendance_officer');
  const [sPass, setSPass] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [mRes, sRes] = await Promise.all([
        apiGet<{ members: MemberRow[] }>('/api/admin/members'),
        apiGet<{ admins: StaffRow[] }>('/api/admin/settings'),
      ]);
      setMembers(mRes.members || []);
      setStaff(sRes.admins || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const resetMember = () => {
    setEditMemberId(null);
    setMEmail('');
    setMName('');
    setMNameEn('');
    setMPhone('');
    setMAff('');
    setMPass('');
  };

  const saveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        email: mEmail.trim(),
        display_name: mName.trim(),
        name_en: mNameEn.trim(),
        phone: mPhone.trim(),
        affiliate_name: mAff.trim(),
        password: mPass,
        is_active: 1,
      };
      const res = editMemberId
        ? await apiPostJson<{ members: MemberRow[] }>(`/api/admin/members/${editMemberId}`, payload, 'PUT')
        : await apiPostJson<{ members: MemberRow[] }>('/api/admin/members', payload, 'POST');
      setMembers(res.members || []);
      onFlash(editMemberId ? t('会员档案已更新', 'Member profile updated') : t('新会员已创建', 'Member created'));
      resetMember();
    } catch (err) {
      onFlash(err instanceof ApiError ? err.message : t('保存会员失败', 'Failed to save member'));
    } finally {
      setBusy(false);
    }
  };

  const deleteMember = async (id: number) => {
    if (!window.confirm(t('确认永久删除此会员档案及其二维码？', 'Permanently delete this member profile and QR code?'))) return;
    try {
      const res = await apiDelete<{ members: MemberRow[] }>(`/api/admin/members/${id}`);
      setMembers(res.members || []);
      onFlash(t('会员档案已删除', 'Member profile deleted'));
    } catch (err) {
      onFlash(err instanceof ApiError ? err.message : t('删除失败', 'Delete failed'));
    }
  };

  const resetStaff = () => {
    setEditStaffId(null);
    setSEmail('');
    setSName('');
    setSRole('attendance_officer');
    setSPass('');
  };

  const saveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        email: sEmail.trim(),
        display_name: sName.trim(),
        role: sRole,
        password: sPass,
        is_active: 1,
      };
      const res = editStaffId
        ? await apiPostJson<{ admins: StaffRow[] }>(`/api/admin/users/${editStaffId}`, payload, 'PUT')
        : await apiPostJson<{ admins: StaffRow[] }>('/api/admin/users', payload, 'POST');
      setStaff(res.admins || []);
      onFlash(editStaffId ? t('工作账号已更新', 'Staff account updated') : t('新工作账号已创建', 'Staff account created'));
      resetStaff();
    } catch (err) {
      onFlash(err instanceof ApiError ? err.message : t('操作失败', 'Operation failed'));
    } finally {
      setBusy(false);
    }
  };

  const deleteStaff = async (id: number) => {
    if (!window.confirm(t('确认删除此管理/签到专员账号？', 'Delete this admin/officer account?'))) return;
    try {
      const res = await apiDelete<{ admins: StaffRow[] }>(`/api/admin/users/${id}`);
      setStaff(res.admins || []);
      onFlash(t('账号已删除', 'Account deleted'));
    } catch (err) {
      onFlash(err instanceof ApiError ? err.message : t('删除失败', 'Delete failed'));
    }
  };

  const reviewRep = async (memberId: number, status: 'approved' | 'rejected' | 'none') => {
    setBusy(true);
    try {
      const res = await apiPostJson<{ members: MemberRow[] }>(
        `/api/admin/members/${memberId}/representative-status`,
        { rep_status: status },
        'POST'
      );
      setMembers(res.members || []);
      onFlash(
        status === 'approved'
          ? '已批准该会员为属会批量报名负责人'
          : status === 'rejected'
            ? '已拒绝该负责人申请'
            : '已撤销属会负责人批量报名权限'
      );
    } catch (err) {
      onFlash(err instanceof ApiError ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  const pendingRepMembers = members.filter((m) => m.rep_status === 'pending');

  return (
    <section className="space-y-6">
      {/* Pending Representative Approval Queue */}
      {pendingRepMembers.length > 0 && (
        <div
          className="tc-panel space-y-3 border-2 p-5"
          style={{ borderColor: 'var(--warning)' }}
        >
          <h2 className="text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>
            ⏳ 待审核属会报名负责人申请（{pendingRepMembers.length}）
          </h2>
          <div className="space-y-2">
            {pendingRepMembers.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border p-3.5 text-xs"
                style={{ borderColor: 'var(--warning)', backgroundColor: 'var(--warning-soft)' }}
              >
                <div>
                  <strong className="text-sm">{m.display_name}</strong>{' '}
                  <span className="font-mono font-bold" style={{ color: 'var(--brand-primary)' }}>{m.member_code}</span> · {m.email}
                  <div className="mt-1 font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    申请会馆：<strong>{m.rep_affiliate_name || m.affiliate_name || '-'}</strong>
                    {m.rep_notes ? ` · 职务/说明：${m.rep_notes}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void reviewRep(m.id, 'approved')}
                    className="tc-btn tc-btn-primary tc-btn-sm"
                  >
                    批准批量报名权限
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void reviewRep(m.id, 'rejected')}
                    className="tc-btn tc-btn-danger tc-btn-sm"
                  >
                    拒绝申请
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Member Profiles CRUD */}
      <form onSubmit={saveMember} className="tc-panel space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-extrabold">
            <Users className="h-5 w-5" style={{ color: 'var(--brand-primary)' }} />
            <span>{editMemberId ? t('编辑会员档案', 'Edit Member Profile') : t('新增会员用户档案', 'Add Member Profile')}</span>
          </h2>
          {editMemberId && (
            <button type="button" onClick={resetMember} className="tc-btn tc-btn-secondary tc-btn-sm">
              {t('取消编辑', 'Cancel Edit')}
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input type="email" className="tc-input" placeholder={t('会员电邮 *', 'Member Email *')} value={mEmail} onChange={(e) => setMEmail(e.target.value)} required />
          <input className="tc-input" placeholder={t('中文姓名 *', 'Chinese Name *')} value={mName} onChange={(e) => setMName(e.target.value)} required />
          <input className="tc-input" placeholder={t('英文姓名', 'English Name')} value={mNameEn} onChange={(e) => setMNameEn(e.target.value)} />
          <input className="tc-input" placeholder={t('手机号码', 'Phone Number')} value={mPhone} onChange={(e) => setMPhone(e.target.value)} />
          <input className="tc-input" placeholder={t('所属会馆', 'Affiliate Association')} value={mAff} onChange={(e) => setMAff(e.target.value)} />
          <input
            type="password"
            className="tc-input"
            placeholder={editMemberId ? t('留空则不改密码（≥8位）', 'Leave blank to keep password (≥8 chars)') : t('初始密码（≥8位）*', 'Initial Password (≥8 chars) *')}
            value={mPass}
            onChange={(e) => setMPass(e.target.value)}
            required={!editMemberId}
          />
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={busy} className="tc-btn tc-btn-primary tc-btn-sm">
            {busy ? <RedHeadBoatSpinner className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            <span>{editMemberId ? t('保存会员修改', 'Save Changes') : t('创建会员档案', 'Create Member')}</span>
          </button>
        </div>
      </form>

      <div className="tc-panel p-5">
        <h3 className="mb-3 text-base font-extrabold">{t(`会员用户列表（${members.length}）`, `Members Directory (${members.length})`)}</h3>
        {loading ? (
          <div className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>{t('加载中...', 'Loading...')}</div>
        ) : (
          <div className="space-y-2">
            {members.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border p-3 text-xs" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
                <div>
                  <strong className="text-sm">{m.display_name}</strong>{' '}
                  <span className="font-mono font-bold" style={{ color: 'var(--brand-primary)' }}>{m.member_code}</span> · {m.email}
                  <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {m.affiliate_name ? <TranslatedText text={m.affiliate_name} showBadge={false} /> : '-'} · {m.phone || '-'} ·{' '}
                    {m.face_enrolled ? t('✓ 已录人脸', '✓ Face Enrolled') : t('未录人脸', 'No Face Enrolled')}
                    {m.oauth_provider ? ` · ${m.oauth_provider.toUpperCase()}` : ''}
                    {' · '}
                    <span
                      className="font-bold"
                      style={{
                        color:
                          m.rep_status === 'approved'
                            ? 'var(--success)'
                            : m.rep_status === 'pending'
                              ? 'var(--warning)'
                              : 'var(--text-muted)',
                      }}
                    >
                      {m.rep_status === 'approved'
                        ? '✓ 属会负责人（可批量报名）'
                        : m.rep_status === 'pending'
                          ? '⏳ 申请负责人审核中'
                          : m.rep_status === 'rejected'
                            ? '负责人申请已拒绝'
                            : '普通代表'}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {m.rep_status !== 'approved' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void reviewRep(m.id, 'approved')}
                      className="tc-btn tc-btn-primary tc-btn-sm"
                    >
                      批准负责人
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void reviewRep(m.id, 'none')}
                      className="tc-btn tc-btn-secondary tc-btn-sm"
                    >
                      撤销负责人
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditMemberId(m.id);
                      setMEmail(m.email);
                      setMName(m.display_name);
                      setMNameEn(m.name_en || '');
                      setMPhone(m.phone || '');
                      setMAff(m.affiliate_name || '');
                      setMPass('');
                    }}
                    className="tc-btn tc-btn-secondary tc-btn-sm"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    {t('编辑', 'Edit')}
                  </button>
                  <button type="button" onClick={() => void deleteMember(m.id)} className="tc-btn tc-btn-danger tc-btn-sm">
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('删除', 'Delete')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Staff / Attendance Officer / Admin Accounts CRUD */}
      <form onSubmit={saveStaff} className="tc-panel space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold">
            {editStaffId ? t('编辑管理/签到专员账号', 'Edit Staff Account') : t('新增管理员 / 签到专员 (Attendance Officer)', 'Add Admin / Attendance Officer')}
          </h3>
          {editStaffId && (
            <button type="button" onClick={resetStaff} className="tc-btn tc-btn-secondary tc-btn-sm">
              {t('取消编辑', 'Cancel Edit')}
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input type="email" className="tc-input" placeholder={t('电邮 *', 'Email *')} value={sEmail} onChange={(e) => setSEmail(e.target.value)} required />
          <input className="tc-input" placeholder={t('姓名 *', 'Display Name *')} value={sName} onChange={(e) => setSName(e.target.value)} required />
          <select className="tc-input" value={sRole} onChange={(e) => setSRole(e.target.value as StaffRow['role'])}>
            <option value="attendance_officer">{t('签到专员 (attendance_officer)', 'Attendance Officer')}</option>
            <option value="admin">{t('管理员 (admin)', 'Admin')}</option>
            <option value="superadmin">{t('超级管理员 (superadmin)', 'Superadmin')}</option>
            <option value="viewer">{t('只读审核员 (viewer)', 'Read-Only Viewer')}</option>
          </select>
          <input
            type="password"
            className="tc-input"
            placeholder={editStaffId ? t('留空不改密码', 'Leave blank to keep') : t('密码（≥10位）*', 'Password (≥10 chars) *')}
            value={sPass}
            onChange={(e) => setSPass(e.target.value)}
            required={!editStaffId}
          />
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={busy} className="tc-btn tc-btn-primary tc-btn-sm">
            {editStaffId ? t('保存账号修改', 'Save Staff Changes') : t('创建工作账号', 'Create Staff Account')}
          </button>
        </div>

        <div className="space-y-2 border-t pt-3" style={{ borderColor: 'var(--border-default)' }}>
          {staff.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border p-3 text-xs" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}>
              <div>
                <strong className="text-sm">{s.display_name}</strong> · {s.email}{' '}
                <span className="ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase" style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' }}>
                  {s.role}
                </span>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditStaffId(s.id);
                    setSEmail(s.email);
                    setSName(s.display_name);
                    setSRole(s.role);
                    setSPass('');
                  }}
                  className="tc-btn tc-btn-secondary tc-btn-sm"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  {t('编辑', 'Edit')}
                </button>
                <button type="button" onClick={() => void deleteStaff(s.id)} className="tc-btn tc-btn-danger tc-btn-sm">
                  <Trash2 className="h-3.5 w-3.5" />
                  {t('删除', 'Delete')}
                </button>
              </div>
            </div>
          ))}
        </div>
      </form>
    </section>
  );
}

/* ==================== 4. EVENT PHOTO GALLERY MODERATION TAB ==================== */
interface AdminEventPhoto {
  id: number;
  uploader_name: string;
  caption: string;
  original_filename: string;
  face_count: number;
  created_at: string;
  url: string;
}

export function AdminGalleryTab({ onFlash }: { onFlash: FlashFn }) {
  const { t } = useLang();
  const [photos, setPhotos] = useState<AdminEventPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<AdminEventPhoto | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiGet<{ photos: AdminEventPhoto[] }>('/api/event-photos?mine=0');
      setPhotos(res.photos || []);
    } catch (err) {
      onFlash(err instanceof ApiError ? err.message : t('加载大会图库失败', 'Failed to load gallery'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleDelete = async (p: AdminEventPhoto) => {
    const label = p.caption || p.original_filename || `#${p.id}`;
    if (!window.confirm(`确定要永久删除大会照片「${label}」吗？\n删除后将同时移除原图与人脸搜图索引。`)) {
      return;
    }
    setDeletingId(p.id);
    try {
      await apiDelete(`/api/event-photos/${p.id}`);
      setPhotos((prev) => prev.filter((item) => item.id !== p.id));
      if (zoomPhoto?.id === p.id) setZoomPhoto(null);
      onFlash(t(`已删除照片「${label}」`, `Deleted photo "${label}"`));
    } catch (err) {
      onFlash(err instanceof ApiError ? err.message : t('删除照片失败', 'Failed to delete photo'));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="tc-panel space-y-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-extrabold">
            <Images className="h-5 w-5" style={{ color: 'var(--brand-primary)' }} />
            <span>{t('大会精彩图库管理', 'Event Photo Gallery Moderation')}</span>
          </h2>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            {t(
              `共 ${photos.length} 张已上传大会照片；管理员可预览或永久删除不适当/重复照片（同步移除原图与人脸索引）。`,
              `${photos.length} uploaded photo(s); admins can preview or permanently remove photos and face indexes.`
            )}
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="tc-btn tc-btn-secondary tc-btn-sm">
          {t('刷新图库', 'Refresh Gallery')}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <RedHeadBoatLoader label={t('正在加载大会图库...', 'Loading event gallery...')} />
        </div>
      ) : photos.length === 0 ? (
        <div className="rounded-[14px] border p-10 text-center text-sm" style={{ borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}>
          {t('目前图库暂无上传照片', 'No event photos uploaded yet')}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((p) => (
            <div key={p.id} className="tc-card overflow-hidden">
              <button
                type="button"
                onClick={() => setZoomPhoto(p)}
                className="block w-full cursor-zoom-in overflow-hidden border-0 bg-transparent p-0"
                aria-label={p.caption || p.original_filename}
              >
                <img
                  src={p.url}
                  alt={p.caption || p.original_filename}
                  className="aspect-[16/10] w-full object-cover transition-transform duration-300 hover:scale-105"
                  loading="lazy"
                />
              </button>
              <div className="space-y-2 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                  <span
                    className="rounded-full px-2.5 py-0.5 font-bold"
                    style={{ backgroundColor: 'var(--info-teal-soft)', color: 'var(--info-teal)' }}
                  >
                    {p.face_count} 位人物
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>#{p.id} · {p.uploader_name}</span>
                </div>
                <div className="truncate text-sm font-bold" style={{ color: 'var(--text-primary)' }} title={p.caption || p.original_filename}>
                  {p.caption || p.original_filename}
                </div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {p.created_at}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <a
                    href={p.url}
                    download={p.original_filename}
                    className="tc-btn tc-btn-secondary tc-btn-sm"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t('下载', 'Save')}</span>
                  </a>
                  <button
                    type="button"
                    disabled={deletingId === p.id}
                    onClick={() => void handleDelete(p)}
                    className="tc-btn tc-btn-danger tc-btn-sm"
                  >
                    {deletingId === p.id ? <RedHeadBoatSpinner className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                    <span>{deletingId === p.id ? t('删除中...', 'Deleting...') : t('删除照片', 'Delete')}</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {zoomPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => setZoomPhoto(null)}
            className="tc-btn tc-btn-secondary tc-btn-sm fixed right-4 top-4 !p-2"
            aria-label={t('关闭预览', 'Close preview')}
          >
            <X className="h-4 w-4" />
          </button>
          <img
            src={zoomPhoto.url}
            alt={zoomPhoto.caption || zoomPhoto.original_filename}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-[92vw] rounded-[16px] border object-contain shadow-2xl"
            style={{ borderColor: 'rgba(255,255,255,0.22)' }}
          />
        </div>
      )}
    </section>
  );
}
