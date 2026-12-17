import React, { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import type { Lang } from '../types';

interface Props {
  lang: Lang;
  title: string;
  onCapture: (file: File) => void;
  onClose: () => void;
}

export const CameraCaptureModal: React.FC<Props> = ({ lang, title, onCapture, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => setReady(true);
        }
      })
      .catch(() => {
        setError(
          lang === 'zh'
            ? '无法启动摄像头，请确认浏览器权限或改用照片上传。'
            : 'Unable to access camera. Please allow camera permission or upload a photo.'
        );
      });

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [lang]);

  const snap = () => {
    const video = videoRef.current;
    if (!video || !ready) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `capture_${Date.now()}.jpg`, { type: 'image/jpeg' });
        onCapture(file);
      },
      'image/jpeg',
      0.92
    );
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="glass-card modal-panel">
        <div className="badge-row" style={{ marginBottom: 14 }}>
          <strong style={{ fontSize: '1.05rem' }}>{title}</strong>
          <button type="button" className="btn btn-pill" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {error ? (
          <p style={{ color: 'var(--qiu-red)', fontWeight: 600 }}>{error}</p>
        ) : (
          <div style={{ borderRadius: 16, overflow: 'hidden', background: '#000', marginBottom: 14 }}>
            <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', display: 'block', maxHeight: '55dvh', objectFit: 'cover' }} />
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="btn btn-pill" onClick={onClose}>
            {lang === 'zh' ? '取消' : 'Cancel'}
          </button>
          <button type="button" className="btn btn-primary btn-pill" disabled={!ready || !!error} onClick={snap}>
            <Camera size={18} />
            {lang === 'zh' ? '立即拍摄' : 'Capture Photo'}
          </button>
        </div>
      </div>
    </div>
  );
};
