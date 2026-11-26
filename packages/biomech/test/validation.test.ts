import { describe, expect, it } from 'vitest';
import { agreement, matchEvents, metricsFromLabels, target } from '../src/validation';
import { analyse, DEFAULT_BANDS, synthGait } from '../src/index';

describe('validation tools', () => {
  it('computes bias, limits of agreement and MAE', () => {
    const a = agreement([10, 12, 14], [10, 10, 10]);
    expect(a.n).toBe(3);
    expect(a.bias).toBeCloseTo(2);
    expect(a.sd).toBeCloseTo(2);
    expect(a.loaLow).toBeCloseTo(2 - 1.96 * 2);
    expect(a.mae).toBeCloseTo(2);
  });

  it('derives cadence and contact time from labels', () => {
    const r = synthGait({ fps: 120, durationS: 6 });
    const m = metricsFromLabels(r.truth.events);
    expect(m.cadence).toBeCloseTo(170, 0);
    expect(m.ground_contact_time).toBeCloseTo(250, 0);
  });

  it('matches engine events to labels on synthetic truth', () => {
    const r = synthGait({ fps: 120, noisePx: 1 });
    const res = analyse(r.frames, { heightCm: 175 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill', eventMethod: 'stridewise' });
    const { matched, missed } = matchEvents(res.events, r.truth.events);
    expect(matched.length).toBeGreaterThan(30);
    const strikes = matched.filter((m) => m.type === 'strike').map((m) => Math.abs(m.errMs));
    expect(strikes.reduce((a, b) => a + b, 0) / strikes.length).toBeLessThan(10);
    expect(missed).toBeLessThan(8); // partial strides at the clip edges are not detected by design
  });

  it('knows the phase 7 targets', () => {
    expect(target('ground_contact_time', 120)?.limit).toBe(15);
    expect(target('ground_contact_time', 60)?.limit).toBe(25);
    expect(target('speed', 60)).toBeNull();
  });
});
