import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, QrCode, Ship } from 'lucide-react';
import { useLang } from '../context/LanguageContext';

interface RedHeadBoatQrProps {
  payload: string;
  memberCode: string;
  memberName: string;
  affiliateName: string;
}

interface VoxelColumn {
  gx: number;
  gy: number;
  isFinder: boolean;
  height: number;
  topRgb: [number, number, number];
  leftRgb: [number, number, number];
  rightRgb: [number, number, number];
  bobWeight: number;
  part: 'finder' | 'bow' | 'hull' | 'sail' | 'mast' | 'water';
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(c1: [number, number, number], c2: [number, number, number], t: number): string {
  const r = Math.round(lerp(c1[0], c2[0], t));
  const g = Math.round(lerp(c1[1], c2[1], t));
  const b = Math.round(lerp(c1[2], c2[2], t));
  return `rgb(${r},${g},${b})`;
}

const QR_DARK_INK: [number, number, number] = [12, 35, 44]; // #0c232c deep sea ink
const QR_FINDER_INK: [number, number, number] = [158, 36, 27]; // #9e241b vermilion ink

export function RedHeadBoatQr({
  payload,
  memberCode,
  memberName,
  affiliateName,
}: RedHeadBoatQrProps) {
  const { t } = useLang();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [topView, setTopView] = useState(false);
  const [qrDownloadUrl, setQrDownloadUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const progressRef = useRef(0);
  const targetRef = useRef(0);

  // High-contrast PNG for direct download button (same 海韵潮涌 palette)
  useEffect(() => {
    QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'H',
      margin: 2,
      width: 420,
      color: { dark: '#0c232c', light: '#f4f9fa' },
    })
      .then((url) => setQrDownloadUrl(url))
      .catch(() => {});
  }, [payload]);

  useEffect(() => {
    targetRef.current = topView ? 1 : 0;
  }, [topView]);

  // TRUE 3D Voxel Pixel Red-Head Boat with Camera Pan to Overhead 90° Top-Down QR
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const qr = QRCode.create(payload, { errorCorrectionLevel: 'H' });
    const size = qr.modules.size;
    const bits = qr.modules.data;
    const half = (size - 1) / 2;

    // Build 3D voxel columns directly from EVERY dark QR module so the boat IS the QR code!
    const voxels: VoxelColumn[] = [];
    for (let gy = 0; gy < size; gy++) {
      for (let gx = 0; gx < size; gx++) {
        if (!bits[gy * size + gx]) continue;

        const isFinder =
          (gx < 7 && gy < 7) ||
          (gx >= size - 7 && gy < 7) ||
          (gx < 7 && gy >= size - 7);

        // Normalized coordinates (-1 .. +1), ship faces +X (bow on right)
        const nx = (gx - half) / half;
        const ny = (gy - half) / half;

        // Classify voxel into Pixel Red-Head Boat anatomy
        const inShipLength = nx >= -0.68 && nx <= 0.72;
        const hullHalfWidth = Math.max(0.06, 0.34 * (1 - Math.pow(nx * 1.12, 2)));
        const inHull = !isFinder && inShipLength && Math.abs(ny) <= hullHalfWidth;

        let part: VoxelColumn['part'] = 'water';
        let height = 1.05;
        let topRgb: [number, number, number] = [31, 78, 95]; // celadon slate
        let leftRgb: [number, number, number] = [20, 55, 68];
        let rightRgb: [number, number, number] = [12, 35, 44];
        let bobWeight = 0;

        if (isFinder) {
          part = 'finder';
          height = 2.2;
          topRgb = [200, 55, 45]; // vermilion mooring pier
          leftRgb = [150, 36, 29];
          rightRgb = [108, 24, 19];
        } else if (inHull) {
          bobWeight = 1;
          // Mast & billowing pixel sail near center of hull
          const inMainSail = nx >= -0.22 && nx <= 0.24 && Math.abs(ny) <= 0.16;
          const inForeSail = nx >= -0.52 && nx <= -0.3 && Math.abs(ny) <= 0.12;
          const isMastCore = Math.abs(nx - 0.02) < 0.09 && Math.abs(ny) < 0.09;

          if (isMastCore) {
            part = 'mast';
            height = 13.5; // Tallest pixel mast + crimson pennant peak
            topRgb = [217, 4, 41];
            leftRgb = [165, 16, 36];
            rightRgb = [110, 12, 24];
          } else if (inMainSail) {
            part = 'sail';
            const arch = 1 - Math.abs(nx) * 1.8 - Math.abs(ny) * 2.2;
            height = 7.2 + Math.max(0, arch) * 4.2;
            const isRib = gx % 2 === 0;
            topRgb = isRib ? [232, 214, 178] : [252, 244, 224];
            leftRgb = [210, 192, 155];
            rightRgb = [176, 156, 120];
          } else if (inForeSail) {
            part = 'sail';
            height = 5.8 + (0.14 - Math.abs(ny)) * 8;
            topRgb = [245, 234, 208];
            leftRgb = [204, 188, 154];
            rightRgb = [168, 152, 120];
          } else if (nx > 0.24) {
            // Iconic Vermilion Red Bow (红头船红头) curving up at the prow!
            part = 'bow';
            height = 3.2 + (nx - 0.24) * 7.5;
            topRgb = [212, 48, 38];
            leftRgb = [164, 32, 25];
            rightRgb = [118, 22, 17];
          } else {
            // Teak wooden hull
            part = 'hull';
            height = 2.8 + (Math.abs(ny) > hullHalfWidth * 0.65 ? 0.9 : 0);
            topRgb = [74, 44, 29];
            leftRgb = [54, 31, 20];
            rightRgb = [36, 20, 12];
          }
        }

        voxels.push({ gx, gy, isFinder, height, topRgb, leftRgb, rightRgb, bobWeight, part });
      }
    }

    const sparks = Array.from({ length: 12 }, (_, i) => ({
      x: ((i * 71 + 19) % 100) / 100,
      y: ((i * 43 + 13) % 100) / 100,
      speed: 0.00028 + (i % 4) * 0.00012,
      phase: i * 1.1,
    }));

    let rafId = 0;
    const draw = (time: number) => {
      const target = targetRef.current;
      const cur = progressRef.current;
      const diff = target - cur;
      if (Math.abs(diff) > 0.0025) {
        progressRef.current = cur + diff * 0.085;
      } else {
        progressRef.current = target;
      }

      const p = progressRef.current;
      // Smooth cubic ease-in-out for camera pan
      const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;

      const dpr = window.devicePixelRatio || 1;
      const W = 400;
      const H = 400;
      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // 海韵潮涌 backdrop (continuous ocean gradient — never flashes white!)
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#eef6f8');
      bg.addColorStop(1, '#d6e8ed');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Animated pixel sea ripples (fade smoothly as camera pans straight overhead)
      if (ease < 0.96) {
        ctx.save();
        ctx.globalAlpha = (1 - ease) * 0.52;
        for (let r = 0; r < 7; r++) {
          const baseY = 232 + r * 24;
          const shift = Math.floor(Math.sin(time * 0.0022 + r) * 3) * 4;
          for (let wx = 12; wx < W - 20; wx += 30) {
            ctx.fillStyle = r % 2 === 0 ? '#8ec0cc' : '#cde5ea';
            ctx.fillRect(wx + shift, baseY, 16, 4);
            ctx.fillRect(wx + shift + 8, baseY - 4, 8, 4);
          }
        }
        ctx.restore();
      }

      // True 3D orthographic camera parameters panning from isometric (34° pitch, 42° yaw) -> top-down (90° pitch, 0° yaw)
      const yaw = lerp(Math.PI * 0.23, 0, ease); // 41.4 deg -> 0 deg
      const pitch = lerp(Math.PI * 0.2, Math.PI * 0.5, ease); // 36 deg -> 90 deg overhead
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const sinP = Math.sin(pitch); // Y foreshortening (0.588 -> 1.0)
      const cosP = Math.cos(pitch); // Vertical extrusion projection (0.809 -> 0.0!)

      const cell = lerp((W * 0.66) / size, (W * 0.78) / size, ease);
      const cx = W / 2;
      const cy = lerp(H * 0.58, H * 0.5, ease);

      const project3D = (wx: number, wy: number, wz: number) => {
        const rx = wx * cosY - wy * sinY;
        const ry = wx * sinY + wy * cosY;
        return {
          x: cx + rx * cell,
          y: cy + ry * sinP * cell - wz * cosP * cell,
          depth: ry,
        };
      };

      // Quiet-zone Harbor Courtyard Base (light modules = #f4f9fa, crisp border)
      const pad = 1.6;
      const b0 = project3D(-half - pad, -half - pad, 0);
      const b1 = project3D(half + pad, -half - pad, 0);
      const b2 = project3D(half + pad, half + pad, 0);
      const b3 = project3D(-half - pad, half + pad, 0);

      // Subtle shadow beneath harbor slab in isometric view
      if (cosP > 0.05) {
        ctx.beginPath();
        ctx.moveTo(b0.x, b0.y + 8 * cosP);
        ctx.lineTo(b1.x, b1.y + 8 * cosP);
        ctx.lineTo(b2.x, b2.y + 8 * cosP);
        ctx.lineTo(b3.x, b3.y + 8 * cosP);
        ctx.closePath();
        ctx.fillStyle = 'rgba(12, 35, 44, 0.14)';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.moveTo(b0.x, b0.y);
      ctx.lineTo(b1.x, b1.y);
      ctx.lineTo(b2.x, b2.y);
      ctx.lineTo(b3.x, b3.y);
      ctx.closePath();
      ctx.fillStyle = '#f4f9fa';
      ctx.fill();
      ctx.strokeStyle = 'rgba(12, 35, 44, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Depth-sort all voxel columns back-to-front along camera view direction
      const sorted = voxels
        .map((v) => {
          const wx = v.gx - half;
          const wy = v.gy - half;
          const depth = wx * sinY + wy * cosY;
          return { v, wx, wy, depth };
        })
        .sort((a, b) => a.depth - b.depth);

      // Color blend toward scannable high-contrast ink as camera reaches 90° top-down
      const scanBlend = Math.max(0, (ease - 0.62) / 0.38);
      const gentleBob = Math.sin(time * 0.0032) * 0.45 * (1 - ease);

      for (const { v, wx, wy } of sorted) {
        const zTop = v.height + v.bobWeight * gentleBob;
        const r = 0.51; // Slight overlap eliminates hairline seams in top-down QR

        const t0 = project3D(wx - r, wy - r, zTop);
        const t1 = project3D(wx + r, wy - r, zTop);
        const t2 = project3D(wx + r, wy + r, zTop);
        const t3 = project3D(wx - r, wy + r, zTop);

        // Draw extruded side walls whenever camera is tilted (cosP > 0.02)
        if (cosP > 0.02) {
          const g1 = project3D(wx + r, wy - r, 0);
          const g2 = project3D(wx + r, wy + r, 0);
          const g3 = project3D(wx - r, wy + r, 0);

          // Front-right wall (t1 -> t2 -> g2 -> g1)
          ctx.beginPath();
          ctx.moveTo(t1.x, t1.y);
          ctx.lineTo(t2.x, t2.y);
          ctx.lineTo(g2.x, g2.y);
          ctx.lineTo(g1.x, g1.y);
          ctx.closePath();
          ctx.fillStyle = mixRgb(v.rightRgb, QR_DARK_INK, scanBlend * 0.6);
          ctx.fill();

          // Front-left wall (t3 -> t2 -> g2 -> g3)
          ctx.beginPath();
          ctx.moveTo(t3.x, t3.y);
          ctx.lineTo(t2.x, t2.y);
          ctx.lineTo(g2.x, g2.y);
          ctx.lineTo(g3.x, g3.y);
          ctx.closePath();
          ctx.fillStyle = mixRgb(v.leftRgb, QR_DARK_INK, scanBlend * 0.6);
          ctx.fill();
        }

        // Top face (at pitch=90°, these top faces ARE the exact scannable QR code!)
        ctx.beginPath();
        ctx.moveTo(t0.x, t0.y);
        ctx.lineTo(t1.x, t1.y);
        ctx.lineTo(t2.x, t2.y);
        ctx.lineTo(t3.x, t3.y);
        ctx.closePath();
        const targetTop = v.isFinder ? QR_FINDER_INK : QR_DARK_INK;
        ctx.fillStyle = mixRgb(v.topRgb, targetTop, scanBlend);
        ctx.fill();
      }

      // Pixelated floating golden embers in isometric view
      if (ease < 0.85) {
        ctx.save();
        ctx.globalAlpha = (1 - ease) * 0.8;
        for (const s of sparks) {
          const ly = ((s.y - time * s.speed) % 1 + 1) % 1;
          const lx = s.x + Math.sin(time * 0.0016 + s.phase) * 0.025;
          ctx.fillStyle = '#e8a800';
          ctx.fillRect(Math.round(lx * W), Math.round(ly * (H * 0.62)), 4, 4);
        }
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [payload]);

  const handleDownload = () => {
    if (!qrDownloadUrl) return;
    const a = document.createElement('a');
    a.href = qrDownloadUrl;
    a.download = `teochew2027_qr_${memberCode}.png`;
    a.click();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="tc-card overflow-hidden p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span
            className="inline-block rounded-full px-3 py-0.5 text-xs font-bold"
            style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary-on-soft)' }}
          >
            {memberCode} · {affiliateName || t('2027 参会会员', '2027 Member')} · {t('海韵潮涌', 'Monsoon Tide')}
          </span>
          <h3 className="mono-display mt-1.5 text-xl font-extrabold">
            {memberName} · {t('3D 像素红头船俯视二维码', '3D Pixel Red-Head Boat Top-View QR')}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setTopView((s) => !s)}
          className="tc-btn tc-btn-primary tc-btn-sm"
        >
          {topView ? <Ship className="h-4 w-4" /> : <QrCode className="h-4 w-4" />}
          <span>{topView ? t('镜头切回红头船斜视', 'Pan to 3D Boat View') : t('镜头俯视切换二维码', 'Pan Camera to Top View')}</span>
        </button>
      </div>

      {/* Live 3D Voxel Camera Pan Canvas (boat stays visible and tilts directly to 90° top-down QR) */}
      <div className="flex flex-col items-center">
        <div
          onClick={() => setTopView((s) => !s)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setTopView((s) => !s);
            }
          }}
          aria-label={topView ? t('点击镜头回到红头船斜视', 'Tap to pan back to 3D boat') : t('点击镜头俯视红头船扫码', 'Tap to pan camera overhead to scan QR')}
          className="relative cursor-pointer overflow-hidden rounded-[18px] border-[1.5px] transition-transform hover:scale-[1.01]"
          style={{
            width: 'min(400px, 100%)',
            aspectRatio: '1 / 1',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-card)',
            background: 'linear-gradient(180deg, #eef6f8 0%, #d6e8ed 100%)',
          }}
        >
          <canvas ref={canvasRef} className="block h-full w-full" aria-label={`QR Pass ${memberCode}`} />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={handleDownload} className="tc-btn tc-btn-secondary tc-btn-sm">
            <Download className="h-3.5 w-3.5" />
            {t('下载高清二维码 PNG', 'Download QR PNG')}
          </button>
          <button type="button" onClick={handleCopy} className="tc-btn tc-btn-secondary tc-btn-sm">
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? t('已复制凭证', 'Copied!') : t('复制个人凭证', 'Copy Pass Token')}
          </button>
        </div>
      </div>
    </div>
  );
}
