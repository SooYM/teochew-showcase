import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Edit3,
  Images,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { ApiError, apiDelete, apiGet, apiPostJson, getCsrfToken } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useEditMode } from '../context/EditModeContext';
import { useLang } from '../context/LanguageContext';
import { EntityDetailRagModal, type EntityDetailTarget } from '../components/EntityDetailRagModal';
import { RedHeadBoatLoader, RedHeadBoatSpinner } from '../components/AnimatedRedHeadBoat';
import { TranslatedText } from '../components/TranslatedText';
import { EditableText } from '../components/EditableText';
import { ONNX_CATEGORIES } from '../utils/onnxRecommender';
import { subscribeLiveSync } from '../utils/liveSync';

interface BoothItem {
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
  is_active?: number;
}

interface PublicBoothsPageProps {
  onNavigate: (path: string) => void;
}

export function PublicBoothsPage({ onNavigate }: PublicBoothsPageProps) {
  const { user: staff } = useAuth();
  const { editMode } = useEditMode();
  const { lang, t } = useLang();
  const isAdmin = staff !== null && ['superadmin', 'admin'].includes(staff.role);
  const canInlineEdit = isAdmin && editMode;

  const [booths, setBooths] = useState<BoothItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('all');
  const [zone, setZone] = useState('all');
  const [query, setQuery] = useState('');
  const [activeEntity, setActiveEntity] = useState<EntityDetailTarget | null>(null);

  // Inline admin booth editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formNameZh, setFormNameZh] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formCategory, setFormCategory] = useState<string>('tea_heritage');
  const [formZone, setFormZone] = useState('Grand Ballroom Foyer · Zone A');
  const [formDescZh, setFormDescZh] = useState('');
  const [formDescEn, setFormDescEn] = useState('');
  const [formHlZh, setFormHlZh] = useState('');
  const [formHlEn, setFormHlEn] = useState('');
  const [formVideoUrl, setFormVideoUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState<'image' | 'video' | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [adminMsg, setAdminMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadBooths = (silent = false) => {
    if (!silent) setLoading(true);
    apiGet<{ booths: BoothItem[] }>('/api/booths')
      .then((res) => setBooths(res.booths || []))
      .catch(() => {})
      .finally(() => {
        if (!silent) setLoading(false);
      });
  };

  useEffect(() => {
    loadBooths(false);
    return subscribeLiveSync(['booths', 'all'], () => loadBooths(true), 8000);
  }, []);

  const openCreateBooth = () => {
    setEditingId(null);
    setFormCode('');
    setFormNameZh('');
    setFormNameEn('');
    setFormCategory('tea_heritage');
    setFormZone('Grand Ballroom Foyer · Zone A');
    setFormDescZh('');
    setFormDescEn('');
    setFormHlZh('');
    setFormHlEn('');
    setFormVideoUrl('');
    setEditorOpen(true);
  };

  const openEditBooth = (b: BoothItem) => {
    setEditingId(b.id);
    setFormCode(b.booth_code);
    setFormNameZh(b.name_zh);
    setFormNameEn(b.name_en || '');
    setFormCategory(b.category || 'tea_heritage');
    setFormZone(b.zone || '');
    setFormDescZh(b.description_zh || '');
    setFormDescEn(b.description_en || '');
    setFormHlZh(b.highlights_zh || '');
    setFormHlEn(b.highlights_en || '');
    setFormVideoUrl(b.external_video_url || (b.video_url && !b.video_url.startsWith('/api/media/') ? b.video_url : ''));
    setEditorOpen(true);
  };

  const syncAdminBoothList = (list: BoothItem[]) => {
    const activeList = list.filter((item) => item.is_active === undefined || Number(item.is_active) === 1);
    setBooths(activeList);
    if (activeEntity && activeEntity.kind === 'booth') {
      const updated = activeList.find((item) => item.id === activeEntity.id);
      if (updated) {
        setActiveEntity({
          kind: 'booth',
          id: updated.id,
          booth_code: updated.booth_code,
          name_zh: updated.name_zh,
          name_en: updated.name_en,
          zone: updated.zone,
          description_zh: updated.description_zh,
          description_en: updated.description_en,
          highlights_zh: updated.highlights_zh,
          highlights_en: updated.highlights_en,
          image_url: updated.image_url,
          video_url: updated.video_url,
        });
      } else {
        setActiveEntity(null);
      }
    }
  };

  const handleSaveBooth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setAdminMsg(null);
    try {
      const payload = {
        booth_code: formCode.trim(),
        name_zh: formNameZh.trim(),
        name_en: formNameEn.trim() || formNameZh.trim(),
        category: formCategory,
        zone: formZone.trim(),
        description_zh: formDescZh.trim(),
        description_en: formDescEn.trim() || formDescZh.trim(),
        highlights_zh: formHlZh.trim(),
        highlights_en: formHlEn.trim() || formHlZh.trim(),
        video_url: formVideoUrl.trim(),
        is_active: 1,
      };
      const res = editingId
        ? await apiPostJson<{ booths: BoothItem[] }>(`/api/admin/booths/${editingId}`, payload, 'PUT')
        : await apiPostJson<{ booths: BoothItem[] }>('/api/admin/booths', payload, 'POST');
      if (res.booths) syncAdminBoothList(res.booths);
      setAdminMsg({
        ok: true,
        text: editingId ? `展位「${payload.booth_code} ${payload.name_zh}」已更新。` : `新展位「${payload.booth_code} ${payload.name_zh}」已添加。`,
      });
      setEditorOpen(false);
    } catch (err) {
      setAdminMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : t('保存展位失败', 'Failed to save booth'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBooth = async (b: BoothItem) => {
    if (!isAdmin) return;
    if (!window.confirm(`确认删除展位「${b.booth_code} ${b.name_zh}」吗？`)) return;
    setDeletingId(b.id);
    setAdminMsg(null);
    try {
      const res = await apiDelete<{ booths: BoothItem[] }>(`/api/admin/booths/${b.id}`);
      if (res.booths) syncAdminBoothList(res.booths);
      setAdminMsg({ ok: true, text: `展位「${b.booth_code} ${b.name_zh}」已删除。` });
    } catch (err) {
      setAdminMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : t('删除展位失败', 'Failed to delete booth'),
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleUploadBoothMedia = async (kind: 'image' | 'video', file: File) => {
    if (!isAdmin || !editingId) return;
    setUploadingMedia(kind);
    setAdminMsg(null);
    try {
      const fd = new FormData();
      fd.append(kind, file);
      const resp = await fetch(`/api/admin/booths/${editingId}/${kind}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'X-CSRF-Token': getCsrfToken() },
        body: fd,
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.message || (kind === 'image' ? '图片上传失败' : '视频上传失败'));
      }
      if (data.booths) syncAdminBoothList(data.booths);
      setAdminMsg({
        ok: true,
        text: kind === 'image' ? '展位封面图片已更新并实时生效。' : '展位宣传视频已上传并实时生效。',
      });
    } catch (err) {
      setAdminMsg({
        ok: false,
        text: err instanceof Error ? err.message : '媒体上传失败',
      });
    } finally {
      setUploadingMedia(null);
    }
  };

  const zones = useMemo(() => {
    const set = new Set<string>();
    booths.forEach((b) => {
      if (b.zone) set.add(b.zone);
    });
    return Array.from(set);
  }, [booths]);

  const filteredBooths = useMemo(() => {
    const q = query.trim().toLowerCase();
    return booths.filter((b) => {
      if (category !== 'all' && b.category !== category) return false;
      if (zone !== 'all' && b.zone !== zone) return false;
      if (!q) return true;
      return (
        b.booth_code.toLowerCase().includes(q) ||
        b.name_zh.toLowerCase().includes(q) ||
        b.name_en.toLowerCase().includes(q) ||
        b.zone.toLowerCase().includes(q) ||
        b.description_zh.toLowerCase().includes(q) ||
        b.highlights_zh.toLowerCase().includes(q)
      );
    });
  }, [booths, category, zone, query]);

  const openBooth = (b: BoothItem) => {
    setActiveEntity({
      kind: 'booth',
      id: b.id,
      booth_code: b.booth_code,
      name_zh: b.name_zh,
      name_en: b.name_en,
      zone: b.zone,
      description_zh: b.description_zh,
      description_en: b.description_en,
      highlights_zh: b.highlights_zh,
      highlights_en: b.highlights_en,
      image_url: b.image_url,
      video_url: b.video_url,
    });
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-4 sm:px-6">
      {/* Header & Filter Card */}
      <section
        data-tour="booths-header"
        className="tc-card mono-enter overflow-hidden p-0"
        style={{ borderColor: 'rgba(197, 161, 90, 0.6)' }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-6"
          style={{
            background: 'linear-gradient(135deg, #21545C 0%, #183E44 100%)',
            color: '#F2E9D5',
            borderBottom: '2px solid #C5A15A',
          }}
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold"
                style={{ backgroundColor: '#C5A15A', color: '#292824' }}
              >
                <Store className="h-4 w-4" />
                <EditableText
                  cmsKey="cms_booths_eyebrow"
                  defaultText="虚拟展位 · 免登录公开浏览"
                  label="展位页顶部徽章"
                />
              </span>
              <span className="text-sm font-bold" style={{ color: '#F2E9D5' }}>
                共 {booths.length} 个参展摊位
              </span>
              {canInlineEdit && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold"
                  style={{ backgroundColor: 'rgba(237, 28, 36, 0.9)', color: '#FFFFFF', border: '1px solid #C5A15A' }}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>编辑模式：点击展位卡片即可修改</span>
                </span>
              )}
            </div>
            <h1 className="mono-display mt-2 text-2xl font-extrabold sm:text-3xl" style={{ color: '#FFFFFF' }}>
              <EditableText
                cmsKey="cms_booths_title"
                label="虚拟展位页主标题"
                defaultText={t('2027 大会虚拟展位与特色展示', '2027 Virtual Exhibition & Showcasing Booths')}
              />
            </h1>
            <p className="mt-1 text-sm font-medium" style={{ color: 'rgba(242, 233, 213, 0.9)' }}>
              {canInlineEdit ? (
                '编辑模式已开启：直接点击任意展位卡片即可编辑资料与上传图片/视频，或点击右上角新增展位。'
              ) : (
                <EditableText
                  cmsKey="cms_booths_subtitle"
                  label="虚拟展位页副标题"
                  defaultText="点击任意展位卡片即可查看高清图片、宣传视频、展区位置，并直接向专属展位 AI 小助手提问。"
                />
              )}
            </p>
          </div>
          {canInlineEdit && (
            <button
              type="button"
              onClick={openCreateBooth}
              className="tc-btn tc-btn-primary shrink-0"
              style={{ border: '1.5px solid #C5A15A' }}
            >
              <Plus className="h-4 w-4" />
              <span>新增展位</span>
            </button>
          )}
        </div>

        <div data-tour="booths-filters" className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索展位名称、编号（如 A01）或展区..."
                className="tc-input !pl-10"
                aria-label="搜索展位"
              />
            </div>
            {zones.length > 1 && (
              <select
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="tc-input sm:!w-auto"
                aria-label="按展区筛选"
              >
                <option value="all">全部展区 ({booths.length})</option>
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`tc-btn tc-btn-sm ${category === 'all' ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
            >
              全部展位 ({booths.length})
            </button>
            {ONNX_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`tc-btn tc-btn-sm ${category === c.id ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
              >
                {lang === 'en' ? c.en : c.zh}
              </button>
            ))}
          </div>
        </div>
      </section>

      {adminMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-[14px] border-2 px-4 py-3 text-sm font-bold"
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
            className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[34px] !px-2.5"
            aria-label="关闭提示"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Booth Cards Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-14">
          <RedHeadBoatLoader label="红头船正为您加载虚拟展位..." />
        </div>
      ) : filteredBooths.length === 0 ? (
        <div className="tc-card p-10 text-center text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
          找不到符合条件的展位，请切换分类或清空搜索关键词。
        </div>
      ) : (
        <section data-tour="booths-grid" className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {filteredBooths.map((b) => (
            <div
              key={b.id}
              role="button"
              tabIndex={0}
              onClick={() => (canInlineEdit ? openEditBooth(b) : openBooth(b))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (canInlineEdit) openEditBooth(b);
                  else openBooth(b);
                }
              }}
              className={`tc-card cursor-pointer overflow-hidden p-5 transition-transform hover:-translate-y-0.5 ${
                canInlineEdit ? 'outline-2 outline-dashed outline-[#C5A15A] outline-offset-2' : ''
              }`}
            >
              <div
                className="relative -mx-5 -mt-5 mb-4 aspect-video w-[calc(100%+2.5rem)] overflow-hidden border-b"
                style={{ borderColor: 'var(--accent-gold-border, var(--border-default))', backgroundColor: 'var(--bg-soft)' }}
              >
                {b.image_url ? (
                  <img
                    src={b.image_url}
                    alt={b.name_zh}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div
                    className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-4 text-center"
                    style={{
                      background: 'linear-gradient(135deg, rgba(33, 84, 92, 0.14) 0%, rgba(197, 161, 90, 0.16) 100%)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold"
                        style={{ backgroundColor: '#21545C', color: '#F2E9D5' }}
                      >
                        <Images className="h-3.5 w-3.5" />
                        <span>展位展示</span>
                      </span>
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold"
                        style={{ backgroundColor: '#C5A15A', color: '#292824' }}
                      >
                        <Video className="h-3.5 w-3.5" />
                        <span>多媒体介绍</span>
                      </span>
                    </div>
                  </div>
                )}
                {b.video_url && (
                  <span
                    className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold shadow-sm"
                    style={{ backgroundColor: '#ED1C24', color: '#FFFFFF', border: '1px solid #C5A15A' }}
                  >
                    <Video className="h-3.5 w-3.5" />
                    <span>含宣传视频</span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="rounded-full px-3 py-0.5 text-xs font-extrabold"
                  style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' }}
                >
                  {b.booth_code}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  <MapPin className="h-3.5 w-3.5" />
                  {b.zone}
                </span>
              </div>

              <h2 className="mt-2 text-lg font-extrabold" style={{ color: 'var(--text-primary)' }}>
                <TranslatedText
                  text={b.name_zh}
                  en={b.name_en && b.name_en !== b.name_zh ? b.name_en : undefined}
                  showBadge={false}
                />
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                <TranslatedText
                  text={b.description_zh}
                  en={b.description_en && b.description_en !== b.description_zh ? b.description_en : undefined}
                />
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor: 'var(--border-default)' }}>
                <span className="text-xs font-bold" style={{ color: 'var(--accent-gold, #C5A15A)' }}>
                  ✦{' '}
                  <TranslatedText
                    text={b.highlights_zh}
                    en={b.highlights_en && b.highlights_en !== b.highlights_zh ? b.highlights_en : undefined}
                    showBadge={false}
                  />
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {canInlineEdit ? (
                    <button
                      type="button"
                      disabled={deletingId === b.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteBooth(b);
                      }}
                      className="tc-btn tc-btn-danger tc-btn-sm"
                    >
                      {deletingId === b.id ? (
                        <RedHeadBoatSpinner className="h-4 w-4" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                      <span>{deletingId === b.id ? '删除中...' : '删除展位'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openBooth(b);
                      }}
                      className="tc-btn tc-btn-secondary tc-btn-sm"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span>查看详情与咨询</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      <EntityDetailRagModal
        target={activeEntity}
        onClose={() => setActiveEntity(null)}
        onAdminEditBooth={
          isAdmin
            ? (boothId) => {
                const targetBooth = booths.find((item) => item.id === boothId);
                if (targetBooth) {
                  setActiveEntity(null);
                  openEditBooth(targetBooth);
                }
              }
            : undefined
        }
      />

      {/* Inline Admin Booth Create / Edit Modal */}
      {isAdmin &&
        editorOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingId ? '编辑展位' : '新增展位'}
            onClick={() => !saving && setEditorOpen(false)}
            className="fixed inset-0 z-[999] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="tc-panel mono-modal-in flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden"
              style={{ boxShadow: 'var(--shadow-modal)' }}
            >
              <div
                className="flex items-center justify-between gap-3 border-b px-5 py-4"
                style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
              >
                <h2 className="flex items-center gap-2 text-lg font-extrabold" style={{ color: 'var(--text-primary)' }}>
                  <Store className="h-5 w-5" style={{ color: 'var(--brand-primary)' }} />
                  <span>{editingId ? `编辑展位 · ${formCode}` : '新增大会展位'}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="tc-btn tc-btn-secondary tc-btn-sm !p-2"
                  aria-label="关闭编辑窗口"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveBooth} className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                    <span>展位编号 *</span>
                    <input
                      className="tc-input"
                      placeholder="如 A01 / E01"
                      value={formCode}
                      onChange={(e) => setFormCode(e.target.value)}
                      required
                    />
                  </label>
                  <label className="space-y-1 text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                    <span>展位分类</span>
                    <select
                      className="tc-input"
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value)}
                    >
                      {ONNX_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {lang === 'en' ? `${c.en} (${c.zh})` : `${c.zh} (${c.en})`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-bold sm:col-span-2" style={{ color: 'var(--text-secondary)' }}>
                    <span>展位中文名称 *</span>
                    <input
                      className="tc-input"
                      placeholder="输入展位中文名称"
                      value={formNameZh}
                      onChange={(e) => setFormNameZh(e.target.value)}
                      required
                    />
                  </label>
                  <label className="space-y-1 text-xs font-bold sm:col-span-2" style={{ color: 'var(--text-secondary)' }}>
                    <span>英文展位名称（选填）</span>
                    <input
                      className="tc-input"
                      placeholder="留空将保留自动翻译"
                      value={formNameEn}
                      onChange={(e) => setFormNameEn(e.target.value)}
                    />
                  </label>
                  <label className="space-y-1 text-xs font-bold sm:col-span-2" style={{ color: 'var(--text-secondary)' }}>
                    <span>展区位置（Zone）*</span>
                    <input
                      className="tc-input"
                      placeholder="如 Grand Ballroom Foyer · Zone A"
                      value={formZone}
                      onChange={(e) => setFormZone(e.target.value)}
                      required
                    />
                  </label>
                  <label className="space-y-1 text-xs font-bold sm:col-span-2" style={{ color: 'var(--text-secondary)' }}>
                    <span>中文简介 *</span>
                    <textarea
                      className="tc-input"
                      rows={3}
                      placeholder="介绍该展位的核心亮点与体验..."
                      value={formDescZh}
                      onChange={(e) => setFormDescZh(e.target.value)}
                      required
                    />
                  </label>
                  <label className="space-y-1 text-xs font-bold sm:col-span-2" style={{ color: 'var(--text-secondary)' }}>
                    <span>英文简介（选填）</span>
                    <textarea
                      className="tc-input"
                      rows={2}
                      placeholder="English description (optional)"
                      value={formDescEn}
                      onChange={(e) => setFormDescEn(e.target.value)}
                    />
                  </label>
                  <label className="space-y-1 text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                    <span>亮点标签（中）</span>
                    <input
                      className="tc-input"
                      placeholder="如 工夫茶品鉴 · 百年传承"
                      value={formHlZh}
                      onChange={(e) => setFormHlZh(e.target.value)}
                    />
                  </label>
                  <label className="space-y-1 text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                    <span>亮点标签（英，选填）</span>
                    <input
                      className="tc-input"
                      placeholder="Highlights (English)"
                      value={formHlEn}
                      onChange={(e) => setFormHlEn(e.target.value)}
                    />
                  </label>
                  <label className="space-y-1 text-xs font-bold sm:col-span-2" style={{ color: 'var(--text-secondary)' }}>
                    <span>宣传视频链接（YouTube / Vimeo / MP4 URL）</span>
                    <input
                      className="tc-input"
                      placeholder="https://www.youtube.com/watch?v=..."
                      value={formVideoUrl}
                      onChange={(e) => setFormVideoUrl(e.target.value)}
                    />
                  </label>
                </div>

                {editingId && (
                  <div
                    className="space-y-2.5 rounded-[12px] border p-3.5"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                  >
                    <div className="text-xs font-extrabold" style={{ color: 'var(--text-primary)' }}>
                      直接更新展位封面图 / 本地宣传视频
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <label className="tc-btn tc-btn-secondary tc-btn-sm cursor-pointer">
                        {uploadingMedia === 'image' ? (
                          <RedHeadBoatSpinner className="h-4 w-4" />
                        ) : (
                          <Upload className="h-4 w-4" />
                        )}
                        <span>{uploadingMedia === 'image' ? '上传图片中...' : '上传 / 更换封面图'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          disabled={uploadingMedia !== null}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleUploadBoothMedia('image', f);
                          }}
                        />
                      </label>
                      <label className="tc-btn tc-btn-secondary tc-btn-sm cursor-pointer">
                        {uploadingMedia === 'video' ? (
                          <RedHeadBoatSpinner className="h-4 w-4" />
                        ) : (
                          <Video className="h-4 w-4" />
                        )}
                        <span>{uploadingMedia === 'video' ? '上传视频中...' : '上传本地视频 (MP4)'}</span>
                        <input
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime"
                          className="sr-only"
                          disabled={uploadingMedia !== null}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleUploadBoothMedia('video', f);
                          }}
                        />
                      </label>
                    </div>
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
                    <span>{saving ? '保存中...' : editingId ? '保存展位修改' : '确认新增展位'}</span>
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
