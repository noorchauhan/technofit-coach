import { describe, expect, it } from 'vitest';
import { JUMP_BANDS, analyseJump, synthJump } from '@stridewise/biomech';
import library from '../../../seed/drills.json';
import { JUMP_CUES, JUMP_METRIC_INFO, METRIC_INFO } from '../src/index';

describe('jump copy', () => {
  it('every measure the engine produces has a name, a meaning and a method', () => {
    for (const event of ['long_jump', 'triple_jump'] as const) {
      const s = synthJump({ event });
      const r = analyseJump(s.frames, { heightCm: 175 }, { event, boardX: s.width / 2 });
      expect(r.metrics.length).toBeGreaterThan(12);
      for (const m of r.metrics) expect(METRIC_INFO[m.key]?.how, m.key).toBeTruthy();
    }
  });
  it('every range has copy, a cue and a drill', () => {
    const drills = library.drills;
    for (const b of JUMP_BANDS) {
      expect(JUMP_METRIC_INFO[b.metric_key], b.metric_key).toBeTruthy();
      expect(JUMP_CUES[b.metric_key], b.metric_key).toBeTruthy();
      expect(drills.some((d) => d.targets.includes(b.metric_key)), b.metric_key).toBe(true);
    }
  });
});
