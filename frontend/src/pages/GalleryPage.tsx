import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Images,
  RefreshCw,
  ScanFace,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { api } from '../services/api';
import { GlassCard } from '../components/GlassCard';
import { CameraCaptureModal } from '../components/CameraCaptureModal';
import { ImageLightbox } from '../components/ImageLightbox';
import { detectFacesInImage, extractPrimaryFaceDescriptor } from '../utils/faceDetection';
import type { AdminUser, FaceCluster, GalleryPhoto, Lang } from '../types';

interface Props {
  lang: Lang;
  admin: AdminUser | null;
}

export const GalleryPage: React.FC<Props> = ({ lang, admin }) => {
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [clusters, setClusters] = useState<FaceCluster[]>([]);
  const [sort, setSort] = useState<'latest' | 'faces_desc' | 'oldest'>('latest');
  const [selectedClusterId, setSelectedClusterId] = useState<number>(0);
  const [searchActive, setSearchActive] = useState(false);
  const [matchedCount, setMatchedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [lightbox, setLightbox] = useState<GalleryPhoto | null>(null);

  const [title, setTitle] = useState('');
  const [uploaderName, setUploaderName] = useState('');
  const [cameraMode, setCameraMode] = useState<'upload' | 'selfie' | null>(null);
  const [progress, setProgress] = useState<{ pct: number; step: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const selfieInputRef = useRef<HTMLInputElement | null>(null);

  const fetchGallery = async (nextSort = sort, nextCluster = selectedClusterId) => {
    setLoading(true);
    try {
      const res = await api.getGallery({ sort: nextSort, cluster_id: nextCluster || undefined });
      setPhotos(res.photos);
      setClusters(res.clusters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load gallery');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!searchActive) {
      fetchGallery(sort, selectedClusterId);
    }
  }, [sort, selectedClusterId, searchActive]);

  const handlePhotoUpload = async (file: File) => {
    setError(null);
    setNotice(null);
    try {
      setProgress({ pct: 10, step: lang === 'zh' ? '正在初始化人脸识别模型...' : 'Initialising facial clustering model...' });
      const faces = await detectFacesInImage(file, (pct, step) => setProgress({ pct, step }));
      setProgress({ pct: 95, step: lang === 'zh' ? '正在上传照片并完成人脸聚类...' : 'Uploading photo & clustering faces...' });

      const form = new FormData();
      form.append('photo', file);
      form.append('title', title.trim() || file.name.replace(/\.[^.]+$/, ''));
      form.append('uploader_name', uploaderName.trim() || (lang === 'zh' ? '现场访客' : 'Event Visitor'));
      form.append('faces_json', JSON.stringify(faces));

      const res = await api.uploadPhoto(form);
      setTitle('');
      setNotice(
        lang === 'zh'
          ? `上传成功！系统自动识别并聚类了 ${res.face_count} 张人脸。`
          : `Uploaded successfully! Detected and clustered ${res.face_count} face(s).`
      );
      setSearchActive(false);
      setSelectedClusterId(0);
      await fetchGallery('latest', 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setProgress(null);
    }
  };

  const handleSelfieSearch = async (file: File) => {
    setError(null);
    setNotice(null);
    try {
      setProgress({ pct: 12, step: lang === 'zh' ? '正在提取自拍人脸特征...' : 'Extracting facial descriptor from portrait...' });
      const descriptor = await extractPrimaryFaceDescriptor(file, (pct, step) => setProgress({ pct, step }));
      setProgress({ pct: 94, step: lang === 'zh' ? '正在按相似度排序图库...' : 'Ranking gallery photos by similarity...' });

      const res = await api.searchByFace(descriptor);
      setPhotos(res.photos);
      setMatchedCount(res.matched_count);
      setSearchActive(true);
      setSelectedClusterId(0);
      setNotice(
        lang === 'zh'
          ? `人脸排序完成：共找到 ${res.matched_count} 张高匹配度照片并已置顶。`
          : `Facial sorting complete: ${res.matched_count} high-confidence match(es) ranked first.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Facial search failed');
    } finally {
      setProgress(null);
    }
  };

  const handleDelete = async (photoId: number) => {
    if (!window.confirm(lang === 'zh' ? '确认永久删除此照片？' : 'Permanently delete this photo?')) return;
    try {
      await api.deletePhoto(photoId);
      await fetchGallery(sort, selectedClusterId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <section aria-label={lang === 'zh' ? '大会智能图库' : 'Photo Gallery & Facial Clustering'}>
      <GlassCard className="marquee-hero">
        <div className="badge-row">
          <span className="badge badge-red">
            <Images size={14} />
            {lang === 'zh' ? '模块三 · 智能照片图库' : 'Module 3 · Smart Photo Gallery'}
          </span>
          <span className="badge">
            {photos.length} {lang === 'zh' ? '张照片' : 'Photos'} · {clusters.length} {lang === 'zh' ? '个人物聚类' : 'Face Clusters'}
          </span>
        </div>
        <h1>{lang === 'zh' ? '精彩瞬间图库 · 拍照上传与智能人脸聚类' : 'Photo Gallery · Capture, Upload & Facial Clustering'}</h1>
        <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
          {lang === 'zh'
            ? '支持现场拍照或本地上传合照，浏览器端自动执行 128 维 FaceNet 人脸检测与后端余弦相似度人物聚类；支持自拍一键置顶找照。'
            : 'Capture live photos or upload group shots. On-device 128-dim FaceNet extraction automatically clusters people and supports instant selfie-based photo sorting.'}
        </p>
      </GlassCard>

      {/* Capture / Upload & Selfie Sort Toolbar */}
      <GlassCard style={{ padding: 18, marginBottom: 18 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 14 }}>
          <div className="floating-field">
            <input
              id="photo-title"
              type="text"
              placeholder=" "
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <label htmlFor="photo-title">{lang === 'zh' ? '照片标题（选填）' : 'Photo title (optional)'}</label>
          </div>
          <div className="floating-field">
            <input
              id="photo-uploader"
              type="text"
              placeholder=" "
              value={uploaderName}
              onChange={(e) => setUploaderName(e.target.value)}
            />
            <label htmlFor="photo-uploader">{lang === 'zh' ? '上传者姓名（选填）' : 'Your name (optional)'}</label>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) handlePhotoUpload(f);
            }}
          />
          <input
            ref={selfieInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) handleSelfieSearch(f);
            }}
          />

          <button type="button" className="btn btn-primary btn-pill" onClick={() => uploadInputRef.current?.click()}>
            <Upload size={17} />
            {lang === 'zh' ? '上传照片并聚类' : 'Upload Photo'}
          </button>
          <button type="button" className="btn btn-pill" onClick={() => setCameraMode('upload')}>
            <Camera size={17} />
            {lang === 'zh' ? '现场拍照上传' : 'Capture from Camera'}
          </button>
          <button type="button" className="btn btn-pill" onClick={() => setCameraMode('selfie')}>
            <ScanFace size={17} />
            {lang === 'zh' ? '自拍找我的合照' : 'Selfie Face Sort'}
          </button>
          <button type="button" className="btn btn-pill" onClick={() => selfieInputRef.current?.click()}>
            <ScanFace size={17} />
            {lang === 'zh' ? '传肖像找照' : 'Sort by Portrait'}
          </button>

          {searchActive && (
            <button
              type="button"
              className="btn btn-danger btn-pill"
              onClick={() => {
                setSearchActive(false);
                setMatchedCount(0);
              }}
            >
              <RefreshCw size={15} />
              {lang === 'zh' ? '恢复默认排序' : 'Reset Face Sort'}
            </button>
          )}

          <div style={{ marginInlineStart: 'auto' }}>
            <select
              aria-label={lang === 'zh' ? '排序方式' : 'Sort order'}
              value={sort}
              onChange={(e) => {
                setSearchActive(false);
                setSort(e.target.value as 'latest' | 'faces_desc' | 'oldest');
              }}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 999,
                border: '1px solid var(--border-strong)',
                background: 'var(--surface-strong)',
                color: 'var(--text-primary)',
                fontFamily: 'inherit',
                fontWeight: 600,
              }}
            >
              <option value="latest">{lang === 'zh' ? '最新上传优先' : 'Latest First'}</option>
              <option value="faces_desc">{lang === 'zh' ? '多人合照优先' : 'Most Faces First'}</option>
              <option value="oldest">{lang === 'zh' ? '最早上传优先' : 'Oldest First'}</option>
            </select>
          </div>
        </div>

        {notice && (
          <p style={{ margin: '12px 0 0', color: '#15803d', fontWeight: 600, fontSize: '0.88rem' }}>
            <CheckCircle2 size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {notice}
          </p>
        )}
        {error && (
          <p style={{ margin: '12px 0 0', color: 'var(--qiu-red)', fontWeight: 600, fontSize: '0.88rem' }}>{error}</p>
        )}
      </GlassCard>

      {/* Facial Clusters Filter Strip */}
      {clusters.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
            <Users size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {lang === 'zh' ? '按自动识别人物筛选（点击高亮本人位置）：' : 'Filter by Clustered Person (click to highlight face):'}
          </div>
          <div className="cluster-strip" role="group" aria-label="Face clusters">
            <button
              type="button"
              className={`cluster-pill ${selectedClusterId === 0 ? 'active' : ''}`}
              onClick={() => {
                setSearchActive(false);
                setSelectedClusterId(0);
              }}
            >
              {lang === 'zh' ? '全部人物' : 'All People'}
            </button>
            {clusters.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`cluster-pill ${selectedClusterId === c.id ? 'active' : ''}`}
                onClick={() => {
                  setSearchActive(false);
                  setSelectedClusterId(selectedClusterId === c.id ? 0 : c.id);
                }}
              >
                <span>{c.label || `${lang === 'zh' ? '人物' : 'Person'} ${c.cluster_code}`}</span>
                <span className="badge badge-red">{c.face_count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {searchActive && (
        <p style={{ margin: '0 0 12px', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          {lang === 'zh'
            ? `已按人脸相似度重新排序（高匹配照片：${matchedCount} 张）`
            : `Sorted by facial similarity (${matchedCount} match(es) pinned to top)`}
        </p>
      )}

      {loading ? (
        <div className="gallery-grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="glass-card" style={{ height: 260, opacity: 0.5 }} />
          ))}
        </div>
      ) : photos.length === 0 ? (
        <GlassCard style={{ padding: 36, textAlign: 'center' }}>
          <Images size={34} style={{ color: 'var(--text-muted)', marginBottom: 10 }} />
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {lang === 'zh'
              ? '图库暂无照片。点击上方「上传照片并聚类」或「现场拍照上传」即可开始体验智能人脸分组。'
              : 'No photos in the gallery yet. Click "Upload Photo" or "Capture from Camera" above to start facial clustering.'}
          </p>
        </GlassCard>
      ) : (
        <div className="gallery-grid">
          {photos.map((photo) => {
            const visibleBoxes = photo.faces.filter((f) => {
              if (selectedClusterId > 0) return f.cluster_id === selectedClusterId;
              if (searchActive && photo.is_face_match) return f.id === photo.matched_face_id || f.matched;
              return false;
            });

            return (
              <GlassCard
                key={photo.id}
                style={{
                  padding: 12,
                  borderColor: photo.is_face_match ? 'rgba(22, 163, 74, 0.65)' : undefined,
                  borderWidth: photo.is_face_match ? 1.5 : undefined,
                }}
              >
                <div className="photo-frame" onClick={() => setLightbox(photo)}>
                  <img src={photo.image_url} alt={photo.title} loading="lazy" />
                  {visibleBoxes.map((face) => (
                    <div
                      key={face.id}
                      className="face-box-overlay"
                      style={{
                        left: `${face.box_x * 100}%`,
                        top: `${face.box_y * 100}%`,
                        width: `${face.box_w * 100}%`,
                        height: `${face.box_h * 100}%`,
                      }}
                    />
                  ))}
                </div>
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="badge-row">
                    <strong style={{ fontSize: '0.92rem' }}>{photo.title}</strong>
                    <span className="badge">
                      <Users size={12} /> {photo.face_count}
                    </span>
                  </div>
                  {photo.is_face_match && photo.match_similarity !== null && (
                    <span className="badge badge-green" style={{ alignSelf: 'flex-start' }}>
                      ✓ {lang === 'zh' ? '找到您 · 匹配度' : 'Match'} {Math.round(photo.match_similarity * 100)}%
                    </span>
                  )}
                  <div className="badge-row" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    <span>{photo.uploader_name}</span>
                    {admin && (
                      <button
                        type="button"
                        className="btn btn-danger btn-pill"
                        style={{ minHeight: 34, padding: '0 10px', fontSize: '0.76rem' }}
                        onClick={() => handleDelete(photo.id)}
                      >
                        <Trash2 size={14} />
                        {lang === 'zh' ? '删除' : 'Delete'}
                      </button>
                    )}
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}

      {cameraMode && (
        <CameraCaptureModal
          lang={lang}
          title={
            cameraMode === 'upload'
              ? lang === 'zh'
                ? '现场拍照上传'
                : 'Capture Photo to Gallery'
              : lang === 'zh'
                ? '自拍找我的合照'
                : 'Take Selfie to Find Photos'
          }
          onClose={() => setCameraMode(null)}
          onCapture={(file) => {
            const mode = cameraMode;
            setCameraMode(null);
            if (mode === 'upload') handlePhotoUpload(file);
            else handleSelfieSearch(file);
          }}
        />
      )}

      {lightbox && <ImageLightbox photo={lightbox} lang={lang} onClose={() => setLightbox(null)} />}

      {progress && (
        <div className="modal-backdrop" role="status" aria-live="polite">
          <div className="glass-card modal-panel" style={{ width: 'min(420px, 100%)', textAlign: 'center' }}>
            <ScanFace size={32} style={{ color: 'var(--qiu-red)', marginBottom: 10 }} />
            <strong style={{ display: 'block', marginBottom: 8 }}>{progress.step}</strong>
            <div style={{ height: 10, borderRadius: 999, background: 'var(--bg-subtle)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${progress.pct}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #e92d30, #b21f27)',
                  transition: 'width 0.2s ease',
                }}
              />
            </div>
            <span style={{ display: 'inline-block', marginTop: 8, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              {progress.pct}%
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
