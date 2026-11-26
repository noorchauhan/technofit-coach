/** Deleting deactivated accounts, and the server-chosen PDF design. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PDF_TEMPLATES } from '@stridewise/shared';
import { makeTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.close());

const count = (table: string) => (t.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

describe('deleting accounts', () => {
  it('only deletes deactivated accounts, and takes their athletes, analyses, files and share links with them', async () => {
    const admin = await t.adminCookie();
    const coach = await t.coach('Gone Coach', 'gone@example.test');
    const athleteId = (await t.athlete(coach.cookie)).id;
    const an = await t.analysis(coach.cookie, athleteId, { keepVideo: true });
    await t.req('POST', `/api/analyses/${an.id}/video`, { cookie: coach.cookie, headers: { 'content-type': 'video/mp4' }, body: new Uint8Array([1, 2, 3]) });
    await t.req('POST', `/api/analyses/${an.id}/share`, { cookie: coach.cookie, json: { days: 7 } });
    expect(existsSync(join(t.filesDir, 'analyses', an.id))).toBe(true);

    // still active: refused
    const early = await t.req('DELETE', `/api/admin/users/${coach.id}`, { cookie: admin });
    expect(early.status).toBe(409);

    await t.req('PATCH', `/api/admin/users/${coach.id}`, { cookie: admin, json: { action: 'deactivate' } });
    const res = await t.req('DELETE', `/api/admin/users/${coach.id}`, { cookie: admin });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ athletes: 1, analyses: 1 });

    expect(count(`users WHERE id = '${coach.id}'`)).toBe(0);
    expect(count('athletes')).toBe(0);
    expect(count('analyses')).toBe(0);
    expect(count('share_links')).toBe(0);
    expect(count(`sessions WHERE user_id = '${coach.id}'`)).toBe(0);
    expect(existsSync(join(t.filesDir, 'analyses', an.id))).toBe(false);
    // the account is gone: it can no longer log in
    expect((await t.req('POST', '/api/auth/login', { json: { email: coach.email, password: coach.password } })).status).not.toBe(200);
  });

  it('never deletes your own account, returns 404 for unknown ids, and is admin-only', async () => {
    const admin = await t.adminCookie();
    const me = await (await t.req('GET', '/api/auth/me', { cookie: admin })).json();
    expect((await t.req('DELETE', `/api/admin/users/${me.user?.id ?? me.id}`, { cookie: admin })).status).toBe(400);
    expect((await t.req('DELETE', '/api/admin/users/aaaaaaaaaaaaaaaaaaaaaa', { cookie: admin })).status).toBe(404);
    const coach = await t.coach('Plain Coach', 'plain@example.test');
    const other = await t.coach('Other Coach', 'other@example.test');
    await t.req('PATCH', `/api/admin/users/${other.id}`, { cookie: admin, json: { action: 'deactivate' } });
    expect((await t.req('DELETE', `/api/admin/users/${other.id}`, { cookie: coach.cookie })).status).toBe(403);
  });
});

describe('PDF design', () => {
  it('the server picks one of the templates; other coaches get 404; share links work while valid', async () => {
    const a = await t.coach('Coach A', 'a@example.test');
    const b = await t.coach('Coach B', 'b@example.test');
    const an = await t.analysis(a.cookie, (await t.athlete(a.cookie)).id);
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const r = await t.req('GET', `/api/analyses/${an.id}/pdf-design`, { cookie: a.cookie });
      expect(r.status).toBe(200);
      seen.add((await r.json()).template);
    }
    for (const s of seen) expect(PDF_TEMPLATES).toContain(s);
    expect(seen.size).toBeGreaterThan(1); // random, not fixed
    expect((await t.req('GET', `/api/analyses/${an.id}/pdf-design`, { cookie: b.cookie })).status).toBe(404);

    const share = await (await t.req('POST', `/api/analyses/${an.id}/share`, { cookie: a.cookie, json: { days: 1 } })).json();
    const viaShare = await t.req('GET', `/api/share/${share.token}/pdf-design`);
    expect(viaShare.status).toBe(200);
    expect(PDF_TEMPLATES).toContain((await viaShare.json()).template);
    expect((await t.req('GET', '/api/share/not-a-real-token-at-all-xxxx/pdf-design')).status).toBe(404);
  });
});
