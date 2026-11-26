/**
 * Canvas drawing for the runner overlay. Colours are read from the design tokens at draw time.
 *
 * The engine measures from raw keypoints; this file only draws. Two looks:
 *
 *  'body' (default): a soft figure instead of a stick wireframe.
 *    - Limbs are tapered capsules (thicker at the hip and shoulder, finer towards hands and feet),
 *      filled with translucent volt and edged with a thin bright line and a faint glow.
 *    - The trunk is one rounded shape between shoulders and hips; the head a soft disc.
 *    - Only hip, knee and ankle get small joint dots: the points coaches read angles from.
 *    - The leg facing the camera is volt; the far leg a quiet chalk ghost behind it.
 *    - Optional extras: a fading foot path, a glow under the foot on the ground, and angle chips.
 *  'lines': the precise stick figure, for labelling and checking keypoints.
 *
 * Display smoothing (smoothAt) removes frame-to-frame jitter. It never feeds back into any measurement.
 */
import { KP, type Pt } from '@stridewise/biomech';

/** Full MediaPipe-style list of joined pairs. */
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

type Side = 'L' | 'R';
type Spot = { x: number; y: number };
type Colors = { volt: string; chalk: string; ink: string };

export type DrawOpts = {
  /** 'body' soft figure (default) or 'lines' precise stick figure */
  look?: 'body' | 'lines';
  nearSide?: Side; // the side facing the camera is drawn bright, the far side faded
  highlightLeg?: Side;
  annotateShank?: Side;
  /** Knee bend callout on this leg (side view). */
  annotateKnee?: Side;
  /** The foot on the ground in this frame: a soft contact glow under it. */
  contactFoot?: Side;
  /** Recent positions of the near foot, oldest first: drawn as a fading path. */
  trail?: Spot[];
  label?: string;
  /** Small volt dot in the label pill, for the live preview. */
  live?: boolean;
  /** Base stroke unit in canvas pixels; by default it follows the runner's size. */
  lineWidth?: number;
};

const L_SIDE = { sh: KP.L_SHOULDER, el: KP.L_ELBOW, wr: KP.L_WRIST, hip: KP.L_HIP, knee: KP.L_KNEE, ankle: KP.L_ANKLE, heel: KP.L_HEEL, toe: KP.L_TOE };
const R_SIDE = { sh: KP.R_SHOULDER, el: KP.R_ELBOW, wr: KP.R_WRIST, hip: KP.R_HIP, knee: KP.R_KNEE, ankle: KP.R_ANKLE, heel: KP.R_HEEL, toe: KP.R_TOE };
const SIDE = { L: L_SIDE, R: R_SIDE };

const VIS_MIN = 0.3; // below this a point is not drawn
const VIS_SURE = 0.6; // between VIS_MIN and this a point is drawn fainter

const ok = (p: Pt | undefined): p is Pt => !!p && p.v >= VIS_MIN && Number.isFinite(p.x) && Number.isFinite(p.y);
const midOf = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) });
const either = (a: Pt | undefined, b: Pt | undefined): Pt | undefined => (ok(a) && ok(b) ? midOf(a, b) : ok(a) ? a : ok(b) ? b : undefined);

/**
 * Which side faces the camera, from mean visibility of the leg points over a set of frames.
 * The occluded leg reports lower visibility. Undefined when the two are too close to call.
 */
export function nearSideOf(frames: (Pt[] | null | undefined)[]): Side | undefined {
  let l = 0,
    r = 0,
    n = 0;
  const Lk = [KP.L_HIP, KP.L_KNEE, KP.L_ANKLE, KP.L_HEEL, KP.L_TOE];
  const Rk = [KP.R_HIP, KP.R_KNEE, KP.R_ANKLE, KP.R_HEEL, KP.R_TOE];
  for (const pts of frames) {
    if (!pts || pts.length < 33) continue;
    for (let i = 0; i < Lk.length; i++) {
      l += pts[Lk[i]]?.v ?? 0;
      r += pts[Rk[i]]?.v ?? 0;
    }
    n++;
  }
  if (!n) return undefined;
  const d = (l - r) / (n * Lk.length);
  return Math.abs(d) < 0.04 ? undefined : d > 0 ? 'L' : 'R';
}

/**
 * Display smoothing: a centred, visibility-weighted binomial average over neighbouring frames.
 * The radius follows the frame interval (about ±25 ms), so 30 fps clips get ±1 frame and 120 fps ±3.
 * Zero lag, so a foot strike still lines up with its frame. Display only.
 */
export function smoothAt(frames: { tMs: number; pts: Pt[] }[], i: number): Pt[] | undefined {
  const f = frames[i];
  if (!f?.pts || f.pts.length < 33) return f?.pts;
  const dt = i > 0 ? f.tMs - frames[i - 1].tMs : (frames[i + 1]?.tMs ?? f.tMs + 33) - f.tMs;
  const r = Math.max(1, Math.min(3, Math.round(25 / Math.max(1, dt))));
  const w = r === 1 ? [1, 2, 1] : r === 2 ? [1, 4, 6, 4, 1] : [1, 6, 15, 20, 15, 6, 1];
  return f.pts.map((p, j) => {
    if (!ok(p)) return p;
    let sx = 0,
      sy = 0,
      sw = 0;
    for (let k = -r; k <= r; k++) {
      const q = frames[i + k]?.pts?.[j];
      if (!ok(q)) continue;
      const wk = w[k + r] * q.v;
      sx += q.x * wk;
      sy += q.y * wk;
      sw += wk;
    }
    return sw ? { x: sx / sw, y: sy / sw, v: p.v } : p;
  });
}

/** Where the foot is (toe, else ankle) for the foot path. */
export function footPoint(pts: Pt[] | undefined | null, side: Side): Spot | undefined {
  if (!pts || pts.length < 33) return undefined;
  const s = SIDE[side];
  const p = ok(pts[s.toe]) ? pts[s.toe] : ok(pts[s.ankle]) ? pts[s.ankle] : undefined;
  return p ? { x: p.x, y: p.y } : undefined;
}

/** Base unit from the runner's height in the frame (trunk as fallback), floored by the canvas size. */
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
  const sh = either(pts[KP.L_SHOULDER], pts[KP.R_SHOULDER]);
  const hp = either(pts[KP.L_HIP], pts[KP.R_HIP]);
  const trunk = sh && hp ? Math.hypot(sh.x - hp.x, sh.y - hp.y) : 0;
  const body = Math.max(span, trunk / 0.3) || ctx.canvas.height * 0.6;
  const floor = Math.max(2, ctx.canvas.width / 360);
  return Math.min(Math.max(body * 0.0075, floor), Math.max(ctx.canvas.width, ctx.canvas.height) / 110);
}

/** Annotation text size: readable once the canvas is scaled down to the stage width. */
const labelSize = (ctx: CanvasRenderingContext2D) => Math.max(14, Math.min(ctx.canvas.width, ctx.canvas.height) / 40);

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/** Frame label: ink pill, mono text, optional live dot. */
function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, c: Colors, dot = false) {
  ctx.save();
  ctx.font = `500 ${Math.round(size)}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.textBaseline = 'middle';
  const padX = size * 0.7,
    h = size * 1.9,
    dotR = size * 0.28,
    dotGap = dot ? dotR * 2 + size * 0.5 : 0;
  const w = ctx.measureText(text).width + padX * 2 + dotGap;
  const left = Math.max(2, Math.min(x, ctx.canvas.width - w - 2));
  const top = Math.max(2, Math.min(y - h / 2, ctx.canvas.height - h - 2));
  ctx.globalAlpha = 0.78;
  ctx.fillStyle = c.ink;
  roundRect(ctx, left, top, w, h, h / 2);
  ctx.fill();
  ctx.globalAlpha = 0.18;
  ctx.strokeStyle = c.chalk;
  ctx.lineWidth = Math.max(1, size / 14);
  ctx.stroke();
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

type SpacedCtx = CanvasRenderingContext2D & { letterSpacing?: string };

/** Two-tone chip: small caps name in chalk, value in volt. Centred on (x, y). */
function chip(ctx: CanvasRenderingContext2D, name: string, value: string, x: number, y: number, size: number, c: Colors) {
  const sctx = ctx as SpacedCtx;
  ctx.save();
  ctx.textBaseline = 'middle';
  const nameFont = `600 ${Math.round(size * 0.72)}px "IBM Plex Sans", system-ui, sans-serif`;
  const valFont = `600 ${Math.round(size * 1.15)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  const spacing = `${(size * 0.07).toFixed(1)}px`;
  ctx.font = nameFont;
  sctx.letterSpacing = spacing;
  const nw = ctx.measureText(name.toUpperCase()).width;
  sctx.letterSpacing = '0px';
  ctx.font = valFont;
  const vw = ctx.measureText(value).width;
  const padX = size * 0.75,
    gap = size * 0.45,
    h = size * 2.1;
  const w = padX * 2 + nw + gap + vw;
  const left = Math.max(2, Math.min(x - w / 2, ctx.canvas.width - w - 2));
  const top = Math.max(2, Math.min(y - h / 2, ctx.canvas.height - h - 2));
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = c.ink;
  roundRect(ctx, left, top, w, h, size * 0.55);
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = c.volt;
  ctx.lineWidth = Math.max(1, size / 12);
  ctx.stroke();
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = c.chalk;
  ctx.font = nameFont;
  sctx.letterSpacing = spacing;
  ctx.fillText(name.toUpperCase(), left + padX, top + h / 2 + size * 0.04);
  sctx.letterSpacing = '0px';
  ctx.globalAlpha = 1;
  ctx.fillStyle = c.volt;
  ctx.font = valFont;
  ctx.fillText(value, left + padX + nw + gap, top + h / 2 + size * 0.06);
  ctx.restore();
}

/** Tapered capsule from a (radius ra) to b (radius rb). */
function capsulePath(ctx: CanvasRenderingContext2D, a: Spot, b: Spot, ra: number, rb: number) {
  const th = Math.atan2(b.y - a.y, b.x - a.x);
  ctx.beginPath();
  ctx.arc(a.x, a.y, ra, th + Math.PI / 2, th - Math.PI / 2);
  ctx.arc(b.x, b.y, rb, th - Math.PI / 2, th + Math.PI / 2);
  ctx.closePath();
}

export function drawSkeleton(ctx: CanvasRenderingContext2D, pts: Pt[] | null | undefined, opts: DrawOpts = {}) {
  const c: Colors = { volt: token('--volt', 'yellowgreen'), chalk: token('--chalk', 'white'), ink: token('--ink', 'black') };
  const label = () => {
    if (opts.label) pill(ctx, opts.label, ctx.canvas.width * 0.025, ctx.canvas.height * 0.06, labelSize(ctx), c, opts.live);
  };
  if (!pts || pts.length < 33) {
    label();
    return;
  }
  const u = opts.lineWidth ?? unitFor(ctx, pts);
  const near = opts.nearSide;
  const look = opts.look ?? 'body';

  // label placement: the candidate farthest from the figure and from labels already placed
  const taken: Spot[] = [];
  const samples: Spot[] = [];
  for (const [a, b] of CONNECTIONS) {
    const pa = pts[a],
      pb = pts[b];
    if (!ok(pa) || !ok(pb)) continue;
    for (let t = 0; t <= 1; t += 0.125) samples.push({ x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t });
  }
  const place = (cands: Spot[]): Spot => {
    let best = cands[0],
      bestD = -1;
    for (const q of cands) {
      if (q.x < 0 || q.x > ctx.canvas.width || q.y < 0 || q.y > ctx.canvas.height) continue;
      let d = Infinity;
      for (const s of samples) d = Math.min(d, Math.hypot(s.x - q.x, s.y - q.y));
      for (const s of taken) d = Math.min(d, Math.hypot(s.x - q.x, s.y - q.y) * 0.5);
      if (d > bestD) {
        bestD = d;
        best = q;
      }
    }
    taken.push(best);
    return best;
  };

  const sideStyle = (side: Side | null) => {
    const hi = !!opts.highlightLeg && side === opts.highlightLeg;
    const far = !!near && !!side && side !== near && !hi; // a highlighted leg is never faded
    // unknown camera side: left volt, right chalk, so the legs can still be told apart
    const color = far || (!near && side === 'R') ? c.chalk : c.volt;
    return { far, color, hi };
  };
  const order: Side[] = near ? [near === 'L' ? 'R' : 'L', near] : ['R', 'L'];

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. ground: soft contact glow under the planted foot
  if (opts.contactFoot) {
    const s = SIDE[opts.contactFoot];
    const heel = pts[s.heel],
      toe = pts[s.toe],
      ank = pts[s.ankle];
    const foot = either(heel, toe) ?? (ok(ank) ? ank : undefined);
    if (foot) {
      const gy = Math.max(ok(heel) ? heel.y : -Infinity, ok(toe) ? toe.y : -Infinity, foot.y) + u * 0.6;
      const rx = u * 9,
        ry = u * 2.2;
      ctx.save();
      ctx.translate(foot.x, gy);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, c.volt);
      g.addColorStop(1, 'transparent');
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 2. foot path: fading, tapering line, oldest point faintest
  if (opts.trail && opts.trail.length > 2) {
    const t = opts.trail;
    for (let k = 1; k < t.length; k++) {
      const f = k / (t.length - 1);
      ctx.globalAlpha = 0.08 + 0.6 * f * f;
      ctx.strokeStyle = c.volt;
      ctx.lineWidth = u * (0.35 + 0.65 * f);
      ctx.beginPath();
      ctx.moveTo(t[k - 1].x, t[k - 1].y);
      ctx.lineTo(t[k].x, t[k].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  if (look === 'lines') drawLines(ctx, pts, u, c, sideStyle, order);
  else drawBody(ctx, pts, u, c, sideStyle, order);

  // 3. callouts
  if (opts.annotateKnee) kneeCallout(ctx, pts, opts.annotateKnee, u, c, place);
  if (opts.annotateShank) shankCallout(ctx, pts, opts.annotateShank, u, c, place);
  label();
  ctx.restore();
}

type StyleFn = (side: Side | null) => { far: boolean; color: string; hi: boolean };

/** Soft figure: translucent tapered capsules with a bright edge, a rounded trunk and a few joint dots. */
function drawBody(ctx: CanvasRenderingContext2D, pts: Pt[], u: number, c: Colors, style: StyleFn, order: Side[]) {
  const glowEdge = (color: string, width: number, alpha: number) => {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.shadowColor = color;
    ctx.shadowBlur = u * 2.2;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  };
  const seg = (ia: number | Pt, ib: number | Pt, ra: number, rb: number, side: Side | null) => {
    const a = typeof ia === 'number' ? pts[ia] : ia;
    const b = typeof ib === 'number' ? pts[ib] : ib;
    if (!ok(a) || !ok(b)) return;
    const s = style(side);
    const unsure = Math.min(a.v, b.v) < VIS_SURE;
    const k = s.far ? 0.8 : s.hi ? 1.12 : 1;
    capsulePath(ctx, a, b, ra * u * k, rb * u * k);
    ctx.globalAlpha = (s.far ? 0.2 : 0.32) * (unsure ? 0.6 : 1);
    ctx.fillStyle = s.color;
    ctx.fill();
    if (s.far) {
      ctx.globalAlpha = 0.65 * (unsure ? 0.6 : 1);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1, u * 0.34);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else glowEdge(s.color, Math.max(1, u * 0.42), 0.95 * (unsure ? 0.55 : 1));
  };
  const dot = (i: number, side: Side) => {
    const p = pts[i];
    if (!ok(p) || style(side).far) return; // the far leg stays a quiet ghost
    ctx.fillStyle = c.ink;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(p.x, p.y, u * 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.chalk;
    ctx.beginPath();
    ctx.arc(p.x, p.y, u * 0.55, 0, Math.PI * 2);
    ctx.fill();
  };
  const limbs = (side: Side) => {
    const s = SIDE[side];
    seg(s.sh, s.el, 1.7, 1.35, side);
    seg(s.el, s.wr, 1.3, 0.95, side);
    seg(s.hip, s.knee, 2.5, 1.9, side);
    seg(s.knee, s.ankle, 1.85, 1.25, side);
    seg(s.ankle, s.heel, 1.15, 0.9, side);
    seg(s.heel, s.toe, 0.95, 0.7, side);
  };

  limbs(order[0]);
  // trunk: rounded shape over shoulders and hips (a capsule in side view, a soft quad from behind)
  const ls = pts[KP.L_SHOULDER],
    rs = pts[KP.R_SHOULDER],
    lh = pts[KP.L_HIP],
    rh = pts[KP.R_HIP];
  const sh = either(ls, rs),
    hp = either(lh, rh);
  const corners = [ls, rs, rh, lh].filter(ok);
  if (corners.length >= 2) {
    ctx.beginPath();
    corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.lineWidth = u * 3.4;
    ctx.globalAlpha = 0.2;
    ctx.strokeStyle = c.volt;
    ctx.fillStyle = c.volt;
    ctx.stroke();
    ctx.fill();
    ctx.globalAlpha = 1;
    if (sh && hp) {
      // spine: a fine bright centre line reads as posture
      ctx.beginPath();
      ctx.moveTo(sh.x, sh.y);
      ctx.lineTo(hp.x, hp.y);
      glowEdge(c.volt, Math.max(1, u * 0.42), 0.9);
    }
  }
  // neck and head
  const head = either(pts[7], pts[8]) ?? (ok(pts[KP.NOSE]) ? pts[KP.NOSE] : undefined);
  if (head && sh) {
    const torso = hp ? Math.hypot(sh.x - hp.x, sh.y - hp.y) : u * 30;
    const hr = Math.max(u * 3, torso * 0.15);
    const dx = sh.x - head.x,
      dy = sh.y - head.y,
      dl = Math.hypot(dx, dy) || 1;
    if (dl > hr) seg(sh, { x: head.x + (dx / dl) * hr * 0.8, y: head.y + (dy / dl) * hr * 0.8, v: head.v }, 1.3, 1.1, null);
    ctx.beginPath();
    ctx.arc(head.x, head.y, hr, 0, Math.PI * 2);
    ctx.globalAlpha = 0.1; // light, so the face stays readable
    ctx.fillStyle = c.volt;
    ctx.fill();
    ctx.globalAlpha = 1;
    glowEdge(c.volt, Math.max(1, u * 0.42), 0.95);
  }
  limbs(order[1]);
  for (const side of order) for (const i of [SIDE[side].hip, SIDE[side].knee, SIDE[side].ankle]) dot(i, side);
}

/** Precise stick figure with an ink casing: for labelling and checking keypoints. */
function drawLines(ctx: CanvasRenderingContext2D, pts: Pt[], u: number, c: Colors, style: StyleFn, order: Side[]) {
  const line = (ids: (number | Pt)[], side: Side | null) => {
    const s = style(side);
    const w = s.far ? u * 0.75 : s.hi ? u * 1.25 : u;
    const P = ids.map((i) => (typeof i === 'number' ? pts[i] : i));
    for (let k = 0; k < P.length - 1; k++) {
      const a = P[k],
        b = P[k + 1];
      if (!ok(a) || !ok(b)) continue;
      const unsure = Math.min(a.v, b.v) < VIS_SURE;
      const alpha = s.far ? 0.55 : 1;
      ctx.globalAlpha = alpha * (unsure ? 0.35 : 0.6);
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = w + Math.max(2, u * 0.9);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.globalAlpha = alpha * (unsure ? 0.6 : 1);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = w;
      ctx.setLineDash(unsure ? [w * 1.6, w * 1.8] : []);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;
  };
  const node = (i: number, side: Side | null, r: number) => {
    const p = pts[i];
    if (!ok(p)) return;
    const s = style(side);
    ctx.globalAlpha = s.far ? 0.55 : 1;
    ctx.fillStyle = c.ink;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * u + Math.max(1.5, u * 0.45), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  const limb = (side: Side) => {
    const s = SIDE[side];
    line([s.sh, s.el, s.wr], side);
    line([s.hip, s.knee, s.ankle, s.heel, s.toe], side);
    for (const i of [s.el, s.wr]) node(i, side, 1);
    for (const i of [s.hip, s.knee, s.ankle]) node(i, side, 1.4);
    for (const i of [s.heel, s.toe]) node(i, side, 0.8);
  };
  limb(order[0]);
  const sh = either(pts[KP.L_SHOULDER], pts[KP.R_SHOULDER]),
    hp = either(pts[KP.L_HIP], pts[KP.R_HIP]);
  line([KP.L_SHOULDER, KP.R_SHOULDER], null);
  line([KP.L_HIP, KP.R_HIP], null);
  if (sh && hp) line([sh, hp], null);
  const head = either(pts[7], pts[8]) ?? (ok(pts[KP.NOSE]) ? pts[KP.NOSE] : undefined);
  if (head && sh) {
    const torso = hp ? Math.hypot(sh.x - hp.x, sh.y - hp.y) : u * 30;
    const hr = Math.max(u * 2.6, torso * 0.13);
    const dx = sh.x - head.x,
      dy = sh.y - head.y,
      dl = Math.hypot(dx, dy) || 1;
    if (dl > hr) line([sh, { x: head.x + (dx / dl) * hr, y: head.y + (dy / dl) * hr, v: head.v }], null);
    ctx.strokeStyle = c.volt;
    ctx.lineWidth = u * 0.8;
    ctx.beginPath();
    ctx.arc(head.x, head.y, hr, 0, Math.PI * 2);
    ctx.stroke();
  }
  node(KP.L_SHOULDER, null, 1.1);
  node(KP.R_SHOULDER, null, 1.1);
  limb(order[1]);
}

/** Arc between two rays from a vertex, a hairline leader and a chip with the value. */
function angleCallout(ctx: CanvasRenderingContext2D, v: Pt, a: Spot, b: Spot, r: number, name: string, value: string, u: number, c: Colors, place: (cands: Spot[]) => Spot) {
  const angA = Math.atan2(a.y - v.y, a.x - v.x);
  const angB = Math.atan2(b.y - v.y, b.x - v.x);
  let d = angB - angA;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  ctx.save();
  const g = ctx.createRadialGradient(v.x, v.y, 0, v.x, v.y, r);
  g.addColorStop(0, 'transparent');
  g.addColorStop(1, c.volt);
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(v.x, v.y);
  ctx.arc(v.x, v.y, r, angA, angA + d, d < 0);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = c.volt;
  ctx.lineWidth = Math.max(1.5, u * 0.4);
  ctx.beginPath();
  ctx.arc(v.x, v.y, r, angA, angA + d, d < 0);
  ctx.stroke();
  ctx.restore();
  const mid = angA + d / 2;
  const size = Math.min(labelSize(ctx), Math.max(12, u * 2.6));
  const dx = Math.max(r * Math.abs(Math.cos(mid)), u * 4) + u * 4 + size * 4;
  const ly = v.y + Math.sin(mid) * r * 0.6;
  const at = place([
    { x: v.x + dx, y: ly },
    { x: v.x - dx, y: ly },
    { x: v.x + dx, y: v.y - size * 2.4 },
    { x: v.x - dx, y: v.y - size * 2.4 },
  ]);
  ctx.save();
  ctx.strokeStyle = c.chalk;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(1, u * 0.28);
  ctx.beginPath();
  ctx.moveTo(v.x + Math.cos(mid) * r, v.y + Math.sin(mid) * r);
  ctx.lineTo(at.x - Math.sign(at.x - v.x) * size * 3.2, at.y);
  ctx.stroke();
  ctx.restore();
  chip(ctx, name, value, at.x, at.y, size, c);
}

function dashed(ctx: CanvasRenderingContext2D, a: Spot, b: Spot, u: number, c: Colors) {
  ctx.save();
  ctx.strokeStyle = c.chalk;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = Math.max(1.5, u * 0.35);
  ctx.setLineDash([u * 1.6, u * 1.4]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}

/** Knee bend: the thigh line carried past the knee, and the arc from it to the shank. */
function kneeCallout(ctx: CanvasRenderingContext2D, pts: Pt[], side: Side, u: number, c: Colors, place: (cands: Spot[]) => Spot) {
  const s = SIDE[side];
  const h = pts[s.hip],
    k = pts[s.knee],
    a = pts[s.ankle];
  if (!ok(h) || !ok(k) || !ok(a)) return;
  const v1 = { x: h.x - k.x, y: h.y - k.y },
    v2 = { x: a.x - k.x, y: a.y - k.y };
  const l1 = Math.hypot(v1.x, v1.y) || 1,
    l2 = Math.hypot(v2.x, v2.y) || 1;
  const cos = (v1.x * v2.x + v1.y * v2.y) / (l1 * l2);
  const flex = 180 - (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  const r = Math.min(l1, l2) * 0.42;
  const ext = { x: k.x - (v1.x / l1) * r * 1.5, y: k.y - (v1.y / l1) * r * 1.5 };
  dashed(ctx, k, ext, u, c);
  angleCallout(ctx, k, ext, a, r, 'Knee', `${Math.round(flex)}°`, u, c, place);
}

/** Shank angle: plumb line through the ankle and the arc to the knee. */
function shankCallout(ctx: CanvasRenderingContext2D, pts: Pt[], side: Side, u: number, c: Colors, place: (cands: Spot[]) => Spot) {
  const s = SIDE[side];
  const k = pts[s.knee],
    a = pts[s.ankle];
  if (!ok(k) || !ok(a)) return;
  const len = Math.hypot(k.x - a.x, k.y - a.y);
  const top = { x: a.x, y: a.y - len };
  dashed(ctx, a, top, u, c);
  const deg = (Math.atan2(Math.abs(a.x - k.x), k.y > a.y ? 1e-6 : a.y - k.y) * 180) / Math.PI;
  angleCallout(ctx, a, top, k, len * 0.45, 'Shank', `${Math.round(deg)}°`, u, c, place);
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
