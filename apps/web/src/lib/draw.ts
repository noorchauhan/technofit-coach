/**
 * Canvas skeleton drawing. Colours are read from the design tokens at draw time.
 *
 * Design: a clean "telemetry" figure rather than the raw landmark mesh.
 *  - Sizes follow the runner, not the canvas: a runner far from the camera gets a finer figure.
 *  - Every segment has an ink casing under a coloured core, so it reads on bright and dark video alike.
 *  - Joints are ring nodes (ink centre, coloured ring); hips, knees and ankles are the largest.
 *  - The trunk is one spine line (mid-shoulder to mid-hip) with thin shoulder and hip bars, and a neck to the head.
 *  - The side facing the camera is volt; the far side is chalk, thinner and faded, drawn underneath.
 *  - Feet are ankle → heel → toe; the toe-heel line shows the foot angle at a glance.
 *  - Annotations (knee flexion, shank angle, frame label) sit in ink pills with mono text.
 */
import { KP, type Pt } from '@stridewise/biomech';

/** Full MediaPipe-style list, kept for callers that need every pair (labelling tools). */
export const CONNECTIONS: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
];

export function token(name: string, fallback = ''): string {
  if (typeof document === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export type DrawOpts = {
  nearSide?: 'L' | 'R'; // the side facing the camera is drawn bright, the far side faded
  highlightLeg?: 'L' | 'R';
  annotateShank?: 'L' | 'R';
  /** Show the knee flexion arc on this leg (side view). */
  annotateKnee?: 'L' | 'R';
  label?: string;
  /** Small volt dot in the label pill, for the live preview. */
  live?: boolean;
  /** Core stroke width in canvas pixels; by default it follows the runner's size. */
  lineWidth?: number;
};

type Side = 'L' | 'R';
const LIMBS: Record<Side, { arm: number[]; leg: number[]; foot: number[] }> = {
  L: { arm: [KP.L_SHOULDER, KP.L_ELBOW, KP.L_WRIST], leg: [KP.L_HIP, KP.L_KNEE, KP.L_ANKLE], foot: [KP.L_ANKLE, KP.L_HEEL, KP.L_TOE] },
  R: { arm: [KP.R_SHOULDER, KP.R_ELBOW, KP.R_WRIST], leg: [KP.R_HIP, KP.R_KNEE, KP.R_ANKLE], foot: [KP.R_ANKLE, KP.R_HEEL, KP.R_TOE] },
};
const MAJOR = new Set<number>([KP.L_HIP, KP.R_HIP, KP.L_KNEE, KP.R_KNEE, KP.L_ANKLE, KP.R_ANKLE]);
const MINOR_FOOT = new Set<number>([KP.L_HEEL, KP.R_HEEL, KP.L_TOE, KP.R_TOE]);

const VIS_MIN = 0.3; // below this a point is not drawn
const VIS_SURE = 0.6; // between VIS_MIN and this a point is drawn faded and dashed

const ok = (p: Pt | undefined): p is Pt => !!p && p.v >= VIS_MIN && Number.isFinite(p.x) && Number.isFinite(p.y);
const midOf = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) });

/**
 * Which side faces the camera, from mean visibility of the leg points over a set of frames.
 * The occluded leg reports lower visibility. Returns undefined when the two are too close to call.
 */
export function nearSideOf(frames: (Pt[] | null | undefined)[]): Side | undefined {
  let l = 0,
    r = 0,
    n = 0;
  const L = [KP.L_HIP, KP.L_KNEE, KP.L_ANKLE, KP.L_HEEL, KP.L_TOE];
  const R = [KP.R_HIP, KP.R_KNEE, KP.R_ANKLE, KP.R_HEEL, KP.R_TOE];
  for (const pts of frames) {
    if (!pts || pts.length < 33) continue;
    for (let i = 0; i < L.length; i++) {
      l += pts[L[i]]?.v ?? 0;
      r += pts[R[i]]?.v ?? 0;
    }
    n++;
  }
  if (!n) return undefined;
  const d = (l - r) / (n * L.length);
  return Math.abs(d) < 0.04 ? undefined : d > 0 ? 'L' : 'R';
}

/** Core stroke width that follows the runner's height in the frame, with a floor tied to the canvas. */
function unitFor(ctx: CanvasRenderingContext2D, pts: Pt[]): number {
  let lo = Infinity,
    hi = -Infinity;
  for (const i of [KP.NOSE, KP.L_SHOULDER, KP.R_SHOULDER, KP.L_ANKLE, KP.R_ANKLE, KP.L_HEEL, KP.R_HEEL, KP.L_TOE, KP.R_TOE]) {
    const p = pts[i];
    if (!ok(p)) continue;
    lo = Math.min(lo, p.y);
    hi = Math.max(hi, p.y);
  }
  const span = Number.isFinite(hi - lo) ? hi - lo : 0;
  // the trunk still gives a size when the feet or head are out of frame (trunk is about 0.3 of height)
  const ls = pts[KP.L_SHOULDER], rs = pts[KP.R_SHOULDER], lh = pts[KP.L_HIP], rh = pts[KP.R_HIP];
  const sh = ok(ls) ? ls : ok(rs) ? rs : undefined;
  const hp = ok(lh) ? lh : ok(rh) ? rh : undefined;
  const trunk = sh && hp ? Math.hypot(sh.x - hp.x, sh.y - hp.y) : 0;
  const body = Math.max(span, trunk / 0.3) || ctx.canvas.height * 0.6;
  const floor = Math.max(2, ctx.canvas.width / 360);
  return Math.min(Math.max(body * 0.0075, floor), Math.max(ctx.canvas.width, ctx.canvas.height) / 110);
}

function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, c: { ink: string; chalk: string; volt: string }, dot = false, align: 'left' | 'center' = 'left') {
  ctx.save();
  ctx.font = `500 ${Math.round(size)}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.textBaseline = 'middle';
  const padX = size * 0.6,
    h = size * 1.7,
    dotR = size * 0.28,
    dotGap = dot ? dotR * 2 + size * 0.45 : 0;
  const w = ctx.measureText(text).width + padX * 2 + dotGap;
  let left = align === 'center' ? x - w / 2 : x;
  left = Math.max(2, Math.min(left, ctx.canvas.width - w - 2));
  const top = Math.max(2, Math.min(y - h / 2, ctx.canvas.height - h - 2));
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = c.ink;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(left, top, w, h, h / 2);
  else ctx.rect(left, top, w, h);
  ctx.fill();
  ctx.globalAlpha = 1;
  if (dot) {
    ctx.fillStyle = c.volt;
    ctx.beginPath();
    ctx.arc(left + padX + dotR, top + h / 2, dotR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = c.chalk;
  ctx.fillText(text, left + padX + dotGap, top + h / 2 + size * 0.04);
  ctx.restore();
}

/** Arc between two rays from a vertex, plus a pill with the value. */
type Spot = { x: number; y: number };
/** Annotation text size: readable once the canvas is scaled down to the stage width. */
const labelSize = (ctx: CanvasRenderingContext2D) => Math.max(14, Math.min(ctx.canvas.width, ctx.canvas.height) / 40);
function angleCallout(ctx: CanvasRenderingContext2D, v: Pt, a: Pt, b: Pt, r: number, text: string, u: number, c: { ink: string; chalk: string; volt: string }, place: (cands: Spot[]) => Spot) {
  const angA = Math.atan2(a.y - v.y, a.x - v.x);
  const angB = Math.atan2(b.y - v.y, b.x - v.x);
  let d = angB - angA;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  ctx.save();
  // translucent wedge, then a fine arc edge
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = c.volt;
  ctx.beginPath();
  ctx.moveTo(v.x, v.y);
  ctx.arc(v.x, v.y, r, angA, angA + d, d < 0);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = c.volt;
  ctx.lineWidth = Math.max(1.5, u * 0.45);
  ctx.beginPath();
  ctx.arc(v.x, v.y, r, angA, angA + d, d < 0);
  ctx.stroke();
  ctx.restore();
  // label beside the arc, on the side the arc opens to, level with it: never on top of a limb
  const mid = angA + d / 2;
  const size = Math.min(labelSize(ctx), Math.max(12, u * 2.6));
  ctx.save();
  ctx.font = `500 ${Math.round(size)}px "IBM Plex Mono", ui-monospace, monospace`;
  const tw = ctx.measureText(text).width + size * 1.2;
  ctx.restore();
  const dx = Math.max(r * Math.abs(Math.cos(mid)), u * 4) + u * 4 + tw / 2;
  const ly = v.y + Math.sin(mid) * r * 0.6;
  const at = place([
    { x: v.x + dx, y: ly },
    { x: v.x - dx, y: ly },
    { x: v.x + dx, y: v.y - size * 2.2 },
    { x: v.x - dx, y: v.y - size * 2.2 },
  ]);
  // hairline leader from the arc to its label
  ctx.save();
  ctx.strokeStyle = c.chalk;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = Math.max(1, u * 0.3);
  ctx.beginPath();
  ctx.moveTo(v.x + Math.cos(mid) * r, v.y + Math.sin(mid) * r);
  ctx.lineTo(at.x - Math.sign(at.x - v.x) * (tw / 2), at.y);
  ctx.stroke();
  ctx.restore();
  pill(ctx, text, at.x, at.y, size, c, false, 'center');
}

export function drawSkeleton(ctx: CanvasRenderingContext2D, pts: Pt[] | null | undefined, opts: DrawOpts = {}) {
  const c = { volt: token('--volt', 'yellowgreen'), chalk: token('--chalk', 'white'), ink: token('--ink', 'black') };
  if (!pts || pts.length < 33) {
    if (opts.label) pill(ctx, opts.label, ctx.canvas.width * 0.025, ctx.canvas.height * 0.06, labelSize(ctx), c, opts.live);
    return;
  }
  const u = opts.lineWidth ?? unitFor(ctx, pts);
  const near = opts.nearSide;
  // pick the label spot farthest from the figure (and from labels already placed), inside the frame
  const taken: Spot[] = [];
  const samples: Spot[] = [];
  for (const [a, b] of CONNECTIONS) {
    const pa = pts[a], pb = pts[b];
    if (!ok(pa) || !ok(pb)) continue;
    for (let t = 0; t <= 1; t += 0.125) samples.push({ x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t });
  }
  const place = (cands: Spot[]): Spot => {
    let best = cands[0], bestD = -1;
    for (const q of cands) {
      if (q.x < 0 || q.x > ctx.canvas.width || q.y < 0 || q.y > ctx.canvas.height) continue;
      let d = Infinity;
      for (const s2 of samples) d = Math.min(d, Math.hypot(s2.x - q.x, s2.y - q.y));
      for (const s2 of taken) d = Math.min(d, Math.hypot(s2.x - q.x, s2.y - q.y) * 0.5);
      if (d > bestD) { bestD = d; best = q; }
    }
    taken.push(best);
    return best;
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const style = (side: Side | null) => {
    const hi = !!opts.highlightLeg && side === opts.highlightLeg;
    const far = !!near && !!side && side !== near && !hi; // a highlighted leg is never faded
    // unknown camera side: left volt, right chalk, both full strength, so the legs can still be told apart
    const color = far || (!near && side === 'R') ? c.chalk : c.volt;
    return { far, color, w: far ? u * 0.75 : hi ? u * 1.25 : u, alpha: far ? 0.55 : 1 };
  };

  /** Polyline with casing. Segments touching an unsure point are faded and dashed. */
  const path = (ids: (number | Pt)[], side: Side | null) => {
    const s = style(side);
    const P = ids.map((i) => (typeof i === 'number' ? pts[i] : i));
    for (let k = 0; k < P.length - 1; k++) {
      const a = P[k],
        b = P[k + 1];
      if (!ok(a) || !ok(b)) continue;
      const unsure = Math.min(a.v, b.v) < VIS_SURE;
      // casing
      ctx.globalAlpha = s.alpha * (unsure ? 0.35 : 0.6);
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = s.w + Math.max(2, u * 0.9);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      // core
      ctx.globalAlpha = s.alpha * (unsure ? 0.6 : 1);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.w;
      ctx.setLineDash(unsure ? [s.w * 1.6, s.w * 1.8] : []);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  };

  const node = (i: number, side: Side | null) => {
    const p = pts[i];
    if (!ok(p)) return;
    const s = style(side);
    const r = MAJOR.has(i) ? u * 1.55 : MINOR_FOOT.has(i) ? u * 0.85 : u * 1.15;
    const rr = s.far ? r * 0.8 : r;
    ctx.globalAlpha = s.alpha * (p.v < VIS_SURE ? 0.6 : 1);
    ctx.fillStyle = c.ink;
    ctx.beginPath();
    ctx.arc(p.x, p.y, rr + Math.max(1.5, u * 0.45), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
    ctx.fill();
    if (MAJOR.has(i) || !MINOR_FOOT.has(i)) {
      ctx.fillStyle = c.ink;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rr * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  // which side goes underneath: the far side when known; otherwise right then left
  const order: Side[] = near ? [near === 'L' ? 'R' : 'L', near] : ['R', 'L'];
  const ls = pts[KP.L_SHOULDER],
    rs = pts[KP.R_SHOULDER],
    lh = pts[KP.L_HIP],
    rh = pts[KP.R_HIP];
  const midSh = ok(ls) && ok(rs) ? midOf(ls, rs) : ok(ls) ? ls : ok(rs) ? rs : undefined;
  const midHip = ok(lh) && ok(rh) ? midOf(lh, rh) : ok(lh) ? lh : ok(rh) ? rh : undefined;

  // far limbs first
  path(LIMBS[order[0]].arm, order[0]);
  path(LIMBS[order[0]].leg, order[0]);
  path(LIMBS[order[0]].foot, order[0]);
  const o = (s: Side) => (s === 'L' ? 0 : 1);
  for (const i of [...LIMBS[order[0]].arm.slice(1), ...LIMBS[order[0]].leg.slice(1), KP.L_HEEL + o(order[0]), KP.L_TOE + o(order[0])]) node(i, order[0]);

  // trunk: shoulder bar, hip bar, spine, neck and head
  path([KP.L_SHOULDER, KP.R_SHOULDER], null);
  path([KP.L_HIP, KP.R_HIP], null);
  if (midSh && midHip) path([midSh, midHip], null);
  const nose = pts[KP.NOSE];
  const le = pts[7],
    re = pts[8];
  const head = ok(le) && ok(re) ? midOf(le, re) : ok(le) ? le : ok(re) ? re : ok(nose) ? nose : undefined;
  if (head && midSh) {
    const torso = midHip ? Math.hypot(midSh.x - midHip.x, midSh.y - midHip.y) : u * 30;
    const hr = Math.max(u * 2.6, torso * 0.13);
    // neck stops at the head ring
    const dx = midSh.x - head.x,
      dy = midSh.y - head.y,
      dl = Math.hypot(dx, dy) || 1;
    if (dl > hr) path([midSh, { x: head.x + (dx / dl) * hr, y: head.y + (dy / dl) * hr, v: head.v }], null);
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = u * 0.8 + Math.max(2, u * 0.9);
    ctx.beginPath();
    ctx.arc(head.x, head.y, hr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = c.volt;
    ctx.lineWidth = u * 0.8;
    ctx.beginPath();
    ctx.arc(head.x, head.y, hr, 0, Math.PI * 2);
    ctx.stroke();
    // facing tick toward the nose
    if (ok(nose) && Math.hypot(nose.x - head.x, nose.y - head.y) > hr * 0.25) {
      const a = Math.atan2(nose.y - head.y, nose.x - head.x);
      ctx.fillStyle = c.volt;
      ctx.beginPath();
      ctx.arc(head.x + Math.cos(a) * hr, head.y + Math.sin(a) * hr, u * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // far shoulder and hip sit on top of the trunk bars
  node(KP.L_SHOULDER + o(order[0]), order[0]);
  node(KP.L_HIP + o(order[0]), order[0]);
  // near limbs on top
  path(LIMBS[order[1]].arm, order[1]);
  path(LIMBS[order[1]].leg, order[1]);
  path(LIMBS[order[1]].foot, order[1]);
  for (const i of [...LIMBS[order[1]].arm, ...LIMBS[order[1]].leg, KP.L_HEEL + o(order[1]), KP.L_TOE + o(order[1])]) node(i, order[1]);

  // knee flexion callout
  if (opts.annotateKnee) {
    const [hi, ki, ai] = LIMBS[opts.annotateKnee].leg;
    const h = pts[hi],
      k = pts[ki],
      a = pts[ai];
    if (ok(h) && ok(k) && ok(a)) {
      const v1 = { x: h.x - k.x, y: h.y - k.y },
        v2 = { x: a.x - k.x, y: a.y - k.y };
      const cos = (v1.x * v2.x + v1.y * v2.y) / ((Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y)) || 1);
      const flex = 180 - (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
      // flexion is drawn as the bend away from straight: thigh line carried past the knee, arc to the shank
      const r = Math.min(Math.hypot(v1.x, v1.y), Math.hypot(v2.x, v2.y)) * 0.42;
      const l1 = Math.hypot(v1.x, v1.y) || 1;
      const ext = { x: k.x - (v1.x / l1) * r * 1.5, y: k.y - (v1.y / l1) * r * 1.5, v: 1 };
      ctx.save();
      ctx.strokeStyle = c.chalk;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = Math.max(1.5, u * 0.45);
      ctx.setLineDash([u * 1.8, u * 1.4]);
      ctx.beginPath();
      ctx.moveTo(k.x, k.y);
      ctx.lineTo(ext.x, ext.y);
      ctx.stroke();
      ctx.restore();
      angleCallout(ctx, k, ext, a, r, `knee ${Math.round(flex)}°`, u, c, place);
    }
  }

  // shank angle: plumb line through the ankle and the angle to the knee
  if (opts.annotateShank) {
    const k = pts[opts.annotateShank === 'L' ? KP.L_KNEE : KP.R_KNEE];
    const a = pts[opts.annotateShank === 'L' ? KP.L_ANKLE : KP.R_ANKLE];
    if (ok(k) && ok(a)) {
      const len = Math.hypot(k.x - a.x, k.y - a.y);
      const top = { x: a.x, y: a.y - len, v: 1 };
      ctx.save();
      ctx.strokeStyle = c.chalk;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = Math.max(1.5, u * 0.45);
      ctx.setLineDash([u * 1.8, u * 1.4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      ctx.restore();
      const deg = (Math.atan2(Math.abs(a.x - k.x), k.y > a.y ? 1e-6 : a.y - k.y) * 180) / Math.PI;
      angleCallout(ctx, a, top, k, len * 0.45, `shank ${Math.round(deg)}°`, u, c, place);
    }
  }

  if (opts.label) pill(ctx, opts.label, ctx.canvas.width * 0.025, ctx.canvas.height * 0.06, labelSize(ctx), c, opts.live);
  ctx.restore();
}

/** Ground line across the bottom of the runner's feet. */
export function drawGround(ctx: CanvasRenderingContext2D, y: number) {
  ctx.save();
  ctx.strokeStyle = token('--ink-muted', 'gray');
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ctx.canvas.width * 0.05, y);
  ctx.lineTo(ctx.canvas.width * 0.95, y);
  ctx.stroke();
  ctx.restore();
}

export function clearStage(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.fillStyle = token('--ink', 'black');
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}
