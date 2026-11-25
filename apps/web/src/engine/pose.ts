/**
 * Pose client. Runs MediaPipe in a Web Worker; if the worker cannot start (for example an older Safari),
 * falls back to the main thread, yielding between frames so the page stays responsive.
 */
export type RawLandmark = { x: number; y: number; visibility: number };
export type PoseOut = { index: number; tMs: number; w: number; h: number; poses: RawLandmark[][] };

export interface PoseEngine {
  readonly mode: 'worker' | 'main-thread';
  readonly delegate: string;
  detect(bitmap: ImageBitmap, tMs: number, index: number): Promise<PoseOut>;
  close(): void;
}

export const MODEL_URL = {
  full: '/models/pose_landmarker_full.task',
  lite: '/models/pose_landmarker_lite.task',
};

export async function modelAvailable(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    const len = Number(r.headers.get('content-length') ?? '0');
    const type = r.headers.get('content-type') ?? '';
    return r.ok && !type.includes('text/html') && (len === 0 || len > 100_000);
  } catch {
    return false;
  }
}

class WorkerPose implements PoseEngine {
  readonly mode = 'worker' as const;
  delegate = 'GPU';
  private w: Worker;
  private waiting = new Map<number, { resolve: (p: PoseOut) => void; reject: (e: Error) => void }>();
  constructor(w: Worker) {
    this.w = w;
    w.onerror = (e) => {
      for (const p of this.waiting.values()) p.reject(new Error(e.message || 'The pose worker crashed'));
      this.waiting.clear();
    };
    w.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type === 'pose') {
        this.waiting.get(m.index)?.resolve(m as PoseOut);
        this.waiting.delete(m.index);
      } else if (m.type === 'error') {
        const p = this.waiting.get(m.index);
        if (p) {
          p.reject(new Error(m.message));
          this.waiting.delete(m.index);
        }
      }
    };
  }
  detect(bitmap: ImageBitmap, tMs: number, index: number) {
    return new Promise<PoseOut>((resolve, reject) => {
      // A worker that crashes (for example out of memory on a phone) never answers: fail instead of hanging.
      const timer = setTimeout(() => {
        if (!this.waiting.has(index)) return;
        this.waiting.delete(index);
        reject(new Error('The pose model stopped responding. Close other tabs or choose “Faster, for older phones” and try again.'));
      }, 30_000);
      this.waiting.set(index, {
        resolve: (p) => {
          clearTimeout(timer);
          resolve(p);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.w.postMessage({ type: 'frame', bitmap, tMs, index }, [bitmap]);
    });
  }
  close() {
    for (const p of this.waiting.values()) p.reject(new DOMException('Analysis cancelled', 'AbortError'));
    this.waiting.clear();
    this.w.terminate();
  }
}

async function startWorker(model: string): Promise<WorkerPose> {
  // Dev serves the worker as an ES module (importScripts shim inside). Production builds it as a classic IIFE
  // script so MediaPipe's own importScripts works under the strict CSP (no eval).
  const w = import.meta.env.DEV
    ? new Worker(new URL('../workers/pose.worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('../workers/pose.worker.ts', import.meta.url), { type: 'classic' });
  const delegate = await new Promise<string>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('The pose model took too long to load')), 60000);
    w.onmessage = (e: MessageEvent) => {
      if (e.data.type === 'ready') {
        clearTimeout(t);
        resolve(e.data.delegate);
      } else if (e.data.type === 'error') {
        clearTimeout(t);
        reject(new Error(e.data.message));
      }
    };
    w.onerror = (e) => {
      clearTimeout(t);
      reject(new Error(e.message || 'Pose worker failed to start'));
    };
    w.postMessage({ type: 'init', model });
  }).catch((e) => {
    w.terminate();
    throw e;
  });
  const p = new WorkerPose(w);
  p.delegate = delegate;
  return p;
}

class MainThreadPose implements PoseEngine {
  readonly mode = 'main-thread' as const;
  private lastTs = -1;
  constructor(
    private lm: import('@mediapipe/tasks-vision').PoseLandmarker,
    readonly delegate: string,
  ) {}
  async detect(bitmap: ImageBitmap, tMs: number, index: number) {
    await new Promise((r) => setTimeout(r, 0)); // yield to the UI
    const ts = Math.max(this.lastTs + 1, Math.round(tMs));
    this.lastTs = ts;
    const res = this.lm.detectForVideo(bitmap, ts);
    const out: PoseOut = {
      index,
      tMs,
      w: bitmap.width,
      h: bitmap.height,
      poses: res.landmarks.map((l) => l.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility ?? 0 }))),
    };
    bitmap.close();
    return out;
  }
  close() {
    this.lm.close();
  }
}

async function startMainThread(model: string): Promise<MainThreadPose> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
  const opts = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: model, delegate },
    runningMode: 'VIDEO' as const,
    numPoses: 2,
  });
  try {
    return new MainThreadPose(await PoseLandmarker.createFromOptions(fileset, opts('GPU')), 'GPU');
  } catch {
    return new MainThreadPose(await PoseLandmarker.createFromOptions(fileset, opts('CPU')), 'CPU');
  }
}

export async function createPoseEngine(model = MODEL_URL.full): Promise<PoseEngine> {
  if (!(await modelAvailable(model))) {
    throw new Error('The pose model is not installed on this server. Run `pnpm fetch:models` and reload.');
  }
  try {
    return await startWorker(model);
  } catch (e) {
    console.warn('Pose worker unavailable, running on the main thread:', e);
    return startMainThread(model);
  }
}
