/**
 * Judging: assigns state and direction from a reference band. Never computes a measurement.
 * Bands are stored at a 10 km/h reference; pace_slope shifts low and high per km/h.
 * With low = mean - sd, high = mean + sd and tolerance = sd this is the z-score banding
 * of ML_RESEARCH §4.16: within |z| <= 1, close 1 < |z| <= 2, outside beyond.
 */
import type { Band, BandState, Confidence, MetricResult } from './types';

export const REFERENCE_SPEED_KMH = 10;

export function bandAt(band: Band, speedKmh?: number): [number, number] {
  const shift = speedKmh && Number.isFinite(speedKmh) ? band.pace_slope * (speedKmh - REFERENCE_SPEED_KMH) : 0;
  return [band.low + shift, band.high + shift];
}

export type Judgement = { state: BandState; direction?: string; band: [number, number]; distance: number };

/** distance = how far outside the band, in tolerance units (0 when within). */
export function judge(value: number, band: Band, speedKmh?: number): Judgement {
  const [lo, hi] = bandAt(band, speedKmh);
  const r = (x: number) => Number(x.toFixed(2));
  const b: [number, number] = [r(lo), r(hi)];
  const tol = band.tolerance > 0 ? band.tolerance : Math.max(1e-6, (hi - lo) / 2);
  if (value >= lo && value <= hi) return { state: 'within', band: b, distance: 0 };
  const below = value < lo;
  // one-sided bands: no direction word on a side means that side is not penalised
  if (below && !band.direction_low) return { state: 'within', band: b, distance: 0 };
  if (!below && !band.direction_high) return { state: 'within', band: b, distance: 0 };
  const distance = below ? (lo - value) / tol : (value - hi) / tol;
  return {
    state: distance <= 1 ? 'close' : 'outside',
    direction: below ? band.direction_low : band.direction_high,
    band: b,
    distance,
  };
}

export const CONFIDENCE_FACTOR: Record<Confidence, number> = { high: 1, medium: 0.7, low: 0.4 };

/** priority = distance outside band (tolerance units) x evidence weight x confidence factor (docs/ML.md). */
export function priorityScore(distance: number, evidenceWeight: number, confidence: Confidence): number {
  return distance * evidenceWeight * CONFIDENCE_FACTOR[confidence];
}

/** Rule-based explanation for a judged metric, from the band's explain_* text. */
export function explain(m: Pick<MetricResult, 'state' | 'value' | 'band'>, band: Band): string {
  if (m.state === 'within') return band.explain_within;
  if (m.state === 'info') return '';
  const below = m.band ? m.value < m.band[0] : false;
  return (below ? band.explain_low : band.explain_high) || band.explain_within;
}
