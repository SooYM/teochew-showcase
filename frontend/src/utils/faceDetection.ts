import * as faceapi from '@vladmandic/face-api';

export interface DetectedFacePayload {
  box: { x: number; y: number; width: number; height: number };
  descriptor: number[];
  score: number;
}

const MODEL_URL = '/models/face-api';
let modelsPromise: Promise<void> | null = null;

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

function loadImage(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unable to read image file.'));
    };
    img.src = url;
  });
}

export async function detectFacesInImage(
  file: File | Blob,
  onProgress?: (pct: number, step: string) => void
): Promise<DetectedFacePayload[]> {
  onProgress?.(18, 'Loading FaceNet neural models...');
  await ensureFaceModels();

  onProgress?.(46, 'Preparing image for facial detection...');
  const img = await loadImage(file);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const maxDim = 1280;
  const scale = Math.max(w, h) > maxDim ? maxDim / Math.max(w, h) : 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }

  onProgress?.(72, 'Detecting faces & extracting 128-dim descriptors...');
  const detections = await faceapi
    .detectAllFaces(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.55 }))
    .withFaceLandmarks()
    .withFaceDescriptors();

  onProgress?.(92, 'Normalizing facial vectors...');
  return detections.slice(0, 24).map((d) => ({
    box: {
      x: Number(Math.max(0, d.detection.box.x / canvas.width).toFixed(4)),
      y: Number(Math.max(0, d.detection.box.y / canvas.height).toFixed(4)),
      width: Number(Math.min(1, d.detection.box.width / canvas.width).toFixed(4)),
      height: Number(Math.min(1, d.detection.box.height / canvas.height).toFixed(4)),
    },
    descriptor: l2Normalize(d.descriptor),
    score: Number(d.detection.score.toFixed(4)),
  }));
}

export async function extractPrimaryFaceDescriptor(
  file: File | Blob,
  onProgress?: (pct: number, step: string) => void
): Promise<number[]> {
  const faces = await detectFacesInImage(file, onProgress);
  if (faces.length === 0) {
    throw new Error('No clear human face detected. Please use a front-facing portrait.');
  }
  const primary = faces.reduce((best, cur) =>
    cur.box.width * cur.box.height > best.box.width * best.box.height ? cur : best
  );
  return primary.descriptor;
}
