import { describe, expect, it } from 'vitest';
import { analyse, DEFAULT_BANDS, synthGait, encodeKeypoints } from '@stridewise/biomech';
import {
  analysisResult,
  keypointsFile,
  insightOutput,
  buildInsightInput,
  checkInsight,
  ruleBasedInsight,
  insightInput,
  createAthleteBody,
  METRIC_INFO,
  type InsightOutput,
} from '../src/index';

const drills = [
  { id: 'd01', title: 'Cadence ladder', description: '', targets: ['cadence', 'overstride_shank_angle'], level: 'all' as const, active: true },
  { id: 'd05', title: 'Low-bounce running', description: '', targets: ['vertical_oscillation'], level: 'all' as const, active: true },
];

function sample() {
  const r = synthGait({ fps: 120, noisePx: 2, overstrideM: 0.26, cadence: 160, contactMs: 280, verticalOscCm: 11 });
  const res = analyse(r.frames, { heightCm: 175, speedKmh: 10 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill' });
  return { r, res };
}

describe('contract', () => {
  it('biomech output parses as analysisResult', () => {
    const { res } = sample();
    expect(analysisResult.safeParse(JSON.parse(JSON.stringify(res))).success).toBe(true);
  });
  it('encoded keypoints parse as keypointsFile', () => {
    const { r } = sample();
    expect(keypointsFile.safeParse(encodeKeypoints(r.frames.slice(0, 50), 1280, 720)).success).toBe(true);
  });
  it('every metric the engine emits has display copy', () => {
    const { res } = sample();
    for (const m of res.metrics) expect(METRIC_INFO[m.key], m.key).toBeDefined();
  });
  it('athlete creation requires consent', () => {
    expect(createAthleteBody.safeParse({ name: 'A', heightCm: 170 }).success).toBe(false);
    expect(createAthleteBody.safeParse({ name: 'A', heightCm: 170, consent: true }).success).toBe(true);
  });
});

describe('insights', () => {
  const { res } = sample();
  const input = buildInsightInput({
    athlete: { heightCm: 175, weightKg: 64, typicalPaceSPerKm: 330, goals: 'first half marathon' },
    capture: { view: 'side', surface: 'treadmill', fps: res.fps, strides: res.strideCount },
    quality: res.quality,
    metrics: res.metrics,
    priorities: res.priorities,
    drills,
  });

  it('builds a valid input without identity fields', () => {
    expect(insightInput.safeParse(input).success).toBe(true);
    expect(JSON.stringify(input)).not.toMatch(/name|email|birth/i);
  });

  it('rule-based fallback passes schema and server checks', () => {
    const out = ruleBasedInsight(input, DEFAULT_BANDS);
    expect(insightOutput.safeParse(out).success).toBe(true);
    expect(checkInsight(out, input)).toEqual([]);
    expect(out.focus_areas[0].metric).toBe(input.priorities[0]);
  });

  it('rejects invented numbers, unknown metrics and drills outside the allow-list', () => {
    const bad: InsightOutput = {
      headline: 'Your cadence of 999 steps is the main thing.',
      strengths: [],
      focus_areas: [{ metric: 'not_a_metric', finding: 'x', why_it_matters: 'y', cue: 'z', drill_ids: ['d99'], certainty: 'high' }],
      progress_note: '',
      retest_in_weeks: 4,
      caveats: [],
    };
    const problems = checkInsight(bad, input);
    expect(problems.some((p) => p.includes('999'))).toBe(true);
    expect(problems.some((p) => p.includes('not_a_metric'))).toBe(true);
    expect(problems.some((p) => p.includes('d99'))).toBe(true);
  });
});
