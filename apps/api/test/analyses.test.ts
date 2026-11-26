import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { analysisBody, makeTestApp, sampleAnalysis, JPEG_DATA_URL, type TestCtx } from './helpers';
import { analysisDetail } from '@stridewise/shared';
import { ENGINE_VERSION } from '@stridewise/biomech';

let t: TestCtx;
let coach: Awaited<ReturnType<TestCtx['coach']>>;
let athleteId: string;
beforeEach(async () => {
  t = await makeTestApp();
  coach = await t.coach('Coach One', 'one@example.test');
  athleteId = (await t.athlete(coach.cookie)).id;
});
afterEach(() => t.close());

describe('analyses', () => {
  it('saves and reopens a report identically (metrics, quality, events, keyframes, keypoints)', async () => {
    const created = await t.analysis(coach.cookie, athleteId);
    expect(analysisDetail.safeParse(created).success).toBe(true);
    const { result, keypoints } = sampleAnalysis();
    const res = await t.req('GET', `/api/analyses/${created.id}`, { cookie: coach.cookie });
    expect(res.status).toBe(200);
    const d = await res.json();
    expect(d).toEqual(created);
    expect(d.metrics).toEqual(JSON.parse(JSON.stringify(result.metrics)));
    expect(d.quality).toEqual(result.quality);
    expect(d.events).toEqual(JSON.parse(JSON.stringify(result.events)));
    expect(d.priorities).toEqual(result.priorities);
    expect(d.engineVersion).toBe(ENGINE_VERSION);
    expect(d.keyframes.map((k: any) => k.label)).toEqual(['foot_strike', 'midstance', 'toe_off']);
    expect(d.keyframes[0].url).toBe(`/api/analyses/${created.id}/keyframes/foot_strike`);
    expect(d).toMatchObject({ hasKeypoints: true, hasVideo: false, insight: null, athlete: { id: athleteId, name: 'Riya Menon' } });
    expect(d.drills.length).toBe(14);

    const kp = await t.req('GET', `/api/analyses/${created.id}/keypoints`, { cookie: coach.cookie });
    expect(await kp.json()).toEqual(keypoints);
    const img = await t.req('GET', `/api/analyses/${created.id}/keyframes/foot_strike`, { cookie: coach.cookie });
    expect(img.headers.get('content-type')).toBe('image/jpeg');
    expect(Buffer.from(await img.arrayBuffer()).toString('base64')).toBe(JPEG_DATA_URL.split(',')[1]);
    expect((await t.req('GET', `/api/analyses/${created.id}/keyframes/nope`, { cookie: coach.cookie })).status).toBe(404);
  });

  it('rejects a bad body, non-JPEG keyframes and a view mismatch', async () => {
    expect((await t.req('POST', '/api/analyses', { cookie: coach.cookie, json: { athleteId } })).status).toBe(400);
    const png = analysisBody(athleteId);
    png.keyframes[0].dataUrl = 'data:image/png;base64,AAAA';
    expect((await t.req('POST', '/api/analyses', { cookie: coach.cookie, json: png })).status).toBe(400);
    const fake = analysisBody(athleteId);
    fake.keyframes[0].dataUrl = 'data:image/jpeg;base64,AAAAAAAA';
    expect((await t.req('POST', '/api/analyses', { cookie: coach.cookie, json: fake })).status).toBe(400);
    const mismatch = { ...analysisBody(athleteId), view: 'back' };
    expect((await t.req('POST', '/api/analyses', { cookie: coach.cookie, json: mismatch })).status).toBe(400);
    expect((await t.req('POST', '/api/analyses', { cookie: coach.cookie, json: analysisBody('unknown') })).status).toBe(404);
  });

  it('deletes an analysis and its files', async () => {
    const a = await t.analysis(coach.cookie, athleteId);
    expect((await t.req('DELETE', `/api/analyses/${a.id}`, { cookie: coach.cookie })).status).toBe(204);
    expect((await t.req('GET', `/api/analyses/${a.id}`, { cookie: coach.cookie })).status).toBe(404);
    expect((await t.req('GET', `/api/analyses/${a.id}/keypoints`, { cookie: coach.cookie })).status).toBe(404);
  });

  it('stores video only when keep video was ticked', async () => {
    const no = await t.analysis(coach.cookie, athleteId);
    const up = await t.req('POST', `/api/analyses/${no.id}/video`, { cookie: coach.cookie, headers: { 'content-type': 'video/mp4' }, body: new Uint8Array([1, 2, 3]) });
    expect(up.status).toBe(400);
    const yes = await t.analysis(coach.cookie, athleteId, { keepVideo: true });
    const bad = await t.req('POST', `/api/analyses/${yes.id}/video`, { cookie: coach.cookie, headers: { 'content-type': 'text/plain' }, body: 'x' });
    expect(bad.status).toBe(400);
    const ok = await t.req('POST', `/api/analyses/${yes.id}/video`, { cookie: coach.cookie, headers: { 'content-type': 'video/mp4' }, body: new Uint8Array([1, 2, 3, 4]) });
    expect(ok.status).toBe(204);
    const d = await (await t.req('GET', `/api/analyses/${yes.id}`, { cookie: coach.cookie })).json();
    expect(d.hasVideo).toBe(true);
    const v = await t.req('GET', `/api/analyses/${yes.id}/video`, { cookie: coach.cookie });
    expect(Array.from(new Uint8Array(await v.arrayBuffer()))).toEqual([1, 2, 3, 4]);
    expect((await t.req('GET', `/api/analyses/${no.id}/video`, { cookie: coach.cookie })).status).toBe(404);
  });

  it('serves the stored video in byte ranges so the report scrubber can seek it', async () => {
    const yes = await t.analysis(coach.cookie, athleteId, { keepVideo: true });
    const bytes = new Uint8Array(100).map((_, i) => i);
    await t.req('POST', `/api/analyses/${yes.id}/video`, { cookie: coach.cookie, headers: { 'content-type': 'video/mp4' }, body: bytes });
    const url = `/api/analyses/${yes.id}/video`;
    const full = await t.req('GET', url, { cookie: coach.cookie });
    expect(full.status).toBe(200);
    expect(full.headers.get('accept-ranges')).toBe('bytes');
    const mid = await t.req('GET', url, { cookie: coach.cookie, headers: { range: 'bytes=10-19' } });
    expect(mid.status).toBe(206);
    expect(mid.headers.get('content-range')).toBe('bytes 10-19/100');
    expect(Array.from(new Uint8Array(await mid.arrayBuffer()))).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    const open = await t.req('GET', url, { cookie: coach.cookie, headers: { range: 'bytes=95-' } });
    expect(Array.from(new Uint8Array(await open.arrayBuffer()))).toEqual([95, 96, 97, 98, 99]);
    const tail = await t.req('GET', url, { cookie: coach.cookie, headers: { range: 'bytes=-3' } });
    expect(tail.headers.get('content-range')).toBe('bytes 97-99/100');
    const past = await t.req('GET', url, { cookie: coach.cookie, headers: { range: 'bytes=200-300' } });
    expect(past.status).toBe(416);
    expect(past.headers.get('content-range')).toBe('bytes */100');
  });

  it('rejects an oversize JSON body with 413', async () => {
    const res = await t.req('POST', '/api/analyses', {
      cookie: coach.cookie,
      headers: { 'content-type': 'application/json', 'content-length': String(30 * 1024 * 1024) },
      body: '{}',
    });
    expect(res.status).toBe(413);
  });
});
