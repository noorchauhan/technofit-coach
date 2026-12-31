import { describe, expect, it } from 'vitest';
import { JUMP_BANDS, analyseJump, contactsProblem, jumpTechnique, synthJump, type JumpEvent, type SynthJumpOptions } from '../src';

const run = (o: SynthJumpOptions, extra: object = {}) => {
  const s = synthJump(o);
  const y = s.height * 0.8;
  const ppm = 1 / s.truth.mPerPx;
  const calibration = { x1: 200, y1: y, x2: 200 + 5 * ppm, y2: y, metres: 5 };
  const r = analyseJump(s.frames, { heightCm: 175 }, { event: o.event ?? 'long_jump', calibration, ...extra });
  return { ...s, r, m: (k: string) => r.metrics.find((x) => x.key === k)?.value ?? NaN };
};
const at = (s: ReturnType<typeof run>, role: string) => s.truth.contacts.find((c) => c.role === role)!;

describe.each(['long_jump', 'triple_jump'] as JumpEvent[])('%s contacts', (event) => {
  it.each([
    [120, 1, 0],
    [60, 1, 1],
    [60, -1, 2],
    [120, -1, 2],
    [240, 1, 2],
  ] as const)('are found at %i fps, direction %i, noise %i px', (fps, direction, noisePx) => {
    for (const seed of [1, 2, 3]) {
      const s = run({ event, fps, direction, noisePx, seed });
      expect(s.r.blocked).toBeUndefined();
      const want = s.truth.contacts.filter((c) => c.role !== 'approach');
      const got = s.r.jump!.contacts.filter((c) => c.role !== 'approach');
      expect(got.map((c) => c.role)).toEqual(want.map((c) => c.role));
      // 2 px of jitter is 2 cm on the body: twice what the pose model shows on a clear clip
      const tol = Math.max(18, 1600 / fps) * (noisePx > 1 ? 1.7 : 1);
      want.forEach((w, i) => {
        if (w.role !== 'landing') expect(got[i].foot).toBe(w.foot);
        expect(Math.abs(got[i].tdMs - w.tdMs), `${w.role} touch-down`).toBeLessThanOrEqual(tol);
        expect(Math.abs(got[i].toMs - w.toMs), `${w.role} take-off`).toBeLessThanOrEqual(tol);
      });
    }
  });
});

describe('long jump measures', () => {
  const s = run({ event: 'long_jump', fps: 120, noisePx: 1 });
  it('distance, speed and angle match the known jump', () => {
    const b = at(s, 'jump'),
      l = at(s, 'landing');
    expect(s.m('jump_distance')).toBeCloseTo(l.x - 0.14 - (b.x + 0.08), 0);
    expect(Math.abs(s.m('jump_distance') - (l.x - 0.14 - (b.x + 0.08)))).toBeLessThan(0.12);
    expect(Math.abs(s.m('takeoff_speed') - b.vx)).toBeLessThan(0.35);
    expect(Math.abs(s.m('takeoff_angle') - (Math.atan2(b.vy, b.vx) * 180) / Math.PI)).toBeLessThan(2.5);
    expect(Math.abs(s.m('approach_speed') - 8)).toBeLessThan(0.4);
  });
  it('contact time is within a frame and a half', () => {
    expect(Math.abs(s.m('lj_contact_time') - 130)).toBeLessThan(13);
  });
  it('the board line gives a gap and an estimate of the measured jump', () => {
    const b = at(s, 'jump');
    const boardX = (b.x + 0.08 + 0.1 + 1.5) / s.truth.mPerPx; // toe 10 cm behind the line
    const r = analyseJump(s.frames, { heightCm: 175 }, { event: 'long_jump', calibration: s.r.jump!.calibration, boardX });
    expect(r.metrics.find((m) => m.key === 'board_gap')!.value).toBeCloseTo(10, -1);
  });
});

describe('triple jump measures', () => {
  const s = run({ event: 'triple_jump', fps: 120, noisePx: 1 });
  it('phase shares match and add up to 100', () => {
    const [h, st, j, l] = ['hop', 'step', 'jump', 'landing'].map((k) => at(s, k).x);
    const total = l - 0.22 - h;
    expect(Math.abs(s.m('tj_hop_pct') - (100 * (st - h)) / total)).toBeLessThan(1.5);
    expect(Math.abs(s.m('tj_step_pct') - (100 * (j - st)) / total)).toBeLessThan(1.5);
    expect(s.m('tj_hop_pct') + s.m('tj_step_pct') + s.m('tj_jump_pct')).toBeCloseTo(100, 0);
    expect(Math.abs(s.m('jump_distance') - total)).toBeLessThan(0.15);
  });
  it('speed kept through each contact', () => {
    expect(Math.abs(s.m('tj_step_speed_kept') - (100 * 0.84) / 0.94)).toBeLessThan(4);
    expect(Math.abs(s.m('tj_jump_speed_kept') - (100 * 0.74) / 0.84)).toBeLessThan(4);
  });
});

describe('scale and time checks', () => {
  it('works without marks, from free fall, and says so', () => {
    const s = synthJump({ event: 'long_jump', fps: 120, noisePx: 1 });
    const r = analyseJump(s.frames, { heightCm: 175 }, { event: 'long_jump' });
    expect(r.jump!.scaleFrom).toBe('gravity');
    expect(Math.abs(r.jump!.mPerPx / s.truth.mPerPx - 1)).toBeLessThan(0.08);
    expect(r.metrics.find((m) => m.key === 'jump_distance')!.confidence).toBe('low');
  });
  it('notices wrong marks', () => {
    const s = synthJump({ event: 'long_jump', fps: 120, noisePx: 1 });
    const r = analyseJump(s.frames, { heightCm: 175 }, { event: 'long_jump', calibration: { x1: 0, y1: 0, x2: 500, y2: 0, metres: 7 } });
    expect(r.quality.checks.find((c) => c.key === 'scale')!.status).toBe('warn');
  });
  it('corrects slow motion', () => {
    const s = run({ event: 'long_jump', fps: 30, slowMotion: 4, noisePx: 0.5 });
    expect(s.r.jump!.slowMotion).toBe(4);
    expect(Math.abs(s.m('lj_contact_time') - 130)).toBeLessThan(14);
    expect(Math.abs(s.m('takeoff_speed') - at(s, 'jump').vx)).toBeLessThan(0.5);
  });
});

describe('coach corrections and refusals', () => {
  it('uses corrected contacts as given', () => {
    const s = run({ event: 'long_jump', fps: 120 });
    const contacts = s.r.jump!.contacts.map((c) => (c.role === 'jump' ? { ...c, toMs: c.tdMs + 150 } : c));
    const r = analyseJump(s.frames, { heightCm: 175 }, { event: 'long_jump', calibration: s.r.jump!.calibration, contacts });
    expect(r.jump!.reviewed).toBe(true);
    expect(r.metrics.find((m) => m.key === 'lj_contact_time')!.value).toBeCloseTo(150, -1);
  });
  it('refuses a clip with no jump, in plain words', () => {
    const s = synthJump({ event: 'long_jump', fps: 60, approachSteps: 6 });
    const cut = s.frames.filter((f) => f.tMs < s.truth.contacts[5].tdMs);
    const r = analyseJump(cut, { heightCm: 175 }, { event: 'long_jump' });
    expect(r.blocked).toMatch(/take-off|landing/i);
    expect(r.metrics).toEqual([]);
  });
  it('never puts a low-confidence measure in the priorities', () => {
    const s = run({ event: 'triple_jump', fps: 30, noisePx: 1 });
    for (const k of s.r.priorities) expect(s.r.metrics.find((m) => m.key === k)!.confidence).not.toBe('low');
  });
});

describe('imperfect tracking', () => {
  it.each(['long_jump', 'triple_jump'] as JumpEvent[])('%s: athlete runs into the frame and some frames are lost', (event) => {
    const s = synthJump({ event, fps: 60, noisePx: 1, seed: 4 });
    const frames = s.frames.map((f, i) => (i < 15 || i % 17 === 0 ? { ...f, pts: [] } : f));
    const r = analyseJump(frames, { heightCm: 175 }, { event });
    expect(r.blocked).toBeUndefined();
    const want = s.truth.contacts.filter((c) => c.role !== 'approach');
    const got = r.jump!.contacts.filter((c) => c.role !== 'approach');
    want.forEach((w, i) => expect(Math.abs(got[i].tdMs - w.tdMs)).toBeLessThan(35));
  });
  it('an empty clip and rubbish are refused, not crashed on', () => {
    expect(analyseJump([], { heightCm: 175 }, { event: 'long_jump' }).blocked).toBeTruthy();
    const none = Array.from({ length: 60 }, (_, i) => ({ tMs: i * 16.7, pts: [] }));
    expect(analyseJump(none, { heightCm: 175 }, { event: 'triple_jump' }).blocked).toMatch(/not found/);
  });
});

describe('judging', () => {
  it('names the technique by the 2-point rule', () => {
    expect(jumpTechnique(39, 28, 33)).toBe('hop-dominant');
    expect(jumpTechnique(34, 30, 36)).toBe('jump-dominant');
    expect(jumpTechnique(35.5, 30, 34.5)).toBe('balanced');
  });
  it('published world averages sit inside the ranges', () => {
    const world: Record<string, number[]> = {
      tj_hop_pct: [36.1, 35.8], tj_step_pct: [29, 29.9], tj_jump_pct: [34.9, 34.3],
      tj_hop_contact_time: [130, 120], tj_step_contact_time: [160, 160], tj_jump_contact_time: [170, 180],
      tj_step_speed_kept: [91.3, 87.3], tj_jump_speed_kept: [83.7, 83.4], lj_contact_time: [120, 130], takeoff_angle: [20.2, 26],
    };
    for (const [k, vs] of Object.entries(world)) {
      const b = JUMP_BANDS.find((x) => x.metric_key === k)!;
      for (const v of vs) expect(v >= b.low && v <= b.high, `${k} ${v}`).toBe(true);
    }
  });
  it('every range has a sentence for each side it can judge', () => {
    for (const b of JUMP_BANDS) {
      expect(b.explain_within).toBeTruthy();
      if (b.direction_low) expect(b.explain_low, b.metric_key).toBeTruthy();
      if (b.direction_high) expect(b.explain_high, b.metric_key).toBeTruthy();
    }
  });
  it('makes no report when the person followed stays in one place', () => {
    const s = synthJump({ event: 'long_jump', fps: 60 });
    const hip = (f: (typeof s.frames)[number]) => f.pts[23]?.x ?? 0;
    const x0 = hip(s.frames[0]);
    const panned = s.frames.map((f) => ({ ...f, pts: f.pts.map((p) => ({ ...p, x: p.x - hip(f) + x0 })) }));
    const r = analyseJump(panned, { heightCm: 175 }, { event: 'long_jump', contacts: s.truth.contacts.map(({ role, foot, tdMs, toMs }) => ({ role, foot, tdMs, toMs })) });
    expect(r.blocked).toMatch(/hardly moves/);
    expect(r.metrics).toEqual([]);
  });
  it('rejects contacts that are out of order or incomplete', () => {
    const c = [{ role: 'jump' as const, foot: 'L' as const, tdMs: 100, toMs: 230 }, { role: 'landing' as const, foot: 'L' as const, tdMs: 900, toMs: 900 }];
    expect(contactsProblem(c, 'long_jump')).toBeNull();
    expect(contactsProblem(c, 'triple_jump')).toBeTruthy();
    expect(contactsProblem([{ ...c[0], toMs: 90 }, c[1]], 'long_jump')).toMatch(/after/);
    expect(contactsProblem([c[0], { ...c[1], tdMs: 200, toMs: 200 }], 'long_jump')).toMatch(/after/);
  });
});
