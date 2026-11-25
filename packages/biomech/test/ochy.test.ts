/**
 * Ochy-style features: the published Ochy event method (Milner & Paquette strike, Fellin toe-off, 4 Hz),
 * running style, form score, joint-angle curves, swing time, head angle, back knee, the walking guard,
 * and the real-data gate on phone keypoints of real runners.
 */
import { describe, expect, it } from 'vitest';
import { analyse, classifyStyle, decodeKeypoints, DEFAULT_BANDS, formScore, metricScore, synthGait, CURVE_POINTS } from '../src/index';
import runFixture from './fixtures/zenodo-run-p05-8kmh.json';
import walkFixture from './fixtures/zenodo-walk-p06-2kmh.json';
import { contactMAE } from './helpers';

const run = (o: Parameters<typeof synthGait>[0], method?: 'stridewise' | 'ochy') => {
  const r = synthGait(o);
  const res = analyse(r.frames, { heightCm: 175, speedKmh: r.truth.speedMs * 3.6 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill', eventMethod: method });
  return { r, res, m: (k: string) => res.metrics.find((x) => x.key === k) };
};

describe('Ochy published event method', () => {
  for (const [cadence, contactMs] of [
    [160, 280],
    [175, 240],
    [190, 190],
  ])
    it(`cadence ${cadence}: cadence exact, contact time at the published accuracy level`, () => {
      const { r, res, m } = run({ fps: 60, noisePx: 2, cadence, contactMs, seed: cadence }, 'ochy');
      expect(res.eventMethod).toBe('ochy');
      expect(Math.abs(m('cadence')!.value - cadence)).toBeLessThanOrEqual(1);
      // Ochy's white paper reports a 30 ms contact-time MAE at 60 Hz; on synthetic data the published method
      // lands at 28-47 ms (worse at high cadence, where 4 Hz filtering and the pelvis lag weigh more)
      expect(contactMAE(r, res).mae).toBeLessThanOrEqual(50);
    });

  it('the default detector is more precise on contact time than the published method', () => {
    const o = { fps: 120, noisePx: 2, seed: 4 };
    const a = run(o, 'stridewise'),
      b = run(o, 'ochy');
    expect(contactMAE(a.r, a.res).mae).toBeLessThan(contactMAE(b.r, b.res).mae);
  });
});

describe('Ochy-style outputs', () => {
  const { res, m } = run({ fps: 120, noisePx: 2 });

  it('adds swing time, back knee, head position and running style', () => {
    expect(Math.abs(m('swing_time')!.value - (2 * 60000 / 170 - 250))).toBeLessThanOrEqual(15);
    expect(m('rear_knee_flexion_strike')!.value).toBeGreaterThan(10);
    expect(m('head_angle')).toBeDefined();
    expect(['push', 'stick', 'bounce', 'hop', 'sit']).toContain(m('running_style')!.label);
    expect(m('running_style')!.state).toBe('info');
  });

  it('gives a form score with areas', () => {
    expect(res.score!.overall).toBeGreaterThanOrEqual(0);
    expect(res.score!.overall).toBeLessThanOrEqual(100);
    expect(res.score!.areas.map((a) => a.key)).toContain('landing');
  });

  it('gives knee, hip and elbow curves over the cycle for both sides', () => {
    expect(res.curves!.map((c) => c.key)).toEqual(['knee', 'hip', 'elbow']);
    const knee = res.curves![0];
    expect(knee.L).toHaveLength(CURVE_POINTS);
    expect(knee.R).toHaveLength(CURVE_POINTS);
    // swing peak (heel recovery) is well above the stance peak
    expect(Math.max(...knee.L)).toBeGreaterThan(70);
  });
});

describe('running style', () => {
  it('maps the four quadrants and the centre', () => {
    expect(classifyStyle(165, 39, 10)!.style).toBe('push'); // DF reference at 10 km/h is 38.6%
    expect(classifyStyle(185, 42, 10)!.style).toBe('stick');
    expect(classifyStyle(185, 32, 10)!.style).toBe('bounce');
    expect(classifyStyle(150, 32, 10)!.style).toBe('hop');
    expect(classifyStyle(150, 42, 10)!.style).toBe('sit');
  });
});

describe('form score', () => {
  it('scores within as 100, close down to 50, outside toward 0', () => {
    expect(metricScore(0)).toBe(100);
    expect(metricScore(1)).toBe(50);
    expect(metricScore(3)).toBe(0);
    const s = formScore([
      { key: 'cadence', distance: 0, weight: 2, confidence: 'high' },
      { key: 'overstride_shank_angle', distance: 2, weight: 3, confidence: 'high' },
    ])!;
    expect(s.overall).toBeLessThan(80);
    expect(s.areas.find((a) => a.key === 'landing')!.score).toBe(25);
  });
});

describe('real runners (Zenodo 19720803, CC BY 4.0, phone keypoints vs markers)', () => {
  const load = (f: { frames: number[][]; meta?: Record<string, string | number> }) => decodeKeypoints(f).frames;

  it('cadence matches the marker reference within 2 steps/min with both event methods (phase 2 gate)', () => {
    const ref = Number(runFixture.meta!.reference_cadence_spm);
    for (const method of ['stridewise', 'ochy'] as const) {
      const res = analyse(load(runFixture), { heightCm: 175, speedKmh: 8 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill', eventMethod: method });
      expect(res.blocked, method).toBeUndefined();
      expect(Math.abs(res.metrics.find((m) => m.key === 'cadence')!.value - ref), method).toBeLessThanOrEqual(2);
    }
  });

  it('accepts real running and refuses real walking', () => {
    const run = analyse(load(runFixture), { heightCm: 175, speedKmh: 8 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill' });
    expect(run.quality.checks.find((c) => c.key === 'running')?.status).toBe('pass');
    const walk = analyse(load(walkFixture), { heightCm: 175, speedKmh: 2 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill' });
    expect(walk.blocked).toMatch(/walking/);
    expect(walk.quality.checks.find((c) => c.key === 'running')?.status).toBe('fail');
  });

  it('synthetic running passes the walking guard', () => {
    expect(run({ fps: 60, cadence: 150, contactMs: 320 }).res.blocked).toBeUndefined();
    expect(run({ fps: 120, cadence: 190, contactMs: 180 }).res.blocked).toBeUndefined();
  });
});
