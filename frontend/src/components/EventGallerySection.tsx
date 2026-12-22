import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Download,
  HelpCircle,
  Images,
  ImageUp,
  LogIn,
  ScanFace,
  ShieldCheck,
  Trash2,
  Users,
  VideoOff,
  X,
} from 'lucide-react';
import { apiDelete, apiGet, apiPostJson, getCsrfToken } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useEditMode } from '../context/EditModeContext';
import { useMember } from '../context/MemberContext';
import { useLang } from '../context/LanguageContext';
import { TranslatedText } from './TranslatedText';
import { EditableText } from './EditableText';
import { RedHeadBoatLoader, RedHeadBoatSpinner } from './AnimatedRedHeadBoat';
import {
  detectAllFacesInFile,
  extractFaceDescriptorFromFile,
  extractFaceDescriptorFromSource,
} from '../utils/faceDescriptor';
import { subscribeLiveSync } from '../utils/liveSync';

export interface FaceBoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EventPhotoItem {
  id: number;
  uploader_name: string;
  caption: string;
  original_filename: string;
  face_count: number;
  created_at: string;
  url: string;
  similarity?: number;
  matched?: boolean;
  matched_box?: FaceBoxRect | null;
  face_boxes?: FaceBoxRect[];
}

export interface FaceClusterItem {
  cluster_id: string;
  label: string;
  matched_name: string | null;
  matched_affiliate: string | null;
  photo_count: number;
  face_count: number;
  photo_ids: number[];
  sample_photo_id: number;
  sample_photo_url: string;
  sample_bbox?: { x: number; y: number; width?: number; height?: number; w?: number; h?: number } | null;
  photo_bboxes?: Record<
    string,
    Array<{ x: number; y: number; width?: number; height?: number; w?: number; h?: number }>
  >;
}

/**
 * Renders gallery thumbnail with bounding boxes around detected delegate faces.
 * Boxes are shown ONLY when a delegate avatar is clicked or face-sort matches your face,
 * and disappear when enlarged in the lightbox.
 */
function EventPhotoWithFaceBoxes({
  src,
  alt,
  boxes,
}: {
  src: string;
  alt: string;
  boxes?: FaceBoxRect[];
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [natSize, setNatSize] = useState<{ w: number; h: number } | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setBoxSize({ w: r.width, h: r.height });
      }
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const mappedBoxes = (() => {
    if (!boxes || boxes.length === 0 || !natSize || !boxSize || natSize.w <= 0 || natSize.h <= 0) {
      return [];
    }
    const scale = Math.max(boxSize.w / natSize.w, boxSize.h / natSize.h);
    const renderedW = natSize.w * scale;
    const renderedH = natSize.h * scale;
    const offsetX = (boxSize.w - renderedW) / 2;
    const offsetY = (boxSize.h - renderedH) / 2;

    return boxes
      .map((b) => {
        const isNorm = b.width <= 1 && b.height <= 1;
        const fx = isNorm ? b.x * natSize.w : b.x;
        const fy = isNorm ? b.y * natSize.h : b.y;
        const fw = isNorm ? b.width * natSize.w : b.width;
        const fh = isNorm ? b.height * natSize.h : b.height;
        const left = offsetX + fx * scale;
        const top = offsetY + fy * scale;
        const width = fw * scale;
        const height = fh * scale;
        return { left, top, width, height };
      })
      .filter(
        (r) =>
          r.width >= 6 &&
          r.height >= 6 &&
          r.left + r.width > 0 &&
          r.top + r.height > 0 &&
          r.left < boxSize.w &&
          r.top < boxSize.h
      );
  })();

  return (
    <div ref={wrapRef} className="relative aspect-[16/10] w-full overflow-hidden">
      <img
        src={src}
        alt={alt}
        className="h-full w-full object-cover"
        loading="lazy"
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            setNatSize({ w: img.naturalWidth, h: img.naturalHeight });
          }
        }}
      />
      {mappedBoxes.map((rect, idx) => (
        <span
          key={idx}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-[6px] border-2"
          style={{
            left: `${rect.left}px`,
            top: `${rect.top}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            borderColor: '#F5D78E',
            boxShadow: '0 0 0 1.5px rgba(237, 28, 36, 0.85), inset 0 0 0 1px rgba(41, 40, 36, 0.35)',
          }}
        />
      ))}
    </div>
  );
}

/**
 * Crops tightly onto a specific person's detected face bounding box inside a group photo
 * so every avatar circle shows ONLY that person's face, centered and zoomed.
 */
function FaceCropAvatar({
  src,
  alt,
  bbox,
}: {
  src: string;
  alt: string;
  bbox?: { x: number; y: number; width?: number; height?: number; w?: number; h?: number } | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [croppedOk, setCroppedOk] = useState(false);

  useEffect(() => {
    const bw = bbox?.width ?? bbox?.w ?? 0;
    const bh = bbox?.height ?? bbox?.h ?? 0;
    if (!bbox || bw <= 0 || bh <= 0) {
      setCroppedOk(false);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled || !canvasRef.current) return;
      const ctx = canvasRef.current.getContext('2d');
      if (!ctx) return;
      const isNorm = bw <= 1 && bh <= 1;
      const fx = isNorm ? bbox.x * img.naturalWidth : bbox.x;
      const fy = isNorm ? bbox.y * img.naturalHeight : bbox.y;
      const fw = isNorm ? bw * img.naturalWidth : bw;
      const fh = isNorm ? bh * img.naturalHeight : bh;

      const side = Math.max(fw, fh) * 1.44;
      const cx = fx + fw / 2;
      const cy = fy + fh * 0.46;
      const sx = Math.max(0, Math.min(img.naturalWidth - side, cx - side / 2));
      const sy = Math.max(0, Math.min(img.naturalHeight - side, cy - side / 2));
      const sw = Math.min(side, img.naturalWidth - sx);
      const sh = Math.min(side, img.naturalHeight - sy);

      const outSize = 160;
      canvasRef.current.width = outSize;
      canvasRef.current.height = outSize;
      ctx.clearRect(0, 0, outSize, outSize);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outSize, outSize);
      setCroppedOk(true);
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, bbox]);

  return (
    <div className="relative h-full w-full">
      <canvas
        ref={canvasRef}
        aria-label={alt}
        className={`h-full w-full object-cover ${croppedOk ? 'block' : 'hidden'}`}
      />
      {!croppedOk && (
        <img src={src} alt={alt} className="h-full w-full object-cover" loading="lazy" />
      )}
    </div>
  );
}

interface EventGallerySectionProps {
  onNavigate: (path: string) => void;
  onOpenGuide?: () => void;
}

export function EventGallerySection({ onNavigate, onOpenGuide }: EventGallerySectionProps) {
  const { user: staff } = useAuth();
  const { editMode } = useEditMode();
  const { member, faceEnrolled } = useMember();
  const { t } = useLang();

  const isAdmin = staff !== null && ['superadmin', 'admin'].includes(staff.role);
  const canDeletePhotos = isAdmin && editMode;
  const canUpload = true;

  const [eventPhotos, setEventPhotos] = useState<EventPhotoItem[]>([]);
  const [faceClusters, setFaceClusters] = useState<FaceClusterItem[]>([]);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [galleryView, setGalleryView] = useState<'all' | 'mine'>('all');
  const [gallerySort, setGallerySort] = useState<'latest' | 'faces_desc' | 'similarity'>('latest');
  const [galleryGuideOpen, setGalleryGuideOpen] = useState(true);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryUploading, setGalleryUploading] = useState(false);
  const [galleryProgress, setGalleryProgress] = useState<{
    title: string;
    detail: string;
    percent: number;
  } | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<number | null>(null);
  const [galleryCaption, setGalleryCaption] = useState('');
  const [galleryMsg, setGalleryMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [selfieSearching, setSelfieSearching] = useState(false);
  const [selfiePreviewUrl, setSelfiePreviewUrl] = useState<string | null>(null);
  const [selfieMatchedCount, setSelfieMatchedCount] = useState<number | null>(null);
  const [selfieSortedPhotos, setSelfieSortedPhotos] = useState<EventPhotoItem[] | null>(null);
  const [autoEnrolledSortActive, setAutoEnrolledSortActive] = useState(false);
  const userClearedAutoSortRef = useRef(false);
  const [selfieCamMode, setSelfieCamMode] = useState<'upload' | 'selfie'>('upload');
  const [zoomPhoto, setZoomPhoto] = useState<EventPhotoItem | null>(null);
  const [galleryCamActive, setGalleryCamActive] = useState(false);
  const galleryVideoRef = useRef<HTMLVideoElement | null>(null);
  const galleryStreamRef = useRef<MediaStream | null>(null);

  const yieldToPaint = () =>
    new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });

  const stopGalleryCamera = useCallback(() => {
    if (galleryStreamRef.current) {
      galleryStreamRef.current.getTracks().forEach((track) => track.stop());
      galleryStreamRef.current = null;
    }
    if (galleryVideoRef.current) {
      galleryVideoRef.current.srcObject = null;
    }
    setGalleryCamActive(false);
  }, []);

  useEffect(() => {
    if (galleryCamActive && galleryVideoRef.current && galleryStreamRef.current) {
      galleryVideoRef.current.srcObject = galleryStreamRef.current;
      void galleryVideoRef.current.play().catch(() => {});
    }
  }, [galleryCamActive]);

  useEffect(() => () => stopGalleryCamera(), [stopGalleryCamera]);

  const loadEventPhotos = useCallback(
    async (mineOnly: boolean, silent = false) => {
      if (!silent) {
        setGalleryLoading(true);
        setGalleryMsg(null);
      }
      try {
        const shouldAutoSortByEnrolled =
          !mineOnly && member !== null && faceEnrolled && !userClearedAutoSortRef.current && !selfiePreviewUrl;
        const endpoint = mineOnly
          ? '/api/event-photos?mine=1'
          : shouldAutoSortByEnrolled
            ? '/api/event-photos?sort_by_my_face=1'
            : '/api/event-photos?mine=0';
        const [photosRes, clustersRes] = await Promise.all([
          apiGet<{
            photos: EventPhotoItem[];
            sorted_by_enrolled_face?: boolean;
            matched_count?: number;
          }>(endpoint),
          apiGet<{ clusters: FaceClusterItem[] }>('/api/event-photos/clusters').catch(() => ({ clusters: [] })),
        ]);
        const list = photosRes.photos || [];
        setEventPhotos(list);
        setFaceClusters(clustersRes.clusters || []);
        if (photosRes.sorted_by_enrolled_face) {
          setSelfieSortedPhotos(list);
          setSelfieMatchedCount(photosRes.matched_count ?? 0);
          setAutoEnrolledSortActive(true);
          setGallerySort('similarity');
        } else if (!selfiePreviewUrl) {
          setAutoEnrolledSortActive(false);
        }
      } catch (err) {
        if (!silent) {
          setEventPhotos([]);
          setGalleryMsg({
            ok: false,
            text: err instanceof Error ? err.message : t('加载大会图库失败', 'Failed to load event photos'),
          });
        }
      } finally {
        if (!silent) {
          setGalleryLoading(false);
        }
      }
    },
    [faceEnrolled, member, selfiePreviewUrl, t]
  );

  useEffect(() => {
    void loadEventPhotos(galleryView === 'mine', false);
    return subscribeLiveSync(['gallery', 'all'], () => {
      void loadEventPhotos(galleryView === 'mine', true);
    }, 10000);
  }, [galleryView, loadEventPhotos]);

  const runSelfieFaceSort = async (descriptor: number[], previewUrl: string) => {
    const res = await apiPostJson<{
      ok: boolean;
      photos: EventPhotoItem[];
      matched_count: number;
      total_count: number;
    }>('/api/event-photos/search-by-face', { descriptor });
    setSelfiePreviewUrl(previewUrl);
    setAutoEnrolledSortActive(false);
    setSelfieMatchedCount(res.matched_count);
    setSelfieSortedPhotos(res.photos || []);
    setSelectedClusterId(null);
    setGalleryView('all');
    setGallerySort('similarity');
    setGalleryMsg({
      ok: true,
      text:
        res.matched_count > 0
          ? `已从 ${res.total_count} 张大会合照中找出 ${res.matched_count} 张包含您的照片，并自动排在最前面！`
          : `已完成全库 ${res.total_count} 张合照比对，并按相似度从高到低重新排序。`,
    });
  };

  const clearSelfieSearch = () => {
    userClearedAutoSortRef.current = true;
    setAutoEnrolledSortActive(false);
    setSelfiePreviewUrl(null);
    setSelfieMatchedCount(null);
    setSelfieSortedPhotos(null);
    setEventPhotos((prev) =>
      prev.map(({ matched: _m, similarity: _s, matched_box: _b, ...rest }) => rest)
    );
    setGallerySort('latest');
    setGalleryMsg(null);
  };

  const applyEnrolledFaceSort = async () => {
    if (!faceEnrolled || !member) return;
    userClearedAutoSortRef.current = false;
    setSelfiePreviewUrl(null);
    setSelectedClusterId(null);
    setGalleryView('all');
    setSelfieSearching(true);
    setGalleryMsg(null);
    try {
      const photosRes = await apiGet<{
        photos: EventPhotoItem[];
        sorted_by_enrolled_face?: boolean;
        matched_count?: number;
      }>('/api/event-photos?sort_by_my_face=1');
      const list = photosRes.photos || [];
      setEventPhotos(list);
      if (photosRes.sorted_by_enrolled_face) {
        setSelfieSortedPhotos(list);
        setSelfieMatchedCount(photosRes.matched_count ?? 0);
        setAutoEnrolledSortActive(true);
        setGallerySort('similarity');
      }
    } catch (err) {
      setGalleryMsg({
        ok: false,
        text: err instanceof Error ? err.message : '使用已录入人脸排序失败',
      });
    } finally {
      setSelfieSearching(false);
    }
  };

  const handleSelfieUploadSearch = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSelfieSearching(true);
    setGalleryMsg(null);
    setGalleryProgress({
      title: '正在分析您的自拍人脸...',
      detail: '步骤 1/2：正在提取正面人像特征（首次加载模型约需 3–8 秒，请稍候）',
      percent: 30,
    });
    try {
      await yieldToPaint();
      const descriptor = await extractFaceDescriptorFromFile(file);
      const previewUrl = URL.createObjectURL(file);
      setGalleryProgress({
        title: '正在全库比对大会合照...',
        detail: '步骤 2/2：正在按人脸相似度排序，把有您的合照排到最前面',
        percent: 78,
      });
      await runSelfieFaceSort(descriptor, previewUrl);
    } catch (err) {
      setGalleryMsg({
        ok: false,
        text: err instanceof Error ? err.message : '未能识别清晰正面人脸，请换一张正面自拍重试',
      });
    } finally {
      setSelfieSearching(false);
      setGalleryProgress(null);
    }
  };

  const handleSelfieCameraSearch = async () => {
    const video = galleryVideoRef.current;
    if (!video) return;
    setSelfieSearching(true);
    setGalleryMsg(null);
    setGalleryProgress({
      title: '正在识别自拍并查找合照...',
      detail: '步骤 1/2：正在捕捉镜头人脸特征，请稍候',
      percent: 35,
    });
    try {
      await yieldToPaint();
      const descriptor = await extractFaceDescriptorFromSource(video);
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 320;
      canvas.height = video.videoHeight || 240;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      const previewUrl = canvas.toDataURL('image/jpeg', 0.85);
      stopGalleryCamera();
      setGalleryProgress({
        title: '正在全库比对大会合照...',
        detail: '步骤 2/2：正在将包含您的合照置顶排序',
        percent: 80,
      });
      await runSelfieFaceSort(descriptor, previewUrl);
    } catch (err) {
      setGalleryMsg({
        ok: false,
        text: err instanceof Error ? err.message : '未能识别清晰正面人脸，请正对镜头重试',
      });
    } finally {
      setSelfieSearching(false);
      setGalleryProgress(null);
    }
  };

  const uploadSingleEventPhotoFile = async (
    file: File,
    caption: string,
    index = 0,
    total = 1
  ): Promise<number> => {
    const basePct = Math.round((index / total) * 100);
    const stepSpan = Math.round(100 / total);
    setGalleryProgress({
      title: total > 1 ? `正在处理第 ${index + 1} / ${total} 张照片...` : '正在处理上传照片...',
      detail: `步骤 1/2：正在扫描「${file.name}」中的人物面孔（请勿关闭页面）`,
      percent: Math.min(95, basePct + Math.round(stepSpan * 0.35)),
    });
    await yieldToPaint();
    const detectedFaces = await detectAllFacesInFile(file);
    setGalleryProgress({
      title: total > 1 ? `正在上传第 ${index + 1} / ${total} 张照片...` : '正在上传照片到大会图库...',
      detail: `步骤 2/2：已识别 ${detectedFaces.length} 张人脸，正在保存图片并更新索引`,
      percent: Math.min(96, basePct + Math.round(stepSpan * 0.78)),
    });
    const fd = new FormData();
    fd.append('photo', file);
    fd.append(
      'payload',
      JSON.stringify({
        caption: caption.trim(),
        faces: detectedFaces,
      })
    );
    const res = await fetch('/api/event-photos', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'X-CSRF-Token': getCsrfToken() },
      body: fd,
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.message || '上传大会照片失败');
    }
    return detectedFaces.length;
  };

  const handleEventPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setGalleryMsg(null);
    setGalleryUploading(true);
    setGalleryProgress({
      title: `准备上传 ${files.length} 张照片...`,
      detail: '正在初始化人脸识别引擎，请稍候',
      percent: 10,
    });
    try {
      await yieldToPaint();
      let totalFaces = 0;
      for (let i = 0; i < files.length; i++) {
        totalFaces += await uploadSingleEventPhotoFile(files[i], galleryCaption, i, files.length);
      }
      setGalleryProgress({
        title: '上传完成，正在刷新大会图库...',
        detail: `已上传 ${files.length} 张照片，正在更新相册与头像列表`,
        percent: 98,
      });
      setGalleryCaption('');
      setGalleryMsg({
        ok: true,
        text: `已成功上传 ${files.length} 张照片，自动扫描并聚类索引 ${totalFaces} 张人脸特征！`,
      });
      await loadEventPhotos(galleryView === 'mine');
    } catch (err) {
      setGalleryMsg({
        ok: false,
        text: err instanceof Error ? err.message : '上传大会照片失败',
      });
    } finally {
      setGalleryUploading(false);
      setGalleryProgress(null);
    }
  };

  const startGalleryCamera = async () => {
    setGalleryMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setGalleryMsg({ ok: false, text: '当前浏览器不支持摄像头拍照，请改用选择照片上传。' });
      return;
    }
    try {
      stopGalleryCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: selfieCamMode === 'selfie' ? 'user' : 'environment',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      galleryStreamRef.current = stream;
      setGalleryCamActive(true);
    } catch {
      setGalleryMsg({ ok: false, text: '无法开启摄像头，请允许浏览器相机权限或直接上传照片。' });
    }
  };

  const handleGalleryCameraCapture = async () => {
    if (!galleryVideoRef.current || !galleryCamActive) return;
    setGalleryMsg(null);
    setGalleryUploading(true);
    try {
      const video = galleryVideoRef.current;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('无法初始化画布');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      if (!blob) throw new Error('拍照生成图片失败');
      const file = new File([blob], `camera_${Date.now()}.jpg`, { type: 'image/jpeg' });
      const faceCount = await uploadSingleEventPhotoFile(file, galleryCaption || '现场拍摄大会照片');
      setGalleryCaption('');
      stopGalleryCamera();
      setGalleryMsg({
        ok: true,
        text: `现场拍照上传成功！自动扫描并聚类索引 ${faceCount} 张人脸特征。`,
      });
      await loadEventPhotos(galleryView === 'mine');
    } catch (err) {
      setGalleryMsg({
        ok: false,
        text: err instanceof Error ? err.message : '拍照上传失败',
      });
    } finally {
      setGalleryUploading(false);
      setGalleryProgress(null);
    }
  };

  const handleDeleteEventPhoto = async (photo: EventPhotoItem) => {
    if (!isAdmin) return;
    const label = photo.caption || photo.original_filename || `#${photo.id}`;
    if (!window.confirm(`确定要永久删除大会照片「${label}」吗？\n删除后将同时移除原图与人脸搜图索引。`)) {
      return;
    }
    setDeletingPhotoId(photo.id);
    setGalleryMsg(null);
    try {
      await apiDelete(`/api/event-photos/${photo.id}`);
      setEventPhotos((prev) => prev.filter((item) => item.id !== photo.id));
      setSelfieSortedPhotos((prev) => (prev ? prev.filter((item) => item.id !== photo.id) : null));
      if (zoomPhoto?.id === photo.id) {
        setZoomPhoto(null);
      }
      setGalleryMsg({ ok: true, text: `已删除照片「${label}」并同步清理人脸索引。` });
      await loadEventPhotos(galleryView === 'mine');
    } catch (err) {
      setGalleryMsg({
        ok: false,
        text: err instanceof Error ? err.message : '删除照片失败',
      });
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const activeCluster = selectedClusterId
    ? faceClusters.find((c) => c.cluster_id === selectedClusterId) || null
    : null;
  const clusterPhotoIdSet = activeCluster ? new Set(activeCluster.photo_ids) : null;
  const sourcePhotos =
    selfieSortedPhotos !== null && galleryView === 'all' && !selectedClusterId
      ? selfieSortedPhotos
      : eventPhotos;
  const displayedPhotos =
    selfieSortedPhotos !== null && galleryView === 'all' && !selectedClusterId
      ? sourcePhotos
      : [...sourcePhotos]
          .filter((p) => (clusterPhotoIdSet ? clusterPhotoIdSet.has(p.id) : true))
          .sort((a, b) => {
            if (gallerySort === 'faces_desc') return b.face_count - a.face_count || b.id - a.id;
            if (gallerySort === 'similarity') return (b.similarity ?? 0) - (a.similarity ?? 0) || b.id - a.id;
            return b.id - a.id;
          });

  return (
    <section className="mono-enter space-y-6">
      {/* Header & Large Easy-to-Tap Controls for 50+ Users */}
      <div className="tc-card overflow-hidden p-0" style={{ borderColor: 'rgba(197, 161, 90, 0.6)' }}>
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
                <Images className="h-4 w-4" />
                <span>大会官方相册 · 免登录开放浏览</span>
              </span>
              <span className="text-sm font-bold" style={{ color: '#F2E9D5' }}>
                共 {eventPhotos.length} 张大会合照
              </span>
              {canDeletePhotos && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold"
                  style={{ backgroundColor: 'rgba(237, 28, 36, 0.9)', color: '#FFFFFF', border: '1px solid #C5A15A' }}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>编辑模式 · 可删除照片</span>
                </span>
              )}
            </div>
            <h1 className="mono-display mt-2 text-2xl font-extrabold" style={{ color: '#FFFFFF' }}>
              <EditableText
                cmsKey="cms_gallery_title"
                label="大会图库页主标题"
                defaultText="大会精彩瞬间图库 · 自拍找我的合照"
              />
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setGalleryView('all');
                setSelectedClusterId(null);
              }}
              className="cursor-pointer rounded-full px-4 py-2.5 text-sm font-extrabold transition-all"
              style={{
                backgroundColor: galleryView === 'all' ? '#ED1C24' : 'rgba(242, 233, 213, 0.16)',
                color: '#FFFFFF',
                border: galleryView === 'all' ? '2px solid #C5A15A' : '1.5px solid rgba(242, 233, 213, 0.45)',
              }}
            >
              全部大会照片 ({eventPhotos.length})
            </button>
            {member && (
              <button
                type="button"
                onClick={() => {
                  setSelectedClusterId(null);
                  setGalleryView('mine');
                }}
                className="cursor-pointer rounded-full px-4 py-2.5 text-sm font-extrabold transition-all"
                style={{
                  backgroundColor: galleryView === 'mine' ? '#ED1C24' : 'rgba(242, 233, 213, 0.16)',
                  color: '#FFFFFF',
                  border: galleryView === 'mine' ? '2px solid #C5A15A' : '1.5px solid rgba(242, 233, 213, 0.45)',
                }}
              >
                只看我的照片
              </button>
            )}
            {onOpenGuide && (
              <button
                type="button"
                onClick={onOpenGuide}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-extrabold transition-all"
                style={{
                  backgroundColor: 'rgba(197, 161, 90, 0.24)',
                  color: '#F2E9D5',
                  border: '1.5px solid #C5A15A',
                }}
              >
                <HelpCircle className="h-4 w-4 shrink-0" />
                <span>分步导览教学</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {/* Plain-Chinese 3-Step Elder-Friendly Usage Guide */}
          <div
            data-tour="gallery-guide"
            className="rounded-[16px] border p-4"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>
                <HelpCircle className="h-5 w-5 shrink-0" style={{ color: 'var(--brand-primary)' }} />
                <EditableText
                  cmsKey="cms_gallery_guide_title"
                  defaultText="使用指南：3 步轻松找合照、传照片"
                  label="图库使用指南标题"
                />
              </div>
              <button
                type="button"
                onClick={() => setGalleryGuideOpen((v) => !v)}
                className="tc-btn tc-btn-secondary tc-btn-sm"
              >
                {galleryGuideOpen ? '收起指南' : '展开指南'}
              </button>
            </div>
            {galleryGuideOpen && (
              <ol className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                <li
                  className="rounded-[12px] border p-3.5"
                  style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                >
                  <EditableText
                    as="div"
                    cmsKey="cms_gallery_guide_step1_title"
                    defaultText="① 自拍或已录人脸 · 找我的合照"
                    label="图库指南步骤1标题"
                    className="text-sm font-extrabold"
                    style={{ color: 'var(--brand-primary-on-soft)' }}
                  />
                  <EditableText
                    as="p"
                    multiline
                    cmsKey="cms_gallery_guide_step1_desc"
                    defaultText="免登录也可直接上传或拍一张正面自拍，系统会自动把有您的合照排在最前面；已登录且录入人脸的代表会自动置顶。"
                    label="图库指南步骤1说明"
                    className="mt-1 text-xs font-semibold leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  />
                </li>
                <li
                  className="rounded-[12px] border p-3.5"
                  style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                >
                  <EditableText
                    as="div"
                    cmsKey="cms_gallery_guide_step2_title"
                    defaultText="② 点头像找人 · 放大看原图"
                    label="图库指南步骤2标题"
                    className="text-sm font-extrabold"
                    style={{ color: 'var(--info-teal)' }}
                  />
                  <EditableText
                    as="p"
                    multiline
                    cmsKey="cms_gallery_guide_step2_desc"
                    defaultText="点击下方「代表头像」可只看该位代表的合照，并在缩略图中框出本人位置；点击「放大查看」方框自动隐藏，点「保存照片」即可下载。"
                    label="图库指南步骤2说明"
                    className="mt-1 text-xs font-semibold leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  />
                </li>
                <li
                  className="rounded-[12px] border p-3.5"
                  style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
                >
                  <EditableText
                    as="div"
                    cmsKey="cms_gallery_guide_step3_title"
                    defaultText="③ 登录上传分享大会合影"
                    label="图库指南步骤3标题"
                    className="text-sm font-extrabold"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  <EditableText
                    as="p"
                    multiline
                    cmsKey="cms_gallery_guide_step3_desc"
                    defaultText="已登录代表或管理员可一次选多张或拍照上传，上传时会显示进度画面，数秒后即自动完成人物识别并同步加入大会相册。"
                    label="图库指南步骤3说明"
                    className="mt-1 text-xs font-semibold leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  />
                </li>
              </ol>
            )}
          </div>

          {/* PRIMARY STAKEHOLDER FEATURE: Upload a Selfie -> Sort All Gallery Photos with Delegate on Top */}
          <div
            data-tour="gallery-selfie"
            className="rounded-[16px] border-2 p-4 sm:p-5"
            style={{
              borderColor: '#C5A15A',
              backgroundColor: 'var(--bg-soft)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <EditableText
                  as="h2"
                  cmsKey="cms_gallery_selfie_title"
                  defaultText="第一步：上传一张自拍，立刻把有您的合照排在最前面"
                  label="自拍找合照标题"
                  className="text-lg font-extrabold"
                  style={{ color: 'var(--text-primary)' }}
                />
                <EditableText
                  as="p"
                  multiline
                  cmsKey="cms_gallery_selfie_desc"
                  defaultText="无需登录！不管大会相册里有几十张还是上千张合照，您只需上传或拍一张正面自拍，系统会自动把所有包含您的合影置顶显示！"
                  label="自拍找合照说明"
                  className="mt-1 text-sm font-semibold leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                />
              </div>
              {selfieSortedPhotos !== null && (
                <button
                  type="button"
                  onClick={clearSelfieSearch}
                  className="tc-btn tc-btn-secondary tc-btn-sm shrink-0"
                >
                  恢复默认顺序
                </button>
              )}
            </div>

            <div
              className={`mt-4 grid grid-cols-1 gap-3 ${
                member && faceEnrolled && !autoEnrolledSortActive ? 'md:grid-cols-3' : 'sm:grid-cols-2'
              }`}
            >
              {member && faceEnrolled && !autoEnrolledSortActive && (
                <button
                  type="button"
                  disabled={selfieSearching}
                  onClick={() => void applyEnrolledFaceSort()}
                  className="tc-btn tc-btn-primary !min-h-[56px] text-base font-extrabold"
                >
                  {selfieSearching ? <RedHeadBoatSpinner className="h-5 w-5" /> : <ScanFace className="h-5 w-5" />}
                  <span>用已录入人脸找照</span>
                </button>
              )}
              <label
                className={`tc-btn !min-h-[56px] cursor-pointer text-base font-extrabold ${
                  member && faceEnrolled && !autoEnrolledSortActive ? 'tc-btn-secondary' : 'tc-btn-primary'
                }`}
              >
                {selfieSearching ? <RedHeadBoatSpinner className="h-5 w-5" /> : <ScanFace className="h-5 w-5" />}
                <span>{selfieSearching ? '正在全库比对人脸排序...' : '上传自拍 · 置顶有我的照片'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={selfieSearching}
                  onChange={handleSelfieUploadSearch}
                />
              </label>
              <button
                type="button"
                disabled={selfieSearching}
                onClick={() => {
                  if (galleryCamActive && selfieCamMode === 'selfie') {
                    stopGalleryCamera();
                  } else {
                    setSelfieCamMode('selfie');
                    void startGalleryCamera();
                  }
                }}
                className="tc-btn tc-btn-secondary !min-h-[56px] text-base font-extrabold"
              >
                {galleryCamActive && selfieCamMode === 'selfie' ? (
                  <VideoOff className="h-5 w-5" />
                ) : (
                  <Camera className="h-5 w-5" />
                )}
                <span>
                  {galleryCamActive && selfieCamMode === 'selfie' ? '关闭自拍镜头' : '现场打开相机自拍找照'}
                </span>
              </button>
            </div>

            {/* Active Face Match Summary Banner (Auto-Enrolled Face OR Uploaded Selfie) */}
            {selfieSortedPhotos !== null && (selfiePreviewUrl || autoEnrolledSortActive) && (
              <div
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border-2 p-3.5"
                style={{
                  borderColor: 'var(--success-border)',
                  backgroundColor: 'var(--success-soft)',
                }}
              >
                <div className="flex items-center gap-3">
                  {selfiePreviewUrl ? (
                    <img
                      src={selfiePreviewUrl}
                      alt="已上传自拍"
                      className="h-16 w-16 shrink-0 rounded-full border-2 object-cover shadow-sm"
                      style={{ borderColor: '#C5A15A' }}
                    />
                  ) : (
                    <div
                      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 shadow-sm"
                      style={{
                        borderColor: '#C5A15A',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--success)',
                      }}
                    >
                      <ScanFace className="h-7 w-7" />
                    </div>
                  )}
                  <div>
                    <div className="text-base font-extrabold" style={{ color: 'var(--success)' }}>
                      {selfiePreviewUrl
                        ? '✓ 已按您的自拍完成全库智能排序'
                        : '✓ 已自动使用您录入的「本人人脸特征」完成全库智能排序'}
                    </div>
                    <div className="mt-0.5 text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                      在全部 {selfieSortedPhotos.length} 张大会合照中，找到{' '}
                      <span style={{ color: '#ED1C24' }}>{selfieMatchedCount ?? 0}</span> 张包含您的合影（已排在最前面）
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearSelfieSearch}
                  className="tc-btn tc-btn-secondary tc-btn-sm text-sm font-bold"
                >
                  {selfiePreviewUrl ? '清除自拍筛选' : '恢复默认顺序'}
                </button>
              </div>
            )}
          </div>

          {/* Live Camera Capture Preview */}
          {galleryCamActive && (
            <div
              className="overflow-hidden rounded-[14px] border p-4"
              style={{ borderColor: '#C5A15A', backgroundColor: 'var(--bg-soft)' }}
            >
              <video
                ref={galleryVideoRef}
                autoPlay
                playsInline
                muted
                className="mx-auto max-h-80 w-full rounded-[10px] bg-black object-contain"
              />
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                {selfieCamMode === 'selfie' ? (
                  <button
                    type="button"
                    disabled={selfieSearching}
                    onClick={handleSelfieCameraSearch}
                    className="tc-btn tc-btn-primary !min-h-[52px] px-6 text-base"
                  >
                    {selfieSearching ? <RedHeadBoatSpinner className="h-5 w-5" /> : <ScanFace className="h-5 w-5" />}
                    <span>拍一张自拍并置顶我的照片</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={galleryUploading}
                    onClick={handleGalleryCameraCapture}
                    className="tc-btn tc-btn-primary !min-h-[52px] px-6 text-base"
                  >
                    {galleryUploading ? <RedHeadBoatSpinner className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
                    <span>按此拍照并上传合影</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={stopGalleryCamera}
                  className="tc-btn tc-btn-secondary !min-h-[52px] px-6 text-base"
                >
                  取消
                </button>
              </div>
            </div>
          )}

          {/* Upload New Group Photos Card (Signed-in members/admins upload directly; guests see one-click login CTA) */}
          <div
            data-tour="gallery-upload"
            className="rounded-[16px] border-2 p-4 sm:p-5"
            style={{ borderColor: 'rgba(33, 84, 92, 0.45)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageUp className="h-5 w-5" style={{ color: 'var(--info-teal)' }} />
                <EditableText
                  as="h2"
                  cmsKey="cms_gallery_upload_title"
                  defaultText="上传大会合影到图库（供全体代表浏览与找照）"
                  label="上传大会合影标题"
                  className="text-lg font-extrabold"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>
              {!canUpload && (
                <button
                  type="button"
                  onClick={() => onNavigate('/login?next=/gallery')}
                  className="tc-btn tc-btn-primary tc-btn-sm"
                >
                  <LogIn className="h-4 w-4" />
                  <span>登录后上传合影</span>
                </button>
              )}
            </div>
            {canUpload ? (
              <>
                <EditableText
                  as="p"
                  multiline
                  cmsKey="cms_gallery_upload_desc"
                  defaultText="支持一次选择多张照片或现场拍照上传，系统会自动识别图中人物，方便各位乡贤搜索合影。"
                  label="上传大会合影说明（已登录）"
                  className="mt-1 text-sm font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                />
                <div className="mt-3 space-y-3">
                  <input
                    className="tc-input !py-3 text-base"
                    placeholder="写一句照片说明（选填，例如：8月16日潮人之夜大合照）"
                    value={galleryCaption}
                    onChange={(e) => setGalleryCaption(e.target.value)}
                    disabled={galleryUploading}
                  />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label
                      className="tc-btn !min-h-[54px] cursor-pointer text-base font-extrabold"
                      style={{
                        backgroundColor: '#21545C',
                        color: '#FFFFFF',
                        border: '1.5px solid #C5A15A',
                      }}
                    >
                      {galleryUploading ? <RedHeadBoatSpinner className="h-5 w-5" /> : <ImageUp className="h-5 w-5" />}
                      <span>{galleryUploading ? '正在整理并上传照片...' : '从手机 / 电脑选择合影上传'}</span>
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={galleryUploading}
                        onChange={handleEventPhotoUpload}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={galleryUploading}
                      onClick={() => {
                        if (galleryCamActive && selfieCamMode === 'upload') {
                          stopGalleryCamera();
                        } else {
                          setSelfieCamMode('upload');
                          void startGalleryCamera();
                        }
                      }}
                      className="tc-btn tc-btn-secondary !min-h-[54px] text-base font-extrabold"
                    >
                      {galleryCamActive && selfieCamMode === 'upload' ? (
                        <VideoOff className="h-5 w-5" />
                      ) : (
                        <Camera className="h-5 w-5" />
                      )}
                      <span>{galleryCamActive && selfieCamMode === 'upload' ? '关闭相机' : '用相机拍合影上传'}</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <EditableText
                as="p"
                multiline
                cmsKey="cms_gallery_upload_guest_desc"
                defaultText="所有访客均可免登录浏览、放大、保存及自拍找照；如需上传新合照分享给全体乡贤，请点击右侧「登录后上传合影」。"
                label="上传大会合影说明（访客）"
                className="mt-1.5 text-sm font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              />
            )}
          </div>

          {galleryMsg && (
            <div
              role="status"
              className="rounded-[12px] border px-4 py-3 text-sm font-bold"
              style={{
                backgroundColor: galleryMsg.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                borderColor: galleryMsg.ok ? 'var(--success-border)' : 'var(--danger-border)',
                color: galleryMsg.ok ? 'var(--success)' : 'var(--danger)',
              }}
            >
              {galleryMsg.text}
            </div>
          )}
        </div>
      </div>

      {/* Tightly Cropped Per-Person Avatar Filter Strip */}
      {(() => {
        const seenFaces = new Set<string>();
        const latestPhotoId = eventPhotos.length > 0 ? Math.max(...eventPhotos.map((p) => p.id)) : 0;
        const sortedClusters = [...faceClusters].sort((a, b) => {
          const aRecent = a.sample_photo_id >= latestPhotoId - 2 ? 1 : 0;
          const bRecent = b.sample_photo_id >= latestPhotoId - 2 ? 1 : 0;
          if (bRecent !== aRecent) return bRecent - aRecent;
          if (b.photo_count !== a.photo_count) return b.photo_count - a.photo_count;
          return b.sample_photo_id - a.sample_photo_id;
        });
        const recurringClusters = sortedClusters
          .filter((c) => {
            if (!c.sample_bbox) return false;
            const key = `${c.sample_photo_id}:${Math.round(c.sample_bbox.x / 10)}:${Math.round(c.sample_bbox.y / 10)}`;
            if (seenFaces.has(key)) return false;
            seenFaces.add(key);
            return true;
          });

        if (recurringClusters.length === 0 || selfieSortedPhotos !== null || galleryView === 'mine') {
          return displayedPhotos.length > 0 && selfieSortedPhotos === null && galleryView !== 'mine' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <div className="flex items-center gap-2 text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>
                <Images className="h-5 w-5" style={{ color: 'var(--info-teal)' }} />
                <span>大会合照列表（共 {displayedPhotos.length} 张）</span>
              </div>
              <select
                value={gallerySort}
                onChange={(e) => setGallerySort(e.target.value as 'latest' | 'faces_desc' | 'similarity')}
                className="tc-input !w-auto !py-2 text-sm font-bold"
                aria-label="照片排列顺序"
              >
                <option value="latest">最新上传排前面</option>
                <option value="faces_desc">多人合照排前面</option>
              </select>
            </div>
          ) : null;
        }

        return (
          <div data-tour="gallery-avatars" className="tc-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-base font-extrabold">
                <Users className="h-5 w-5" style={{ color: 'var(--info-teal)' }} />
                <EditableText
                  cmsKey="cms_gallery_avatars_prompt"
                  defaultText="也可以直接点一下代表头像，只看这位代表的照片："
                  label="代表头像筛选提示"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedClusterId && (
                  <button
                    type="button"
                    onClick={() => setSelectedClusterId(null)}
                    className="tc-btn tc-btn-secondary tc-btn-sm text-sm"
                  >
                    显示全部人物
                  </button>
                )}
                <select
                  value={gallerySort}
                  onChange={(e) => setGallerySort(e.target.value as 'latest' | 'faces_desc' | 'similarity')}
                  className="tc-input !w-auto !py-2 text-sm font-bold"
                  aria-label="照片排列顺序"
                >
                  <option value="latest">最新上传排前面</option>
                  <option value="faces_desc">多人合照排前面</option>
                </select>
              </div>
            </div>

            <div className="flex gap-3.5 overflow-x-auto px-1 py-2">
              {recurringClusters.map((cl, idx) => {
                const active = selectedClusterId === cl.cluster_id;
                const friendlyLabel = cl.matched_name || `代表 ${idx + 1}`;
                return (
                  <button
                    key={cl.cluster_id}
                    type="button"
                    onClick={() => setSelectedClusterId((prev) => (prev === cl.cluster_id ? null : cl.cluster_id))}
                    className="flex shrink-0 cursor-pointer flex-col items-center gap-2 rounded-[14px] border-2 px-4 py-3 text-center transition-transform hover:-translate-y-0.5"
                    style={{
                      borderColor: active ? '#ED1C24' : 'var(--border-default)',
                      backgroundColor: active ? 'var(--brand-primary-soft)' : 'var(--bg-soft)',
                      minWidth: '122px',
                    }}
                  >
                    <div
                      className="h-20 w-20 overflow-hidden rounded-full border-2 bg-white shadow-sm"
                      style={{ borderColor: active ? '#ED1C24' : '#C5A15A' }}
                    >
                      <FaceCropAvatar src={cl.sample_photo_url} alt={friendlyLabel} bbox={cl.sample_bbox} />
                    </div>
                    <div className="max-w-[110px] truncate text-sm font-extrabold" style={{ color: 'var(--text-primary)' }}>
                      {friendlyLabel}
                    </div>
                    <span
                      className="rounded-full px-3 py-0.5 text-xs font-bold"
                      style={{
                        backgroundColor: active ? '#ED1C24' : '#21545C',
                        color: '#F2E9D5',
                      }}
                    >
                      共 {cl.photo_count} 张
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Active Cluster Banner */}
      {activeCluster && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border-2 px-4 py-3 text-sm font-bold"
          style={{
            borderColor: '#C5A15A',
            backgroundColor: 'var(--accent-gold-soft)',
            color: 'var(--text-primary)',
          }}
        >
          <span>
            正在查看：<strong>{activeCluster.matched_name || activeCluster.label}</strong>
            {activeCluster.matched_affiliate ? `（${activeCluster.matched_affiliate}）` : ''} · 共 {displayedPhotos.length} 张照片
          </span>
          <button
            type="button"
            onClick={() => setSelectedClusterId(null)}
            className="tc-btn tc-btn-secondary tc-btn-sm"
          >
            返回看全部照片
          </button>
        </div>
      )}

      {galleryLoading ? (
        <div className="flex items-center justify-center py-14">
          <RedHeadBoatLoader label="红头船正为您打开大会相册..." />
        </div>
      ) : displayedPhotos.length === 0 ? (
        <div className="tc-card p-10 text-center text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
          {galleryView === 'mine'
            ? '目前还没找到您的照片，请先在「红头船二维码 & 人脸」拍一张正面照，再来点这里找照片。'
            : '相册里还没有照片，欢迎登录后上传第一张大会合照！'}
        </div>
      ) : (
        <div data-tour="gallery-grid" className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {displayedPhotos.map((p) => {
            const showFaceMatch = (selfieSortedPhotos !== null || galleryView === 'mine') && Boolean(p.matched);
            const cardBoxes = activeCluster
              ? (activeCluster.photo_bboxes?.[String(p.id)] || [])
                  .map((b) => ({
                    x: b.x,
                    y: b.y,
                    width: b.width ?? b.w ?? 0,
                    height: b.height ?? b.h ?? 0,
                  }))
                  .filter((b) => b.width > 0 && b.height > 0)
              : showFaceMatch && p.matched_box
                ? [p.matched_box]
                : undefined;
            return (
              <div
                key={p.id}
                className="tc-card overflow-hidden"
                style={
                  showFaceMatch
                    ? {
                        borderColor: 'var(--success)',
                        borderWidth: '2px',
                        boxShadow: '0 8px 24px -8px rgba(22, 163, 74, 0.35)',
                      }
                    : undefined
                }
              >
                <button
                  type="button"
                  onClick={() => setZoomPhoto(p)}
                  className="relative block w-full cursor-zoom-in overflow-hidden border-0 bg-transparent p-0"
                  aria-label={p.caption || p.original_filename}
                >
                  <EventPhotoWithFaceBoxes
                    src={p.url}
                    alt={p.caption || p.original_filename}
                    boxes={cardBoxes}
                  />
                  {showFaceMatch && typeof p.similarity === 'number' && (
                    <span
                      className="absolute left-3 top-3 rounded-full px-3.5 py-1.5 text-xs font-extrabold shadow-md"
                      style={{ backgroundColor: '#16A34A', color: '#FFFFFF' }}
                    >
                      ✓ 找到您 · 匹配度 {Math.round(p.similarity * 100)}%
                    </span>
                  )}
                </button>
                <div className="space-y-2.5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="rounded-full px-3 py-1 text-xs font-extrabold"
                      style={{ backgroundColor: 'var(--info-teal-soft)', color: 'var(--info-teal)' }}
                    >
                      图中有 {p.face_count} 位人物
                    </span>
                    <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                      {p.uploader_name}
                    </span>
                  </div>
                  {p.caption && (
                    <div className="text-base font-extrabold leading-snug" style={{ color: 'var(--text-primary)' }}>
                      <TranslatedText text={p.caption} />
                    </div>
                  )}
                  <div className={`grid gap-2 pt-1 ${canDeletePhotos ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'}`}>
                    <button
                      type="button"
                      onClick={() => setZoomPhoto(p)}
                      className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[44px] text-sm font-bold"
                    >
                      <Images className="h-4 w-4" />
                      <span>放大查看</span>
                    </button>
                    <a
                      href={p.url}
                      download={p.original_filename}
                      className="tc-btn tc-btn-primary tc-btn-sm !min-h-[44px] text-sm font-bold"
                    >
                      <Download className="h-4 w-4" />
                      <span>保存照片</span>
                    </a>
                    {canDeletePhotos && (
                      <button
                        type="button"
                        disabled={deletingPhotoId === p.id}
                        onClick={() => void handleDeleteEventPhoto(p)}
                        className="tc-btn tc-btn-danger tc-btn-sm !min-h-[44px] text-sm font-bold"
                      >
                        {deletingPhotoId === p.id ? (
                          <RedHeadBoatSpinner className="h-4 w-4" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                        <span>{deletingPhotoId === p.id ? '删除中...' : '删除照片'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full-Screen Loading Overlay for Photo Upload & Selfie Face Scan (portaled to body so parent transforms never offset fixed positioning) */}
      {galleryProgress &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="fixed inset-0 z-[999] flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
          >
            <div className="tc-card mono-modal-in w-full max-w-md space-y-4 p-6 text-center sm:p-7">
              <div className="flex justify-center">
                <RedHeadBoatLoader size="lg" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold" style={{ color: 'var(--text-primary)' }}>
                  {galleryProgress.title}
                </h3>
                <p className="mt-1.5 text-sm font-semibold leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {galleryProgress.detail}
                </p>
              </div>
              <div
                className="h-3 w-full overflow-hidden rounded-full border"
                style={{ backgroundColor: 'var(--bg-soft)', borderColor: 'var(--border-strong)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(8, Math.min(100, galleryProgress.percent))}%`,
                    background: 'linear-gradient(90deg, #ED1C24 0%, #C5A15A 100%)',
                  }}
                />
              </div>
              <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                红头船正为您进行人脸扫描与安全处理，请保持页面开启（约 3–10 秒）
              </p>
            </div>
          </div>,
          document.body
        )}

      {/* Tap-to-enlarge Event Photo Lightbox (portaled to body, clean box-free full photo) */}
      {zoomPhoto &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setZoomPhoto(null)}
            className="fixed inset-0 z-[999] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          >
            <div className="fixed right-4 top-4 flex items-center gap-2">
              {canDeletePhotos && (
                <button
                  type="button"
                  disabled={deletingPhotoId === zoomPhoto.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteEventPhoto(zoomPhoto);
                  }}
                  className="tc-btn tc-btn-danger tc-btn-sm"
                >
                  {deletingPhotoId === zoomPhoto.id ? (
                    <RedHeadBoatSpinner className="h-4 w-4" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  <span>{deletingPhotoId === zoomPhoto.id ? '删除中...' : '删除照片'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setZoomPhoto(null)}
                className="tc-btn tc-btn-secondary tc-btn-sm !rounded-full !p-2"
                aria-label={t('关闭预览', 'Close preview')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={zoomPhoto.url}
              alt={zoomPhoto.caption || zoomPhoto.original_filename}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85vh] max-w-[92vw] rounded-[16px] border object-contain shadow-2xl"
              style={{ borderColor: 'rgba(255,255,255,0.22)' }}
            />
          </div>,
          document.body
        )}
    </section>
  );
}
