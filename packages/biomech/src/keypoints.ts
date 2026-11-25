// MediaPipe Pose Landmarker indices (33 landmarks). Odd = left, even = right.
export const KP = {
  NOSE: 0,
  L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14, L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26, L_ANKLE: 27, R_ANKLE: 28,
  L_HEEL: 29, R_HEEL: 30, L_TOE: 31, R_TOE: 32,
} as const;

/** Pixels, origin top-left, y down. v = visibility 0..1. */
export type Pt = { x: number; y: number; v: number };
export type Frame = { tMs: number; pts: Pt[] };
export type Side = 'L' | 'R';

export const leg = (s: Side) =>
  s === 'L'
    ? { hip: KP.L_HIP, knee: KP.L_KNEE, ankle: KP.L_ANKLE, heel: KP.L_HEEL, toe: KP.L_TOE }
    : { hip: KP.R_HIP, knee: KP.R_KNEE, ankle: KP.R_ANKLE, heel: KP.R_HEEL, toe: KP.R_TOE };

export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) });

/** MediaPipe returns x,y normalised 0..1 per axis. Convert before any geometry. */
export const toPixels = (norm: { x: number; y: number; visibility?: number }[], w: number, h: number): Pt[] =>
  norm.map((p) => ({ x: p.x * w, y: p.y * h, v: p.visibility ?? 1 }));
