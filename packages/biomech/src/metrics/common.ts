import { median, finite } from '../filters';
import type { Step } from '../events';

/** A measured value with no judgement attached. bands.ts adds state, direction and band. */
export type RawMetric = {
  key: string;
  unit: string;
  value: number;
  label?: string;
  left?: number;
  right?: number;
  perStride: number[];
  extra?: Record<string, number>;
};

export type PerStep = { foot: 'L' | 'R'; v: number };

/** Median over all steps, plus per-side medians. Returns null when nothing finite. */
export function summarise(key: string, unit: string, vals: PerStep[], decimals = 1): RawMetric | null {
  const ok = vals.filter((p) => Number.isFinite(p.v));
  if (!ok.length) return null;
  const r = (x: number) => (Number.isFinite(x) ? Number(x.toFixed(decimals)) : undefined);
  const L = median(ok.filter((p) => p.foot === 'L').map((p) => p.v));
  const R = median(ok.filter((p) => p.foot === 'R').map((p) => p.v));
  return {
    key,
    unit,
    value: Number(median(ok.map((p) => p.v)).toFixed(decimals)),
    left: r(L),
    right: r(R),
    perStride: ok.map((p) => Number(p.v.toFixed(decimals))),
  };
}

/** Consecutive alternating step pairs whose step time is within +-25% of the median. */
export function stepPairs(steps: Step[]): [Step, Step][] {
  const pairs: [Step, Step][] = [];
  for (let i = 0; i + 1 < steps.length; i++) if (steps[i].foot !== steps[i + 1].foot) pairs.push([steps[i], steps[i + 1]]);
  const med = median(pairs.map(([a, b]) => b.fsMs - a.fsMs));
  return pairs.filter(([a, b]) => Math.abs(b.fsMs - a.fsMs - med) <= 0.25 * med);
}

/** Same-foot stride pairs (step i and i+2). */
export function stridePairs(steps: Step[]): [Step, Step][] {
  const out: [Step, Step][] = [];
  for (let i = 0; i + 2 < steps.length; i++) if (steps[i].foot === steps[i + 2].foot && steps[i + 1].foot !== steps[i].foot) out.push([steps[i], steps[i + 2]]);
  const med = median(out.map(([a, b]) => b.fsMs - a.fsMs));
  return out.filter(([a, b]) => Math.abs(b.fsMs - a.fsMs - med) <= 0.25 * med);
}

export const symmetryPct = (l?: number, r?: number) => {
  if (l === undefined || r === undefined || !Number.isFinite(l) || !Number.isFinite(r)) return undefined;
  const m = (Math.abs(l) + Math.abs(r)) / 2;
  if (m < 1e-9) return 0;
  return Number(((Math.abs(l - r) / m) * 100).toFixed(1));
};

export { finite };
