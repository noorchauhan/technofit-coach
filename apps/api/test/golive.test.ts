/** Go-live tools: share link list and revoke, athlete export, admin activity, range history. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.close());

describe('share links', () => {
  it('lists the working links and revokes one; another coach gets 404', async () => {
    const a = await t.coach('Coach A', 'a@example.test');
    const b = await t.coach('Coach B', 'b@example.test');
    const an = await t.analysis(a.cookie, (await t.athlete(a.cookie)).id);
    const s1 = await (await t.req('POST', `/api/analyses/${an.id}/share`, { cookie: a.cookie, json: { days: 7 } })).json();
    await t.req('POST', `/api/analyses/${an.id}/share`, { cookie: a.cookie, json: { days: 1 } });
    const list = await (await t.req('GET', `/api/analyses/${an.id}/shares`, { cookie: a.cookie })).json();
    expect(list).toHaveLength(2);
    expect(JSON.stringify(list)).not.toContain(s1.token); // tokens are never shown again
    expect((await t.req('GET', `/api/analyses/${an.id}/shares`, { cookie: b.cookie })).status).toBe(404);
    expect((await t.req('DELETE', `/api/analyses/${an.id}/shares/${list[0].id}`, { cookie: b.cookie })).status).toBe(404);
    // revoke the 7-day one: its link stops working at once
    const seven = list.find((x: { expiresAt: number; createdAt: number }) => x.expiresAt - x.createdAt > 2 * 86400000);
    expect((await t.req('GET', `/api/share/${s1.token}`)).status).toBe(200);
    expect((await t.req('DELETE', `/api/analyses/${an.id}/shares/${seven.id}`, { cookie: a.cookie })).status).toBe(204);
    expect((await t.req('GET', `/api/share/${s1.token}`)).status).toBe(404);
    expect(await (await t.req('GET', `/api/analyses/${an.id}/shares`, { cookie: a.cookie })).json()).toHaveLength(1);
  });
});

describe('athlete export', () => {
  it('downloads everything held about the athlete; another coach gets 404', async () => {
    const a = await t.coach('Coach A', 'a@example.test');
    const b = await t.coach('Coach B', 'b@example.test');
    const athleteId = (await t.athlete(a.cookie, 'Asha Rao')).id;
    await t.analysis(a.cookie, athleteId);
    const res = await t.req('GET', `/api/athletes/${athleteId}/export`, { cookie: a.cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('attachment');
    const data = await res.json();
    expect(data.athlete.name).toBe('Asha Rao');
    expect(data.athlete.goals).toBe('first half marathon');
    expect(data.analyses).toHaveLength(1);
    expect(data.analyses[0].measurements.length).toBeGreaterThan(5);
    expect((await t.req('GET', `/api/athletes/${athleteId}/export`, { cookie: b.cookie })).status).toBe(404);
  });
});

describe('admin activity and range history', () => {
  it('shows usage per coach and readable events; coaches cannot see it', async () => {
    const admin = await t.adminCookie();
    const a = await t.coach('Coach A', 'a@example.test');
    await t.analysis(a.cookie, (await t.athlete(a.cookie)).id);
    const res = await t.req('GET', '/api/admin/activity', { cookie: admin });
    expect(res.status).toBe(200);
    const { usage, events } = await res.json();
    const row = usage.find((u: { email: string }) => u.email === 'a@example.test');
    expect(row).toMatchObject({ athletes: 1, analysesTotal: 1, analysesMonth: 1 });
    expect(events.some((e: { action: string }) => e.action === 'user_create')).toBe(true);
    expect((await t.req('GET', '/api/admin/activity', { cookie: a.cookie })).status).toBe(403);
  });

  it('saving ranges records one history entry per range that changed, and none for unchanged ones', async () => {
    const admin = await t.adminCookie();
    const bands = await (await t.req('GET', '/api/admin/bands', { cookie: admin })).json();
    const cadence = bands.find((b: { metric_key: string; view: string }) => b.metric_key === 'cadence' && b.view === 'side');
    const before = (t.sqlite.prepare("SELECT count(*) AS n FROM audit_log WHERE action = 'band_update'").get() as { n: number }).n;
    await t.req('PUT', '/api/admin/bands', { cookie: admin, json: { bands } }); // nothing changed
    await t.req('PUT', '/api/admin/bands', { cookie: admin, json: { bands: [{ ...cadence, high: cadence.high + 1 }] } });
    const rows = t.sqlite.prepare("SELECT target_id AS id FROM audit_log WHERE action = 'band_update'").all() as { id: string }[];
    expect(rows.length - before).toBe(1);
    expect(rows.at(-1)!.id).toBe('cadence:side');
  });
});

describe('athlete share links (screen C)', () => {
  it('lists the working links across the athlete\'s runs; another coach gets 404', async () => {
    const a = await t.coach('Coach A', 'a@example.test');
    const b = await t.coach('Coach B', 'b@example.test');
    const athleteId = (await t.athlete(a.cookie)).id;
    const r1 = await t.analysis(a.cookie, athleteId);
    const r2 = await t.analysis(a.cookie, athleteId);
    await t.req('POST', `/api/analyses/${r1.id}/share`, { cookie: a.cookie, json: { days: 7 } });
    await t.req('POST', `/api/analyses/${r2.id}/share`, { cookie: a.cookie, json: { days: 1 } });
    const list = await (await t.req('GET', `/api/athletes/${athleteId}/shares`, { cookie: a.cookie })).json();
    expect(list).toHaveLength(2);
    expect(list[0]).not.toHaveProperty('token');
    expect((await t.req('GET', `/api/athletes/${athleteId}/shares`, { cookie: b.cookie })).status).toBe(404);
  });
});

describe('admin account list (screen G)', () => {
  it('has athlete and run counts per coach, and no athlete fields', async () => {
    const admin = await t.adminCookie();
    const a = await t.coach('Coach A', 'a@example.test');
    const athleteId = (await t.athlete(a.cookie, 'Secret Name')).id;
    await t.analysis(a.cookie, athleteId);
    const res = await t.req('GET', '/api/admin/users', { cookie: admin });
    const text = await res.text();
    const row = JSON.parse(text).find((u: { username: string }) => u.username === 'coach-a');
    expect(row).toMatchObject({ athleteCount: 1, runsThisMonth: 1 });
    expect(text).not.toContain('Secret Name');
    expect(text).not.toContain(athleteId);
  });
});
