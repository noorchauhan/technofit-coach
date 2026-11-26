import { describe, expect, it } from 'vitest';
import { decodeKeypoints, encodeKeypoints, synthGait, analyse, DEFAULT_BANDS } from '../src/index';
import fixture from './fixtures/synthetic-side-120fps.json';

describe('keypoints file', () => {
  it('round-trips', () => {
    const r = synthGait({ fps: 60, durationS: 2 });
    const enc = encodeKeypoints(r.frames, r.width, r.height);
    const dec = decodeKeypoints(JSON.parse(JSON.stringify(enc)));
    expect(dec.frames.length).toBe(r.frames.length);
    expect(dec.frames[10].pts[25].x).toBeCloseTo(r.frames[10].pts[25].x, 0);
  });

  it('rejects other JSON', () => {
    expect(() => decodeKeypoints({ hello: 1 })).toThrow();
  });

  it('the stored fixture still analyses to the same numbers', () => {
    const { frames } = decodeKeypoints(fixture);
    const res = analyse(frames, { heightCm: 175, speedKmh: 8.6 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill', eventMethod: 'stridewise' });
    const m = (k: string) => res.metrics.find((x) => x.key === k)!;
    expect(Math.abs(m('cadence').value - 170)).toBeLessThanOrEqual(1);
    expect(Math.abs(m('ground_contact_time').value - 250)).toBeLessThanOrEqual(10);
    expect(m('foot_strike_pattern').label).toBe('rearfoot');
  });
});
