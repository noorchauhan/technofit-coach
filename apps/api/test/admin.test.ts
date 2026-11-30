import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.close());

const ADMIN_ROUTES: [string, string, unknown?][] = [
  ['GET', '/api/admin/users'],
  ['POST', '/api/admin/users', { name: 'X', username: 'xcoach', email: 'x@example.test' }],
  ['PATCH', '/api/admin/users/someid', { action: 'deactivate' }],
  ['GET', '/api/admin/bands'],
  ['PUT', '/api/admin/bands', { bands: [] }],
  ['GET', '/api/admin/drills'],
  ['POST', '/api/admin/drills', { title: 'x', description: '', targets: [], level: 'all' }],
  ['PATCH', '/api/admin/drills/d01', { title: 'y' }],
  ['GET', '/api/admin/settings'],
  ['PUT', '/api/admin/settings', { llmProvider: 'openrouter', llmModel: 'm', visionEnabled: false }],
  ['GET', '/api/admin/plans'],
  ['PUT', '/api/admin/plans', { plans: [] }],
  ['PATCH', '/api/admin/users/someid', { plan: 'ultra' }],
];

describe('admin access', () => {
  it('a coach gets 403 on every admin route', async () => {
    const coach = await t.coach('Coach One', 'one@example.test');
    for (const [m, p, json] of ADMIN_ROUTES) {
      const res = await t.req(m, p, { cookie: coach.cookie, json });
      expect(res.status, `${m} ${p}`).toBe(403);
    }
  });
  it('anonymous gets 401 on admin routes', async () => {
    for (const [m, p, json] of ADMIN_ROUTES) expect((await t.req(m, p, { json })).status, `${m} ${p}`).toBe(401);
  });
});

describe('coach accounts', () => {
  it('creates a coach with a one-time password that must be changed', async () => {
    const admin = await t.adminCookie();
    const res = await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'Arjun Desai', username: 'arjun', email: 'Arjun@Example.test' } });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.user).toMatchObject({ email: 'arjun@example.test', role: 'coach', mustChangePassword: true, isActive: true });
    const { res: login } = await t.login('arjun@example.test', body.oneTimePassword);
    expect(login.status).toBe(200);
    expect((await login.json()).mustChangePassword).toBe(true);
  });

  it('rejects a duplicate email with 409', async () => {
    const admin = await t.adminCookie();
    await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'A', username: 'dupa', email: 'dup@example.test' } });
    const res = await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'B', username: 'dupb', email: 'dup@example.test' } });
    expect(res.status).toBe(409);
  });

  it('deactivation ends the coach’s sessions immediately; reactivation lets them log in again', async () => {
    const coach = await t.coach('Coach One', 'one@example.test');
    expect((await t.req('GET', '/api/athletes', { cookie: coach.cookie })).status).toBe(200);
    const admin = await t.adminCookie();
    const res = await t.req('PATCH', `/api/admin/users/${coach.id}`, { cookie: admin, json: { action: 'deactivate' } });
    expect(res.status).toBe(200);
    expect((await res.json()).user.isActive).toBe(false);
    expect((await t.req('GET', '/api/athletes', { cookie: coach.cookie })).status).toBe(401);
    expect((await t.login(coach.email, coach.password)).res.status).toBe(401);
    await t.req('PATCH', `/api/admin/users/${coach.id}`, { cookie: admin, json: { action: 'reactivate' } });
    expect((await t.login(coach.email, coach.password)).res.status).toBe(200);
  });

  it('reset password returns a new one-time password and ends sessions', async () => {
    const coach = await t.coach('Coach One', 'one@example.test');
    const admin = await t.adminCookie();
    const res = await t.req('PATCH', `/api/admin/users/${coach.id}`, { cookie: admin, json: { action: 'reset_password' } });
    const body = await res.json();
    expect(body.oneTimePassword).toBeTruthy();
    expect(body.user.mustChangePassword).toBe(true);
    expect((await t.req('GET', '/api/auth/me', { cookie: coach.cookie })).status).toBe(401);
    expect((await t.login(coach.email, coach.password)).res.status).toBe(401);
    expect((await t.login(coach.email, body.oneTimePassword)).res.status).toBe(200);
  });

  it('an admin cannot deactivate themself; unknown user is 404', async () => {
    const admin = await t.adminCookie();
    const me = await (await t.req('GET', '/api/auth/me', { cookie: admin })).json();
    expect((await t.req('PATCH', `/api/admin/users/${me.id}`, { cookie: admin, json: { action: 'deactivate' } })).status).toBe(400);
    expect((await t.req('PATCH', '/api/admin/users/nope', { cookie: admin, json: { action: 'deactivate' } })).status).toBe(404);
  });

  it('writes audit rows', async () => {
    await t.coach('Coach One', 'one@example.test');
    const actions = (t.sqlite.prepare('SELECT action FROM audit_log').all() as { action: string }[]).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['login', 'password_change', 'user_create']));
  });
});

describe('bands, drills, settings', () => {
  it('lists and updates reference bands', async () => {
    const admin = await t.adminCookie();
    const bands = await (await t.req('GET', '/api/admin/bands', { cookie: admin })).json();
    expect(bands.length).toBeGreaterThan(10);
    const cadence = bands.find((b: any) => b.metric_key === 'cadence' && b.view === 'side');
    const res = await t.req('PUT', '/api/admin/bands', { cookie: admin, json: { bands: [{ ...cadence, low: 160 }] } });
    expect(res.status).toBe(200);
    const after = (await res.json()).find((b: any) => b.metric_key === 'cadence');
    expect(after.low).toBe(160);
    expect(after.source).toBe('verified');
    const bad = await t.req('PUT', '/api/admin/bands', { cookie: admin, json: { bands: [{ ...cadence, low: 200, high: 100 }] } });
    expect(bad.status).toBe(400);
  });

  it('coaches can read bands and active drills', async () => {
    const coach = await t.coach('Coach One', 'one@example.test');
    expect((await (await t.req('GET', '/api/bands', { cookie: coach.cookie })).json()).length).toBeGreaterThan(10);
    const drills = await (await t.req('GET', '/api/drills', { cookie: coach.cookie })).json();
    expect(drills.length).toBe(14);
    expect((await t.req('GET', '/api/bands')).status).toBe(401);
  });

  it('creates, edits and deactivates drills', async () => {
    const admin = await t.adminCookie();
    const res = await t.req('POST', '/api/admin/drills', {
      cookie: admin,
      json: { id: 'd99', title: 'Skipping rope', description: '3 x 1 min', targets: ['ground_contact_time'], level: 'all' },
    });
    expect(res.status).toBe(201);
    expect((await t.req('POST', '/api/admin/drills', { cookie: admin, json: { id: 'd99', title: 'x', description: '', targets: [], level: 'all' } })).status).toBe(409);
    const p = await t.req('PATCH', '/api/admin/drills/d99', { cookie: admin, json: { active: false, title: 'Rope skipping' } });
    expect(await p.json()).toMatchObject({ id: 'd99', title: 'Rope skipping', active: false });
    const all = await (await t.req('GET', '/api/admin/drills', { cookie: admin })).json();
    expect(all.find((d: any) => d.id === 'd99')).toBeTruthy();
    const active = await (await t.req('GET', '/api/drills', { cookie: admin })).json();
    expect(active.find((d: any) => d.id === 'd99')).toBeUndefined();
    expect((await t.req('PATCH', '/api/admin/drills/nope', { cookie: admin, json: { title: 'x' } })).status).toBe(404);
  });

  it('reads and writes settings without exposing keys', async () => {
    const k = await makeTestApp({ OPENROUTER_API_KEY: 'sk-or-secret-value' });
    const admin = await k.adminCookie();
    const res = await k.req('GET', '/api/admin/settings', { cookie: admin });
    const text = await res.text();
    expect(text).not.toContain('sk-or-secret-value');
    expect(JSON.parse(text)).toMatchObject({ llmProvider: 'openrouter', keys: { openrouter: true, gemini: false, anthropic: false } });
    const put = await k.req('PUT', '/api/admin/settings', { cookie: admin, json: { llmProvider: 'anthropic', llmModel: 'claude-sonnet-5-5', visionEnabled: true } });
    expect(await put.json()).toMatchObject({ llmProvider: 'anthropic', llmModel: 'claude-sonnet-5-5', visionEnabled: true });
    expect((await k.req('PUT', '/api/admin/settings', { cookie: admin, json: { llmProvider: 'other' } })).status).toBe(400);
    // an API key pasted into the model field is refused, with a message saying where keys go
    const leak = await k.req('PUT', '/api/admin/settings', { cookie: admin, json: { llmProvider: 'anthropic', llmModel: 'sk-ant-api03-abc', visionEnabled: false } });
    expect(leak.status).toBe(400);
    expect((await leak.json()).error).toMatch(/API key/);
    k.close();
  });
});
