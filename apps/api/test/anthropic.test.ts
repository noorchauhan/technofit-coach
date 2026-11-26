/**
 * Anthropic adapter: checks the real SDK request on the wire (stubbed fetch, no network, no cost).
 */
import { describe, expect, it } from 'vitest';
import { ANTHROPIC_DEFAULT_MODEL, ANTHROPIC_MODELS, INSIGHT_JSON_SCHEMA, type InsightInput } from '@stridewise/shared';
import { anthropicProvider } from '../src/llm/anthropic';

const input: InsightInput = {
  athlete: { height_cm: 172 },
  capture: { view: 'side', surface: 'treadmill', fps: 120, strides: 12 },
  quality: { overall: 'good', warnings: [] },
  metrics: [{ key: 'cadence', value: 162, unit: 'spm', band: [154, 175], state: 'within', confidence: 'high' }],
  priorities: [],
  allowed_drills: [],
};
const good = {
  headline: 'Step rate suits this pace; keep it relaxed.',
  strengths: ['Cadence is in range.'],
  focus_areas: [{ metric: 'cadence', finding: 'Within range.', why_it_matters: 'Rhythm.', cue: 'Quick, light steps.', drill_ids: [], certainty: 'high' }],
  progress_note: '',
  retest_in_weeks: 4,
  caveats: [],
  simple_explanation: 'Your step rhythm suits this pace. Keep your steps quick and light, like running over warm sand.',
  goal_link: '',
  visual_notes: [],
};

function stub(reply: { stop_reason?: string; text?: string; status?: number }) {
  const calls: { url: string; headers: Headers; body: any }[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    if (reply.status && reply.status !== 200)
      return new Response(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'model not found' } }), {
        status: reply.status,
        headers: { 'content-type': 'application/json' },
      });
    return new Response(
      JSON.stringify({
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-5',
        content: [{ type: 'text', text: reply.text ?? JSON.stringify(good) }],
        stop_reason: reply.stop_reason ?? 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 900, output_tokens: 120 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;
  return { calls, fetchImpl };
}

const run = (model: string, reply: Parameters<typeof stub>[0] = {}) => {
  const s = stub(reply);
  const p = anthropicProvider('test-key', s.fetchImpl);
  return { s, out: p.generate(input, { model, system: 'You are a coach.', jsonSchema: INSIGHT_JSON_SCHEMA }) };
};

describe('anthropic adapter', () => {
  it('defaults to Claude Opus 5.5 with structured output, no temperature, and the server-side fallback', async () => {
    const { s, out } = run('');
    const res = await out;
    expect(res.output).toMatchObject({ headline: good.headline });
    expect(res.tokensIn).toBe(900);
    const body = s.calls[0].body;
    expect(body.model).toBe(ANTHROPIC_DEFAULT_MODEL);
    expect(body.model).toBe('claude-opus-5-5');
    expect(body.temperature).toBeUndefined();
    expect(body.output_config.format.type).toBe('json_schema');
    expect(body.output_config.effort).toBe('medium');
    expect(body.fallbacks).toBe('default');
    expect(s.calls[0].headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(s.calls[0].headers.get('authorization')).toBe('Bearer test-key'); // SDK 1.x sends the key as a bearer token
  });

  it('uses Haiku 5.5 when selected, without the fallback (Haiku has none)', async () => {
    const { s, out } = run('claude-haiku-5-5');
    await out;
    expect(s.calls[0].body.model).toBe('claude-haiku-5-5');
    expect(s.calls[0].body.fallbacks).toBeUndefined();
    expect(s.calls[0].body.output_config.effort).toBe('medium');
  });

  it('passes a typed-in model name through and sends no effort for unknown models', async () => {
    const { s, out } = run('  claude-some-future-model  ');
    await out;
    expect(s.calls[0].body.model).toBe('claude-some-future-model');
    expect(s.calls[0].body.output_config.effort).toBeUndefined();
  });

  it('treats a refusal as a failure so the rule-based notes take over', async () => {
    await expect(run('claude-opus-5-5', { stop_reason: 'refusal', text: '' }).out).rejects.toThrow(/declined/);
  });

  it('reports an unknown model clearly', async () => {
    await expect(run('claude-nope', { status: 404 }).out).rejects.toThrow(/Unknown Claude model/);
  });

  it('offers Opus, Sonnet, Haiku and Fable in the model list', () => {
    const ids = ANTHROPIC_MODELS.map((m) => m.id);
    for (const id of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2']) expect(ids).toContain(id);
  });
});
