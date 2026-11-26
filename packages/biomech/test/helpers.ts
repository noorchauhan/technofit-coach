import { analyse, DEFAULT_BANDS, synthGait, type SynthOptions } from '../src/index';

/** Synthetic timing tests target the foot-based detector (the Phase 1 synthetic gate); real-data tests use the default. */
export function runSide(o: SynthOptions & { eventMethod?: 'stridewise' | 'ochy' } = {}) {
  const r = synthGait(o);
  const speedKmh = r.truth.speedMs * 3.6;
  const res = analyse(r.frames, { heightCm: o.heightCm ?? 175, speedKmh }, DEFAULT_BANDS, {
    view: 'side',
    surface: o.surface ?? 'treadmill',
    eventMethod: o.eventMethod ?? 'stridewise',
  });
  const m = (k: string) => res.metrics.find((x) => x.key === k);
  return { r, res, m };
}

/** Mean absolute error of detected contact times against the generator's truth (ms). */
export function contactMAE(r: ReturnType<typeof synthGait>, res: ReturnType<typeof analyse>) {
  const strikes = res.events.filter((e) => e.type === 'strike');
  const toes = res.events.filter((e) => e.type === 'toeoff');
  const errs: number[] = [];
  for (const s of strikes) {
    const to = toes.find((t) => t.foot === s.foot && t.tMs > s.tMs);
    if (!to) continue;
    errs.push(Math.abs(to.tMs - s.tMs - r.truth.contactMs));
  }
  return { mae: errs.reduce((a, b) => a + b, 0) / Math.max(1, errs.length), n: errs.length };
}
