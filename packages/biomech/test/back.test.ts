import { describe, expect, it } from 'vitest';
import { analyse, DEFAULT_BANDS, synthBackGait } from '../src/index';

describe('back view', () => {
  it('measures pelvic drop, knee alignment, step width and cadence', () => {
    const r = synthBackGait({ fps: 60, pelvicDropDeg: 6, kneeInDeg: 4, stepWidthRatio: 0.3, noisePx: 1 });
    const res = analyse(r.frames, { heightCm: 175 }, DEFAULT_BANDS, { view: 'back', surface: 'treadmill' });
    const m = (k: string) => res.metrics.find((x) => x.key === k);
    expect(res.blocked).toBeUndefined();
    expect(Math.abs(m('cadence')!.value - 170)).toBeLessThanOrEqual(2);
    expect(Math.abs(m('pelvic_drop')!.value - 6)).toBeLessThanOrEqual(1.5);
    expect(m('pelvic_drop')!.state).not.toBe('within');
    expect(m('knee_alignment')!.value).toBeGreaterThan(0); // drifting in
    expect(m('step_width')!.value).toBeGreaterThan(0); // not crossing over
    expect(m('pelvic_drop')!.confidence).toBe('low'); // weak in 2D
  });

  it('reads level hips as within range', () => {
    const r = synthBackGait({ fps: 60, pelvicDropDeg: 1, kneeInDeg: 0 });
    const res = analyse(r.frames, { heightCm: 175 }, DEFAULT_BANDS, { view: 'back', surface: 'treadmill' });
    expect(res.metrics.find((x) => x.key === 'pelvic_drop')!.state).toBe('within');
  });
});
