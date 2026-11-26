import { describe, expect, it } from 'vitest';
import { analyse, DEFAULT_BANDS, synthGait, encodeKeypoints } from '@stridewise/biomech';
import {
  analysisResult,
  keypointsFile,
  insightOutput,
  storedInsightOutput,
  redactNotes,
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
      simple_explanation: 'You run with a quick rhythm of 999 steps and it looks relaxed overall.',
      goal_link: '',
      visual_notes: [],
    };
    const problems = checkInsight(bad, input);
    expect(problems.some((p) => p.includes('simple_explanation'))).toBe(true);
    expect(problems.some((p) => p.includes('999'))).toBe(true);
    expect(problems.some((p) => p.includes('not_a_metric'))).toBe(true);
    expect(problems.some((p) => p.includes('d99'))).toBe(true);
  });

  it('the rule-based notes carry a plain summary with no numbers, and a goal line when a goal is set', () => {
    const out = ruleBasedInsight(input, DEFAULT_BANDS);
    expect(out.simple_explanation.length).toBeGreaterThan(40);
    expect(out.simple_explanation).not.toMatch(/\d/);
    expect(out.goal_link).toContain('first half marathon');
    const noGoal = ruleBasedInsight({ ...input, athlete: { height_cm: 175 } }, DEFAULT_BANDS);
    expect(noGoal.goal_link).toBe('');
  });

  it('notes and goals reach the AI only with names, emails, phones and links removed', () => {
    const red = redactNotes('Riya had a sore calf in March. Call Riya on +44 7700 900123 or riya.m@club.org, see https://x.example/p', 'Riya Menon');
    expect(red).not.toMatch(/Riya|7700|club\.org|x\.example/);
    expect(red).toContain('sore calf');
    expect(red).toContain('the athlete');
  });

  it('filming advice frame rates are allowed in prose', () => {
    const out = { ...ruleBasedInsight(input, DEFAULT_BANDS), caveats: ['Re-film at 60 fps or more, ideally 120 fps.'] };
    expect(checkInsight(out, input)).toEqual([]);
  });

  it('visual notes are refused when no photos were attached', () => {
    const out = { ...ruleBasedInsight(input, DEFAULT_BANDS), visual_notes: ['Arms swing across the body.'] };
    expect(checkInsight(out, input)).toContain('visual_notes must be empty when no photos were attached');
    const withPhotos = { ...input, key_moments: [{ moment: 'foot_strike' as const, foot: 'left' as const }] };
    expect(checkInsight(out, withPhotos)).toEqual([]);
    expect(checkInsight({ ...out, visual_notes: ['Knee bent about 47 degrees.'] }, withPhotos).some((p) => p.includes('47'))).toBe(true);
  });

  it('a goal_link is refused when no goal was given', () => {
    const out = { ...ruleBasedInsight(input, DEFAULT_BANDS), goal_link: 'For your marathon.' };
    expect(checkInsight(out, { ...input, athlete: { height_cm: 175 } })).toContain('goal_link must be empty when no goal is given');
  });

  it('notes stored by prompt 1.0.0 still read, with empty plain-language fields', () => {
    const old = { headline: 'Main focus: cadence. Quick steps.', strengths: [], focus_areas: [{ metric: 'cadence', finding: 'a', why_it_matters: 'b', cue: 'c', drill_ids: [], certainty: 'high' }], progress_note: '', retest_in_weeks: 4, caveats: [] };
    const p = storedInsightOutput.safeParse(old);
    expect(p.success).toBe(true);
    expect(p.success && p.data.simple_explanation).toBe('');
    expect(insightOutput.safeParse(old).success).toBe(false);
  });
});
