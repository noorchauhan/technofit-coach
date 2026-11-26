import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN, makeTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.close());

describe('login', () => {
  it('logs in, sets an HttpOnly SameSite=Lax cookie and returns the user without secrets', async () => {
    const { res } = await t.login(ADMIN.email, ADMIN.password);
    expect(res.status).toBe(200);
    const set = res.headers.get('set-cookie')!;
    expect(set).toMatch(/^sid=[A-Za-z0-9_-]{40,};/);
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/SameSite=Lax/i);
    expect(set).not.toMatch(/Secure/i); // not production
    const body = await res.json();
    expect(body).toMatchObject({ email: ADMIN.email, role: 'admin', mustChangePassword: true });
    expect(JSON.stringify(body)).not.toMatch(/password_?hash|argon|\$argon2/i);
  });

  it('stores only a hash of the session token', async () => {
    const { cookie } = await t.login(ADMIN.email, ADMIN.password);
    const token = cookie.split('=')[1];
    const rows = t.sqlite.prepare('SELECT token_hash FROM sessions').all() as { token_hash: string }[];
    expect(rows.length).toBe(1);
    expect(rows[0].token_hash).not.toBe(token);
    expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('accepts a different-case email', async () => {
    const { res } = await t.login(ADMIN.email.toUpperCase(), ADMIN.password);
    expect(res.status).toBe(200);
  });

  it('rejects a wrong password and an unknown email with the same message', async () => {
    const a = await t.login(ADMIN.email, 'wrong-password');
    const b = await t.login('nobody@example.test', 'wrong-password');
    expect(a.res.status).toBe(401);
    expect(b.res.status).toBe(401);
    expect(await a.res.json()).toEqual(await b.res.json());
  });

  it('rate limits after 5 failures per email+IP', async () => {
    for (let i = 0; i < 5; i++) expect((await t.login(ADMIN.email, `bad-${i}`)).res.status).toBe(401);
    expect((await t.login(ADMIN.email, ADMIN.password)).res.status).toBe(429);
    t.clock.now += 16 * 60 * 1000;
    expect((await t.login(ADMIN.email, ADMIN.password)).res.status).toBe(200);
  });

  it('sets Secure on the cookie in production', async () => {
    const p = await makeTestApp({ NODE_ENV: 'production' });
    const { res } = await p.login(ADMIN.email, ADMIN.password);
    expect(res.headers.get('set-cookie')).toMatch(/Secure/);
    p.close();
  });

  it('rejects a malformed body', async () => {
    const res = await t.req('POST', '/api/auth/login', { json: { email: 'x' } });
    expect(res.status).toBe(400);
  });
});

describe('session', () => {
  it('me returns 401 without a cookie and the user with one', async () => {
    expect((await t.req('GET', '/api/auth/me')).status).toBe(401);
    const { cookie } = await t.login(ADMIN.email, ADMIN.password);
    const me = await t.req('GET', '/api/auth/me', { cookie });
    expect(me.status).toBe(200);
    expect((await me.json()).email).toBe(ADMIN.email);
  });

  it('expired sessions are rejected', async () => {
    const { cookie } = await t.login(ADMIN.email, ADMIN.password);
    t.clock.now += 15 * 24 * 3600 * 1000;
    expect((await t.req('GET', '/api/auth/me', { cookie })).status).toBe(401);
  });

  it('logout deletes the session and clears the cookie', async () => {
    const { cookie } = await t.login(ADMIN.email, ADMIN.password);
    const res = await t.req('POST', '/api/auth/logout', { cookie, json: {} });
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toMatch(/sid=;/);
    expect((await t.req('GET', '/api/auth/me', { cookie })).status).toBe(401);
  });
});

describe('must change password', () => {
  it('blocks other routes until the password is changed', async () => {
    const { cookie } = await t.login(ADMIN.email, ADMIN.password);
    const blocked = await t.req('GET', '/api/admin/users', { cookie });
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toEqual({ error: 'Change your password to continue' });
    expect((await t.req('GET', '/api/bands', { cookie })).status).toBe(403);
  });

  it('change-password requires the current password and 10+ characters', async () => {
    const { cookie } = await t.login(ADMIN.email, ADMIN.password);
    expect((await t.req('POST', '/api/auth/change-password', { cookie, json: { currentPassword: 'nope', newPassword: 'long-enough-pw' } })).status).toBe(400);
    expect((await t.req('POST', '/api/auth/change-password', { cookie, json: { currentPassword: ADMIN.password, newPassword: 'short' } })).status).toBe(400);
    const ok = await t.req('POST', '/api/auth/change-password', { cookie, json: { currentPassword: ADMIN.password, newPassword: ADMIN.newPassword } });
    expect(ok.status).toBe(200);
    expect((await ok.json()).mustChangePassword).toBe(false);
    expect((await t.req('GET', '/api/admin/users', { cookie })).status).toBe(200);
  });

  it('changing the password ends the other sessions but keeps this one', async () => {
    const a = await t.login(ADMIN.email, ADMIN.password);
    const b = await t.login(ADMIN.email, ADMIN.password);
    await t.req('POST', '/api/auth/change-password', { cookie: a.cookie, json: { currentPassword: ADMIN.password, newPassword: ADMIN.newPassword } });
    expect((await t.req('GET', '/api/auth/me', { cookie: a.cookie })).status).toBe(200);
    expect((await t.req('GET', '/api/auth/me', { cookie: b.cookie })).status).toBe(401);
  });
});

describe('passwords never leak', () => {
  it('no password or hash appears in responses or logs', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m));
    const admin = await t.adminCookie();
    const created = await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'Arjun Desai', username: 'arjun', email: 'arjun@example.test' } });
    const { oneTimePassword } = (await created.json()) as { oneTimePassword: string };
    expect(oneTimePassword.length).toBeGreaterThanOrEqual(14);
    const list = await (await t.req('GET', '/api/admin/users', { cookie: admin })).text();
    expect(list).not.toContain(oneTimePassword);
    expect(list).not.toMatch(/\$argon2/);
    await t.login('arjun@example.test', oneTimePassword);
    for (const s of spies) {
      for (const call of s.mock.calls) {
        const text = call.map(String).join(' ');
        expect(text).not.toContain(oneTimePassword);
        expect(text).not.toContain(ADMIN.password);
        expect(text).not.toContain(ADMIN.newPassword);
      }
      s.mockRestore();
    }
    const hashes = t.sqlite.prepare('SELECT password_hash FROM users').all() as { password_hash: string }[];
    for (const h of hashes) expect(h.password_hash).toMatch(/^\$argon2id\$/);
  });
});
