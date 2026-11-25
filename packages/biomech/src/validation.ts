/**
 * Validation statistics for phase 7: engine output vs hand labels or wearable reference values.
 * Pure functions; the CLI in scripts/compare.ts handles files.
 */
import type { GaitEvent } from './types';
import { median } from './filters';

export type LabelEvent = { foot: 'L' | 'R'; type: 'strike' | 'toeoff'; tMs: number; frame?: number };
export type LabelsFile = { format: 'stridewise-labels'; version: 1; video?: string; labels: LabelEvent[] };

export type Agreement = { n: number; bias: number; sd: number; loaLow: number; loaHigh: number; mae: number; rmse: number };

/** Bland-Altman agreement of paired values (engine - reference). */
export function agreement(engine: number[], reference: number[]): Agreement {
  const d: number[] = [];
  for (let i = 0; i < Math.min(engine.length, reference.length); i++)
    if (Number.isFinite(engine[i]) && Number.isFinite(reference[i])) d.push(engine[i] - reference[i]);
  const n = d.length;
  if (!n) return { n: 0, bias: NaN, sd: NaN, loaLow: NaN, loaHigh: NaN, mae: NaN, rmse: NaN };
  const bias = d.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(d.reduce((a, b) => a + (b - bias) ** 2, 0) / (n - 1)) : 0;
  return {
    n,
    bias,
    sd,
    loaLow: bias - 1.96 * sd,
    loaHigh: bias + 1.96 * sd,
    mae: d.reduce((a, b) => a + Math.abs(b), 0) / n,
    rmse: Math.sqrt(d.reduce((a, b) => a + b * b, 0) / n),
  };
}

/** Match each label to the nearest engine event of the same foot and type within maxMs. Returns engine - label times. */
export function matchEvents(engine: Pick<GaitEvent, 'foot' | 'type' | 'tMs'>[], labels: LabelEvent[], maxMs = 100) {
  const out: { foot: 'L' | 'R'; type: 'strike' | 'toeoff'; errMs: number }[] = [];
  let missed = 0;
  for (const l of labels) {
    let best: number | null = null;
    for (const e of engine) {
      if (e.foot !== l.foot || e.type !== l.type) continue;
      const d = e.tMs - l.tMs;
      if (Math.abs(d) <= maxMs && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
    if (best === null) missed++;
    else out.push({ foot: l.foot, type: l.type, errMs: best });
  }
  return { matched: out, missed };
}

/** Reference cadence and contact time derived from labelled events. */
export function metricsFromLabels(labels: LabelEvent[]): { cadence?: number; ground_contact_time?: number; flight_time?: number } {
  const ev = labels.slice().sort((a, b) => a.tMs - b.tMs);
  const strikes = ev.filter((e) => e.type === 'strike');
  const steps: number[] = [];
  for (let i = 1; i < strikes.length; i++) if (strikes[i].foot !== strikes[i - 1].foot) steps.push(strikes[i].tMs - strikes[i - 1].tMs);
  const contacts: number[] = [];
  const flights: number[] = [];
  for (const s of strikes) {
    const to = ev.find((e) => e.type === 'toeoff' && e.foot === s.foot && e.tMs > s.tMs);
    const nextStrike = strikes.find((x) => x.tMs > s.tMs);
    if (to && (!nextStrike || nextStrike.foot !== s.foot || to.tMs < nextStrike.tMs)) {
      const c = to.tMs - s.tMs;
      if (c > 80 && c < 600) contacts.push(c);
      const other = strikes.find((x) => x.tMs > to.tMs && x.foot !== s.foot);
      if (other && other.tMs - to.tMs < 400) flights.push(Math.max(0, other.tMs - to.tMs));
    }
  }
  const r: { cadence?: number; ground_contact_time?: number; flight_time?: number } = {};
  if (steps.length) r.cadence = 60000 / (steps.reduce((a, b) => a + b, 0) / steps.length);
  if (contacts.length) r.ground_contact_time = median(contacts);
  if (flights.length) r.flight_time = median(flights);
  return r;
}

/** Phase 7 targets (docs/BUILD_PLAN.md). Returns null when there is no target for the metric. */
export function target(metric: string, fps: number): { stat: 'mae' | 'rmse'; limit: number; text: string } | null {
  switch (metric) {
    case 'cadence':
      return { stat: 'mae', limit: 2, text: 'within 2 steps/min' };
    case 'ground_contact_time':
      return fps >= 100 ? { stat: 'mae', limit: 15, text: 'MAE < 15 ms at 120 fps' } : { stat: 'mae', limit: 25, text: 'MAE < 25 ms at 60 fps' };
    case 'knee_flexion_contact':
    case 'knee_flexion_stance_peak':
      return { stat: 'rmse', limit: 6, text: 'RMSE < 6°' };
    case 'trunk_lean':
      return { stat: 'mae', limit: 3, text: 'within 3°' };
    default:
      return null;
  }
}
