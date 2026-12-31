import type { AnalysisSummary, AthleteStatus } from '@stridewise/shared';
import type { Tone } from './v2';

/** The exact status words of the rebuild spec, with their tone (always shown as dot plus word). */
export const STATUS: Record<AthleteStatus, { label: string; tone: Tone }> = {
  new: { label: 'New', tone: 'neutral' },
  first_run: { label: 'First run', tone: 'neutral' },
  improving: { label: 'Improving', tone: 'within' },
  no_change: { label: 'No change', tone: 'close' },
  slipping: { label: 'Slipping', tone: 'outside' },
};

export const QUALITY_WORD = { good: 'good video', fair: 'fair video', poor: 'poor video' } as const;

/** The figure at the end of a row: form score for a run, distance for a jump. */
export function resultOf(r: AnalysisSummary): string | number {
  if (r.event === 'running') return r.formScore ?? '—';
  const m = r.metrics.find((x) => x.key === 'jump_distance');
  return m ? `${m.value.toFixed(2)} m` : '—';
}
