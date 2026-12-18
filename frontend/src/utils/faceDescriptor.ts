/**
 * High-accuracy neural human face detection (SSD MobileNetV1 with 2x2 tiled overlap + IoU NMS
 * for wide group photos & low-light adaptive lift) + full 68-point facial landmark alignment
 * + 128-dim ResNet FaceNet descriptor extraction with Horizontal-Flip TTA & blur-gated
 * multi-frame webcam consensus via @vladmandic/face-api.
 */
import * as faceapi from '@vladmandic/face-api';

export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DetectedFace {
  box: FaceBox;
  descriptor: number[];
  score?: number;
}

const MODEL_URL = '/models/face-api';
let modelsPromise: Promise<void> | null = null;

/** Minimum face box size (px) for group gallery indexing (preserves wide group-shot delegates) */
const GALLERY_MIN_FACE_PX = 18;
/** Minimum face box size (px) for single-person enrollment & check-in */
const SINGLE_MIN_FACE_PX = 56;
/** Minimum cosine similarity between uploaded photo & live camera frame to prove same person */
export const SELF_VERIFY_SIMILARITY_THRESHOLD = 0.91;
/** Max dimension when normalizing large uploaded images for consistent SSD MobileNetV1 detection */
const MAX_UPLOAD_DIM = 1440;

export function ensureFaceModels(): Promise<void> {
  if (!modelsPromise) {
    modelsPromise = Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    ])
      .then(() => undefined)
      .catch((err) => {
        modelsPromise = null;
        throw err;
      });
  }
  return modelsPromise;
}

function l2Normalize(raw: Float32Array | number[]): number[] {
  const arr = Array.from(raw);
  let normSq = 0;
  for (let i = 0; i < arr.length; i++) {
    normSq += arr[i] * arr[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  return arr.map((v) => Number((v / norm).toFixed(6)));
}

function cosineSim(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 1e-9 ? dot / denom : 0;
}

export function compareFaceDescriptors(a: number[], b: number[]): number {
  return cosineSim(a, b);
}

export function fuseFaceDescriptors(a: number[], b: number[]): number[] {
  return averageDescriptors([a, b]);
}

function averageDescriptors(vectors: number[][]): number[] {
  const dim = vectors[0].length;
  const sum = new Array<number>(dim).fill(0);
  for (const vec of vectors) {
    for (let i = 0; i < dim; i++) {
      sum[i] += vec[i];
    }
  }
  return l2Normalize(sum.map((v) => v / vectors.length));
}

function loadImageFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('无法读取该图片，请确认文件格式为 JPG / PNG / WebP'));
    };
    img.src = url;
  });
}

/**
 * Scales down very large uploaded images onto an offscreen canvas and applies a gentle
 * low-light brightness/contrast lift only if the image is severely underexposed.
 */
function prepareImageInput(img: HTMLImageElement): {
  input: HTMLImageElement | HTMLCanvasElement;
  scaleBack: number;
  width: number;
  height: number;
} {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const maxDim = Math.max(w, h);
  const scale = maxDim > MAX_UPLOAD_DIM && maxDim > 0 ? MAX_UPLOAD_DIM / maxDim : 1;
  const targetW = Math.max(1, Math.round(w * scale));
  const targetH = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { input: img, scaleBack: 1, width: w, height: h };
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Sample luminance on a small grid to detect severely dark banquet/hall photos
  try {
    const sampleData = ctx.getImageData(0, 0, targetW, targetH).data;
    const step = Math.max(4, Math.floor(sampleData.length / 4000)) * 4;
    let lumaSum = 0;
    let count = 0;
    for (let i = 0; i < sampleData.length; i += step) {
      lumaSum += 0.299 * sampleData[i] + 0.587 * sampleData[i + 1] + 0.114 * sampleData[i + 2];
      count++;
    }
    const meanLuma = count > 0 ? lumaSum / count : 128;
    if (meanLuma < 58) {
      ctx.filter = 'brightness(1.32) contrast(1.12)';
      ctx.drawImage(img, 0, 0, targetW, targetH);
      ctx.filter = 'none';
    }
  } catch {
    // ignore cross-origin canvas read errors
  }

  return { input: canvas, scaleBack: 1 / scale, width: targetW, height: targetH };
}

/**
 * Estimates image sharpness inside a face bounding box via Laplacian variance.
 * Helps reject motion-blurred webcam frames during live capture.
 */
function estimateFaceSharpness(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  box: { x: number; y: number; width: number; height: number }
): number {
  try {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 100;
    ctx.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    const gray = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) {
      gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    }
    let sum = 0;
    let sumSq = 0;
    let n = 0;
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const idx = y * size + x;
        const lap =
          gray[idx - size] + gray[idx + size] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
        sum += lap;
        sumSq += lap * lap;
        n++;
      }
    }
    if (n === 0) return 100;
    const mean = sum / n;
    return sumSq / n - mean * mean;
  } catch {
    return 100;
  }
}

/**
 * Horizontal-Flip Test-Time Augmentation (TTA): mirrors the padded face crop horizontally,
 * extracts a second 128-dim FaceNet descriptor, and returns the L2-averaged embedding.
 * Cancels out uneven side lighting and slight head yaw for stronger recognition stability.
 */
async function extractTtaAveragedDescriptor(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  box: { x: number; y: number; width: number; height: number },
  baseDescriptor: number[]
): Promise<number[]> {
  try {
    const srcW =
      source instanceof HTMLVideoElement
        ? source.videoWidth
        : source instanceof HTMLImageElement
          ? source.naturalWidth || source.width
          : source.width;
    const srcH =
      source instanceof HTMLVideoElement
        ? source.videoHeight
        : source instanceof HTMLImageElement
          ? source.naturalHeight || source.height
          : source.height;
    if (srcW <= 0 || srcH <= 0) return baseDescriptor;

    const padX = box.width * 0.45;
    const padY = box.height * 0.45;
    const sx = Math.max(0, Math.floor(box.x - padX));
    const sy = Math.max(0, Math.floor(box.y - padY));
    const sw = Math.min(srcW - sx, Math.ceil(box.width + padX * 2));
    const sh = Math.min(srcH - sy, Math.ceil(box.height + padY * 2));
    if (sw < 48 || sh < 48) return baseDescriptor;

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return baseDescriptor;
    ctx.translate(sw, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);

    const flipped = await faceapi
      .detectSingleFace(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.55 }))
      .withFaceLandmarks(false)
      .withFaceDescriptor();

    if (!flipped) return baseDescriptor;
    const flipDesc = l2Normalize(flipped.descriptor);
    // Sanity check: mirrored same face should be highly consistent (>= 0.88)
    if (cosineSim(baseDescriptor, flipDesc) < 0.88) {
      return baseDescriptor;
    }
    return averageDescriptors([baseDescriptor, flipDesc]);
  } catch {
    return baseDescriptor;
  }
}

function normalizeBox(
  box: { x: number; y: number; width: number; height: number },
  scaleBack = 1
): FaceBox {
  return {
    x: Number(Math.max(0, box.x * scaleBack).toFixed(1)),
    y: Number(Math.max(0, box.y * scaleBack).toFixed(1)),
    width: Number(Math.max(1, box.width * scaleBack).toFixed(1)),
    height: Number(Math.max(1, box.height * scaleBack).toFixed(1)),
  };
}

function boxIoU(a: FaceBox, b: FaceBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const inter = interW * interH;
  if (inter <= 0) return 0;
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Validates that a detected face is reasonably frontal (not extreme side profile or steep tilt)
 * using 68-point facial landmarks.
 */
function isFrontalPose(landmarks: faceapi.FaceLandmarks68): boolean {
  const leftEye = landmarks.getLeftEye();
  const rightEye = landmarks.getRightEye();
  const nose = landmarks.getNose();
  if (!leftEye.length || !rightEye.length || !nose.length) {
    return true;
  }

  const avgPoint = (pts: faceapi.Point[]) => ({
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  });

  const lCenter = avgPoint(leftEye);
  const rCenter = avgPoint(rightEye);
  const eyeDx = rCenter.x - lCenter.x;
  const eyeDy = rCenter.y - lCenter.y;
  if (eyeDx <= 4) {
    return false;
  }

  // Reject severe head roll (> 26 degrees)
  const rollDeg = Math.abs((Math.atan2(eyeDy, eyeDx) * 180) / Math.PI);
  if (rollDeg > 26) {
    return false;
  }

  // Nose tip horizontal centrality between eyes (0.5 = perfectly centred)
  const noseTip = nose[3] || nose[Math.floor(nose.length / 2)];
  const yawRatio = (noseTip.x - lCenter.x) / eyeDx;
  return yawRatio >= 0.20 && yawRatio <= 0.80;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Detects ALL real human faces in an image/video element using SSD MobileNetV1
 * + full 68-point landmarks. For wide high-res group photos (>= 900x500), runs an
 * additional 2x2 overlapping quadrant pass merged with IoU NMS so smaller back-row
 * delegates are accurately detected and embedded.
 */
export async function detectAllFacesInSource(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): Promise<DetectedFace[]> {
  await ensureFaceModels();

  const prepared =
    source instanceof HTMLImageElement
      ? prepareImageInput(source)
      : {
          input: source,
          scaleBack: 1,
          width: source instanceof HTMLVideoElement ? source.videoWidth : source.width,
          height: source instanceof HTMLVideoElement ? source.videoHeight : source.height,
        };

  const options = new faceapi.SsdMobilenetv1Options({
    minConfidence: 0.56,
    maxResults: 32,
  });

  const fullDetections = await faceapi
    .detectAllFaces(prepared.input, options)
    .withFaceLandmarks(false)
    .withFaceDescriptors();

  const candidates: Array<{ box: FaceBox; descriptor: number[]; score: number }> = [];
  for (const d of fullDetections) {
    if (d.detection.box.width >= GALLERY_MIN_FACE_PX && d.detection.box.height >= GALLERY_MIN_FACE_PX) {
      candidates.push({
        box: normalizeBox(d.detection.box, prepared.scaleBack),
        descriptor: l2Normalize(d.descriptor),
        score: d.detection.score,
      });
    }
  }

  // 2x2 overlapping quadrant pass for wide group photos so distant faces aren't lost in 300x300 downscale
  if (prepared.width >= 900 && prepared.height >= 500 && !(source instanceof HTMLVideoElement)) {
    const overlap = 0.14;
    const tileW = Math.round(prepared.width * (0.5 + overlap / 2));
    const tileH = Math.round(prepared.height * (0.5 + overlap / 2));
    const origins = [
      { ox: 0, oy: 0 },
      { ox: prepared.width - tileW, oy: 0 },
      { ox: 0, oy: prepared.height - tileH },
      { ox: prepared.width - tileW, oy: prepared.height - tileH },
    ];
    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = tileW;
    tileCanvas.height = tileH;
    const tCtx = tileCanvas.getContext('2d');
    if (tCtx) {
      const tileOpts = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.60, maxResults: 20 });
      for (const { ox, oy } of origins) {
        tCtx.clearRect(0, 0, tileW, tileH);
        tCtx.drawImage(prepared.input, ox, oy, tileW, tileH, 0, 0, tileW, tileH);
        const tileDets = await faceapi
          .detectAllFaces(tileCanvas, tileOpts)
          .withFaceLandmarks(false)
          .withFaceDescriptors();
        for (const d of tileDets) {
          if (d.detection.box.width < GALLERY_MIN_FACE_PX || d.detection.box.height < GALLERY_MIN_FACE_PX) {
            continue;
          }
          const mappedBox = normalizeBox(
            {
              x: d.detection.box.x + ox,
              y: d.detection.box.y + oy,
              width: d.detection.box.width,
              height: d.detection.box.height,
            },
            prepared.scaleBack
          );
          candidates.push({
            box: mappedBox,
            descriptor: l2Normalize(d.descriptor),
            score: d.detection.score,
          });
        }
      }
    }
  }

  // IoU Non-Maximum Suppression (keep highest-confidence detection per face)
  candidates.sort((a, b) => b.score - a.score);
  const kept: Array<{ box: FaceBox; descriptor: number[]; score: number }> = [];
  for (const cand of candidates) {
    const duplicate = kept.some((k) => boxIoU(k.box, cand.box) >= 0.40);
    if (!duplicate) {
      kept.push(cand);
    }
  }

  // Largest faces first so primary subjects appear first
  kept.sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height);

  return kept.map((k) => ({
    box: k.box,
    descriptor: k.descriptor,
    score: Number(k.score.toFixed(4)),
  }));
}

/**
 * Detects all real human faces in an uploaded image file (used for Event Photo Gallery).
 */
export async function detectAllFacesInFile(file: File): Promise<DetectedFace[]> {
  const img = await loadImageFile(file);
  return detectAllFacesInSource(img);
}

async function detectSingleEnrollFaceOnce(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  withTta = false
): Promise<{
  status: 'ok' | 'none' | 'multiple' | 'low_confidence' | 'too_small' | 'not_frontal' | 'blurry';
  faceCount: number;
  descriptor?: number[];
  score?: number;
  sharpness?: number;
  box?: FaceBox;
}> {
  const prepared =
    source instanceof HTMLImageElement
      ? prepareImageInput(source)
      : {
          input: source,
          scaleBack: 1,
          width: source instanceof HTMLVideoElement ? source.videoWidth : source.width,
          height: source instanceof HTMLVideoElement ? source.videoHeight : source.height,
        };

  // Use 0.55 detection floor to catch secondary/background faces in group photos
  const options = new faceapi.SsdMobilenetv1Options({
    minConfidence: 0.55,
    maxResults: 10,
  });

  const rawDetections = await faceapi
    .detectAllFaces(prepared.input, options)
    .withFaceLandmarks(false)
    .withFaceDescriptors();

  // Filter out tiny distant background noise (< 24px) when counting visible faces
  const visibleFaces = rawDetections.filter(
    (d) => d.detection.box.width >= 24 && d.detection.box.height >= 24
  );

  if (visibleFaces.length === 0) {
    return { status: 'none', faceCount: 0 };
  }

  if (visibleFaces.length > 1) {
    return { status: 'multiple', faceCount: visibleFaces.length };
  }

  const primary = visibleFaces[0];
  if (primary.detection.score < 0.76) {
    return { status: 'low_confidence', faceCount: 1, score: primary.detection.score };
  }

  const minSize = Math.min(primary.detection.box.width, primary.detection.box.height);
  if (minSize < SINGLE_MIN_FACE_PX) {
    return { status: 'too_small', faceCount: 1, score: primary.detection.score };
  }

  if (!isFrontalPose(primary.landmarks)) {
    return { status: 'not_frontal', faceCount: 1, score: primary.detection.score };
  }

  const sharpness = estimateFaceSharpness(prepared.input, primary.detection.box);
  if (sharpness < 14) {
    return { status: 'blurry', faceCount: 1, score: primary.detection.score, sharpness };
  }

  let desc = l2Normalize(primary.descriptor);
  if (withTta) {
    desc = await extractTtaAveragedDescriptor(prepared.input, primary.detection.box, desc);
  }

  return {
    status: 'ok',
    faceCount: 1,
    descriptor: desc,
    score: primary.detection.score,
    sharpness,
    box: normalizeBox(primary.detection.box, prepared.scaleBack),
  };
}

/**
 * Extracts a high-accuracy 128-dim L2-normalized FaceNet descriptor from a video or image source.
 * Strictly enforces EXACTLY 1 visible, sharp, high-confidence, frontal human face and applies
 * Horizontal-Flip TTA + 5-frame blur-gated consensus averaging on live webcams.
 */
export async function extractFaceDescriptorFromSource(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): Promise<number[]> {
  await ensureFaceModels();

  if (source instanceof HTMLVideoElement) {
    if (source.readyState < 2 || source.videoWidth === 0 || source.videoHeight === 0) {
      throw new Error('摄像头画面尚未就绪，请稍候 1 秒后重试');
    }

    const samples: { descriptor: number[]; score: number; sharpness: number }[] = [];
    let sawMultiple = 0;
    let sawNotFrontal = false;
    let sawBlurry = false;
    const totalAttempts = 5;
    for (let i = 0; i < totalAttempts; i++) {
      // Apply TTA on first and last valid frames for best speed/accuracy balance
      const hit = await detectSingleEnrollFaceOnce(source, i === 0 || i === 2);
      if (hit.status === 'ok' && hit.descriptor && typeof hit.score === 'number') {
        samples.push({
          descriptor: hit.descriptor,
          score: hit.score,
          sharpness: hit.sharpness ?? 100,
        });
      } else if (hit.status === 'multiple') {
        sawMultiple = Math.max(sawMultiple, hit.faceCount);
      } else if (hit.status === 'not_frontal') {
        sawNotFrontal = true;
      } else if (hit.status === 'blurry') {
        sawBlurry = true;
      }
      if (i < totalAttempts - 1) {
        await delay(95);
      }
    }

    if (samples.length === 0) {
      if (sawMultiple > 1) {
        throw new Error(`镜头中检测到 ${sawMultiple} 张人脸，请确保画面中仅有您本人 1 张人脸后重试`);
      }
      if (sawNotFrontal) {
        throw new Error('请正对镜头、保持双眼平视并避免侧脸后重试');
      }
      if (sawBlurry) {
        throw new Error('画面较模糊或晃动，请保持头部稳定并对焦清晰后重试');
      }
      throw new Error('未检测到清晰正面人脸，请靠近镜头并确保面部光线充足后重试');
    }

    // Anchor on highest combined quality (confidence * sharpness) and average consistent frames
    samples.sort((a, b) => b.score * Math.sqrt(b.sharpness) - a.score * Math.sqrt(a.sharpness));
    const anchor = samples[0].descriptor;
    const consistent = samples
      .filter((s) => cosineSim(anchor, s.descriptor) >= 0.925)
      .map((s) => s.descriptor);

    return consistent.length >= 2 ? averageDescriptors(consistent) : anchor;
  }

  const hit = await detectSingleEnrollFaceOnce(source, true);
  if (hit.status === 'multiple') {
    throw new Error(`检测到照片中有 ${hit.faceCount} 张人脸！人脸录入仅允许上传本人单人正面照，请勿上传多人合照`);
  }
  if (hit.status === 'none' || hit.status === 'low_confidence') {
    throw new Error('未检测到清晰的真实人类正面人脸，请勿上传风景、证件、卡通或模糊照片，请更换本人清晰正面照');
  }
  if (hit.status === 'too_small') {
    throw new Error('照片中人脸区域过小，请上传清晰的近距离单人正面照重试');
  }
  if (hit.status === 'blurry') {
    throw new Error('照片过于模糊，请上传清晰对焦的本人单人正面照重试');
  }
  if (hit.status === 'not_frontal' || !hit.descriptor) {
    throw new Error('照片中人脸角度偏斜或遮挡，请上传正对镜头的清晰单人正面照重试');
  }
  return hit.descriptor;
}

/**
 * Extracts a single 128-dim L2-normalized FaceNet descriptor from an uploaded selfie/portrait file.
 */
export async function extractFaceDescriptorFromFile(file: File): Promise<number[]> {
  const img = await loadImageFile(file);
  return extractFaceDescriptorFromSource(img);
}
