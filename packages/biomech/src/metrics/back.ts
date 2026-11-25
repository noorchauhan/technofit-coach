/**
 * Back-view metrics (docs/ML.md "Back-view metrics"). Measurement only.
 * Seen from behind, the runner's left is image left. Normalised frame: x to image right, y up.
 */
import { KP, leg } from '../keypoints';
import type { Side } from '../keypoints';
import { at, mean } from '../filters';
import type { Signals, Track } from '../normalise';
import type { Step } from '../events';
import { jointAngle } from '../angles';
import { summarise, stepPairs, type RawMetric } from './common';

const DEG = 180 / Math.PI;
const P = (tr: Track, f: number) => ({ x: at(tr.x, f), y: at(tr.y, f) });

export function backMetrics(sig: Signals, steps: Step[]): RawMetric[] {
  const A = sig.ang;
  const out: RawMetric[] = [];
  const push = (m: RawMetric | null) => {
    if (m) out.push(m);
  };
  const pairs = stepPairs(steps);
  if (pairs.length) {
    const st = pairs.map(([a, b]) => b.fsMs - a.fsMs);
    out.push({ key: 'cadence', unit: 'spm', value: Number((60000 / mean(st)).toFixed(1)), perStride: st.map((d) => Number((60000 / d).toFixed(1))) });
  }
  const pelvisW = (i: number) => Math.abs(at(A[KP.R_HIP].x, i) - at(A[KP.L_HIP].x, i));
  const mid = (s: Step) => (s.fsIdx + s.toIdx) / 2;
  // medial direction in image x for each leg: left leg is on image left, so medial is +x
  const medialSign = (s: Side) => (s === 'L' ? 1 : -1);

  // pelvic drop: peak during stance of the swing-side hip dropping below the stance-side hip
  push(
    summarise(
      'pelvic_drop',
      'deg',
      steps.map((s) => {
        const stance = s.foot === 'L' ? KP.L_HIP : KP.R_HIP;
        const swing = s.foot === 'L' ? KP.R_HIP : KP.L_HIP;
        let pk = -Infinity;
        for (let i = Math.ceil(s.fsIdx); i <= Math.floor(s.toIdx); i++) {
          const d = Math.atan2(A[stance].y[i] - A[swing].y[i], Math.abs(A[stance].x[i] - A[swing].x[i])) * DEG;
          if (Number.isFinite(d)) pk = Math.max(pk, d);
        }
        return { foot: s.foot, v: Number.isFinite(pk) ? pk : NaN };
      }),
      1,
    ),
  );

  // knee alignment at midstance: deviation from a straight hip-knee-ankle line; positive = knee toward the midline
  push(
    summarise(
      'knee_alignment',
      'deg',
      steps.map((s) => {
        const L = leg(s.foot);
        const f = mid(s);
        const hip = P(A[L.hip], f),
          knee = P(A[L.knee], f),
          ankle = P(A[L.ankle], f);
        const dev = 180 - jointAngle(hip, knee, ankle);
        const tt = (knee.y - hip.y) / (ankle.y - hip.y || 1e-9);
        const lineX = hip.x + tt * (ankle.x - hip.x);
        const sign = Math.sign((knee.x - lineX) * medialSign(s.foot)) || 1;
        return { foot: s.foot, v: sign * dev };
      }),
      1,
    ),
  );

  // step width at foot strike: ankle offset from the body midline / pelvis width; negative = crossing over
  push(
    summarise(
      'step_width',
      'ratio',
      steps.map((s) => {
        const L = leg(s.foot);
        const midX = (at(A[KP.L_HIP].x, s.fsIdx) + at(A[KP.R_HIP].x, s.fsIdx)) / 2;
        const off = (at(A[L.ankle].x, s.fsIdx) - midX) * -medialSign(s.foot);
        return { foot: s.foot, v: off / pelvisW(s.fsIdx) };
      }),
      2,
    ),
  );

  // lateral trunk lean at midstance; positive = leaning over the stance leg
  push(
    summarise(
      'lateral_trunk_lean',
      'deg',
      steps.map((s) => {
        const f = mid(s);
        const hx = (at(A[KP.L_HIP].x, f) + at(A[KP.R_HIP].x, f)) / 2,
          hy = (at(A[KP.L_HIP].y, f) + at(A[KP.R_HIP].y, f)) / 2;
        const sx = (at(A[KP.L_SHOULDER].x, f) + at(A[KP.R_SHOULDER].x, f)) / 2,
          sy = (at(A[KP.L_SHOULDER].y, f) + at(A[KP.R_SHOULDER].y, f)) / 2;
        const lean = Math.atan2(sx - hx, sy - hy) * DEG; // + toward image right
        return { foot: s.foot, v: s.foot === 'R' ? lean : -lean };
      }),
      1,
    ),
  );
  return out;
}
