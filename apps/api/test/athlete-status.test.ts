/** UX rebuild step 6: athlete status, last run, retest due, working on; run form score. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { analysisBody, makeTestApp, type TestCtx } from './helpers';

let t: TestCtx;
let coach: Awaited<ReturnType<TestCtx['coach']>>;
beforeEach(async () => {
  t = await makeTestApp();
  coach = await t.coach('Coach S', 'status@example.test');
});
afterEach(() => t.close());

const DAY = 86400000;

/** A run whose top priority is cadence at the given value, against a fixed band. */
async function runWithCadence(athleteId: string, cadence: number, at: number, view: 'side' | 'back' = 'side') {
  t.clock.now = at;
  const b = analysisBody(athleteId);
  b.view = view;
  b.result = { ...b.result, view, priorities: ['cadence'] };
  b.result.metrics = b.result.metrics.map((m: { key: string }) =>
    m.key === 'cadence' ? { ...m, value: cadence, band: [170, 180], state: cadence >= 170 && cadence <= 180 ? 'within' : 'outside' } : m,
  );
  const res = await t.req('POST', '/api/analyses', { cookie: coach.cookie, json: b });
  expect(res.status).toBe(201);
  return (await res.json()).id as string;
}

async function status(athleteId: string) {
  return (await (await t.req('GET', `/api/athletes/${athleteId}`, { cookie: coach.cookie })).json()) as {
    status: string;
    lastRunAt: number | null;
    retestDue: boolean;
    workingOn: null | { metricKey: string; from: number | null; to: number; status: string };
  };
}

describe('athlete status', () => {
  it('New with no runs, First run with one', async () => {
    const id = (await t.athlete(coach.cookie, 'Ana One')).id;
    expect((await status(id)).status).toBe('new');
    expect((await status(id)).lastRunAt).toBeNull();
    await runWithCadence(id, 160, Date.now());
    const s = await status(id);
    expect(s.status).toBe('first_run');
    expect(s.lastRunAt).not.toBeNull();
  });

  it('Improving when the top measure moves into range or by a tolerance step toward it', async () => {
    const id = (await t.athlete(coach.cookie, 'Ana Up')).id;
    const now = Date.now();
    await runWithCadence(id, 150, now - 20 * DAY);
    await runWithCadence(id, 172, now - 10 * DAY);
    expect((await status(id)).status).toBe('improving');
  });

  it('Slipping when it moves away by at least one tolerance step', async () => {
    const id = (await t.athlete(coach.cookie, 'Ana Down')).id;
    const now = Date.now();
    await runWithCadence(id, 166, now - 20 * DAY);
    await runWithCadence(id, 140, now - 10 * DAY);
    expect((await status(id)).status).toBe('slipping');
  });

  it('No change for a small move; a run of the other view does not count', async () => {
    const id = (await t.athlete(coach.cookie, 'Ana Flat')).id;
    const now = Date.now();
    await runWithCadence(id, 160, now - 20 * DAY);
    await runWithCadence(id, 161, now - 10 * DAY);
    expect((await status(id)).status).toBe('no_change');
    await runWithCadence(id, 175, now - 5 * DAY, 'back');
    expect((await status(id)).status).toBe('first_run'); // the latest is the first back-view run
  });

  it('Retest due once the latest run is older than its retest interval (4 weeks by default)', async () => {
    const id = (await t.athlete(coach.cookie, 'Ana Due')).id;
    await runWithCadence(id, 160, Date.now() - 40 * DAY);
    t.clock.now = Date.now();
    expect((await status(id)).retestDue).toBe(true);
    const fresh = (await t.athlete(coach.cookie, 'Ana Fresh')).id;
    await runWithCadence(fresh, 160, Date.now() - 2 * DAY);
    t.clock.now = Date.now();
    expect((await status(fresh)).retestDue).toBe(false);
  });

  it('working on: the latest side run focus, from the earliest run that has it', async () => {
    const id = (await t.athlete(coach.cookie, 'Ana Work')).id;
    const now = Date.now();
    await runWithCadence(id, 130, now - 30 * DAY);
    await runWithCadence(id, 168, now - 10 * DAY);
    const w = (await status(id)).workingOn!;
    expect(w.metricKey).toBe('cadence');
    expect(w.from).toBe(130);
    expect(w.to).toBe(168);
    expect(w.status).toBe('improving');
    // the squad list carries status but not working-on
    const list = await (await t.req('GET', '/api/athletes', { cookie: coach.cookie })).json();
    const row = list.find((a: { id: string }) => a.id === id);
    expect(row.status).toBe('improving');
    expect(row.workingOn).toBeUndefined();
  });

  it('each run in the athlete list carries its form score', async () => {
    const id = (await t.athlete(coach.cookie, 'Ana Score')).id;
    await runWithCadence(id, 160, Date.now());
    const runs = await (await t.req('GET', `/api/athletes/${id}/analyses`, { cookie: coach.cookie })).json();
    expect(typeof runs[0].formScore === 'number' || runs[0].formScore === null).toBe(true);
    expect(runs[0]).toMatchObject({ view: 'side', surface: 'treadmill', qualityOverall: expect.any(String) });
  });
});
