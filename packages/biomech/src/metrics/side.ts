/**
 * Side-view metrics (docs/ML.md "Side-view metrics"). Measurement only: no bands, no states.
 * Per-stride values first, then the median across valid strides; left and right kept separately.
 */
import { KP, leg } from '../keypoints';
import type { Side } from '../keypoints';
import { at, median, mean } from '../filters';
import type { Signals, Track } from '../normalise';
import type { Step } from '../events';
import { footAngle, hipExtension, jointAngle, kneeFlexion, shankAngle, trunkLean } from '../angles';
import { footStrikeClass } from '../catalog';
import { summarise, stepPairs, stridePairs, type PerStep, type RawMetric } from './common';
import type { Surface } from '../types';

const P = (tr: Track, f: number) => ({ x: at(tr.x, f), y: at(tr.y, f) });
const midP = (a: Track, b: Track, f: number) => {
  const p = P(a, f),
    q = P(b, f);
  return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
};

export type SideContext = {
  sig: Signals;
  steps: Step[];
  surface: Surface;
  heightCm: number;
  speedKmh?: number;
  feetVisible: boolean;
  /** steps used for cadence and step length (Ochy's pelvis-based events; more robust on phone video) */
  cadenceSteps?: Step[];
};

/** Index of minimum midHip height between two fractional indices (midstance). */
export function midstanceIdx(sig: Signals, a: number, b: number): number {
  const lh = sig.ang[KP.L_HIP],
    rh = sig.ang[KP.R_HIP];
  let best = Infinity,
    bi = Math.round((a + b) / 2);
  for (let i = Math.ceil(a); i <= Math.floor(b); i++) {
    const y = (lh.y[i] + rh.y[i]) / 2;
    if (Number.isFinite(y) && y < best) {
      best = y;
      bi = i;
    }
  }
  return bi;
}

export function sideMetrics(ctx: SideContext): RawMetric[] {
  const { sig, steps, surface } = ctx;
  const A = sig.ang,
    E = sig.evt,
    R = sig.raw;
  const out: RawMetric[] = [];
  const push = (m: RawMetric | null) => {
    if (m) out.push(m);
  };
  const lim = (s: Side) => leg(s);
  const pairs = stepPairs(steps);
  const strides = stridePairs(steps);
  const cadPairs = ctx.cadenceSteps && ctx.cadenceSteps.length >= 6 ? stepPairs(ctx.cadenceSteps) : pairs;
  const stepTimes = cadPairs.map(([a, b]) => b.fsMs - a.fsMs);

  // cadence
  if (stepTimes.length) {
    const c = 60000 / mean(stepTimes);
    const perStep = stepTimes.map((d) => Number((60000 / d).toFixed(1)));
    const byFoot = (f: Side) => {
      const st = cadPairs.filter(([a]) => a.foot === f).map(([a, b]) => b.fsMs - a.fsMs);
      return st.length ? Number((60000 / mean(st)).toFixed(1)) : undefined;
    };
    out.push({ key: 'cadence', unit: 'spm', value: Number(c.toFixed(1)), perStride: perStep, left: byFoot('L'), right: byFoot('R') });
  }

  // timing
  if (ctx.feetVisible) {
    push(summarise('ground_contact_time', 'ms', steps.map((s) => ({ foot: s.foot, v: s.toMs - s.fsMs })), 0));
    const flight: PerStep[] = pairs.map(([a, b]) => ({ foot: a.foot, v: Math.max(0, b.fsMs - a.toMs) }));
    push(summarise('flight_time', 'ms', flight, 0));
    // swing time: toe-off to the next strike of the same foot (Ochy validates this, not flight time)
    push(summarise('swing_time', 'ms', strides.map(([a, b]) => ({ foot: a.foot, v: b.fsMs - a.toMs })), 0));
    const duty: PerStep[] = strides.map(([a, b]) => ({ foot: a.foot, v: ((a.toMs - a.fsMs) / (b.fsMs - a.fsMs)) * 100 }));
    push(summarise('duty_factor', '%', duty, 1));
  }

  // foot strike angle: heel->toe vs ground at strike, minus the same foot's angle at midstance (foot flat)
  if (ctx.feetVisible) {
    const fsa: PerStep[] = steps.map((s) => {
      const L = lim(s.foot);
      const atStrike = footAngle(P(E[L.heel], s.fsIdx), P(E[L.toe], s.fsIdx));
      const ms = midstanceIdx(sig, s.fsIdx, s.toIdx);
      const flat = footAngle(P(A[L.heel], ms), P(A[L.toe], ms));
      return { foot: s.foot, v: atStrike - flat };
    });
    const m = summarise('foot_strike_angle', 'deg', fsa, 1);
    if (m) {
      out.push(m);
      const cls = footStrikeClass(m.value);
      const counts = { rearfoot: 0, midfoot: 0, forefoot: 0 };
      for (const p of fsa) if (Number.isFinite(p.v)) counts[footStrikeClass(p.v)]++;
      const n = counts.rearfoot + counts.midfoot + counts.forefoot;
      out.push({
        key: 'foot_strike_pattern',
        unit: 'class',
        value: cls === 'rearfoot' ? 2 : cls === 'midfoot' ? 1 : 0,
        label: cls,
        perStride: [],
        extra: {
          rearfoot_pct: Math.round((counts.rearfoot / n) * 100),
          midfoot_pct: Math.round((counts.midfoot / n) * 100),
          forefoot_pct: Math.round((counts.forefoot / n) * 100),
        },
      });
    }
  }

  // at foot strike
  push(
    summarise(
      'overstride_shank_angle',
      'deg',
      steps.map((s) => ({ foot: s.foot, v: shankAngle(P(R[lim(s.foot).knee], s.fsIdx), P(R[lim(s.foot).ankle], s.fsIdx)) })),
      1,
    ),
  );
  push(
    summarise(
      'overstride_distance',
      'ratio',
      steps.map((s) => {
        const hip = midP(E[KP.L_HIP], E[KP.R_HIP], s.fsIdx);
        return { foot: s.foot, v: (at(E[lim(s.foot).ankle].x, s.fsIdx) - hip.x) / sig.legPx };
      }),
      3,
    ),
  );
  const kneeAt = (s: Side, f: number) => kneeFlexion(P(A[lim(s).hip], f), P(A[lim(s).knee], f), P(A[lim(s).ankle], f));
  // the knee angle has a sharp minimum near touchdown that any low-pass filter rounds off,
  // so single-instant values at contact use the unfiltered tracks; the median over strides removes the jitter
  const kneeAtE = (s: Side, f: number) => kneeFlexion(P(R[lim(s).hip], f), P(R[lim(s).knee], f), P(R[lim(s).ankle], f));
  push(summarise('knee_flexion_contact', 'deg', steps.map((s) => ({ foot: s.foot, v: kneeAtE(s.foot, s.fsIdx) })), 1));
  push(
    summarise(
      'knee_flexion_stance_peak',
      'deg',
      steps.map((s) => {
        let pk = -Infinity;
        for (let i = Math.ceil(s.fsIdx); i <= Math.floor(s.toIdx); i++) pk = Math.max(pk, kneeAt(s.foot, i));
        return { foot: s.foot, v: Number.isFinite(pk) ? pk : NaN };
      }),
      1,
    ),
  );

  // Ochy's "back knee" item: knee flexion of the trailing (opposite) leg at foot strike
  push(
    summarise(
      'rear_knee_flexion_strike',
      'deg',
      steps.map((s) => ({ foot: s.foot, v: kneeAt(s.foot === 'L' ? 'R' : 'L', s.fsIdx) })),
      1,
    ),
  );

  // Ochy's "head position": ear-to-nose line against horizontal, averaged over the stride; positive = chin down
  {
    const head: PerStep[] = strides.map(([a, b]) => {
      const vals: number[] = [];
      for (let i = Math.ceil(a.fsIdx); i <= Math.floor(b.fsIdx); i++) {
        const ear = Number.isFinite(A[7].y[i]) ? P(A[7], i) : P(A[8], i);
        const nose = P(A[KP.NOSE], i);
        if (Number.isFinite(ear.x + ear.y + nose.x + nose.y) && Math.abs(nose.x - ear.x) > 1)
          vals.push((Math.atan2(ear.y - nose.y, Math.abs(nose.x - ear.x)) * 180) / Math.PI);
      }
      return { foot: a.foot, v: mean(vals) };
    });
    push(summarise('head_angle', 'deg', head, 1));
  }

  // at toe-off
  push(
    summarise(
      'hip_extension_toeoff',
      'deg',
      steps.map((s) => {
        const sh = midP(A[KP.L_SHOULDER], A[KP.R_SHOULDER], s.toIdx);
        const hp = midP(A[KP.L_HIP], A[KP.R_HIP], s.toIdx);
        return { foot: s.foot, v: hipExtension(sh, hp, P(A[lim(s.foot).knee], s.toIdx)) };
      }),
      1,
    ),
  );

  // over the stride
  push(
    summarise(
      'trunk_lean',
      'deg',
      strides.map(([a, b]) => {
        const vals: number[] = [];
        for (let i = Math.ceil(a.fsIdx); i <= Math.floor(b.fsIdx); i++)
          vals.push(trunkLean(midP(A[KP.L_HIP], A[KP.R_HIP], i), midP(A[KP.L_SHOULDER], A[KP.R_SHOULDER], i)));
        return { foot: a.foot, v: mean(vals) };
      }),
      1,
    ),
  );

  // vertical oscillation per step: peak-to-peak midHip height, px -> cm
  {
    const vo: PerStep[] = pairs.map(([a, b]) => {
      let lo = Infinity,
        hi = -Infinity;
      for (let i = Math.ceil(a.fsIdx); i <= Math.floor(b.fsIdx); i++) {
        const y = (A[KP.L_HIP].y[i] + A[KP.R_HIP].y[i]) / 2;
        if (!Number.isFinite(y)) continue;
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
      return { foot: a.foot, v: hi > lo ? (hi - lo) * sig.mPerPx * 100 : NaN };
    });
    const m = summarise('vertical_oscillation', 'cm', vo, 1);
    if (m) {
      m.extra = { pct_height: Number(((m.value / ctx.heightCm) * 100).toFixed(1)) };
      out.push(m);
    }
  }

  // heel kick: max knee flexion in swing (toe-off to next same-foot strike)
  push(
    summarise(
      'heel_kick',
      'deg',
      strides.map(([a, b]) => {
        let pk = -Infinity;
        for (let i = Math.ceil(a.toIdx); i <= Math.floor(b.fsIdx); i++) pk = Math.max(pk, kneeAt(a.foot, i));
        return { foot: a.foot, v: Number.isFinite(pk) ? pk : NaN };
      }),
      1,
    ),
  );

  // arm carriage: mean elbow angle per stride and side
  {
    const arm: PerStep[] = [];
    for (const [a, b] of strides) {
      for (const side of ['L', 'R'] as const) {
        const sh = side === 'L' ? KP.L_SHOULDER : KP.R_SHOULDER;
        const el = side === 'L' ? KP.L_ELBOW : KP.R_ELBOW;
        const wr = side === 'L' ? KP.L_WRIST : KP.R_WRIST;
        const vals: number[] = [];
        for (let i = Math.ceil(a.fsIdx); i <= Math.floor(b.fsIdx); i++) vals.push(jointAngle(P(A[sh], i), P(A[el], i), P(A[wr], i)));
        arm.push({ foot: side, v: mean(vals) });
      }
    }
    push(summarise('arm_carriage', 'deg', arm, 1));
  }

  // speed and step length
  let speedMs = NaN;
  if (surface === 'treadmill') {
    if (ctx.speedKmh && ctx.speedKmh > 0) speedMs = ctx.speedKmh / 3.6;
  } else {
    const hx = A[KP.L_HIP].x.map((x, i) => (x + A[KP.R_HIP].x[i]) / 2);
    const vels: number[] = [];
    for (let i = 1; i < hx.length; i++) vels.push(((hx[i] - hx[i - 1]) * sig.fs) * sig.mPerPx);
    speedMs = median(vels);
    if (!(speedMs > 0.5)) speedMs = ctx.speedKmh ? ctx.speedKmh / 3.6 : NaN;
  }
  if (Number.isFinite(speedMs)) {
    out.push({ key: 'speed', unit: 'km/h', value: Number((speedMs * 3.6).toFixed(1)), perStride: [], extra: { estimated: surface === 'overground' ? 1 : 0 } });
    if (stepTimes.length)
      out.push({ key: 'step_length', unit: 'm', value: Number((speedMs * (mean(stepTimes) / 1000)).toFixed(2)), perStride: stepTimes.map((d) => Number((speedMs * (d / 1000)).toFixed(2))) });
  }

  return out;
}
