/**
 * Pose client. Runs MediaPipe in a Web Worker; if the worker cannot start (for example an older Safari),
 * falls back to the main thread, yielding between frames so the page stays responsive.
 */
import { StallError, withLimit } from '../video/watchdog';

export type RawLandmark = { x: number; y: number; visibility: number };
export type PoseOut = { index: number; tMs: number; w: number; h: number; poses: RawLandmark[][] };

export interface PoseEngine {
  readonly mode: 'worker' | 'main-thread';
  readonly delegate: string;
  detect(bitmap: ImageBitmap, tMs: number, index: number): Promise<PoseOut>;
  /** the next frame is the first one again (the video is being read a second time) */
  restart(): void;
  close(): void;
}

/** The pose model crashed or stopped answering. The video is fine, so the run can start again on the processor. */
export class PoseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PoseError';
  }
}

/** The first frame also prepares the graphics chip, which takes several seconds on some phones. */
const FIRST_FRAME_MS = 30_000;
const FRAME_MS = 15_000;
const LOAD_MS = 120_000;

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
  private answered = false;
  private waiting = new Map<number, { resolve: (p: PoseOut) => void; reject: (e: Error) => void }>();
  constructor(w: Worker) {
    this.w = w;
    w.onerror = (e) => {
      for (const p of this.waiting.values()) p.reject(new PoseError(e.message || 'The pose worker crashed'));
      this.waiting.clear();
    };
    w.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type === 'pose') {
        this.answered = true;
        this.waiting.get(m.index)?.resolve(m as PoseOut);
        this.waiting.delete(m.index);
      } else if (m.type === 'error') {
        const p = this.waiting.get(m.index);
        if (p) {
          p.reject(new PoseError(m.message));
          this.waiting.delete(m.index);
        }
      }
    };
  }
  detect(bitmap: ImageBitmap, tMs: number, index: number) {
    const answer = new Promise<PoseOut>((resolve, reject) => {
      this.waiting.set(index, { resolve, reject });
      this.w.postMessage({ type: 'frame', bitmap, tMs, index }, [bitmap]);
    });
    // A worker that crashes (for example out of memory on a phone) never answers: fail instead of hanging.
    return withLimit(answer, this.answered ? FRAME_MS : FIRST_FRAME_MS, 'the pose model').catch((e) => {
      this.waiting.delete(index);
      throw e instanceof StallError ? new PoseError('The pose model stopped responding') : e;
    });
  }
  restart() {
    this.w.postMessage({ type: 'restart' });
  }
  close() {
    for (const p of this.waiting.values()) p.reject(new DOMException('Analysis cancelled', 'AbortError'));
    this.waiting.clear();
    this.w.terminate();
  }
}

async function startWorker(model: string, cpuOnly: boolean): Promise<WorkerPose> {
  // Dev serves the worker as an ES module (importScripts shim inside). Production builds it as a classic IIFE
  // script so MediaPipe's own importScripts works under the strict CSP (no eval).
  const w = import.meta.env.DEV
    ? new Worker(new URL('../workers/pose.worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('../workers/pose.worker.ts', import.meta.url), { type: 'classic' });
  const delegate = await new Promise<string>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('The pose model took too long to load')), LOAD_MS);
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
    w.postMessage({ type: 'init', model, cpuOnly });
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
  private base = 0;
  constructor(
    private lm: import('@mediapipe/tasks-vision').PoseLandmarker,
    readonly delegate: string,
  ) {}
  async detect(bitmap: ImageBitmap, tMs: number, index: number) {
    await new Promise((r) => setTimeout(r, 0)); // yield to the UI
    const ts = Math.max(this.lastTs + 1, this.base + Math.round(tMs));
    this.lastTs = ts;
    let res;
    try {
      res = this.lm.detectForVideo(bitmap, ts);
    } catch (e) {
      throw new PoseError((e as Error).message);
    }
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
  restart() {
    this.base = this.lastTs + 1000;
  }
  close() {
    this.lm.close();
  }
}

async function startMainThread(model: string, cpuOnly: boolean): Promise<MainThreadPose> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
  const opts = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: model, delegate },
    runningMode: 'VIDEO' as const,
    numPoses: 2,
  });
  try {
    if (cpuOnly) throw new Error('Graphics chip not wanted');
    return new MainThreadPose(await PoseLandmarker.createFromOptions(fileset, opts('GPU')), 'GPU');
  } catch {
    return new MainThreadPose(await PoseLandmarker.createFromOptions(fileset, opts('CPU')), 'CPU');
  }
}

export async function createPoseEngine(model = MODEL_URL.full, cpuOnly = false): Promise<PoseEngine> {
  if (!(await modelAvailable(model))) {
    throw new Error('The pose model is not installed on this server. Run `pnpm fetch:models` and reload.');
  }
  try {
    return await startWorker(model, cpuOnly);
  } catch (e) {
    console.warn('Pose worker unavailable, running on the main thread:', e);
    return withLimit(startMainThread(model, cpuOnly), LOAD_MS, 'the pose model');
  }
}
