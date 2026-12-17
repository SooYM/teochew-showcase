import React from 'react';
import { Download, X } from 'lucide-react';
import type { GalleryPhoto, Lang } from '../types';

interface Props {
  photo: GalleryPhoto;
  lang: Lang;
  onClose: () => void;
}

export const ImageLightbox: React.FC<Props> = ({ photo, lang, onClose }) => (
  <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={photo.title} onClick={onClose}>
    <div className="glass-card modal-panel" style={{ width: 'min(960px, 100%)' }} onClick={(e) => e.stopPropagation()}>
      <div className="badge-row" style={{ marginBottom: 12 }}>
        <div>
          <strong style={{ fontSize: '1.05rem', display: 'block' }}>{photo.title}</strong>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {photo.uploader_name} · {photo.created_at}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <a href={photo.image_url} download={`${photo.title}.jpg`} className="btn btn-pill" style={{ textDecoration: 'none' }}>
            <Download size={16} />
            {lang === 'zh' ? '下载原图' : 'Download'}
          </a>
          <button type="button" className="btn btn-pill" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
      </div>
      <div style={{ borderRadius: 16, overflow: 'hidden', background: '#111', textAlign: 'center' }}>
        <img
          src={photo.image_url}
          alt={photo.title}
          style={{ maxWidth: '100%', maxHeight: '72dvh', objectFit: 'contain', display: 'inline-block' }}
        />
      </div>
      {photo.caption && <p style={{ marginTop: 12, color: 'var(--text-secondary)' }}>{photo.caption}</p>}
    </div>
  </div>
);
