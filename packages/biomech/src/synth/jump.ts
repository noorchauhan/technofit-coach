/**
 * Synthetic long and triple jumper seen by a fixed side-on camera, with exact answers. The body's centre moves
 * under gravity in flight; planted feet stand still; knees come from two-link geometry.
 */
import type { Frame, Pt, Side } from '../keypoints';
import type { ContactRole, JumpContact, JumpEvent } from '../jumps/types';

export type SynthJumpOptions = {
  event?: JumpEvent;
  fps?: number;
  direction?: 1 | -1;
  pxPerM?: number;
  heightM?: number;
  noisePx?: number;
  seed?: number;
  /** video plays this many times slower than life */
  slowMotion?: number;
  /** run-up steps in view before the first take-off contact */
  approachSteps?: number;
  approachSpeed?: number;
};

export type SynthJumpTruth = {
  contacts: (JumpContact & { x: number; vx: number; vy: number })[];
  speeds: Partial<Record<ContactRole, { vx: number; vy: number }>>;
  mPerPx: number;
};

const G = 9.81;

type Plan = { role: ContactRole; foot: Side; dur: number; vx: number; vy: number };

export function synthJump(o: SynthJumpOptions = {}): { frames: Frame[]; width: number; height: number; truth: SynthJumpTruth } {
  const event = o.event ?? 'long_jump';
  const fps = o.fps ?? 120;
  const dir = o.direction ?? 1;
  const ppm = o.pxPerM ?? 100;
  const H = o.heightM ?? 1.75;
  const slow = o.slowMotion ?? 1;
  const v0 = o.approachSpeed ?? 8;
  let s = o.seed ?? 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const noise = () => (o.noisePx ? o.noisePx * Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd()) : 0);

  // ---- plan: contacts with the velocity each one sends the body off with
  const n = o.approachSteps ?? 3;
  const board: Side = 'L';
  const other = (f: Side): Side => (f === 'L' ? 'R' : 'L');
  const plan: Plan[] = [];
  for (let i = 0; i < n; i++) plan.push({ role: 'approach', foot: (n - i) % 2 ? other(board) : board, dur: 0.105, vx: v0, vy: 0.55 });
  if (event === 'long_jump') plan.push({ role: 'jump', foot: board, dur: 0.13, vx: v0 * 0.9, vy: 2.9 });
  else
    plan.push(
      { role: 'hop', foot: board, dur: 0.135, vx: v0 * 0.94, vy: 2.2 },
      { role: 'step', foot: board, dur: 0.17, vx: v0 * 0.84, vy: 1.6 },
      { role: 'jump', foot: other(board), dur: 0.18, vx: v0 * 0.74, vy: 2.3 },
    );

  // ---- centre of the hips: ballistic in flight, smooth on the ground
  const hTd = 0.5 * H,
    hTo = 0.525 * H;
  type Seg = { t0: number; t1: number; pos: (t: number) => [number, number] };
  const segs: Seg[] = [];
  const contacts: SynthJumpTruth['contacts'] = [];
  let t = 0,
    x = 0,
    vxIn = v0;
  const fall = (vy: number, from: number, to: number) => (vy + Math.sqrt(vy * vy + 2 * G * (from - to))) / G;
  const flight = (vx: number, vy: number, dur: number, y0: number) => {
    const T0 = t,
      X0 = x;
    segs.push({ t0: T0, t1: T0 + dur, pos: (q) => [X0 + vx * (q - T0), y0 + vy * (q - T0) - (G / 2) * (q - T0) ** 2] });
    t += dur;
    x += vx * dur;
  };
  const lead = fall(0.55, hTo, hTd);
  flight(v0, 0.55, lead, hTo);
  let vyIn = 0.55 - G * lead;
  for (const p of plan) {
    const T0 = t,
      X0 = x,
      D = p.dur,
      vi = vxIn,
      wi = vyIn;
    const adv = ((vi + p.vx) / 2) * D;
    segs.push({
      t0: T0,
      t1: T0 + D,
      pos: (q) => {
        const u = (q - T0) / D;
        const h00 = 2 * u ** 3 - 3 * u * u + 1,
          h10 = u ** 3 - 2 * u * u + u,
          h01 = -2 * u ** 3 + 3 * u * u,
          h11 = u ** 3 - u * u;
        return [X0 + vi * (q - T0) + ((p.vx - vi) * (q - T0) ** 2) / (2 * D), h00 * hTd + h10 * D * wi + h01 * hTo + h11 * D * p.vy];
      },
    });
    contacts.push({ role: p.role, foot: p.foot, tdMs: T0 * 1000 * slow, toMs: (T0 + D) * 1000 * slow, x: X0 + adv * 0.45, vx: p.vx, vy: p.vy });
    t += D;
    x += adv;
    const last = p === plan[plan.length - 1];
    const yEnd = last ? 0.34 * H : hTd;
    const d = fall(p.vy, hTo, yEnd);
    flight(p.vx, p.vy, d, hTo);
    vyIn = p.vy - G * d;
    vxIn = p.vx;
  }
  const reach = 0.42;
  const tl = t;
  contacts.push({ role: 'landing', foot: 'L', tdMs: tl * 1000 * slow, toMs: tl * 1000 * slow, x: x + reach, vx: 0, vy: 0 });
  {
    // sits forward over the feet and stops
    const X0 = x,
      vx = vxIn;
    segs.push({ t0: tl, t1: tl + 0.6, pos: (q) => [X0 + Math.min(reach + 0.1, ((1 - Math.exp(-(q - tl) * 7)) * vx) / 7), 0.34 * H - 0.05 * H * Math.min(1, (q - tl) * 5)] });
  }
  const tEnd = tl + 0.5;
  const hip = (q: number) => (segs.find((g) => q <= g.t1) ?? segs[segs.length - 1]).pos(q);

  // ---- feet: still while planted, a smooth swing between plants
  type Plant = { t0: number; t1: number; x: number };
  const plants: Record<Side, Plant[]> = { L: [], R: [] };
  for (const c of contacts)
    if (c.role === 'landing') {
      plants.L.push({ t0: tl, t1: tEnd + 1, x: c.x });
      plants.R.push({ t0: tl + 0.004, t1: tEnd + 1, x: c.x + 0.05 });
    } else plants[c.foot].push({ t0: c.tdMs / 1000 / slow, t1: c.toMs / 1000 / slow, x: c.x });
  const foot = (f: Side, q: number) => {
    const list = plants[f];
    const on = list.find((p) => q >= p.t0 && q <= p.t1);
    const heelUp = (p: Plant) => (p.t1 > tEnd ? 0 : Math.max(0, (q - p.t0) / (p.t1 - p.t0) - 0.5) * 0.24);
    if (on) return { toe: [on.x + 0.08, 0.02], heel: [on.x - 0.14 + heelUp(on) * 0.25, 0.03 + heelUp(on)] };
    const next = list.find((p) => p.t0 > q);
    const prev = [...list].reverse().find((p) => p.t1 < q);
    const [hx, hy] = hip(q);
    const a = prev ? { t: prev.t1, x: prev.x, y: 0.12 } : { t: -0.25, x: hip(0)[0] - 0.9, y: 0.4 };
    const b = next ?? { t0: tEnd, x: hx };
    const u = Math.min(1, Math.max(0, (q - a.t) / (b.t0 - a.t)));
    const e = u * u * (3 - 2 * u);
    const fx = a.x + (b.x - a.x) * e;
    // feet come down to the sand at about the speed the body falls
    const lift = Math.sin(Math.PI * (next && next.t1 > tEnd && u > 0.5 ? 0.5 + 0.5 * (2 * u - 1) ** 1.8 : u));
    const up = lift * Math.max(0.35, hy - 0.45);
    return { toe: [fx + 0.08, 0.02 + 0.97 * up], heel: [fx - 0.14, 0.03 + a.y * (1 - u) ** 2 + 1.1 * up] };
  };

  const thigh = 0.245 * H,
    shank = 0.246 * H;
  const span = hip(tEnd)[0] + 3;
  const width = Math.round(span * ppm),
    height = Math.round(width * 0.5625);
  const groundY = height * 0.8;
  const toPx = (X: number, Y: number): Pt => ({ x: (dir === 1 ? (X + 1.5) * ppm : width - (X + 1.5) * ppm) + noise(), y: groundY - Y * ppm + noise(), v: 0.95 });

  const frames: Frame[] = [];
  const total = Math.floor(tEnd * slow * fps);
  for (let i = 0; i <= total; i++) {
    const tv = i / fps;
    const q = tv / slow;
    const [hx, hy] = hip(q);
    const pts: Pt[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0 }));
    const sh = [hx + 0.04, hy + 0.288 * H];
    const put = (k: number, X: number, Y: number) => (pts[k] = toPx(X, Y));
    put(0, sh[0] + 0.08, sh[1] + 0.13 * H);
    for (const [k, off] of [[11, 0.02], [12, -0.02]] as const) put(k, sh[0] + off, sh[1]);
    const sw = Math.sin(q * 9) * 0.3;
    for (const [e, w, sgn] of [[13, 15, 1], [14, 16, -1]] as const) {
      put(e, sh[0] + sgn * sw * 0.5, sh[1] - 0.16 * H);
      put(w, sh[0] + sgn * sw + 0.1, sh[1] - 0.2 * H);
    }
    put(23, hx + 0.02, hy);
    put(24, hx - 0.02, hy);
    for (const f of ['L', 'R'] as const) {
      const { toe, heel } = foot(f, q);
      const k = f === 'L' ? 0 : 1;
      const ank = [heel[0] + 0.05, heel[1] + 0.05];
      const dx = ank[0] - hx,
        dy = ank[1] - hy;
      const d = Math.min(Math.hypot(dx, dy), thigh + shank - 1e-4);
      const base = Math.atan2(dy, dx);
      const c = (thigh * thigh + d * d - shank * shank) / (2 * thigh * d);
      const ang = base + Math.acos(Math.max(-1, Math.min(1, c))); // knee bends forward
      put(25 + k, hx + thigh * Math.cos(ang), hy + thigh * Math.sin(ang));
      put(27 + k, ank[0], ank[1]);
      put(29 + k, heel[0], heel[1]);
      put(31 + k, toe[0], toe[1]);
    }
    frames.push({ tMs: tv * 1000, pts });
  }
  const speeds: SynthJumpTruth['speeds'] = {};
  for (const c of contacts) if (c.role !== 'landing') speeds[c.role] = { vx: c.vx, vy: c.vy };
  return { frames, width, height, truth: { contacts, speeds, mPerPx: 1 / ppm } };
}
