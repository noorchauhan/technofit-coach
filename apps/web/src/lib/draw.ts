/** Canvas skeleton drawing. Colours are read from the design tokens at draw time. */
import { KP, type Pt } from '@stridewise/biomech';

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
  label?: string;
  lineWidth?: number;
};

const isLeft = (a: number, b: number) => a % 2 === 1 && b % 2 === 1;
const isRight = (a: number, b: number) => a % 2 === 0 && b % 2 === 0 && a >= 11;

export function drawSkeleton(ctx: CanvasRenderingContext2D, pts: Pt[] | null | undefined, opts: DrawOpts = {}) {
  if (!pts || pts.length < 33) return;
  const volt = token('--volt', 'yellowgreen');
  const chalk = token('--chalk', 'white');
  const lw = opts.lineWidth ?? Math.max(3, ctx.canvas.width / 220);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const ok = (p: Pt) => p && p.v >= 0.3 && Number.isFinite(p.x) && Number.isFinite(p.y);
  for (const pass of ['far', 'near'] as const) {
    for (const [a, b] of CONNECTIONS) {
      const pa = pts[a],
        pb = pts[b];
      if (!ok(pa) || !ok(pb)) continue;
      const side = isLeft(a, b) ? 'L' : isRight(a, b) ? 'R' : null;
      const far = opts.nearSide && side && side !== opts.nearSide;
      if ((pass === 'far') !== !!far) continue;
      ctx.strokeStyle = far ? chalk : volt;
      ctx.globalAlpha = far ? 0.45 : 1;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  // head
  const nose = pts[KP.NOSE];
  if (ok(nose)) {
    ctx.strokeStyle = volt;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(nose.x, nose.y, lw * 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  // joints
  ctx.fillStyle = chalk;
  for (const j of [11, 12, 13, 14, 23, 24, 25, 26, 27, 28]) {
    const p = pts[j];
    if (!ok(p)) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, lw * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  // shank angle annotation: vertical through the ankle and the angle to the knee
  if (opts.annotateShank) {
    const k = pts[opts.annotateShank === 'L' ? KP.L_KNEE : KP.R_KNEE];
    const a = pts[opts.annotateShank === 'L' ? KP.L_ANKLE : KP.R_ANKLE];
    if (ok(k) && ok(a)) {
      const len = Math.hypot(k.x - a.x, k.y - a.y);
      ctx.strokeStyle = chalk;
      ctx.lineWidth = Math.max(1.5, lw / 2);
      ctx.setLineDash([lw * 2, lw * 2]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x, a.y - len);
      ctx.stroke();
      ctx.setLineDash([]);
      const deg = (Math.atan2(Math.abs(a.x - k.x), k.y > a.y ? 1e-6 : a.y - k.y) * 180) / Math.PI;
      ctx.fillStyle = chalk;
      ctx.font = `500 ${Math.round(lw * 5)}px "IBM Plex Mono", monospace`;
      ctx.fillText(`shank ${Math.round(deg)}°`, a.x + lw * 4, a.y - len * 0.6);
    }
  }
  if (opts.label) {
    ctx.fillStyle = chalk;
    ctx.font = `500 ${Math.round(Math.max(14, ctx.canvas.width / 45))}px "IBM Plex Mono", monospace`;
    ctx.fillText(opts.label, ctx.canvas.width * 0.03, ctx.canvas.height * 0.07);
  }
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
