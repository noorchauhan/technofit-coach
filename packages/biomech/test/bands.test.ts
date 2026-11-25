import { describe, expect, it } from 'vitest';
import { bandAt, judge, priorityScore, explain, DEFAULT_BANDS } from '../src/index';

const cadence = DEFAULT_BANDS.find((b) => b.metric_key === 'cadence')!;
const vo = DEFAULT_BANDS.find((b) => b.metric_key === 'vertical_oscillation')!;

describe('bands', () => {
  it('shifts the band with pace', () => {
    expect(bandAt(cadence, 10)).toEqual([154, 175]);
    const [lo, hi] = bandAt(cadence, 12);
    expect(lo).toBeCloseTo(159.6);
    expect(hi).toBeCloseTo(180.6);
  });
  it('assigns within, close and outside by tolerance units', () => {
    expect(judge(165, cadence, 10).state).toBe('within');
    expect(judge(150, cadence, 10)).toMatchObject({ state: 'close', direction: 'slightly low' });
    expect(judge(140, cadence, 10)).toMatchObject({ state: 'outside', direction: 'slightly low' });
    expect(judge(140, cadence, 10).distance).toBeCloseTo(14 / 10.5);
  });
  it('does not penalise the good side of a one-sided band', () => {
    expect(judge(2, vo).state).toBe('within');
    expect(judge(11, vo)).toMatchObject({ state: 'close', direction: 'bouncing' });
  });
  it('ranks priorities by distance x evidence x confidence', () => {
    expect(priorityScore(2, 3, 'high')).toBeGreaterThan(priorityScore(2, 3, 'low'));
    expect(priorityScore(1, 3, 'high')).toBeGreaterThan(priorityScore(1, 1, 'high'));
  });
  it('explains from the band text', () => {
    expect(explain({ state: 'within', value: 165, band: [154, 175] }, cadence)).toBe(cadence.explain_within);
    expect(explain({ state: 'close', value: 150, band: [154, 175] }, cadence)).toBe(cadence.explain_low);
  });
});
