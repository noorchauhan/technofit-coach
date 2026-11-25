import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeTestApp, type TestCtx } from './helpers';

let t: TestCtx;
let coach: Awaited<ReturnType<TestCtx['coach']>>;
beforeEach(async () => {
  t = await makeTestApp();
  coach = await t.coach('Coach One', 'one@example.test');
});
afterEach(() => t.close());

describe('athletes', () => {
  it('requires consent', async () => {
    const res = await t.req('POST', '/api/athletes', { cookie: coach.cookie, json: { name: 'A', heightCm: 170 } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/agreed/);
  });

  it('records the consent time', async () => {
    const res = await t.req('POST', '/api/athletes', { cookie: coach.cookie, json: { name: 'Riya Menon', heightCm: 172, consent: true } });
    expect(res.status).toBe(201);
    const a = await res.json();
    expect(a.consentAt).toBe(t.clock.now);
    expect(a).toMatchObject({ analysisCount: 0, lastAnalysisAt: null, nextRetestAt: null });
  });

  it('needs guardian consent under 18', async () => {
    const year = new Date(t.clock.now).getUTCFullYear() - 15;
    const dob = `${year}-01-01`;
    const no = await t.req('POST', '/api/athletes', { cookie: coach.cookie, json: { name: 'Kid', heightCm: 160, consent: true, dateOfBirth: dob } });
    expect(no.status).toBe(400);
    expect((await no.json()).error).toBe('Guardian consent is needed for athletes under 18');
    const yes = await t.req('POST', '/api/athletes', { cookie: coach.cookie, json: { name: 'Kid', heightCm: 160, consent: true, dateOfBirth: dob, guardianConsent: true } });
    expect(yes.status).toBe(201);
    expect((await yes.json()).guardianConsentAt).toBe(t.clock.now);
  });

  it('validates fields', async () => {
    expect((await t.req('POST', '/api/athletes', { cookie: coach.cookie, json: { name: '', heightCm: 170, consent: true } })).status).toBe(400);
    expect((await t.req('POST', '/api/athletes', { cookie: coach.cookie, json: { name: 'A', heightCm: 20, consent: true } })).status).toBe(400);
  });

  it('lists, reads and edits own athletes', async () => {
    const a = await t.athlete(coach.cookie);
    const list = await (await t.req('GET', '/api/athletes', { cookie: coach.cookie })).json();
    expect(list.map((x: any) => x.id)).toEqual([a.id]);
    const one = await t.req('GET', `/api/athletes/${a.id}`, { cookie: coach.cookie });
    expect((await one.json()).name).toBe('Riya Menon');
    const p = await t.req('PATCH', `/api/athletes/${a.id}`, { cookie: coach.cookie, json: { heightCm: 173, goals: 'sub 1:45' } });
    expect(await p.json()).toMatchObject({ heightCm: 173, goals: 'sub 1:45' });
  });

  it('history lists analyses newest first and counts them; retest defaults to 4 weeks', async () => {
    const a = await t.athlete(coach.cookie);
    const first = await t.analysis(coach.cookie, a.id);
    t.clock.now += 1000;
    const second = await t.analysis(coach.cookie, a.id);
    const hist = await (await t.req('GET', `/api/athletes/${a.id}/analyses`, { cookie: coach.cookie })).json();
    expect(hist.map((h: any) => h.id)).toEqual([second.id, first.id]);
    expect(hist[0].metrics.length).toBeGreaterThan(5);
    const ath = await (await t.req('GET', `/api/athletes/${a.id}`, { cookie: coach.cookie })).json();
    expect(ath.analysisCount).toBe(2);
    expect(ath.nextRetestAt).toBe(ath.lastAnalysisAt + 4 * 7 * 24 * 3600 * 1000);
  });

  it('delete removes analyses and their stored files, and hides the athlete', async () => {
    const a = await t.athlete(coach.cookie);
    const an = await t.analysis(coach.cookie, a.id);
    const dir = join(t.filesDir, 'analyses', an.id);
    expect(existsSync(dir)).toBe(true);
    expect(readdirSync(dir).length).toBeGreaterThan(1);
    const res = await t.req('DELETE', `/api/athletes/${a.id}`, { cookie: coach.cookie });
    expect(res.status).toBe(204);
    expect(existsSync(dir)).toBe(false);
    expect((await t.req('GET', `/api/athletes/${a.id}`, { cookie: coach.cookie })).status).toBe(404);
    expect((await t.req('GET', `/api/analyses/${an.id}`, { cookie: coach.cookie })).status).toBe(404);
    expect((await (await t.req('GET', '/api/athletes', { cookie: coach.cookie })).json()).length).toBe(0);
    const row = t.sqlite.prepare('SELECT name, notes FROM athletes WHERE id = ?').get(a.id) as { name: string; notes: string | null };
    expect(row.notes).toBeNull();
    expect(row.name).not.toBe('Riya Menon');
  });

  it('admins are not coaches: athlete and analysis routes are 403 for them', async () => {
    const admin = await t.adminCookie();
    expect((await t.req('GET', '/api/athletes', { cookie: admin })).status).toBe(403);
    expect((await t.req('GET', '/api/analyses/x', { cookie: admin })).status).toBe(403);
  });
});
