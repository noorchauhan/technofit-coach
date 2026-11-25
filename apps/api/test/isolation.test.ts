/** A coach cannot read or change another coach's athletes or analyses: every such request is 404. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analysisBody, makeTestApp, type TestCtx } from './helpers';

let t: TestCtx;
let a: Awaited<ReturnType<TestCtx['coach']>>;
let b: Awaited<ReturnType<TestCtx['coach']>>;
let bAthlete: string;
let bAnalysis: string;

beforeAll(async () => {
  t = await makeTestApp();
  a = await t.coach('Coach A', 'a@example.test');
  b = await t.coach('Coach B', 'b@example.test');
  bAthlete = (await t.athlete(b.cookie, 'Bee Runner')).id;
  bAnalysis = (await t.analysis(b.cookie, bAthlete, { keepVideo: true })).id;
});
afterAll(() => t.close());

describe('coach isolation', () => {
  const cases: [string, () => string, unknown?][] = [
    ['GET', () => `/api/athletes/${bAthlete}`],
    ['PATCH', () => `/api/athletes/${bAthlete}`, { name: 'Hijack' }],
    ['DELETE', () => `/api/athletes/${bAthlete}`],
    ['GET', () => `/api/athletes/${bAthlete}/analyses`],
    ['GET', () => `/api/analyses/${bAnalysis}`],
    ['DELETE', () => `/api/analyses/${bAnalysis}`],
    ['GET', () => `/api/analyses/${bAnalysis}/keypoints`],
    ['GET', () => `/api/analyses/${bAnalysis}/keyframes/foot_strike`],
    ['GET', () => `/api/analyses/${bAnalysis}/video`],
    ['POST', () => `/api/analyses/${bAnalysis}/insights`, {}],
    ['POST', () => `/api/analyses/${bAnalysis}/share`, { days: 7 }],
  ];
  for (const [m, p, json] of cases) {
    it(`${m} ${p().replace(/[A-Za-z0-9_-]{20,}/g, ':id')} is 404 for another coach`, async () => {
      const res = await t.req(m, p(), { cookie: a.cookie, json });
      expect(res.status).toBe(404);
    });
  }

  it('cannot upload video to another coach’s analysis', async () => {
    const res = await t.req('POST', `/api/analyses/${bAnalysis}/video`, { cookie: a.cookie, headers: { 'content-type': 'video/mp4' }, body: new Uint8Array([1]) });
    expect(res.status).toBe(404);
  });

  it('cannot post an analysis for another coach’s athlete', async () => {
    const res = await t.req('POST', '/api/analyses', { cookie: a.cookie, json: analysisBody(bAthlete) });
    expect(res.status).toBe(404);
  });

  it('lists only own athletes', async () => {
    const list = await (await t.req('GET', '/api/athletes', { cookie: a.cookie })).json();
    expect(list).toEqual([]);
  });

  it('B still has everything afterwards', async () => {
    const res = await t.req('GET', `/api/athletes/${bAthlete}`, { cookie: b.cookie });
    expect((await res.json()).name).toBe('Bee Runner');
    expect((await t.req('GET', `/api/analyses/${bAnalysis}`, { cookie: b.cookie })).status).toBe(200);
  });
});
