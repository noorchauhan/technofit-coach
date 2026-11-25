/// <reference lib="webworker" />
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

let landmarker: PoseLandmarker | null = null;

async function init(model: string, delegate: 'GPU' | 'CPU') {
  const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
  landmarker = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: model, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
  });
}

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === 'init') {
    const model = msg.model ?? '/models/pose_landmarker_full.task';
    try { await init(model, 'GPU'); } catch { await init(model, 'CPU'); }
    self.postMessage({ type: 'ready' });
  } else if (msg.type === 'frame' && landmarker) {
    const { bitmap, tMs, index } = msg as { bitmap: ImageBitmap; tMs: number; index: number };
    const res = landmarker.detectForVideo(bitmap, tMs);
    const w = bitmap.width, h = bitmap.height;
    bitmap.close();
    // Normalised 0..1 landmarks; convert with toPixels(landmarks, w, h) in the biomech package.
    self.postMessage({ type: 'pose', index, tMs, w, h, landmarks: res.landmarks[0] ?? null });
  } else if (msg.type === 'close') {
    landmarker?.close();
    landmarker = null;
  }
};
// If the bundler fails on importScripts inside a module worker, load this as a classic worker
// or run inference on the main thread in small batches. Check on day one, especially in Safari.
