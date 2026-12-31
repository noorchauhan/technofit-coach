/**
 * Browser analysis pipeline: decode -> pose (worker) -> @stridewise/biomech analyse -> keyframe stills.
 * The video never leaves the device here. Only measurements, keypoints and three keyframe JPEGs are saved.
 */
import {
  analyse,
  decodeKeypoints,
  encodeKeypoints,
  type AnalysisResult,
  type Band,
  type Frame,
  type KeypointsFile,
  type Pt,
} from '@stridewise/biomech';
import { captureStills, decodeVideo, type DecodeInfo } from '../video/decoder';
import { createPoseEngine, MODEL_URL, PoseError, type RawLandmark } from './pose';
import { clearStage, drawSkeleton, nearSideOf, smoothAt } from '../lib/draw';

export type Progress = {
  phase: 'loading-model' | 'decoding' | 'measuring' | 'stills' | 'done';
  frame: number;
  total: number | null;
  fps: number | null;
  etaS: number | null;
  message: string;
};

export type LiveFrame = { bitmap: ImageBitmap | null; pts: Pt[] | null; width: number; height: number; index: number };

export type RunInput = {
  source: { kind: 'video'; file: File } | { kind: 'keypoints'; file: KeypointsFile; name?: string };
  view: 'side' | 'back';
  surface: 'treadmill' | 'overground';
  heightCm: number;
  speedKmh?: number;
  bands: Band[];
  model?: 'full' | 'lite';
  maxDurationS?: number;
  eventMethod?: 'stridewise' | 'ochy';
  signal?: AbortSignal;
  onProgress?: (p: Progress) => void;
  onLive?: (f: LiveFrame) => void;
};

export type KeyframeStill = { label: 'foot_strike' | 'midstance' | 'toe_off'; frame: number; tMs: number; foot: 'L' | 'R'; dataUrl: string };

export type RunOutput = {
  result: AnalysisResult;
  keypoints: KeypointsFile;
  frames: Frame[];
  keyframes: KeyframeStill[];
  /** the stills are frames from the real video (false: drawn stick figures) */
  stillsFromVideo: boolean;
  width: number;
  height: number;
  decode?: DecodeInfo;
  poseMode?: string;
};

/** The live preview is small on screen; full-size copies fill a phone's memory. */
const PREVIEW_LONG_SIDE = 640;

function bbox(p: RawLandmark[]) {
  let x0 = 1,
    x1 = 0,
    y0 = 1,
    y1 = 0;
  for (const q of p) {
    if (q.visibility < 0.3) continue;
    x0 = Math.min(x0, q.x);
    x1 = Math.max(x1, q.x);
    y0 = Math.min(y0, q.y);
    y1 = Math.max(y1, q.y);
  }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, h: Math.max(0, y1 - y0) };
}

/** Follow one runner when the model sees two people: nearest to the previous runner, else the tallest. */
function pickRunner(poses: RawLandmark[][], prev: { cx: number; cy: number } | null) {
  if (!poses.length) return { pose: null as RawLandmark[] | null, extra: false };
  const boxes = poses.map(bbox);
  let best = 0;
  if (prev) {
    let d = Infinity;
    boxes.forEach((b, i) => {
      const di = Math.hypot(b.cx - prev.cx, b.cy - prev.cy);
      if (di < d) {
        d = di;
        best = i;
      }
    });
  } else boxes.forEach((b, i) => (b.h > boxes[best].h ? (best = i) : null));
  const extra = boxes.some((b, i) => i !== best && b.h > 0.5 * boxes[best].h);
  return { pose: poses[best], extra };
}

export async function runAnalysis(inp: RunInput): Promise<RunOutput> {
  const progress = (p: Partial<Progress> & Pick<Progress, 'phase' | 'message'>) =>
    inp.onProgress?.({ frame: 0, total: null, fps: null, etaS: null, ...p });

  // ---------- keypoints file path (no video) ----------
  if (inp.source.kind === 'keypoints') {
    progress({ phase: 'measuring', message: 'Reading keypoints' });
    const { frames, width, height } = decodeKeypoints(inp.source.file);
    const result = analyse(frames, { heightCm: inp.heightCm, speedKmh: inp.speedKmh }, inp.bands, { view: inp.view, surface: inp.surface, eventMethod: inp.eventMethod });
    const keyframes = renderSkeletonStills(result, frames, width, height, inp.view);
    progress({ phase: 'done', message: 'Done', frame: frames.length, total: frames.length });
    return { result, keypoints: inp.source.file, frames, keyframes, stillsFromVideo: false, width, height };
  }

  // ---------- video path ----------
  const file = inp.source.file;
  progress({ phase: 'loading-model', message: 'Loading the pose model' });
  const modelUrl = inp.model === 'lite' ? MODEL_URL.lite : MODEL_URL.full;
  const cancelled = () => new DOMException('Analysis cancelled', 'AbortError');
  let engine = await createPoseEngine(modelUrl);
  const frames: Frame[] = [];
  let width = 0,
    height = 0,
    multiFrames = 0;
  let prev: { cx: number; cy: number } | null = null;
  let info: DecodeInfo | undefined;
  let started = performance.now();
  // A second pass over the video must not add to the first: doubled frames would change the frame rate and every number.
  const forget = () => {
    frames.length = 0;
    multiFrames = 0;
    prev = null;
    info = undefined;
    started = performance.now();
    progress({ phase: 'decoding', message: 'Finding joints in each frame' });
  };
  const readVideo = () =>
    decodeVideo(
      file,
      async ({ bitmap, tMs, index }) => {
        width = bitmap.width;
        height = bitmap.height;
        // keep a copy for the live preview only every few frames (cheap)
        const shrink = Math.min(1, PREVIEW_LONG_SIDE / Math.max(width, height));
        const preview =
          inp.onLive && index % 3 === 0
            ? await createImageBitmap(bitmap, { resizeWidth: Math.round(width * shrink), resizeHeight: Math.round(height * shrink) }).catch(() => null)
            : null;
        const out = await engine.detect(bitmap, tMs, index);
        const { pose, extra } = pickRunner(out.poses, prev);
        if (extra) multiFrames++;
        let pts: Pt[] = [];
        if (pose) {
          pts = pose.map((p) => ({ x: p.x * out.w, y: p.y * out.h, v: p.visibility }));
          const b = bbox(pose);
          prev = { cx: b.cx, cy: b.cy };
        }
        frames.push({ tMs, pts });
        if (preview) inp.onLive?.({ bitmap: preview, pts: pts.length ? pts : null, width: out.w, height: out.h, index });
        const total = info?.frameCount ?? null;
        const elapsed = (performance.now() - started) / 1000;
        const rate = frames.length / Math.max(elapsed, 0.001);
        progress({
          phase: 'decoding',
          message: 'Finding joints in each frame',
          frame: frames.length,
          total,
          fps: info?.nominalFps ?? null,
          etaS: total ? Math.max(0, (total - frames.length) / rate) : null,
        });
      },
      {
        signal: inp.signal,
        maxDurationS: inp.maxDurationS,
        onRestart: () => {
          engine.restart();
          forget();
        },
        onInfo: (i) => {
          info = i;
          width = i.width;
          height = i.height;
        },
      },
    );
  try {
    forget();
    try {
      info = await readVideo();
    } catch (e) {
      if (!(e instanceof PoseError) || inp.signal?.aborted) throw e;
      // The graphics chip gave up part-way (seen on phones). The processor is slower but steady: one more try with it.
      console.warn('The pose model failed on', engine.delegate, '- starting again on the processor:', e);
      engine.close();
      engine = await createPoseEngine(modelUrl, true);
      forget();
      info = await readVideo();
    }
  } finally {
    engine.close();
  }
  if (inp.signal?.aborted) throw cancelled();
  frames.sort((a, b) => a.tMs - b.tMs);

  progress({ phase: 'measuring', message: 'Working out foot strikes and angles', frame: frames.length, total: frames.length });
  await new Promise((r) => setTimeout(r, 0));
  const result = analyse(frames, { heightCm: inp.heightCm, speedKmh: inp.speedKmh }, inp.bands, {
    view: inp.view,
    surface: inp.surface,
    multiPersonFrames: multiFrames,
    eventMethod: inp.eventMethod,
  });

  progress({ phase: 'stills', message: 'Saving key moments', frame: frames.length, total: frames.length });
  let keyframes: KeyframeStill[] = [];
  let stillsFromVideo = false;
  if (result.keyframes.length) {
    try {
      const shots = await captureStills(file, result.keyframes.map((k) => k.tMs), width, height, undefined, inp.signal);
      keyframes = result.keyframes.map((k, i) => ({ ...k, dataUrl: shots[i] }));
      stillsFromVideo = true;
    } catch (e) {
      if (inp.signal?.aborted) throw cancelled();
      console.warn('Could not capture video stills; using skeleton stills instead', e);
      keyframes = renderSkeletonStills(result, frames, width, height, inp.view);
    }
  }
  const keypoints = encodeKeypoints(frames, width, height, {
    source: file.name.slice(0, 120),
    decoder: info?.method ?? 'unknown',
    pose: `${engine.mode}/${engine.delegate}`,
  });
  progress({ phase: 'done', message: 'Done', frame: frames.length, total: frames.length });
  return { result, keypoints, frames, keyframes, stillsFromVideo, width, height, decode: info, poseMode: `${engine.mode}/${engine.delegate}` };
}

/** When there is no video (keypoints import), keyframe stills show the skeleton on the dark stage. */
function renderSkeletonStills(result: AnalysisResult, frames: Frame[], width: number, height: number, view: 'side' | 'back'): KeyframeStill[] {
  const scale = Math.min(1, 960 / Math.max(width, height));
  const c = document.createElement('canvas');
  c.width = Math.round(width * scale);
  c.height = Math.round(height * scale);
  const ctx = c.getContext('2d')!;
  const near = view === 'side' ? (nearSideOf(frames.map((f) => f.pts)) ?? 'L') : undefined;
  return result.keyframes.map((k) => {
    clearStage(ctx);
    ctx.save();
    ctx.scale(scale, scale);
    drawSkeleton(ctx, smoothAt(frames, k.frame), {
      nearSide: near,
      annotateKnee: view === 'side' ? k.foot : undefined,
      annotateShank: view === 'side' && k.label === 'foot_strike' ? k.foot : undefined,
      highlightLeg: k.foot,
      contactFoot: k.foot,
    });
    ctx.restore();
    return { ...k, dataUrl: c.toDataURL('image/jpeg', 0.8) };
  });
}
