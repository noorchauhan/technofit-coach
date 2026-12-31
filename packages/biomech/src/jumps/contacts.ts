/**
 * Finds ground contacts and names the jump phases. Works on normalised signals (y up, x forward, pixels).
 * A planted toe is still while the body moves on, which holds for a run-up, a take-off and a landing alike.
 */
import { finite, lowpassNaN, mean, median, percentile } from '../filters';
import { KP, leg, type Side } from '../keypoints';
import type { Signals } from '../normalise';
import type { JumpContact, JumpEvent } from './types';

export type XY = { x: number[]; y: number[] };
export type JumpSignals = { sig: Signals; toe: Record<Side, XY>; heel: Record<Side, XY>; hip: XY; body: XY };

/** One planted foot, in sample positions (fractions allowed). */
export type Plant = { foot: Side; td: number; to: number; x: number };

const avg = (a: number[], b: number[]) => a.map((v, i) => (v + b[i]) / 2);

export function jumpSignals(sig: Signals): JumpSignals {
  const fc = Math.min(14, sig.fs / 5); // 10, 14 and 20 Hz compared on synthetic jumps (docs/JUMPS.md)
  const track = (k: number): XY => ({ x: lowpassNaN(sig.raw[k].x, sig.fs, fc), y: lowpassNaN(sig.raw[k].y, sig.fs, fc) });
  const both = (a: number, b: number): XY => {
    const p = track(a),
      q = track(b);
    return { x: avg(p.x, q.x), y: avg(p.y, q.y) };
  };
  const hip = both(KP.L_HIP, KP.R_HIP);
  const sh = both(KP.L_SHOULDER, KP.R_SHOULDER);
  // the centre of mass sits a little above the hips; the trunk point moves less than the hips when legs swing
  const body = { x: hip.x.map((v, i) => 0.75 * v + 0.25 * sh.x[i]), y: hip.y.map((v, i) => 0.75 * v + 0.25 * sh.y[i]) };
  return {
    sig,
    toe: { L: track(leg('L').toe), R: track(leg('R').toe) },
    heel: { L: track(leg('L').heel), R: track(leg('R').heel) },
    hip,
    body,
  };
}

/** Median of a track between two sample positions (at least the nearest sample). */
export function medianIn(x: number[], a: number, b: number): number {
  const i0 = Math.max(0, Math.ceil(a)),
    i1 = Math.min(x.length - 1, Math.floor(b));
  return i1 >= i0 ? median(x.slice(i0, i1 + 1)) : (x[Math.max(0, Math.min(x.length - 1, Math.round((a + b) / 2)))] ?? NaN);
}

/**
 * Walks from `from` in direction `step` until `lift` clears `e2`, then fits a line through the samples between
 * the two heights and runs it back to zero: the moment the foot met or left the ground, without waiting for it
 * to be clearly off it. Fitting several samples keeps pose jitter out of the timing.
 */
function edge(lift: (i: number) => number, from: number, step: 1 | -1, n: number, e1: number, e2: number): number {
  let i = from;
  while (i + step >= 0 && i + step < n && lift(i) < e2) i += step;
  if (!(lift(i) >= e2)) return i; // ran off the clip or into a gap
  const pts: [number, number][] = [[i, lift(i)]];
  let k = i - step;
  while (k !== from && lift(k) >= e1) {
    pts.push([k, lift(k)]);
    k -= step;
  }
  pts.push([k, lift(k)]); // the last sample still near the ground
  const mx = mean(pts.map((p) => p[0])),
    my = mean(pts.map((p) => p[1]));
  let sxy = 0,
    sxx = 0;
  for (const [x, y] of pts) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
  }
  const slope = sxy / sxx;
  if (!(slope * step > 0)) return k;
  const zero = mx - my / slope;
  return step === 1 ? Math.max(from, Math.min(i, zero)) : Math.min(from, Math.max(i, zero));
}

export function findPlants(js: JumpSignals): Plant[] {
  const { sig } = js;
  const { n, fs, bodyPx } = sig;
  const hipV = finite(js.hip.x.slice(1).map((v, i) => Math.abs(v - js.hip.x[i]) * fs));
  const vBody = percentile(hipV, 60);
  if (!(vBody > 0)) return [];
  const half = Math.max(1, Math.round(0.012 * fs)); // speed over about 25 ms, whatever the frame rate
  const out: Plant[] = [];
  for (const foot of ['L', 'R'] as const) {
    const toe = js.toe[foot],
      heel = js.heel[foot];
    const still = (i: number) => {
      const a = Math.max(0, i - half),
        b = Math.min(n - 1, i + half);
      const v = (Math.hypot(toe.x[b] - toe.x[a], toe.y[b] - toe.y[a]) * fs) / (b - a);
      return v < 0.33 * vBody && toe.y[i] < 0.14 * bodyPx;
    };
    let i = 0;
    while (i < n) {
      if (!still(i)) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < n && (still(j + 1) || (j + 2 < n && still(j + 2)))) j++;
      if ((j - i + 1) / fs >= 0.025) {
        // the stillest middle part gives the planted place
        const q = (j - i) / 4;
        const x0 = medianIn(toe.x, i + q, j - q),
          y0 = medianIn(toe.y, i + q, j - q);
        const h0 = percentile(heel.y.slice(i, j + 1), 15); // the heel lifts late in a contact
        const mid = Math.round((i + j) / 2);
        const e1 = 0.025 * bodyPx,
          e2 = 0.06 * bodyPx;
        const td = edge((k) => Math.min(toe.y[k] - y0, heel.y[k] - h0), mid, -1, n, e1, e2);
        const to = edge((k) => Math.hypot(toe.x[k] - x0, toe.y[k] - y0), mid, 1, n, e1, e2);
        const prev = out[out.length - 1];
        if (prev && prev.foot === foot && td <= prev.to) prev.to = Math.max(prev.to, to);
        else if ((to - td) / fs >= 0.04) out.push({ foot, td, to, x: x0 });
      }
      i = j + 1;
    }
  }
  return out.sort((a, b) => a.td - b.td);
}

/** Names the phases: the best-fitting run of contacts with long flights between them. Null when there is no jump. */
export function nameContacts(js: JumpSignals, plants: Plant[], event: JumpEvent): JumpContact[] | null {
  const { sig } = js;
  const msAt = (i: number) => sig.t[0] + (i * 1000) / sig.fs;
  const H = sig.bodyPx;
  // feet that touch together (landing, standing) are one contact for the sequence
  const seq = plants.filter((p, i) => i === 0 || p.td > plants[i - 1].td + 0.03 * sig.fs || p.to - p.td > 3 * (plants[i - 1].to - plants[i - 1].td));
  const k = event === 'long_jump' ? 1 : 3;
  let best = -1,
    bestScore = -Infinity;
  for (let i = 0; i + k < seq.length; i++) {
    const w = seq.slice(i, i + k + 1);
    const flights = w.slice(1).map((c, j) => c.td - w[j].to);
    const gaps = w.slice(1).map((c, j) => (c.x - w[j].x) / H);
    if (flights.some((f) => f <= 0)) continue;
    const total = gaps.reduce((a, b) => a + b, 0);
    if (event === 'long_jump' ? total < 1.55 : total < 3.6 || gaps.some((g) => g < 0.7)) continue;
    // hop lands on the take-off foot, step on the other: no run-up does that
    const pattern = event === 'triple_jump' ? (w[0].foot === w[1].foot ? 1.5 : 0) + (w[1].foot !== w[2].foot ? 0.5 : 0) : 0;
    if (event === 'triple_jump' && total < 4.2 && pattern < 2) continue;
    const score = total + pattern;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best < 0) return null;
  const roles = event === 'long_jump' ? (['jump', 'landing'] as const) : (['hop', 'step', 'jump', 'landing'] as const);
  return seq.slice(0, best + k + 1).map((c, i) => {
    const role = i < best ? 'approach' : roles[i - best];
    const td = msAt(c.td);
    return { role, foot: c.foot, tdMs: td, toMs: role === 'landing' ? td : msAt(c.to) };
  });
}

export type Flight = { vx: number; vy: number; g: number; span: number };

/**
 * Straight-line and free-fall fits to the body between take-off and the next touch-down (sample positions).
 * Velocities are pixels per second at take-off; `g` is the fitted fall in pixels per second squared.
 */
export function fitFlight(js: JumpSignals, a: number, b: number, gFixed?: number): Flight | null {
  const { fs } = js.sig;
  const trim = Math.min(0.02 * fs, (b - a) * 0.1);
  const i0 = Math.ceil(a + trim),
    i1 = Math.floor(b - trim);
  const T: number[] = [],
    X: number[] = [],
    Y: number[] = [];
  for (let i = Math.max(0, i0); i <= Math.min(js.body.x.length - 1, i1); i++) {
    if (!Number.isFinite(js.body.x[i]) || !Number.isFinite(js.body.y[i])) continue;
    T.push((i - a) / fs);
    X.push(js.body.x[i]);
    Y.push(js.body.y[i]);
  }
  if (T.length < 3) return null;
  const line = (V: number[]) => {
    const mt = mean(T),
      mv = mean(V);
    let sxy = 0,
      sxx = 0;
    T.forEach((t, i) => {
      sxy += (t - mt) * (V[i] - mv);
      sxx += (t - mt) ** 2;
    });
    return sxx > 0 ? sxy / sxx : NaN;
  };
  const vx = line(X);
  let g = gFixed ?? NaN;
  if (gFixed === undefined && T.length >= 5) {
    // regress y on t and t^2 with t centred
    const mt = mean(T);
    const u = T.map((t) => t - mt);
    const s2 = mean(u.map((v) => v * v)),
      s3 = mean(u.map((v) => v ** 3)),
      s4 = mean(u.map((v) => v ** 4));
    const my = mean(Y);
    const c1 = mean(u.map((v, i) => v * (Y[i] - my))),
      c2 = mean(u.map((v, i) => v * v * (Y[i] - my)));
    const det = s2 * (s4 - s2 * s2) - s3 * s3;
    g = det ? (-2 * (s2 * c2 - s3 * c1)) / det : NaN;
  }
  const vy = Number.isFinite(g) ? line(Y.map((y, i) => y + (g / 2) * T[i] ** 2)) : NaN;
  return { vx, vy, g, span: (b - a) / fs };
}
