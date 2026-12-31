/// <reference lib="webworker" />
/**
 * Pose worker: MediaPipe Pose Landmarker (33 keypoints), GPU delegate with CPU fallback.
 * Frames in (ImageBitmap + timestamp), landmarks out. Up to two poses so the engine can warn about a second person.
 *
 * MediaPipe's loader calls importScripts(), which module workers do not support. A synchronous-XHR shim
 * provides it (sync XHR is allowed inside workers), so the worker can stay an ES module under Vite.
 */
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

const g = self as unknown as { importScripts: (...urls: string[]) => void };
try {
  g.importScripts();
} catch {
  g.importScripts = (...urls: string[]) => {
    for (const u of urls) {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', u, false);
      xhr.send();
      if (xhr.status >= 400) throw new Error(`Failed to load ${u}`);
      (0, eval)(xhr.responseText);
    }
  };
}

let landmarker: PoseLandmarker | null = null;
let lastTs = -1;
let base = 0;

async function create(model: string, delegate: 'GPU' | 'CPU') {
  const fileset = await FilesetResolver.forVisionTasks(new URL('/mediapipe/wasm', self.location.origin).href);
  return PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: model, delegate },
    runningMode: 'VIDEO',
    numPoses: 2,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data;
  try {
    if (msg.type === 'init') {
      const model = new URL(msg.model ?? '/models/pose_landmarker_full.task', self.location.origin).href;
      let delegate: 'GPU' | 'CPU' = 'GPU';
      try {
        if (msg.cpuOnly) throw new Error('Graphics chip not wanted');
        landmarker = await create(model, 'GPU');
      } catch {
        delegate = 'CPU';
        landmarker = await create(model, 'CPU');
      }
      lastTs = -1;
      base = 0;
      self.postMessage({ type: 'ready', delegate });
    } else if (msg.type === 'frame') {
      const { bitmap, tMs, index } = msg as { bitmap: ImageBitmap; tMs: number; index: number };
      if (!landmarker) throw new Error('Pose model not ready');
      // MediaPipe needs strictly increasing integer timestamps
      const ts = Math.max(lastTs + 1, base + Math.round(tMs));
      lastTs = ts;
      const res = landmarker.detectForVideo(bitmap, ts);
      const w = bitmap.width,
        h = bitmap.height;
      bitmap.close();
      const poses = res.landmarks.map((lm) => lm.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility ?? 0 })));
      self.postMessage({ type: 'pose', index, tMs, w, h, poses });
    } else if (msg.type === 'restart') {
      // the video starts again: keep the clock moving forward, with the real gaps between frames
      base = lastTs + 1000;
    } else if (msg.type === 'close') {
      landmarker?.close();
      landmarker = null;
    }
  } catch (err) {
    self.postMessage({ type: 'error', index: msg.index, message: (err as Error).message ?? String(err) });
  }
};
