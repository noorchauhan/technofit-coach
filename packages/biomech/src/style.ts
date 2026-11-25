/**
 * Running style, as in Ochy's report (Bounce, Hop, Push, Stick, Sit). Ochy's five names are those of
 * van Oeveren et al. 2021, whose two axes are duty factor and step frequency at a given speed (ML_RESEARCH §4.5).
 * Judging layer: classifies finished measurements; never measures.
 *
 * z-scores against speed-matched references:
 *   duty factor  mean 0.41 at 2.3 m/s falling to 0.36 at 3.3 m/s and above (S55, S51), sd 0.03
 *   cadence      the cadence band centre and width (S54), shifted by pace
 * |z| < 0.5 on both axes = Push (centre); otherwise the quadrant:
 *   high cadence + high DF = Stick, high cadence + low DF = Bounce, low cadence + low DF = Hop, low cadence + high DF = Sit.
 * The exact boundaries in the paper were not verified (ML_RESEARCH marks the mapping [U]); confirm before relying on it.
 */
import type { Band } from './types';
import { bandAt } from './bands';

export type RunningStyle = 'push' | 'stick' | 'bounce' | 'hop' | 'sit';

export const STYLE_TEXT: Record<RunningStyle, string> = {
  push: 'Balanced: typical step rate and ground time for this pace.',
  stick: 'Quick steps with longer ground contact: a smooth, grounded style.',
  bounce: 'Quick steps with short ground contact: an elastic, springy style.',
  hop: 'Fewer, longer steps with short ground contact: a bounding style.',
  sit: 'Fewer steps with long ground contact: a sitting, grounded style.',
};

export function dutyFactorReference(speedKmh: number | undefined): { mean: number; sd: number } {
  const v = (speedKmh ?? 10) / 3.6;
  const t = Math.min(1, Math.max(0, (v - 2.3) / 1.0));
  return { mean: 0.41 - 0.05 * t, sd: 0.03 };
}

export function classifyStyle(
  cadence: number,
  dutyFactorPct: number,
  speedKmh: number | undefined,
  cadenceBand?: Band,
): { style: RunningStyle; zCadence: number; zDuty: number } | null {
  if (!Number.isFinite(cadence) || !Number.isFinite(dutyFactorPct)) return null;
  const df = dutyFactorPct / 100;
  const ref = dutyFactorReference(speedKmh);
  let cMean = 164 + 2.8 * ((speedKmh ?? 10) - 10),
    cSd = 10.5;
  if (cadenceBand) {
    const [lo, hi] = bandAt(cadenceBand, speedKmh);
    cMean = (lo + hi) / 2;
    cSd = Math.max(1, (hi - lo) / 2);
  }
  const zCadence = (cadence - cMean) / cSd;
  const zDuty = (df - ref.mean) / ref.sd;
  let style: RunningStyle;
  if (Math.abs(zCadence) < 0.5 && Math.abs(zDuty) < 0.5) style = 'push';
  else if (zCadence >= 0) style = zDuty >= 0 ? 'stick' : 'bounce';
  else style = zDuty >= 0 ? 'sit' : 'hop';
  return { style, zCadence: Number(zCadence.toFixed(2)), zDuty: Number(zDuty.toFixed(2)) };
}
