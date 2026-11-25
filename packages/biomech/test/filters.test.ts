import { describe, it, expect } from 'vitest';
import { fillGaps, lowpass, median } from '../src/filters';

describe('filters', () => {
  it('fills short gaps only', () => {
    expect(fillGaps([0, NaN, 2], 1)).toEqual([0, 1, 2]);
    expect(fillGaps([0, NaN, NaN, 3], 1).map(Number.isNaN)).toEqual([false, true, true, false]);
  });
  it('keeps a constant signal constant', () => {
    const y = lowpass(new Array(100).fill(5), 120, 8);
    for (const v of y) expect(v).toBeCloseTo(5, 6);
  });
  it('median ignores NaN', () => expect(median([3, NaN, 1, 2])).toBe(2));
});
