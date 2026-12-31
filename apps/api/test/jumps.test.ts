import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { analyseJump, encodeKeypoints, synthJump, type JumpEvent } from '@stridewise/biomech';
import { analysisDetail, sharedReport } from '@stridewise/shared';
import { JPEG_DATA_URL, analysisBody, makeTestApp, type TestCtx } from './helpers';

let t: TestCtx;
let coach: Awaited<ReturnType<TestCtx['coach']>>;
let athleteId: string;
beforeEach(async () => {
  t = await makeTestApp();
  coach = await t.coach('Coach One', 'one@example.test');
  athleteId = (await t.athlete(coach.cookie)).id;
});
afterEach(() => t.close());

function jumpBody(event: JumpEvent, athlete = athleteId, seed = 1) {
  const s = synthJump({ event, fps: 120, noisePx: 1, seed });
  const y = s.height * 0.8;
  const calibration = { x1: 100, y1: y, x2: 600, y2: y, metres: 5 };
  const first = analyseJump(s.frames, { heightCm: 172 }, { event, calibration });
  const result = analyseJump(s.frames, { heightCm: 172 }, { event, calibration, contacts: first.jump!.contacts });
  return {
    athleteId: athlete, event, view: 'side', surface: 'overground', speedKmh: null,
    result: { ...JSON.parse(JSON.stringify(result)), stillsFromVideo: false },
    keypoints: encodeKeypoints(s.frames, s.width, s.height),
    keyframes: result.keyframes.map((k) => ({ ...k, dataUrl: JPEG_DATA_URL })),
    keepVideo: false,
  };
}
const post = (json: unknown, cookie = coach.cookie) => t.req('POST', '/api/analyses', { cookie, json });

describe('jump analyses', () => {
  it.each(['long_jump', 'triple_jump'] as const)('%s: saves, reopens and serves every key moment', async (event) => {
    const res = await post(jumpBody(event));
    expect(res.status).toBe(201);
    const { id } = await res.json();
    const got = await t.req('GET', `/api/analyses/${id}`, { cookie: coach.cookie });
    const d = analysisDetail.parse(await got.json());
    expect(d.event).toBe(event);
    expect(d.jump!.contacts.at(-1)!.role).toBe('landing');
    expect(d.jump!.reviewed).toBe(true);
    expect(d.metrics.some((m) => m.key === 'jump_distance')).toBe(true);
    expect(d.keyframes.map((k) => k.label)).toEqual(event === 'long_jump' ? ['board_touchdown', 'jump_takeoff', 'landing'] : ['board_touchdown', 'hop_takeoff', 'step_takeoff', 'jump_takeoff', 'landing']);
    for (const k of d.keyframes) expect((await t.req('GET', k.url, { cookie: coach.cookie })).status).toBe(200);
  });

  it('another coach gets 404', async () => {
    const { id } = await (await post(jumpBody('long_jump'))).json();
    const two = await t.coach('Coach Two', 'two@example.test');
    for (const p of ['', '/keypoints', '/keyframes/landing']) expect((await t.req('GET', `/api/analyses/${id}${p}`, { cookie: two.cookie })).status).toBe(404);
    expect((await post(jumpBody('long_jump'), two.cookie)).status).toBe(404); // not their athlete
  });

  it('rejects a result that does not match the event', async () => {
    const j = jumpBody('long_jump');
    expect((await post({ ...j, event: 'triple_jump' })).status).toBe(400);
    expect((await post({ ...j, event: 'running' })).status).toBe(400);
    expect((await post({ ...analysisBody(athleteId), event: 'long_jump' })).status).toBe(400);
    expect((await post({ ...j, event: 'high_jump' })).status).toBe(400);
  });

  it('a body without an event is still a run', async () => {
    const r = await (await post(analysisBody(athleteId))).json();
    expect(r.event).toBe('running');
    expect(r.jump).toBeNull();
  });

  it('never compares a jump with a run or with the other jump', async () => {
    await post(analysisBody(athleteId));
    t.clock.now += 86400000;
    await post(jumpBody('long_jump'));
    const status = async () => (await (await t.req('GET', `/api/athletes/${athleteId}`, { cookie: coach.cookie })).json()).status;
    expect(await status()).toBe('first_run');
    t.clock.now += 86400000;
    await post(jumpBody('triple_jump'));
    expect(await status()).toBe('first_run');
    t.clock.now += 86400000;
    await post(jumpBody('triple_jump', athleteId, 2));
    expect(await status()).not.toBe('first_run');
  });

  it('notes and the shared page talk about the jump, with jump drills only', async () => {
    const { id } = await (await post(jumpBody('triple_jump'))).json();
    const n = await (await t.req('POST', `/api/analyses/${id}/insights`, { cookie: coach.cookie, json: {} })).json();
    expect(JSON.stringify(n.output)).not.toMatch(/how you run|While you run/);
    for (const f of n.output.focus_areas) for (const d of f.drill_ids) expect(Number(d.slice(1))).toBeGreaterThanOrEqual(15);
    const { token } = await (await t.req('POST', `/api/analyses/${id}/share`, { cookie: coach.cookie, json: {} })).json();
    const s = sharedReport.parse(await (await t.req('GET', `/api/share/${token}`)).json());
    expect(s.event).toBe('triple_jump');
    expect(s.keyframes).toHaveLength(5);
    expect(s.measures.length).toBeGreaterThan(3);
  });

  it('a runner is never given jump drills', async () => {
    const { id } = await (await post(analysisBody(athleteId))).json();
    const n = await (await t.req('POST', `/api/analyses/${id}/insights`, { cookie: coach.cookie, json: {} })).json();
    for (const f of n.output.focus_areas) for (const d of f.drill_ids) expect(Number(d.slice(1))).toBeLessThan(15);
  });
});
