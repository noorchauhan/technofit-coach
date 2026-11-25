import { describe, expect, it } from 'vitest';
import { analyse, DEFAULT_BANDS, synthGait, KP, type Frame } from '../src/index';
import { runSide } from './helpers';

const opts = { view: 'side' as const, surface: 'treadmill' as const };
const FEET: number[] = [KP.L_HEEL, KP.R_HEEL, KP.L_TOE, KP.R_TOE];

describe('robustness', () => {
  it('handles empty input', () => {
    const res = analyse([], { heightCm: 175 }, DEFAULT_BANDS, opts);
    expect(res.metrics).toEqual([]);
    expect(res.blocked).toBeTruthy();
    expect(res.quality.overall).toBe('poor');
  });

  it('handles all-missing keypoints', () => {
    const frames: Frame[] = Array.from({ length: 300 }, (_, i) => ({ tMs: (i * 1000) / 60, pts: [] }));
    const res = analyse(frames, { heightCm: 175 }, DEFAULT_BANDS, opts);
    expect(res.metrics).toEqual([]);
    expect(res.blocked).toBeTruthy();
  });

  it('handles zero-visibility keypoints', () => {
    const r = synthGait({ fps: 60, durationS: 3 });
    const frames = r.frames.map((f) => ({ ...f, pts: f.pts.map((p) => ({ ...p, v: 0 })) }));
    const res = analyse(frames, { heightCm: 175 }, DEFAULT_BANDS, opts);
    expect(res.blocked).toBeTruthy();
  });

  it('handles a single stride without crashing', () => {
    const r = synthGait({ fps: 120, durationS: 0.7 });
    const res = analyse(r.frames, { heightCm: 175 }, DEFAULT_BANDS, opts);
    expect(res.strideCount).toBeLessThan(2);
    expect(res.blocked).toBeTruthy();
    expect(res.quality.checks.find((c) => c.key === 'stride_count')?.status).toBe('fail');
  });

  it('blocks below 25 fps', () => {
    const r = synthGait({ fps: 20, durationS: 5 });
    const res = analyse(r.frames, { heightCm: 175 }, DEFAULT_BANDS, opts);
    expect(res.blocked).toBeTruthy();
    expect(res.quality.checks[0]).toMatchObject({ key: 'frame_rate', status: 'fail' });
  });

  it('handles irregular timestamps (variable frame rate)', () => {
    const { res, m } = runSide({ fps: 60, timestampJitterMs: 4, noisePx: 1 });
    expect(res.blocked).toBeUndefined();
    expect(Math.abs(m('cadence')!.value - 170)).toBeLessThanOrEqual(2);
  });

  it('gives the same answer when the runner faces left', () => {
    const a = runSide({ fps: 120, noisePx: 1, seed: 9 });
    const b = runSide({ fps: 120, noisePx: 1, seed: 9, direction: -1 });
    expect(b.res.scale?.direction).toBe(-1);
    for (const k of ['cadence', 'ground_contact_time', 'trunk_lean', 'knee_flexion_contact', 'foot_strike_angle'])
      expect(Math.abs(a.m(k)!.value - b.m(k)!.value)).toBeLessThanOrEqual(1.5);
  });

  it('recovers from left/right label swaps', () => {
    const swapFrames = Array.from({ length: 40 }, (_, i) => 50 + i * 23);
    const { res, m } = runSide({ fps: 120, noisePx: 1, swapFrames });
    expect(res.blocked).toBeUndefined();
    expect(Math.abs(m('cadence')!.value - 170)).toBeLessThanOrEqual(1);
    expect(Math.abs(m('ground_contact_time')!.value - 250)).toBeLessThanOrEqual(12);
  });

  it('estimates overground speed from a fixed camera', () => {
    const { r, m } = runSide({ fps: 120, surface: 'overground', durationS: 4, cadence: 175, noisePx: 1, imageWidth: 3840, pxPerM: 250 });
    const truth = r.truth.speedMs * 3.6;
    expect(Math.abs(m('speed')!.value - truth) / truth).toBeLessThan(0.1);
  });

  it('flags missing feet and drops foot metrics only', () => {
    const r = synthGait({ fps: 120, noisePx: 1 });
    const frames = r.frames.map((f) => ({ ...f, pts: f.pts.map((p, j) => (FEET.includes(j) ? { ...p, v: 0.3 } : p)) }));
    const res = analyse(frames, { heightCm: 175 }, DEFAULT_BANDS, opts);
    expect(res.quality.checks.find((c) => c.key === 'feet_visible')?.status).toBe('fail');
    expect(res.metrics.find((x) => x.key === 'foot_strike_angle')).toBeUndefined();
  });

  it('warns when the camera is angled to the running line', () => {
    const r = synthGait({ fps: 60 });
    const wide = (j: number) => (j === KP.L_SHOULDER || j === KP.L_HIP ? -60 : j === KP.R_SHOULDER || j === KP.R_HIP ? 60 : 0);
    const frames = r.frames.map((f) => ({ ...f, pts: f.pts.map((p, j) => ({ ...p, x: p.x + wide(j) })) }));
    const res = analyse(frames, { heightCm: 175 }, DEFAULT_BANDS, opts);
    expect(res.quality.checks.find((c) => c.key === 'camera_angle')?.status).toBe('warn');
  });

  it('every metric carries a confidence and keyframes are in order', () => {
    const { res } = runSide({ fps: 120, noisePx: 2 });
    for (const x of res.metrics) expect(['high', 'medium', 'low']).toContain(x.confidence);
    expect(res.keyframes.map((k) => k.label)).toEqual(['foot_strike', 'midstance', 'toe_off']);
    expect(res.keyframes[0].tMs).toBeLessThan(res.keyframes[1].tMs);
    expect(res.keyframes[1].tMs).toBeLessThan(res.keyframes[2].tMs);
    expect(res.engineVersion).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
