/**
 * Gait event detection on normalised signals (see normalise.ts).
 *
 * Side view, per foot (ML_RESEARCH.md §2.4):
 *   anchor     = peak forward excursion of the ankle relative to the pelvis (one per stride)
 *   foot strike = descent arrest of the lowest foot point (first of heel or toe) inside a height gate,
 *                cross-checked with peak downward pelvis velocity
 *   toe-off    = toe lift-off through a height threshold, cross-checked with peak knee extension
 * Back view: anchors are swing peaks of foot height; the same strike and lift-off rules follow.
 *
 * All thresholds are starting values to calibrate on labelled clips (docs/BUILD_PLAN.md phase 7).
 */
import type { Side } from './keypoints';
import { KP, leg } from './keypoints';
import { derivative, percentile, median, finite, lowpass } from './filters';
import type { Signals } from './normalise';
import { kneeFlexion } from './angles';

export type Step = {
  foot: Side;
  fsMs: number;
  toMs: number;
  fsIdx: number; // fractional sample index on the uniform grid
  toIdx: number;
  quality: number; // 0..1
};

export type EventConfig = {
  hOnM: number; // foot-strike height gate (m)
  hOffM: number; // toe-off height threshold (m)
  arrestFrac: number; // descent arrest: |v| falls below this fraction of the final-approach descent speed
  pelvisOffsetS: number;
  maxDisagreeS: number;
  minContactS: number;
  maxContactS: number;
  fsOffsetS: number; // calibration
  toOffsetS: number; // calibration
};

export const DEFAULT_EVENT_CONFIG: EventConfig = {
  hOnM: 0.04,
  hOffM: 0.02,
  arrestFrac: 0.4,
  pelvisOffsetS: 0.015,
  maxDisagreeS: 0.04,
  minContactS: 0.1,
  maxContactS: 0.45,
  // Provisional: fitted on the synthetic generator (docs/DECISIONS.md). Recalibrate on labelled clips (phase 7).
  fsOffsetS: 0.007,
  toOffsetS: 0,
};

const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);

function lowestFoot(heelY: number[], toeY: number[]) {
  return heelY.map((h, i) => {
    const t = toeY[i];
    if (Number.isNaN(h)) return t;
    if (Number.isNaN(t)) return h;
    return Math.min(h, t);
  });
}

/** Stride period (s) from the autocorrelation peak of x between minS and maxS. */
export function stridePeriod(x: number[], fs: number, minS = 0.45, maxS = 1.2): number {
  const fin = finite(x);
  if (fin.length < fs * minS * 2) return NaN;
  const m = fin.reduce((a, b) => a + b, 0) / fin.length;
  const y = x.map((v) => (Number.isFinite(v) ? v - m : 0));
  let best = -Infinity,
    bestLag = -1;
  const lo = Math.round(minS * fs),
    hi = Math.min(Math.round(maxS * fs), y.length - 2);
  const ac: number[] = [];
  for (let lag = lo; lag <= hi; lag++) {
    let s = 0,
      c = 0;
    for (let i = 0; i + lag < y.length; i++) {
      s += y[i] * y[i + lag];
      c++;
    }
    ac.push(c ? s / c : -Infinity);
  }
  // prefer the first strong peak (avoids picking 2x the period)
  const maxAc = Math.max(...ac);
  for (let k = 1; k < ac.length - 1; k++) {
    if (ac[k] >= ac[k - 1] && ac[k] >= ac[k + 1] && ac[k] > 0.6 * maxAc) {
      bestLag = lo + k;
      best = ac[k];
      break;
    }
  }
  if (bestLag < 0) {
    for (let k = 0; k < ac.length; k++)
      if (ac[k] > best) {
        best = ac[k];
        bestLag = lo + k;
      }
  }
  return bestLag > 0 ? bestLag / fs : NaN;
}

/** Indices of local maxima that are the maximum within +-radius samples. */
export function localMaxima(x: number[], radius: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < x.length; i++) {
    if (!Number.isFinite(x[i])) continue;
    let isMax = true;
    for (let j = Math.max(0, i - radius); j <= Math.min(x.length - 1, i + radius); j++) {
      if (j !== i && Number.isFinite(x[j]) && (x[j] > x[i] || (x[j] === x[i] && j < i))) {
        isMax = false;
        break;
      }
    }
    if (isMax) out.push(i);
  }
  return out;
}

/** Fractional index where y crosses level between i-1 and i. */
function crossIdx(y: number[], i: number, level: number): number {
  const a = y[i - 1],
    b = y[i];
  const f = (level - a) / (b - a || 1e-9);
  return i - 1 + Math.min(1, Math.max(0, f));
}

function argMin(x: number[], a: number, b: number) {
  let best = NaN,
    bi = -1;
  for (let i = Math.max(0, a); i <= Math.min(x.length - 1, b); i++)
    if (Number.isFinite(x[i]) && !(x[i] >= best)) {
      best = x[i];
      bi = i;
    }
  return bi;
}
function argMax(x: number[], a: number, b: number) {
  let best = NaN,
    bi = -1;
  for (let i = Math.max(0, a); i <= Math.min(x.length - 1, b); i++)
    if (Number.isFinite(x[i]) && !(x[i] <= best)) {
      best = x[i];
      bi = i;
    }
  return bi;
}

/** Parabolic peak refinement around index i. */
function parabolic(x: number[], i: number) {
  if (i <= 0 || i >= x.length - 1) return i;
  const a = x[i - 1],
    b = x[i],
    c = x[i + 1];
  const d = a - 2 * b + c;
  if (!Number.isFinite(d) || d === 0) return i;
  return i + Math.max(-1, Math.min(1, (0.5 * (a - c)) / d));
}

type FootSignals = {
  toeNoisePx: number; // jitter of the filtered toe height (px, 1 sd)
  h: number[];
  vLow: number[];
  hToe: number[];
  vToe: number[];
  knee: number[];
};

function footSignals(sig: Signals, side: Side): FootSignals {
  const L = leg(side);
  const e = sig.evt;
  const low = lowestFoot(e[L.heel].y, e[L.toe].y);
  const g = percentile(low, 5);
  const h = low.map((v) => v - g);
  const toeY = e[L.toe].y;
  const gt = percentile(toeY, 5);
  const hToe = toeY.map((v) => v - gt);
  const a = sig.ang;
  const knee = a[L.hip].x.map((_, i) =>
    kneeFlexion(
      { x: a[L.hip].x[i], y: a[L.hip].y[i] },
      { x: a[L.knee].x[i], y: a[L.knee].y[i] },
      { x: a[L.ankle].x[i], y: a[L.ankle].y[i] },
    ),
  );
  // the zero-lag filter (design cutoff fc / 0.802) keeps roughly sqrt(2 fc' / fs) of white jitter
  const toeNoisePx = sig.noisePx[L.toe] * Math.sqrt(Math.min(1, (2 * sig.cutoffEventHz) / 0.802 / sig.fs));
  return { toeNoisePx, h, vLow: derivative(h, sig.t), hToe, vToe: derivative(hToe, sig.t), knee };
}

/** Foot strike after index a0 within [w0, w1]: descent arrest inside the height gate. Returns fractional index or NaN. */
function findStrike(f: FootSignals, w0: number, w1: number, hOnPx: number, arrestFrac: number, fs: number): number {
  const lo = Math.max(1, w0),
    hi = Math.min(f.h.length - 1, w1);
  const iPk = argMin(f.vLow, lo, hi);
  if (iPk < 0) return NaN;
  const vPeakDown = f.vLow[iPk];
  if (!(vPeakDown < 0)) return NaN;
  // Reference speed = the foot's descent speed as it enters the height gate (the final approach),
  // not the peak swing descent, which is faster because the foot slows before contact.
  let iGate = -1;
  for (let i = iPk; i <= hi; i++)
    if (f.h[i] < hOnPx) {
      iGate = i;
      break;
    }
  if (iGate < 0) return NaN;
  const vRef = Math.min(f.vLow[iGate], f.vLow[Math.max(lo, iGate - 1)]);
  if (!(vRef < 0)) return NaN;
  const eps = arrestFrac * Math.abs(vRef);
  // the arrest must hold for `hold` samples, so a noise blip during the descent does not trigger it
  const hold = Math.max(1, Math.round(0.02 * fs));
  for (let i = Math.max(lo + 1, iGate); i <= hi; i++) {
    if (!(f.vLow[i - 1] < -eps && f.vLow[i] >= -eps)) continue;
    let held = true;
    for (let j = i + 1; j <= Math.min(f.h.length - 1, i + hold); j++)
      if (f.vLow[j] < -eps) {
        held = false;
        break;
      }
    if (held) return crossIdx(f.vLow, i, -eps);
  }
  return NaN;
}

function findToeOff(
  f: FootSignals,
  fsIdx: number,
  T: number,
  fs: number,
  hOffPx: number,
  cfg: EventConfig,
): { idx: number; q: number } | null {
  const iFS = Math.round(fsIdx);
  const iMin = Math.round(fsIdx + cfg.minContactS * fs);
  const iMax = Math.min(f.h.length - 1, Math.round(fsIdx + 0.65 * T * fs));
  const iFlexPk = argMax(f.knee, iFS, Math.round(fsIdx + 0.3 * T * fs));
  // peak knee extension after the stance flexion peak (Fellin): first local minimum of flexion
  let iExt = -1;
  if (iFlexPk >= 0)
    for (let i = iFlexPk + 1; i < iMax; i++)
      if (f.knee[i] <= f.knee[i - 1] && f.knee[i] < f.knee[i + 1]) {
        iExt = i;
        break;
      }
  let iLift = -1;
  const hold = Math.max(1, Math.round(0.02 * fs));
  for (let i = Math.max(iMin, iFlexPk >= 0 ? iFlexPk : iMin, 1); i <= iMax; i++) {
    if (!(f.hToe[i - 1] < hOffPx && f.hToe[i] >= hOffPx && f.vToe[i] > 0)) continue;
    let held = true;
    for (let j = i + 1; j <= Math.min(f.hToe.length - 1, i + hold); j++)
      if (f.hToe[j] < hOffPx) {
        held = false;
        break;
      }
    if (held) {
      iLift = i;
      break;
    }
  }
  if (iLift >= 0) {
    let idx = crossIdx(f.hToe, iLift, hOffPx);
    // step back from the threshold crossing to the lift-off using the toe's upward velocity
    // linear extrapolation to ground height, damped by 0.75 because the toe is still accelerating upward
    const vUp = f.vToe[iLift]; // px/s
    if (vUp > 0) idx -= Math.min(0.03 * fs, (hOffPx / vUp) * fs * 0.75);
    let q = 1;
    if (iExt >= 0 && Math.abs(idx - iExt) / fs > 0.05) q = 0.7;
    return { idx, q };
  }
  if (iMax >= f.h.length - 1) return null; // stance runs past the end of the clip
  if (iExt >= 0) return { idx: iExt, q: 0.6 };
  return null;
}

const lagCache = new Map<string, number>();
/**
 * Delay (s) between a true foot arrest and the descent-arrest rule firing on the filtered signal.
 * Measured by running the same zero-lag filter over an ideal "descend at constant speed, then stop" signal,
 * so the correction follows the filter cutoff and sample rate rather than a hand-tuned constant.
 */
export function arrestLagS(fs: number, fcHz: number, arrestFrac: number): number {
  const key = `${fs}|${fcHz}|${arrestFrac}`;
  const hit = lagCache.get(key);
  if (hit !== undefined) return hit;
  const n = Math.round(fs * 1.2),
    k0 = Math.round(fs * 0.6);
  const t = Array.from({ length: n }, (_, i) => (i * 1000) / fs);
  const h = t.map((_, i) => (i < k0 ? (k0 - i) / fs : 0)); // 1 unit/s descent, flat after k0
  const v = derivative(lowpass(h, fs, fcHz), t);
  const peak = Math.min(...v);
  const eps = arrestFrac * Math.abs(peak);
  let lag = 0;
  for (let i = 1; i < n; i++)
    if (v[i - 1] < -eps && v[i] >= -eps) {
      lag = (crossIdx(v, i, -eps) - k0) / fs;
      break;
    }
  lagCache.set(key, lag);
  return lag;
}

export function detectSideEvents(sig: Signals, cfg: EventConfig = DEFAULT_EVENT_CONFIG): { steps: Step[]; strideS: number } {
  const { fs, evt } = sig;
  const hipX = evt[KP.L_HIP].x.map((v, i) => (v + evt[KP.R_HIP].x[i]) / 2);
  const hipY = evt[KP.L_HIP].y.map((v, i) => (v + evt[KP.R_HIP].y[i]) / 2);
  const hipVy = derivative(hipY, sig.t);
  const hOnPx = cfg.hOnM / sig.mPerPx;
  const hOffPx = cfg.hOffM / sig.mPerPx;
  const raw: Step[] = [];
  const periods: number[] = [];
  const per: Record<Side, { f: FootSignals; xRel: number[] }> = {} as never;
  for (const side of ['L', 'R'] as const) {
    const L = leg(side);
    const xRel = sub(evt[L.ankle].x, hipX);
    per[side] = { f: footSignals(sig, side), xRel };
    periods.push(stridePeriod(xRel, fs));
  }
  const T = median(periods.filter(Number.isFinite));
  if (!Number.isFinite(T)) return { steps: [], strideS: NaN };

  for (const side of ['L', 'R'] as const) {
    const { f, xRel } = per[side];
    const anchors = localMaxima(xRel, Math.round(0.3 * T * fs));
    for (const a of anchors) {
      const w0 = a - Math.round(0.1 * T * fs),
        w1 = a + Math.round(0.25 * T * fs);
      if (w0 < 1 || w1 >= sig.n - 1) continue; // partial stride at the clip edge
      let fsIdx = findStrike(f, w0, w1, hOnPx, cfg.arrestFrac, fs);
      const iPel = argMin(hipVy, w0, w1 + Math.round(0.05 * fs));
      const tPelIdx = iPel >= 0 ? parabolic(hipVy, iPel) - cfg.pelvisOffsetS * fs : NaN;
      let q = 1;
      if (Number.isNaN(fsIdx)) {
        if (!Number.isFinite(tPelIdx)) continue;
        fsIdx = tPelIdx;
        q = 0.5;
      } else if (Number.isFinite(tPelIdx) && Math.abs(fsIdx - tPelIdx) / fs > cfg.maxDisagreeS) q = 0.6;
      else fsIdx -= arrestLagS(fs, sig.cutoffEventHz, cfg.arrestFrac) * fs;
      fsIdx += cfg.fsOffsetS * fs;
      // toe-off threshold never closer than 4 sd of jitter to the ground, so noise does not lift the toe early
      const to = findToeOff(f, fsIdx, T, fs, Math.max(hOffPx, 4 * f.toeNoisePx), cfg);
      if (!to) continue;
      const toIdx = to.idx + cfg.toOffsetS * fs;
      raw.push({ foot: side, fsIdx, toIdx, fsMs: idxToMs(sig, fsIdx), toMs: idxToMs(sig, toIdx), quality: q * to.q });
    }
  }
  return { steps: validate(raw, cfg), strideS: T };
}

export function detectBackEvents(sig: Signals, cfg: EventConfig = DEFAULT_EVENT_CONFIG): { steps: Step[]; strideS: number } {
  const { fs } = sig;
  const hOnPx = cfg.hOnM / sig.mPerPx;
  const hOffPx = cfg.hOffM / sig.mPerPx;
  const raw: Step[] = [];
  const per: Record<Side, FootSignals> = { L: footSignals(sig, 'L'), R: footSignals(sig, 'R') };
  const T = median([stridePeriod(per.L.h, fs), stridePeriod(per.R.h, fs)].filter(Number.isFinite));
  if (!Number.isFinite(T)) return { steps: [], strideS: NaN };
  for (const side of ['L', 'R'] as const) {
    const f = per[side];
    const peaks = localMaxima(f.h, Math.round(0.3 * T * fs));
    for (const p of peaks) {
      const w1 = p + Math.round(0.6 * T * fs);
      if (p < 1 || w1 >= sig.n - 1) continue;
      let fsIdx = findStrike(f, p, w1, hOnPx, cfg.arrestFrac, fs);
      if (Number.isNaN(fsIdx)) continue;
      fsIdx -= arrestLagS(fs, sig.cutoffEventHz, cfg.arrestFrac) * fs;
      fsIdx += cfg.fsOffsetS * fs;
      // toe-off: toe height crosses hOff upward after the minimum contact time
      let toIdx = NaN;
      const iMin = Math.round(fsIdx + cfg.minContactS * fs),
        iMax = Math.min(sig.n - 1, Math.round(fsIdx + 0.65 * T * fs));
      for (let i = Math.max(iMin, 1); i <= iMax; i++)
        if (f.hToe[i - 1] < hOffPx && f.hToe[i] >= hOffPx) {
          toIdx = crossIdx(f.hToe, i, hOffPx);
          break;
        }
      if (Number.isNaN(toIdx)) continue;
      toIdx += cfg.toOffsetS * fs;
      raw.push({ foot: side, fsIdx, toIdx, fsMs: idxToMs(sig, fsIdx), toMs: idxToMs(sig, toIdx), quality: 0.8 });
    }
  }
  return { steps: validate(raw, cfg), strideS: T };
}

export function idxToMs(sig: Signals, idx: number) {
  return sig.t[0] + (idx * 1000) / sig.fs;
}

/** Sort, enforce contact limits, left/right alternation and step-time consistency. */
export function validate(raw: Step[], cfg: EventConfig = DEFAULT_EVENT_CONFIG): Step[] {
  const s = raw
    .filter((e) => {
      const c = (e.toMs - e.fsMs) / 1000;
      return c >= cfg.minContactS && c <= cfg.maxContactS;
    })
    .sort((a, b) => a.fsMs - b.fsMs);
  // remove near-duplicates and enforce alternation (keep the higher-quality event of a same-foot pair)
  const alt: Step[] = [];
  for (const e of s) {
    const last = alt[alt.length - 1];
    if (last && last.foot === e.foot) {
      if (e.quality > last.quality) alt[alt.length - 1] = e;
      continue;
    }
    alt.push(e);
  }
  if (alt.length < 3) return alt;
  const stepTimes = alt.slice(1).map((e, i) => e.fsMs - alt[i].fsMs);
  const med = median(stepTimes);
  // keep events whose following step (or preceding, for the last) is within +-25% of the median
  return alt.filter((_, i) => {
    const after = i < stepTimes.length ? stepTimes[i] : NaN;
    const before = i > 0 ? stepTimes[i - 1] : NaN;
    const okA = Number.isFinite(after) && Math.abs(after - med) <= 0.25 * med;
    const okB = Number.isFinite(before) && Math.abs(before - med) <= 0.25 * med;
    return okA || okB;
  });
}

/** Running median (odd window), NaN-aware. */
function medianFilter(x: number[], win = 5): number[] {
  const h = win >> 1;
  return x.map((v, i) => {
    if (!Number.isFinite(v)) return v;
    const w: number[] = [];
    for (let j = Math.max(0, i - h); j <= Math.min(x.length - 1, i + h); j++) if (Number.isFinite(x[j])) w.push(x[j]);
    return median(w);
  });
}

export const OCHY_CONFIG = {
  cutoffHz: 4, // Ochy white paper: median filter, then low-pass Butterworth at 4 Hz
  pelvisOffsetS: 0.015, // Milner & Paquette 2015: pelvis event lags contact by about 3 frames at 200 Hz
  /**
   * Speed calibration against force plates (Fukuchi et al. 2017, CC BY 4.0: 6 runners, 2.5 / 3.5 / 4.5 m/s,
   * vertical GRF > 20 N). Residual bias (ms) = a + b * (speed_kmh - 12.6): the pelvis event lags more at slow
   * speed and peak knee extension drifts later at fast speed (ML_RESEARCH §2.3). Leave-one-runner-out:
   * contact-time MAE 20 -> 14 ms at 60 fps, 19 -> 14 ms at 150 fps. Recalibrate as labelled clips arrive.
   */
  strikeBiasMs: { a: 0.6, b: -3.1 },
  toeoffBiasMs: { a: 2.2, b: 3.5 },
  calibrationSpeedRangeKmh: [8, 18] as [number, number],
};

/**
 * Ochy's published event method (white paper, May 2025), reproduced from ML_RESEARCH §1.2 and §2.1:
 *   filter   median filter then 4 Hz Butterworth on the keypoint coordinates
 *   strike   Milner & Paquette 2015: time of peak downward vertical velocity of the pelvis, minus a 15 ms offset
 *            (strike-pattern independent); the foot is the one furthest forward at that moment
 *   toe-off  Fellin et al. 2010: peak knee extension (first knee-flexion minimum after the stance flexion peak)
 * No learned model. Kept alongside the default detector so the two can be compared on the same data.
 */
export function detectSideEventsOchy(
  sig: Signals,
  cfg: EventConfig = DEFAULT_EVENT_CONFIG,
  speedKmh?: number,
): { steps: Step[]; strideS: number } {
  const { fs } = sig;
  // speed-dependent calibration (no speed known: the offsets at the reference speed)
  const [vLo, vHi] = OCHY_CONFIG.calibrationSpeedRangeKmh;
  const dv = speedKmh && Number.isFinite(speedKmh) ? Math.min(vHi, Math.max(vLo, speedKmh)) - 12.6 : 0;
  const fsCorr = ((OCHY_CONFIG.strikeBiasMs.a + OCHY_CONFIG.strikeBiasMs.b * dv) / 1000) * fs;
  const toCorr = ((OCHY_CONFIG.toeoffBiasMs.a + OCHY_CONFIG.toeoffBiasMs.b * dv) / 1000) * fs;
  const fc = Math.min(OCHY_CONFIG.cutoffHz, fs / 5);
  const f = (x: number[]) => lowpassNaN4(medianFilter(x, 5), fs, fc);
  const R = sig.raw;
  const hipY = f(R[KP.L_HIP].y.map((v, i) => (v + R[KP.R_HIP].y[i]) / 2));
  const hipX = f(R[KP.L_HIP].x.map((v, i) => (v + R[KP.R_HIP].x[i]) / 2));
  const hipVy = derivative(hipY, sig.t);
  const ankleX = { L: f(R[KP.L_ANKLE].x), R: f(R[KP.R_ANKLE].x) };
  const knee = (side: Side) => {
    const L = leg(side);
    const [hx, hy, kx, ky, ax, ay] = [R[L.hip].x, R[L.hip].y, R[L.knee].x, R[L.knee].y, R[L.ankle].x, R[L.ankle].y].map(f);
    return hx.map((_, i) => kneeFlexion({ x: hx[i], y: hy[i] }, { x: kx[i], y: ky[i] }, { x: ax[i], y: ay[i] }));
  };
  const kneeFlex = { L: knee('L'), R: knee('R') };
  // step period from the pelvis bounce (two bounces per stride)
  const T = stridePeriod(hipY, fs, 0.45, 1.2);
  const stepT = Number.isFinite(T) ? T / 2 : NaN;
  const halfStrideT = stridePeriod(hipY, fs, 0.2, 0.6);
  const step = Number.isFinite(halfStrideT) ? halfStrideT : stepT;
  if (!Number.isFinite(step)) return { steps: [], strideS: NaN };
  // one pelvis downward-velocity peak per step
  const negV = hipVy.map((v) => -v);
  const peaks = localMaxima(negV, Math.round(0.35 * step * fs)).filter((i) => negV[i] > 0);
  const raw: Step[] = [];
  for (const p of peaks) {
    if (p < 2 || p > sig.n - 3) continue;
    const fsIdx = parabolic(hipVy, p) - OCHY_CONFIG.pelvisOffsetS * fs - fsCorr;
    const i = Math.round(fsIdx);
    const relL = ankleX.L[i] - hipX[i],
      relR = ankleX.R[i] - hipX[i];
    if (!Number.isFinite(relL) || !Number.isFinite(relR)) continue;
    const side: Side = relL > relR ? 'L' : 'R';
    const kf = kneeFlex[side];
    const iPk = argMaxRange(kf, i, Math.round(i + 0.6 * step * fs));
    if (iPk < 0) continue;
    let iExt = -1;
    for (let j = iPk + 1; j < Math.min(sig.n - 1, Math.round(i + 1.2 * step * fs)); j++)
      if (kf[j] <= kf[j - 1] && kf[j] < kf[j + 1]) {
        iExt = j;
        break;
      }
    if (iExt < 0) continue;
    const toIdx = parabolicMin(kf, iExt) - toCorr;
    raw.push({ foot: side, fsIdx, toIdx, fsMs: idxToMs(sig, fsIdx), toMs: idxToMs(sig, toIdx), quality: 0.8 });
  }
  return { steps: validate(raw, cfg), strideS: 2 * step };
}

function lowpassNaN4(x: number[], fs: number, fc: number) {
  // same zero-lag Butterworth as the rest of the engine, NaN runs left alone
  const out = x.slice();
  let i = 0;
  while (i < x.length) {
    if (!Number.isFinite(x[i])) {
      i++;
      continue;
    }
    let j = i;
    while (j < x.length && Number.isFinite(x[j])) j++;
    const seg = lowpass(x.slice(i, j), fs, fc);
    for (let k = 0; k < seg.length; k++) out[i + k] = seg[k];
    i = j;
  }
  return out;
}

function argMaxRange(x: number[], a: number, b: number) {
  let best = -Infinity,
    bi = -1;
  for (let i = Math.max(0, a); i <= Math.min(x.length - 1, b); i++)
    if (Number.isFinite(x[i]) && x[i] > best) {
      best = x[i];
      bi = i;
    }
  return bi;
}

function parabolicMin(x: number[], i: number) {
  return parabolic(x.map((v) => -v), i);
}
