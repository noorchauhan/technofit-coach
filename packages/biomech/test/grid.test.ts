/** Robustness across the build-plan grid: fps 30-240, cadence 150-190, contact 180-320 ms, noise 0-4 px, dropout 0-10%. */
import { describe, expect, it } from 'vitest';
import { runSide } from './helpers';

describe('grid', () => {
  const cases: { fps: number; cadence: number; contactMs: number; noisePx: number; dropout: number }[] = [];
  for (const fps of [30, 60, 120, 240])
    for (const [cadence, contactMs] of [
      [150, 320],
      [170, 250],
      [190, 180],
    ])
      for (const [noisePx, dropout] of [
        [0, 0],
        [4, 0.1],
      ])
        cases.push({ fps, cadence, contactMs, noisePx, dropout });

  for (const c of cases) {
    it(`fps ${c.fps} cadence ${c.cadence} contact ${c.contactMs} noise ${c.noisePx} dropout ${c.dropout}`, () => {
      const { res, m } = runSide({ ...c, seed: c.fps + c.cadence, durationS: 10 });
      expect(res.blocked).toBeUndefined();
      expect(res.strideCount).toBeGreaterThanOrEqual(8);
      const tol = c.fps >= 60 ? 2 : 4;
      expect(Math.abs(m('cadence')!.value - c.cadence)).toBeLessThanOrEqual(tol);
      const gct = m('ground_contact_time');
      expect(gct).toBeDefined();
      if (c.fps >= 60) expect(Math.abs(gct!.value - c.contactMs)).toBeLessThanOrEqual(c.noisePx > 2 ? 25 : 12);
      if (c.fps < 50) expect(m('cadence')!.confidence).toBe('low');
      for (const x of res.metrics) expect(Number.isFinite(x.value)).toBe(true);
    });
  }
});
