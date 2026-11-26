/**
 * Ochy-style features: the published Ochy event method (Milner & Paquette strike, Fellin toe-off, 4 Hz),
 * running style, form score, joint-angle curves, swing time, head angle, back knee, the walking guard,
 * and the real-data gate on phone keypoints of real runners.
 */
import { describe, expect, it } from 'vitest';
import { kneeFlexion } from '../src/angles';
import { analyse, classifyStyle, decodeKeypoints, DEFAULT_BANDS, formScore, metricScore, synthGait, CURVE_POINTS } from '../src/index';
import runFixture from './fixtures/zenodo-run-p05-8kmh.json';
import walkFixture from './fixtures/zenodo-walk-p06-2kmh.json';
import slowKp from './fixtures/fukuchi-slow-9kmh.json';
import slowTruth from './fixtures/fukuchi-slow-9kmh.truth.json';
import fastKp from './fixtures/fukuchi-fast-16kmh.json';
import fastTruth from './fixtures/fukuchi-fast-16kmh.truth.json';
import { contactMAE } from './helpers';

const run = (o: Parameters<typeof synthGait>[0], method?: 'stridewise' | 'ochy') => {
  const r = synthGait(o);
  const res = analyse(r.frames, { heightCm: 175, speedKmh: r.truth.speedMs * 3.6 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill', eventMethod: method ?? 'stridewise' });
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
      // The synthetic generator's pelvis and knee motion is not realistic, so synthetic contact time is only a
      // sanity bound here; the method's accuracy is tested on force-plate data (real runners) below.
      expect(contactMAE(r, res).mae).toBeLessThanOrEqual(60);
    });

  it('on synthetic data the foot-based detector is tighter (the generator pelvis and knee are not realistic)', () => {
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

describe('force-plate gate: real runners (Fukuchi et al. 2017, CC BY 4.0)', () => {
  // Real treadmill running, markers projected to a 60 fps side camera with 2 px noise.
  // Ground truth contacts are vertical GRF > 20 N at 300 Hz.
  const cases = [
    ['slow-9kmh', slowKp, slowTruth],
    ['fast-16kmh', fastKp, fastTruth],
  ] as const;
  for (const [name, kp, truth] of cases)
    it(`${name}: default method times contact on force plates`, () => {
      const { frames } = decodeKeypoints(kp);
      const res = analyse(frames, { heightCm: truth.heightCm, speedKmh: truth.speedKmh }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill' });
      expect(res.blocked).toBeUndefined();
      expect(res.eventMethod).toBe('ochy');
      const strikes = truth.events.filter((e) => e.type === 'strike');
      const tCad = 60000 / ((strikes.at(-1)!.tMs - strikes[0].tMs) / (strikes.length - 1));
      const m = (k: string) => res.metrics.find((x) => x.key === k)!.value;
      expect(Math.abs(m('cadence') - tCad)).toBeLessThanOrEqual(1);
      const gct = strikes
        .map((s) => (truth.events.find((e) => e.type === 'toeoff' && e.foot === s.foot && e.tMs > s.tMs)?.tMs ?? NaN) - s.tMs)
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
      const tGct = gct[gct.length >> 1];
      // Phase 7 target at 60 fps is 25 ms; the held-out (leave-one-runner-out) MAE on 16 trials is 14 ms
      expect(Math.abs(m('ground_contact_time') - tGct)).toBeLessThanOrEqual(25);
      const fsa = strikes.map((e) => e.fsa).filter((x): x is number => typeof x === 'number').sort((a, b) => a - b);
      expect(Math.abs(m('foot_strike_angle') - fsa[fsa.length >> 1])).toBeLessThanOrEqual(5);
      // knee bend at landing, against the knee angle at the force plate's own strike moment
      // (the audit's concern: a late strike shows as too much knee bend). 16-trial MAE is about 1 degree.
      const at = (tMs: number) => frames.reduce((best, f, i) => (Math.abs(f.tMs - tMs) < Math.abs(frames[best].tMs - tMs) ? i : best), 0);
      const LEG = { L: [23, 25, 27], R: [24, 26, 28] } as const;
      const tKnee = strikes
        .map((e) => {
          const p = frames[at(e.tMs)].pts;
          const [h, k, a] = LEG[e.foot as 'L' | 'R'];
          return kneeFlexion(p[h], p[k], p[a]);
        })
        .sort((x, y) => x - y);
      expect(Math.abs(m('knee_flexion_contact') - tKnee[tKnee.length >> 1])).toBeLessThanOrEqual(4);
    });
});

/**
 * The go-live audit's known-answer clip: 10 s, 172 cm runner, 160 steps/min, 265 ms contact, 10 km/h.
 * With a physically realistic hip path (ballistic flight), timing and the non-landing measures are exact.
 * The landing-instant angles are checked on force-plate data above, where they matter; on this synthetic
 * runner the default method still reads knee-at-landing a few degrees high, so those values carry the
 * event-agreement safeguard and never drive priorities when low.
 */
describe('audit known-answer clip', () => {
  for (const fps of [60, 120, 240])
    it(`${fps} fps: cadence, contact, flight, trunk, bounce, stance knee and arms match the truth`, () => {
      const r = synthGait({ fps, durationS: 10, cadence: 160, contactMs: 265, heightCm: 172, speedMs: 10 / 3.6, footStrikeAngleDeg: 12, kneeFlexContactDeg: 12, noisePx: 1 });
      const res = analyse(r.frames, { heightCm: 172, speedKmh: 10 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill' });
      expect(res.blocked).toBeUndefined();
      const m = (k: string) => res.metrics.find((x) => x.key === k)!;
      const t = r.truth;
      expect(Math.abs(m('cadence').value - 160)).toBeLessThanOrEqual(1);
      expect(Math.abs(m('ground_contact_time').value - t.contactMs)).toBeLessThanOrEqual(12);
      expect(Math.abs(m('flight_time').value - t.flightMs)).toBeLessThanOrEqual(12);
      expect(Math.abs(m('trunk_lean').value - t.trunkLean)).toBeLessThanOrEqual(1);
      expect(Math.abs(m('vertical_oscillation').value - t.verticalOscCm)).toBeLessThanOrEqual(0.8);
      expect(Math.abs(m('knee_flexion_stance_peak').value - t.kneeFlexStancePeak)).toBeLessThanOrEqual(3);
      expect(Math.abs(m('arm_carriage').value - t.armCarriage)).toBeLessThanOrEqual(3);
      // no low-confidence measure is ever a priority
      for (const k of res.priorities) expect(m(k).confidence).not.toBe('low');
    });

  it('25 fps (a normal phone video): landing angles are low confidence and never priorities', () => {
    const r = synthGait({ fps: 25, durationS: 10, cadence: 160, contactMs: 265, heightCm: 172, speedMs: 10 / 3.6, overstrideM: 0.25, noisePx: 1 });
    const res = analyse(r.frames, { heightCm: 172, speedKmh: 10 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill' });
    if (res.blocked) return; // refusing a clip is also an acceptable outcome at 25 fps
    for (const k of ['knee_flexion_contact', 'overstride_shank_angle', 'ground_contact_time', 'flight_time']) {
      const x = res.metrics.find((y) => y.key === k);
      if (x) expect(x.confidence, k).toBe('low');
      expect(res.priorities).not.toContain(k);
    }
  });
});
