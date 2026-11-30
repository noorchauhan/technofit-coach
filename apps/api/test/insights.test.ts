import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { insightOutput, type InsightInput } from '@stridewise/shared';
import { analysisBody, makeTestApp, type TestCtx } from './helpers';
import type { InsightProvider } from '../src/llm/provider';
import { PROMPT_VERSION } from '../src/llm/prompt';

let t: TestCtx;
let coach: Awaited<ReturnType<TestCtx['coach']>>;
let analysisId: string;

async function setModel(model = 'test/model') {
  const admin = await t.adminCookie();
  await t.req('PUT', '/api/admin/settings', { cookie: admin, json: { llmProvider: 'openrouter', llmModel: model, visionEnabled: false } });
}

function validFor(input: InsightInput) {
  const top = input.priorities[0] ?? input.metrics[0].key;
  const drill = input.allowed_drills.find((d) => d.targets.includes(top));
  return {
    headline: 'Land a little closer under your hips on each step.',
    strengths: ['Steady rhythm.'],
    focus_areas: [
      { metric: top, finding: 'The foot lands ahead of the body.', why_it_matters: 'It brakes each step.', cue: 'Land under your hips.', drill_ids: drill ? [drill.id] : [], certainty: 'medium' },
    ],
    progress_note: '',
    retest_in_weeks: 4,
    caveats: [],
    simple_explanation: 'Your running looks relaxed. Try to let each foot land a little closer under your body, like stepping onto a moving walkway.',
    goal_link: input.athlete.goal ? 'Smoother steps make the long run feel easier.' : '',
    visual_notes: input.key_moments?.length ? ['Your arms stay relaxed and swing forward and back.'] : [],
  };
}

function mockProvider(replies: ((input: InsightInput, call: number) => unknown)[]): InsightProvider & { calls: { retryNote?: string; input: InsightInput }[] } {
  const calls: { retryNote?: string; input: InsightInput }[] = [];
  return {
    name: 'openrouter',
    calls,
    async generate(input, opts) {
      calls.push({ retryNote: opts.retryNote, input });
      const r = replies[Math.min(calls.length - 1, replies.length - 1)](input, calls.length);
      if (r instanceof Error) throw r;
      return { output: r, tokensIn: 100, tokensOut: 50 };
    },
  };
}

const storedOutputs = () => (t.sqlite.prepare('SELECT source, output_json FROM insights').all() as { source: string; output_json: string }[]);

beforeEach(async () => {
  t = await makeTestApp();
  coach = await t.coach('Coach One', 'one@example.test');
  const athleteId = (await t.athlete(coach.cookie)).id;
  analysisId = (await t.analysis(coach.cookie, athleteId)).id;
});
afterEach(() => t.close());

describe('insights', () => {
  it('with no API key returns rule-based text and stores it', async () => {
    const res = await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} });
    expect(res.status).toBe(200);
    const rec = await res.json();
    expect(rec.source).toBe('rules');
    expect(rec.fallbackReason).toMatch(/API key/);
    expect(rec.promptVersion).toBe(PROMPT_VERSION);
    expect(insightOutput.safeParse(rec.output).success).toBe(true);
    const again = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(again.cached).toBe(true);
    const detail = await (await t.req('GET', `/api/analyses/${analysisId}`, { cookie: coach.cookie })).json();
    expect(detail.insight.source).toBe('rules');
    expect(detail.promptVersion).toBe(PROMPT_VERSION);
  });

  it('falls back when a provider exists but no model is set', async () => {
    t.mock.provider = mockProvider([validFor]);
    const rec = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(rec.source).toBe('rules');
    expect(rec.fallbackReason).toMatch(/model/);
  });

  it('valid provider output is stored and then served from cache', async () => {
    await setModel();
    const p = mockProvider([validFor]);
    t.mock.provider = p;
    const rec = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(rec).toMatchObject({ source: 'llm', provider: 'openrouter', model: 'test/model', cached: false });
    const again = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(again.cached).toBe(true);
    expect(p.calls.length).toBe(1);
    const row = t.sqlite.prepare('SELECT tokens_in, tokens_out, prompt_version FROM insights').get() as any;
    expect(row).toMatchObject({ tokens_in: 100, tokens_out: 50, prompt_version: PROMPT_VERSION });
  });

  it('the LLM input carries no name, email or date of birth; goal and redacted notes are included', async () => {
    await setModel();
    const p = mockProvider([validFor]);
    t.mock.provider = p;
    await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} });
    const sent = JSON.stringify(p.calls[0].input);
    expect(sent).not.toContain('Riya');
    expect(sent).not.toContain('example.test');
    expect(p.calls[0].input.athlete.goal).toBe('first half marathon');
    expect(p.calls[0].input.athlete.coach_notes).toBe('private note');
    expect(p.calls[0].input.allowed_drills.length).toBe(14);
  });

  it('invalid JSON twice falls back to rules and stores no invalid output', async () => {
    await setModel();
    const p = mockProvider([() => ({ nope: true }), () => 'not json at all']);
    t.mock.provider = p;
    const rec = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(rec.source).toBe('rules');
    expect(p.calls.length).toBe(2);
    expect(p.calls[1].retryNote).toBeTruthy();
    const rows = storedOutputs();
    expect(rows.length).toBe(1);
    expect(rows[0].source).toBe('rules');
    for (const r of rows) expect(insightOutput.safeParse(JSON.parse(r.output_json)).success).toBe(true);
  });

  it('an invented number triggers one retry, then succeeds', async () => {
    await setModel();
    const p = mockProvider([(i) => ({ ...validFor(i), headline: 'Your cadence of 999 steps is the big one here.' }), validFor]);
    t.mock.provider = p;
    const rec = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(rec.source).toBe('llm');
    expect(p.calls[1].retryNote).toMatch(/999/);
  });

  it('an invented number on both attempts falls back to rules', async () => {
    await setModel();
    const bad = (i: InsightInput) => ({ ...validFor(i), headline: 'Your cadence of 999 steps is the big one here.' });
    t.mock.provider = mockProvider([bad, bad]);
    const rec = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(rec.source).toBe('rules');
    expect(rec.fallbackReason).toMatch(/checks/);
    expect(storedOutputs().every((r) => !r.output_json.includes('999'))).toBe(true);
  });

  it('a drill outside the allow-list is rejected', async () => {
    await setModel();
    const bad = (i: InsightInput) => {
      const v = validFor(i);
      v.focus_areas[0].drill_ids = ['d999'];
      return v;
    };
    t.mock.provider = mockProvider([bad, bad]);
    const rec = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(rec.source).toBe('rules');
  });

  it('a provider error falls back to rules', async () => {
    await setModel();
    t.mock.provider = mockProvider([() => new Error('network down')]);
    const rec = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(rec.source).toBe('rules');
    expect(rec.fallbackReason).toMatch(/reached/);
  });

  it('includes the previous analysis of the same view', async () => {
    await setModel();
    const p = mockProvider([validFor]);
    t.mock.provider = p;
    t.clock.now += 1000;
    const athleteId = (await (await t.req('GET', '/api/athletes', { cookie: coach.cookie })).json())[0].id;
    const second = await t.analysis(coach.cookie, athleteId);
    await t.req('POST', `/api/analyses/${second.id}/insights`, { cookie: coach.cookie, json: {} });
    expect(p.calls[0].input.previous?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('coaching notes are written once per analysis', () => {
  const post = (json: unknown = {}) => t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json });
  const rows = () => (t.sqlite.prepare('SELECT source FROM insights WHERE analysis_id = ?').all(analysisId) as { source: string }[]);

  it('a failing AI is called once, not on every report open', async () => {
    await setModel();
    const p = mockProvider([() => new Error('provider down')]);
    t.mock.provider = p;
    const first = await (await post()).json();
    expect(first.source).toBe('rules');
    const callsAfterFirst = p.calls.length; // one generation (with its single retry)
    for (let i = 0; i < 5; i++) expect((await (await post()).json()).cached).toBe(true);
    expect(p.calls.length).toBe(callsAfterFirst);
    expect(rows()).toHaveLength(1);
  });

  it('concurrent requests share one generation', async () => {
    await setModel();
    const p = mockProvider([validFor]);
    t.mock.provider = p;
    const results = await Promise.all([post(), post(), post()].map(async (r) => (await r).json()));
    expect(p.calls.length).toBe(1);
    expect(new Set(results.map((r) => r.createdAt)).size).toBe(1);
    expect(rows()).toHaveLength(1);
  });

  it('changing the model or provider does not rewrite stored notes', async () => {
    await setModel('model/a');
    const p = mockProvider([validFor]);
    t.mock.provider = p;
    const first = await (await post()).json();
    await setModel('model/b');
    const again = await (await post()).json();
    expect(again).toMatchObject({ cached: true, model: 'model/a', createdAt: first.createdAt });
    expect(p.calls.length).toBe(1);
  });

  it('an explicit regenerate replaces rule-based notes with AI notes once, keeping one record', async () => {
    const rules = await (await post()).json(); // no key yet: rule-based
    expect(rules.source).toBe('rules');
    await setModel();
    const p = mockProvider([validFor]);
    t.mock.provider = p;
    expect((await (await post()).json()).source).toBe('rules'); // plain open: still the stored notes
    expect(p.calls.length).toBe(0);
    const ai = await (await post({ regenerate: true })).json();
    expect(ai.source).toBe('llm');
    expect(rows()).toEqual([{ source: 'llm' }]);
  });

  it('AI-written notes are never regenerated, even when asked', async () => {
    await setModel();
    const p = mockProvider([validFor]);
    t.mock.provider = p;
    await post();
    const again = await (await post({ regenerate: true })).json();
    expect(again.cached).toBe(true);
    expect(p.calls.length).toBe(1);
  });
});

describe('vision check', () => {
  async function setVision(on: boolean) {
    const admin = await t.adminCookie();
    await t.req('PUT', '/api/admin/settings', { cookie: admin, json: { llmProvider: 'openrouter', llmModel: 'test/model', visionEnabled: on } });
    // photos are part of Premium and Ultra (docs/PLANS_DESIGN.md); new coaches start on Free
    await t.req('PATCH', `/api/admin/users/${coach.id}`, { cookie: admin, json: { plan: 'premium' } });
  }
  type Call = { input: InsightInput; images?: { caption: string; jpegBase64: string }[] };
  function capture() {
    const calls: Call[] = [];
    t.mock.provider = {
      name: 'openrouter',
      async generate(input, opts) {
        calls.push({ input, images: opts.images });
        return { output: validFor(input), tokensIn: 1, tokensOut: 1 };
      },
    };
    return calls;
  }

  it('off (the default): no photos are sent and there are no visual notes', async () => {
    await setVision(false);
    const calls = capture();
    const rec = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(calls[0].images).toBeUndefined();
    expect(calls[0].input.key_moments).toBeUndefined();
    expect(rec.output.visual_notes).toEqual([]);
  });

  it('on: the stored key-moment JPEGs go with the numbers, and the notes keep what the AI saw', async () => {
    await setVision(true);
    const calls = capture();
    const rec = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(calls[0].images?.length).toBeGreaterThan(0);
    expect(calls[0].images![0].caption).toMatch(/^Photo 1: /);
    expect(Buffer.from(calls[0].images![0].jpegBase64, 'base64').subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8])); // JPEG
    expect(calls[0].input.key_moments?.length).toBe(calls[0].images!.length);
    expect(rec.source).toBe('llm');
    expect(rec.output.visual_notes).toEqual(['Your arms stay relaxed and swing forward and back.']);
  });

  it('never sends drawn stick-figure stills (keypoints imports), even with vision on', async () => {
    await setVision(true);
    const athleteId = (await t.athlete(coach.cookie, 'Stick Figure')).id;
    const res = await t.req('POST', '/api/analyses', { cookie: coach.cookie, json: analysisBody(athleteId, false, false) });
    const id = (await res.json()).id;
    const calls = capture();
    const rec = await (await t.req('POST', `/api/analyses/${id}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(calls[0].images).toBeUndefined();
    expect(calls[0].input.key_moments).toBeUndefined();
    expect(rec.output.visual_notes).toEqual([]);
  });
});

describe('monthly AI limits', () => {
  it('over the plan allowance, notes come from the reference ranges and the AI is not called', async () => {
    const admin = await t.adminCookie();
    await t.req('PUT', '/api/admin/settings', { cookie: admin, json: { llmProvider: 'openrouter', llmModel: 'test/model', visionEnabled: false, aiMonthlyLimitTotal: 0 } });
    await t.req('PATCH', `/api/admin/users/${coach.id}`, { cookie: admin, json: { aiAllowance: 1 } });
    const p = mockProvider([validFor]);
    t.mock.provider = p;
    const first = await (await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(first.source).toBe('llm');
    const athleteId = (await t.athlete(coach.cookie, 'Second Runner')).id;
    const second = (await t.analysis(coach.cookie, athleteId)).id;
    const rec = await (await t.req('POST', `/api/analyses/${second}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(rec.source).toBe('rules');
    expect(rec.limit).toBe('plan');
    expect(p.calls.length).toBe(1);
  });
});
