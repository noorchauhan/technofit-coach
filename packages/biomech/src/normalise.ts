import type { Frame } from './keypoints';
import { KP } from './keypoints';
import { fillGaps, hampel, lowpassNaN, median, percentile, resample, finite } from './filters';

/** One keypoint over time in the normalised frame: x forward (runner faces +x), y = height above ground (up). Pixels. */
export type Track = { x: number[]; y: number[]; v: number[] };

export type Signals = {
  fs: number; // uniform sample rate after resampling
  cutoffAngleHz: number;
  cutoffEventHz: number;
  fpsNative: number; // median of real timestamp deltas
  t: number[]; // ms, uniform grid
  n: number;
  ang: Track[]; // 33 tracks filtered for joint angles
  evt: Track[]; // 33 tracks filtered for event detection
  raw: Track[]; // 33 tracks gap-filled and outlier-cleaned but not low-pass filtered (for single-instant snapshots)
  noisePx: number[]; // estimated per-keypoint jitter (px, 1 sd) before filtering
  dir: 1 | -1;
  groundSlopeDeg: number;
  legPx: number; // hip->knee + knee->ankle, pixels
  mPerPx: number;
  bodyPx: number; // standing height in pixels (estimated)
  frameIndex: number[]; // nearest original frame per grid sample
  presentRatio: number; // fraction of frames with a usable pose
  swapsCorrected: number;
  groundDriftRatio: number; // drift of the ground estimate across the clip / body height
  meanVis: number[]; // mean visibility per keypoint (raw)
};

export type NormaliseOptions = {
  heightCm: number;
  view: 'side' | 'back';
  cutoffAngleHz?: number;
  cutoffEventHz?: number;
  visThreshold?: number;
};

const LEG_PAIRS: [number, number][] = [
  [KP.L_KNEE, KP.R_KNEE],
  [KP.L_ANKLE, KP.R_ANKLE],
  [KP.L_HEEL, KP.R_HEEL],
  [KP.L_TOE, KP.R_TOE],
];

/** In profile the pose model can swap left/right leg labels. Re-assign by trajectory continuity. */
export function correctSwaps(xs: number[][], ys: number[][]): number {
  const n = xs[0]?.length ?? 0;
  let swaps = 0;
  let prev = -1;
  for (let i = 0; i < n; i++) {
    const ok = LEG_PAIRS.every(([l, r]) => Number.isFinite(xs[l][i]) && Number.isFinite(xs[r][i]));
    if (!ok) continue;
    if (prev >= 0) {
      let keep = 0,
        swap = 0;
      for (const [l, r] of LEG_PAIRS) {
        keep += Math.hypot(xs[l][i] - xs[l][prev], ys[l][i] - ys[l][prev]);
        keep += Math.hypot(xs[r][i] - xs[r][prev], ys[r][i] - ys[r][prev]);
        swap += Math.hypot(xs[l][i] - xs[r][prev], ys[l][i] - ys[r][prev]);
        swap += Math.hypot(xs[r][i] - xs[l][prev], ys[r][i] - ys[l][prev]);
      }
      if (swap < 0.5 * keep) {
        for (const [l, r] of LEG_PAIRS) {
          [xs[l][i], xs[r][i]] = [xs[r][i], xs[l][i]];
          [ys[l][i], ys[r][i]] = [ys[r][i], ys[l][i]];
        }
        swaps++;
      }
    }
    prev = i;
  }
  return swaps;
}

const CORE = [KP.L_SHOULDER, KP.R_SHOULDER, KP.L_HIP, KP.R_HIP, KP.L_KNEE, KP.R_KNEE, KP.L_ANKLE, KP.R_ANKLE];

export function normalise(frames: Frame[], opts: NormaliseOptions): Signals | null {
  const visT = opts.visThreshold ?? 0.5;
  const N = frames.length;
  if (N < 4) return null;
  const tRaw = frames.map((f) => f.tMs);
  const xs: number[][] = [],
    ys: number[][] = [],
    vs: number[][] = [];
  const meanVis: number[] = [];
  for (let j = 0; j < 33; j++) {
    xs.push(new Array(N));
    ys.push(new Array(N));
    vs.push(new Array(N));
    let sv = 0;
    for (let i = 0; i < N; i++) {
      const p = frames[i].pts?.[j];
      const v = p ? p.v : 0;
      vs[j][i] = v;
      sv += v;
      const ok = p && v >= visT && Number.isFinite(p.x) && Number.isFinite(p.y);
      xs[j][i] = ok ? p.x : NaN;
      ys[j][i] = ok ? p.y : NaN;
    }
    meanVis.push(sv / N);
  }
  let present = 0;
  for (let i = 0; i < N; i++) {
    const nOk = CORE.filter((j) => Number.isFinite(xs[j][i])).length;
    if (nOk >= 6) present++;
  }
  const presentRatio = present / N;
  if (present < 4) return null;

  const swapsCorrected = opts.view === 'side' ? correctSwaps(xs, ys) : 0;

  // uniform grid
  const dts = finite(tRaw.slice(1).map((t, i) => t - tRaw[i])).filter((d) => d > 0);
  const dtMed = median(dts);
  if (!Number.isFinite(dtMed) || dtMed <= 0) return null;
  const fpsNative = 1000 / dtMed;
  const fs = Math.min(480, Math.max(10, Math.round(fpsNative)));
  const step = 1000 / fs;
  const t: number[] = [];
  const start = tRaw[0];
  const end = tRaw[N - 1];
  if (
   !Number.isFinite(start) ||
   !Number.isFinite(end) ||
   !Number.isFinite(step) ||
   step <= 0 ||
   end < start
  ) {
    throw new Error('Invalid or non-finite timestamp range/step in normalise');
  }
  const MAX_NORM_SAMPLES = 200_000;
  let tt = start;
  while (tt <= end + 1e-6) {
   if (t.length >= MAX_NORM_SAMPLES) {
    throw new Error(`Normalisation exceeded max sample limit (${MAX_NORM_SAMPLES})`);
   }
   t.push(tt);
   const next = tt + step;
   if (!(next > tt)) {
    throw new Error('Normalisation time step stopped advancing');
   }
  tt = next;
}
  const n = t.length;
  const frameIndex: number[] = [];
  {
    let j = 0;
    for (let i = 0; i < n; i++) {
      while (j < N - 1 && Math.abs(tRaw[j + 1] - t[i]) <= Math.abs(tRaw[j] - t[i])) j++;
      frameIndex.push(j);
    }
  }
  const maxGap = Math.max(1, Math.round(0.1 * fs));
  const rx: number[][] = [],
    ry: number[][] = [],
    rv: number[][] = [];
  for (let j = 0; j < 33; j++) {
    rx.push(hampel(fillGaps(resample(tRaw, xs[j], t), maxGap)));
    ry.push(hampel(fillGaps(resample(tRaw, ys[j], t), maxGap)));
    rv.push(resample(tRaw, vs[j], t));
  }

  // direction of travel: toe ahead of heel; fallback hip velocity; fallback nose ahead of ears
  const toeAhead: number[] = [];
  for (let i = 0; i < n; i++) {
    for (const [h, to] of [
      [KP.L_HEEL, KP.L_TOE],
      [KP.R_HEEL, KP.R_TOE],
    ]) {
      const d = rx[to][i] - rx[h][i];
      if (Number.isFinite(d)) toeAhead.push(d);
    }
  }
  let dir: 1 | -1 = 1;
  if (opts.view === 'side') {
    const m = median(toeAhead);
    if (Number.isFinite(m) && Math.abs(m) > 1) dir = m >= 0 ? 1 : -1;
    else {
      const hx = rx[KP.L_HIP];
      const fin = hx.map((v, i) => [v, i]).filter(([v]) => Number.isFinite(v));
      if (fin.length > 2) dir = fin[fin.length - 1][0] >= fin[0][0] ? 1 : -1;
      else {
        const nose = median(rx[KP.NOSE]),
          ear = median([...rx[7], ...rx[8]]);
        if (Number.isFinite(nose) && Number.isFinite(ear)) dir = nose >= ear ? 1 : -1;
      }
    }
  }

  // ground line through the lowest foot points (pixels, y down)
  const lowPts: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    for (const [h, to] of [
      [KP.L_HEEL, KP.L_TOE],
      [KP.R_HEEL, KP.R_TOE],
    ]) {
      const yh = ry[h][i],
        yt = ry[to][i];
      if (!Number.isFinite(yh) && !Number.isFinite(yt)) continue;
      const useHeel = !Number.isFinite(yt) || (Number.isFinite(yh) && yh >= yt);
      lowPts.push({ x: useHeel ? rx[h][i] : rx[to][i], y: useHeel ? yh : yt });
    }
  }
  // leg length (pixels) for scale; median is robust to brief out-of-plane frames
  const legLens: number[] = [];
  for (const [hp, kn, an] of [
    [KP.L_HIP, KP.L_KNEE, KP.L_ANKLE],
    [KP.R_HIP, KP.R_KNEE, KP.R_ANKLE],
  ]) {
    const l: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.hypot(rx[hp][i] - rx[kn][i], ry[hp][i] - ry[kn][i]);
      const b = Math.hypot(rx[kn][i] - rx[an][i], ry[kn][i] - ry[an][i]);
      if (Number.isFinite(a + b)) l.push(a + b);
    }
    legLens.push(median(l));
  }
  const legPx = Math.max(...legLens.filter(Number.isFinite), 1);

  let slope = 0;
  if (lowPts.length > 10) {
    const yCut = percentile(
      lowPts.map((p) => p.y),
      85,
    );
    const sel = lowPts.filter((p) => p.y >= yCut);
    const xsSel = sel.map((p) => p.x);
    const range = Math.max(...xsSel) - Math.min(...xsSel);
    if (sel.length > 5 && range > 0.8 * legPx) {
      const mx = sel.reduce((a, p) => a + p.x, 0) / sel.length;
      const my = sel.reduce((a, p) => a + p.y, 0) / sel.length;
      let sxy = 0,
        sxx = 0;
      for (const p of sel) {
        sxy += (p.x - mx) * (p.y - my);
        sxx += (p.x - mx) ** 2;
      }
      const b = sxx > 0 ? sxy / sxx : 0;
      if (Math.abs(Math.atan(b)) < (15 * Math.PI) / 180) slope = b;
    }
  }
  const th = Math.atan(slope);
  const c = Math.cos(-th),
    s = Math.sin(-th);
  // rotate so the ground is horizontal, then y up, x forward
  const X: number[][] = [],
    Y: number[][] = [];
  for (let j = 0; j < 33; j++) {
    X.push(rx[j].map((x, i) => x * c - ry[j][i] * s));
    Y.push(rx[j].map((x, i) => x * s + ry[j][i] * c));
  }
  const lowRot: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = Math.max(
      ...[KP.L_HEEL, KP.L_TOE, KP.R_HEEL, KP.R_TOE].map((j) => Y[j][i]).filter(Number.isFinite),
      -Infinity,
    );
    if (Number.isFinite(v)) lowRot.push(v);
  }
  const groundY = percentile(lowRot, 97);
  for (let j = 0; j < 33; j++) {
    X[j] = X[j].map((x) => dir * x);
    Y[j] = Y[j].map((y) => groundY - y);
  }

  // drift of the ground estimate across thirds of the clip
  const thirds = [0, 1, 2].map((k) => {
    const a = Math.floor((k * n) / 3),
      b = Math.floor(((k + 1) * n) / 3);
    const lows: number[] = [];
    for (let i = a; i < b; i++) {
      const v = Math.min(...[KP.L_HEEL, KP.L_TOE, KP.R_HEEL, KP.R_TOE].map((j) => Y[j][i]).filter(Number.isFinite), Infinity);
      if (Number.isFinite(v)) lows.push(v);
    }
    return percentile(lows, 5);
  });
  const fin3 = thirds.filter(Number.isFinite);
  const heightM = opts.heightCm / 100;
  const mPerPx = (0.491 * heightM) / legPx;
  const bodyPx = heightM / mPerPx;
  const groundDriftRatio = fin3.length > 1 ? (Math.max(...fin3) - Math.min(...fin3)) / bodyPx : 0;

  const fcA = Math.min(opts.cutoffAngleHz ?? 8, fs / 5);
  const fcE = Math.min(opts.cutoffEventHz ?? 12, fs / 5);
  const ang: Track[] = [],
    evt: Track[] = [],
    raw: Track[] = [];
  const noisePx: number[] = [];
  for (let j = 0; j < 33; j++) {
    ang.push({ x: lowpassNaN(X[j], fs, fcA), y: lowpassNaN(Y[j], fs, fcA), v: rv[j] });
    const ey = lowpassNaN(Y[j], fs, fcE);
    evt.push({ x: lowpassNaN(X[j], fs, fcE), y: ey, v: rv[j] });
    raw.push({ x: X[j], y: Y[j], v: rv[j] });
    // jitter: robust sd from second differences (white noise gives var 6 sd^2; motion is small at video rates)
    const d2: number[] = [];
    for (let i = 1; i + 1 < n; i++) {
      const v = Y[j][i - 1] - 2 * Y[j][i] + Y[j][i + 1];
      if (Number.isFinite(v)) d2.push(Math.abs(v));
    }
    noisePx.push(d2.length > 10 ? (1.4826 * median(d2)) / Math.sqrt(6) : 0);
  }

  return {
    fs,
    cutoffAngleHz: fcA,
    cutoffEventHz: fcE,
    fpsNative,
    t,
    n,
    ang,
    evt,
    raw,
    noisePx,
    dir,
    groundSlopeDeg: (th * 180) / Math.PI,
    legPx,
    mPerPx,
    bodyPx,
    frameIndex,
    presentRatio,
    swapsCorrected,
    groundDriftRatio,
    meanVis,
  };
}

/** Midpoint of two tracks at sample i. */
export const midAt = (a: Track, b: Track, i: number) => ({ x: (a.x[i] + b.x[i]) / 2, y: (a.y[i] + b.y[i]) / 2 });
export const ptAt = (a: Track, i: number) => ({ x: a.x[i], y: a.y[i] });
