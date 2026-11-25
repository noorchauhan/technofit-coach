import { percentile } from './filters';

export type Stance = { strikeMs: number; toeOffMs: number; strikeFrame: number; toeOffFrame: number };

/**
 * First-pass stance detection for one foot. A starting point to tune, not the final algorithm:
 * add the horizontal-velocity cross-check and validity rules from docs/ML.md.
 * Known limit: on a clean synthetic foot trajectory (250 ms true contact, 120 fps) this threshold-only
 * version over-estimates contact time by about 50 ms, because time spent inside the ground band is
 * counted as stance. The velocity/acceleration refinement is required to pass the Phase 1 gate.
 *
 * footY: lowest point of the foot per frame (max of heel.y, toe.y; pixels, y down), smoothed.
 * bodyPx: runner's pixel height. Ground band = 2.5% of body height above the ground level.
 */
export function stancePhases(footY: number[], tMs: number[], bodyPx: number): Stance[] {
  const groundY = percentile(footY, 95);
  const level = groundY - 0.025 * bodyPx;
  const down = footY.map((y) => y > level);
  const out: Stance[] = [];
  let strike: { ms: number; frame: number } | null = null;
  for (let i = 1; i < down.length; i++) {
    if (down[i] && !down[i - 1]) strike = { ms: cross(i, footY, tMs, level), frame: i };
    if (!down[i] && down[i - 1] && strike) {
      const toeOff = cross(i, footY, tMs, level);
      const gct = toeOff - strike.ms;
      if (gct > 100 && gct < 500) out.push({ strikeMs: strike.ms, toeOffMs: toeOff, strikeFrame: strike.frame, toeOffFrame: i });
      strike = null;
    }
  }
  return out;
}

/** Sub-frame time at which y crosses `level` between frames i-1 and i. */
function cross(i: number, y: number[], t: number[], level: number): number {
  const f = (level - y[i - 1]) / (y[i] - y[i - 1] || 1e-6);
  return t[i - 1] + Math.min(1, Math.max(0, f)) * (t[i] - t[i - 1]);
}
