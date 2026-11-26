import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sharedReport } from '@stridewise/shared';
import { makeTestApp, type TestCtx } from './helpers';

let t: TestCtx;
let coach: Awaited<ReturnType<TestCtx['coach']>>;
let analysisId: string;
beforeEach(async () => {
  t = await makeTestApp();
  coach = await t.coach('Coach One', 'one@example.test');
  const athleteId = (await t.athlete(coach.cookie)).id;
  analysisId = (await t.analysis(coach.cookie, athleteId)).id;
});
afterEach(() => t.close());

describe('share links', () => {
  it('creates an expiring link and stores only its hash', async () => {
    const res = await t.req('POST', `/api/analyses/${analysisId}/share`, { cookie: coach.cookie, json: { days: 7 } });
    expect(res.status).toBe(201);
    const s = await res.json();
    expect(s.url).toBe(`/share/${s.token}`);
    expect(s.expiresAt).toBe(t.clock.now + 7 * 24 * 3600 * 1000);
    const rows = t.sqlite.prepare('SELECT token_hash FROM share_links').all() as { token_hash: string }[];
    expect(rows[0].token_hash).not.toBe(s.token);
    expect((await t.req('POST', `/api/analyses/${analysisId}/share`, { cookie: coach.cookie, json: { days: 3 } })).status).toBe(400);
  });

  it('serves a read-only report with first name only, no notes or goals', async () => {
    await t.req('POST', `/api/analyses/${analysisId}/insights`, { cookie: coach.cookie, json: {} });
    const { token } = await (await t.req('POST', `/api/analyses/${analysisId}/share`, { cookie: coach.cookie, json: {} })).json();
    const res = await t.req('GET', `/api/share/${token}`);
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text);
    expect(sharedReport.safeParse(body).success).toBe(true);
    expect(body.athleteFirstName).toBe('Riya');
    expect(text).not.toContain('Menon');
    expect(text).not.toContain('private note');
    expect(text).not.toContain('half marathon');
    // the athlete view (screen F): a plain focus and scored measures; no notes, ranges, confidence or engine
    expect(body.focus.headline.length).toBeGreaterThan(5);
    expect(body.measures.length).toBeGreaterThan(3);
    expect(body.measures.every((m: { state: string }) => m.state !== 'info')).toBe(true);
    for (const banned of ['"band"', 'confidence', 'engineVersion', '"insight"', 'caveats', 'strengths', 'notes', 'goal_link', 'priorities']) expect(text).not.toContain(banned);
    expect(body.progress).toBeNull(); // first run: no progress section
    expect(body.keyframes[0].url).toBe(`/api/share/${token}/keyframes/foot_strike`);
    const img = await t.req('GET', body.keyframes[0].url);
    expect(img.headers.get('content-type')).toBe('image/jpeg');
    const kp = await t.req('GET', `/api/share/${token}/keypoints`);
    expect((await kp.json()).format).toBe('stridewise-keypoints');
  });

  it('expires', async () => {
    const { token } = await (await t.req('POST', `/api/analyses/${analysisId}/share`, { cookie: coach.cookie, json: { days: 1 } })).json();
    expect((await t.req('GET', `/api/share/${token}`)).status).toBe(200);
    t.clock.now += 24 * 3600 * 1000 + 1;
    expect((await t.req('GET', `/api/share/${token}`)).status).toBe(404);
    expect((await t.req('GET', `/api/share/${token}/keypoints`)).status).toBe(404);
  });

  it('unknown or malformed tokens are 404', async () => {
    expect((await t.req('GET', '/api/share/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')).status).toBe(404);
    expect((await t.req('GET', '/api/share/..%2F..%2Fetc')).status).toBe(404);
  });

  it('stops working when the analysis is deleted', async () => {
    const { token } = await (await t.req('POST', `/api/analyses/${analysisId}/share`, { cookie: coach.cookie, json: {} })).json();
    await t.req('DELETE', `/api/analyses/${analysisId}`, { cookie: coach.cookie });
    expect((await t.req('GET', `/api/share/${token}`)).status).toBe(404);
  });
});
