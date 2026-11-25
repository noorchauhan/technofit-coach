/**
 * Phase 1 acceptance gate (docs/BUILD_PLAN.md), on synthetic data at 120 fps with 2 px noise:
 * cadence error <= 1 spm; contact time MAE <= 10 ms; knee flexion at contact error <= 3 deg;
 * trunk lean error <= 2 deg; foot-strike class correct in >= 90% of cases.
 */
import { describe, expect, it } from 'vitest';
import { footStrikeClass } from '../src/index';
import { contactMAE, runSide } from './helpers';

const GRID: [number, number][] = [
  [150, 300],
  [160, 280],
  [170, 250],
  [180, 220],
  [190, 190],
];

describe('phase 1 gate: 120 fps, 2 px noise', () => {
  for (const [cadence, contactMs] of GRID) {
    for (const seed of [1, 2]) {
      it(`cadence ${cadence}, contact ${contactMs} ms, seed ${seed}`, () => {
        const lean = 4 + seed * 2;
        const knee = 10 + seed * 4;
        const { r, res, m } = runSide({ fps: 120, noisePx: 2, cadence, contactMs, trunkLeanDeg: lean, kneeFlexContactDeg: knee, seed });
        expect(res.blocked).toBeUndefined();
        expect(Math.abs(m('cadence')!.value - cadence)).toBeLessThanOrEqual(1);
        const { mae, n } = contactMAE(r, res);
        expect(n).toBeGreaterThan(15);
        expect(mae).toBeLessThanOrEqual(10);
        expect(Math.abs(m('knee_flexion_contact')!.value - r.truth.kneeFlexContact)).toBeLessThanOrEqual(3);
        expect(Math.abs(m('trunk_lean')!.value - lean)).toBeLessThanOrEqual(2);
      });
    }
  }

  it('classifies foot strike correctly in >= 90% of cases', () => {
    const angles = [-12, -8, -5, -3.5, 1, 3, 5, 6, 10, 12, 16, 20];
    let ok = 0,
      total = 0;
    for (const fsa of angles)
      for (const seed of [3, 4, 5]) {
        const { m } = runSide({ fps: 120, noisePx: 2, footStrikeAngleDeg: fsa, seed, durationS: 8 });
        total++;
        if (m('foot_strike_pattern')?.label === footStrikeClass(fsa)) ok++;
      }
    expect(ok / total).toBeGreaterThanOrEqual(0.9);
  });
});
