/** Go-live account hardening: weak passwords, set-password without retyping, own profile, support contact. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTestApp, type TestCtx } from './helpers';
import { hashPassword } from '../src/auth/password';

let t: TestCtx;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.close());

describe('weak passwords', () => {
  it('a password under 10 characters forces a change at sign-in, before any data opens', async () => {
    const coach = await t.coach('Short Pw', 'short@example.test');
    // an account given a short password outside the normal flow (seeded, older version)
    t.sqlite.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(await hashPassword('12345'), coach.id);
    const res = await t.req('POST', '/api/auth/login', { json: { email: coach.email, password: '12345' } });
    expect(res.status).toBe(200);
    expect((await res.json()).mustChangePassword).toBe(true);
    const cookie = res.headers.get('set-cookie')!.split(';')[0];
    expect((await t.req('GET', '/api/athletes', { cookie })).status).toBe(403);
  });
});

describe('set password after a one-time password', () => {
  it('needs no retype of the one-time password in the fresh session, but does need it later', async () => {
    const admin = await t.adminCookie();
    const created = await (await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'New Coach', username: 'newcoach', email: 'new@example.test' } })).json();
    const login = await t.req('POST', '/api/auth/login', { json: { email: 'new@example.test', password: created.oneTimePassword } });
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const ok = await t.req('POST', '/api/auth/change-password', { cookie, json: { newPassword: 'a long new password' } });
    expect(ok.status).toBe(200);
    expect((await ok.json()).mustChangePassword).toBe(false);
    // a normal change still asks for the current password
    const again = await t.req('POST', '/api/auth/change-password', { cookie, json: { newPassword: 'another long password' } });
    expect(again.status).toBe(400);
    expect((await again.json()).error).toMatch(/current password/);
  });
});

describe('own profile', () => {
  it('changes name freely; a new email needs the current password and must be free', async () => {
    const coach = await t.coach('Coach Me', 'me@example.test');
    await t.coach('Coach Other', 'other@example.test');
    const name = await t.req('PATCH', '/api/auth/me', { cookie: coach.cookie, json: { name: 'Coach Renamed' } });
    expect((await name.json()).name).toBe('Coach Renamed');
    expect((await t.req('PATCH', '/api/auth/me', { cookie: coach.cookie, json: { email: 'new@example.test' } })).status).toBe(400);
    expect((await t.req('PATCH', '/api/auth/me', { cookie: coach.cookie, json: { email: 'other@example.test', currentPassword: coach.password } })).status).toBe(409);
    const ok = await t.req('PATCH', '/api/auth/me', { cookie: coach.cookie, json: { email: 'New@Example.test', currentPassword: coach.password } });
    expect((await ok.json()).email).toBe('new@example.test');
    expect((await t.req('POST', '/api/auth/login', { json: { email: 'new@example.test', password: coach.password } })).status).toBe(200);
  });

  it('support contact is the first admin with a real email, and is public', async () => {
    const res = await t.req('GET', '/api/auth/support');
    expect(res.status).toBe(200);
    const { email } = await res.json();
    expect(email === null || /@/.test(email)).toBe(true);
  });
});

describe('usernames', () => {
  it('a coach needs a username, email is optional, and either signs in', async () => {
    const admin = await t.adminCookie();
    expect((await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'No Username' } })).status).toBe(400);
    const noEmail = await (await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'Kai Track', username: 'Kai.Track' } })).json();
    expect(noEmail.user.username).toBe('kai.track');
    expect(noEmail.user.email).toBeNull();
    expect((await t.req('POST', '/api/auth/login', { json: { login: 'KAI.TRACK', password: noEmail.oneTimePassword } })).status).toBe(200);
    const withEmail = await (await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'Mo Lane', username: 'mo.lane', email: 'mo@example.test' } })).json();
    expect((await t.req('POST', '/api/auth/login', { json: { login: 'mo@example.test', password: withEmail.oneTimePassword } })).status).toBe(200);
    expect((await t.req('POST', '/api/auth/login', { json: { login: 'mo.lane', password: withEmail.oneTimePassword } })).status).toBe(200);
    // older clients still send the field as "email"
    expect((await t.req('POST', '/api/auth/login', { json: { email: 'mo.lane', password: withEmail.oneTimePassword } })).status).toBe(200);
  });

  it('refuses a taken username, and a coach can change their own with the current password', async () => {
    const admin = await t.adminCookie();
    await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'First', username: 'samename' } });
    expect((await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'Second', username: 'samename' } })).status).toBe(409);
    const c = await t.coach('Coach Me', 'me@example.test');
    expect((await t.req('PATCH', '/api/auth/me', { cookie: c.cookie, json: { username: 'samename', currentPassword: c.password } })).status).toBe(409);
    expect((await t.req('PATCH', '/api/auth/me', { cookie: c.cookie, json: { username: 'fresh.name' } })).status).toBe(400);
    const ok = await t.req('PATCH', '/api/auth/me', { cookie: c.cookie, json: { username: 'fresh.name', currentPassword: c.password } });
    expect((await ok.json()).username).toBe('fresh.name');
  });
});
