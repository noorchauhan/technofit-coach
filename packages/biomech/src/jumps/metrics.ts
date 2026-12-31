/** Jump measures. Geometry only: no ranges and no judgement here (jumps/bands.ts does that). */
import { DEG, jointAngle, trunkLean } from './geometry';
import { KP, leg, type Side } from '../keypoints';
import { midAt, ptAt } from '../normalise';
import { fitFlight, medianIn, type JumpSignals } from './contacts';
import type { JumpContact, JumpEvent } from './types';

export type JumpMetricKind = 'time' | 'distance' | 'share' | 'speed' | 'speed_ratio' | 'angle';
export type RawJumpMetric = { key: string; value: number; unit: string; kind: JumpMetricKind };

export type MeasureInput = {
  js: JumpSignals;
  event: JumpEvent;
  contacts: JumpContact[];
  mPerPx: number;
  slow: number;
  /** take-off line in the forward axis of the signals */
  boardX: number | null;
};

export function jumpMetrics(o: MeasureInput): RawJumpMetric[] {
  const { js, event, contacts, mPerPx, slow } = o;
  const { sig } = js;
  const at = (ms: number) => ((ms - sig.t[0]) * sig.fs) / 1000;
  const out: RawJumpMetric[] = [];
  const add = (key: string, value: number, unit: string, kind: JumpMetricKind, d = 1) => {
    if (Number.isFinite(value)) out.push({ key, value: Number(value.toFixed(d)), unit, kind });
  };
  const gPx = 9.81 / mPerPx / slow ** 2; // fall in pixels per video second squared
  const c = contacts.map((k) => ({ ...k, a: at(k.tdMs), b: at(k.toMs) }));
  const first = c.findIndex((k) => k.role !== 'approach');
  const phases = c.slice(first, -1);
  const landing = c[c.length - 1];
  // the rearmost heel as the feet break the sand
  const lx = (['L', 'R'] as Side[]).map((s) => medianIn(js.heel[s].x, landing.a, landing.a + 0.04 * sig.fs)).filter(Number.isFinite);
  const hipLand = medianIn(js.hip.x, landing.a, landing.a + 1);
  const ahead = lx.filter((x) => x > hipLand - 0.1 * sig.bodyPx);
  const landX = Math.min(...(ahead.length ? ahead : lx));
  const toeX = (k: (typeof c)[number]) => medianIn(js.toe[k.foot].x, k.a + (k.b - k.a) * 0.25, k.b - (k.b - k.a) * 0.25);
  const speed = (f: { vx: number } | null) => (f ? f.vx * mPerPx * slow : NaN);

  const boardToe = toeX(phases[0]);
  const total = (landX - boardToe) * mPerPx;
  add('jump_distance', total, 'm', 'distance', 2);
  if (o.boardX !== null) {
    add('board_gap', (o.boardX - boardToe) * mPerPx * 100, 'cm', 'distance', 0);
    add('jump_from_board', (landX - o.boardX) * mPerPx, 'm', 'distance', 2);
  }

  // run-up: body speed over the last steps in view, up to touch-down on the board
  const app = c.slice(0, first);
  const start = app.length ? app[Math.max(0, app.length - 2)].b : Math.max(0, phases[0].a - 0.25 * sig.fs);
  const ap = fitFlight(js, start, phases[0].a, 0);
  if (phases[0].a - start >= Math.max(3, 0.08 * sig.fs)) add('approach_speed', speed(ap), 'm/s', 'speed', 2);
  if (app.length >= 2) {
    const last = boardToe - toeX(app[app.length - 1]),
      pen = toeX(app[app.length - 1]) - toeX(app[app.length - 2]);
    add('last_step_length', last * mPerPx, 'm', 'distance', 2);
    if (pen > 0) add('last_step_ratio', (100 * last) / pen, '%', 'share', 0);
  }

  let vIn = ap?.vx ?? NaN;
  phases.forEach((k, i) => {
    const next = i + 1 < phases.length ? phases[i + 1] : landing;
    const f = fitFlight(js, k.b, next.a, gPx);
    const p = event === 'long_jump' ? 'lj' : `tj_${k.role}`;
    add(`${p}_contact_time`, (k.toMs - k.tdMs) / slow, 'ms', 'time', 0);
    add(`${p}_flight_time`, (next.tdMs - k.toMs) / slow, 'ms', 'time', 0);
    const angle = f ? Math.atan2(f.vy, f.vx) * DEG : NaN;
    if (event === 'long_jump') {
      add('takeoff_speed', speed(f), 'm/s', 'speed', 2);
      add('takeoff_angle', angle, 'deg', 'angle', 1);
      add('takeoff_vertical_speed', f ? f.vy * mPerPx * slow : NaN, 'm/s', 'speed', 2);
    } else {
      const dist = ((next === landing ? landX : toeX(next)) - toeX(k)) * mPerPx;
      add(`${p}_distance`, dist, 'm', 'distance', 2);
      add(`${p}_pct`, (100 * dist) / total, '%', 'share', 1);
      add(`${p}_speed`, speed(f), 'm/s', 'speed', 2);
      add(`${p}_angle`, angle, 'deg', 'angle', 1);
    }
    if (f && vIn > 0 && (i > 0 || app.length)) add(`${p}_speed_kept`, (100 * f.vx) / vIn, '%', 'speed_ratio', 0);
    if (f) vIn = f.vx;

    // body position on the take-off leg
    const L = leg(k.foot);
    const bend = (i2: number) => 180 - jointAngle(ptAt(sig.evt[L.hip], i2), ptAt(sig.evt[L.knee], i2), ptAt(sig.evt[L.ankle], i2));
    const i0 = Math.max(0, Math.round(k.a)),
      i1 = Math.min(sig.n - 1, Math.round(k.b));
    const bends: number[] = [];
    for (let q = i0; q <= i1; q++) if (Number.isFinite(bend(q))) bends.push(bend(q));
    if (bends.length) add(`${p}_knee_bend_max`, Math.max(...bends), 'deg', 'angle', 0);
    if (event === 'long_jump') {
      add('lj_knee_bend_touchdown', bend(i0), 'deg', 'angle', 0);
      add('lj_plant_ahead', (toeX(k) - js.hip.x[i0]) * mPerPx * 100, 'cm', 'distance', 0);
    }
    add(
      `${p}_trunk_lean`,
      trunkLean(midAt(sig.evt[KP.L_HIP], sig.evt[KP.R_HIP], i1), midAt(sig.evt[KP.L_SHOULDER], sig.evt[KP.R_SHOULDER], i1)),
      'deg',
      'angle',
      0,
    );
  });
  add('landing_reach', (landX - hipLand) * mPerPx * 100, 'cm', 'distance', 0);
  return out;
}
