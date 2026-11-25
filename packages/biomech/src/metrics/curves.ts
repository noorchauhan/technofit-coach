/**
 * Joint-angle curves over the gait cycle (Ochy shows knee, hip and elbow, left and right overlaid).
 * Each same-foot stride (strike to next strike) is time-normalised to 0..100% and averaged. Measurement only.
 */
import { KP, leg } from '../keypoints';
import type { Side } from '../keypoints';
import { at } from '../filters';
import type { Signals, Track } from '../normalise';
import type { Step } from '../events';
import { hipExtension, jointAngle, kneeFlexion } from '../angles';
import { stridePairs } from './common';

export type Curve = { key: 'knee' | 'hip' | 'elbow'; L: number[]; R: number[] };
export const CURVE_POINTS = 51; // every 2% of the cycle

const P = (tr: Track, f: number) => ({ x: at(tr.x, f), y: at(tr.y, f) });

export function cycleCurves(sig: Signals, steps: Step[]): Curve[] {
  const A = sig.ang;
  const strides = stridePairs(steps);
  const angle = (key: Curve['key'], side: Side, f: number) => {
    const L = leg(side);
    if (key === 'knee') return kneeFlexion(P(A[L.hip], f), P(A[L.knee], f), P(A[L.ankle], f));
    if (key === 'hip') {
      const sh = { x: (at(A[KP.L_SHOULDER].x, f) + at(A[KP.R_SHOULDER].x, f)) / 2, y: (at(A[KP.L_SHOULDER].y, f) + at(A[KP.R_SHOULDER].y, f)) / 2 };
      const hp = { x: (at(A[KP.L_HIP].x, f) + at(A[KP.R_HIP].x, f)) / 2, y: (at(A[KP.L_HIP].y, f) + at(A[KP.R_HIP].y, f)) / 2 };
      return -hipExtension(sh, hp, P(A[L.knee], f)); // hip flexion positive, as in lab curves
    }
    const s = side === 'L' ? KP.L_SHOULDER : KP.R_SHOULDER,
      e = side === 'L' ? KP.L_ELBOW : KP.R_ELBOW,
      w = side === 'L' ? KP.L_WRIST : KP.R_WRIST;
    return 180 - jointAngle(P(A[s], f), P(A[e], f), P(A[w], f)); // elbow flexion
  };
  const out: Curve[] = [];
  for (const key of ['knee', 'hip', 'elbow'] as const) {
    const curve: Curve = { key, L: [], R: [] };
    for (const side of ['L', 'R'] as const) {
      const own = strides.filter(([a]) => a.foot === side);
      const acc = new Array(CURVE_POINTS).fill(0),
        cnt = new Array(CURVE_POINTS).fill(0);
      for (const [a, b] of own)
        for (let k = 0; k < CURVE_POINTS; k++) {
          const v = angle(key, side, a.fsIdx + ((b.fsIdx - a.fsIdx) * k) / (CURVE_POINTS - 1));
          if (Number.isFinite(v)) {
            acc[k] += v;
            cnt[k]++;
          }
        }
      curve[side] = cnt.every((c) => c > 0) ? acc.map((s, k) => Number((s / cnt[k]).toFixed(1))) : [];
    }
    if (curve.L.length || curve.R.length) out.push(curve);
  }
  return out;
}
