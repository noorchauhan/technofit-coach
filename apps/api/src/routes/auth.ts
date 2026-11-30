import { Hono } from 'hono';
import { setCookie, deleteCookie, getCookie } from 'hono/cookie';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { loginBody, changePasswordBody, updateMeBody, PASSWORD_MIN } from '@stridewise/shared';
import type { AppEnv } from '../context';
import { sessions, users } from '../db/schema';
import { body, clientIp, HttpError } from '../util';
import { verifyPassword, hashPassword, dummyHash } from '../auth/password';
import { createSession, deleteSessionByToken, deleteUserSessions, toUser } from '../auth/sessions';
import { planStatus } from '../plans';
import { isLimited, recordFailure, clearFailures } from '../auth/ratelimit';
import { requireUser } from '../auth/middleware';
import { audit } from '../audit';

export const auth = new Hono<AppEnv>();

const INVALID = 'Wrong username, email or password';

auth.post('/login', async (c) => {
  const deps = c.get('deps');
  const b = await body(c, loginBody);
  // one field: a username or an email address
  const login = b.login.toLowerCase();
  const email = login; // rate-limit key (kept under its old name)
  const ip = clientIp(c, deps.env.trustProxy);
  if (await isLimited(deps, email, ip)) throw new HttpError(429, 'Too many attempts. Wait 15 minutes and try again.');

  const user = (await deps.db.select().from(users).where(login.includes('@') ? eq(users.email, login) : eq(users.username, login)).limit(1))[0];
  const ok = user ? await verifyPassword(user.passwordHash, b.password) : (await verifyPassword(await dummyHash(), b.password), false);
  if (!user || !ok || !user.isActive) {
    await recordFailure(deps, email, ip);
    await audit(c, 'login_failed', user ? { type: 'user', id: user.id } : undefined, null);
    throw new HttpError(401, INVALID);
  }
  await clearFailures(deps, email, ip);
  const { token } = await createSession(deps, user.id, c.req.header('user-agent') ?? '');
  const now = deps.now();
  // Accounts created outside the normal flow (seeded, older versions) can hold a short password. The only
  // moment it can be checked is now, while it is typed: force a change before anything else opens.
  const weak = b.password.length < PASSWORD_MIN;
  await deps.db
    .update(users)
    .set({ lastLoginAt: now, ...(weak ? { mustChangePassword: true } : {}) })
    .where(eq(users.id, user.id));
  if (weak) await audit(c, 'weak_password_forced_change', { type: 'user', id: user.id }, user.id);
  setCookie(c, deps.env.cookieName, token, {
    httpOnly: true,
    secure: deps.env.nodeEnv === 'production',
    sameSite: 'Lax',
    path: '/',
    maxAge: deps.env.sessionDays * 24 * 3600,
  });
  await audit(c, 'login', { type: 'user', id: user.id }, user.id);
  return c.json(toUser({ ...user, lastLoginAt: now, mustChangePassword: user.mustChangePassword || weak }));
});

/** A screen crashed for a signed-in user: record a short, detail-free line so an admin sees it in Activity. */
auth.post('/client-error', requireUser(), async (c) => {
  const b = await body(c, z.object({ message: z.string().max(500), where: z.string().max(200) }));
  const line = `${b.where}: ${b.message}`.replace(/\s+/g, ' ').slice(0, 160);
  await audit(c, 'client_error', { type: 'screen', id: line });
  console.warn('[client-error]', line);
  return c.body(null, 204);
});

auth.post('/logout', requireUser(), async (c) => {
  const deps = c.get('deps');
  const token = getCookie(c, deps.env.cookieName);
  if (token) await deleteSessionByToken(deps, token);
  deleteCookie(c, deps.env.cookieName, { path: '/' });
  await audit(c, 'logout', { type: 'user', id: c.get('user').id });
  return c.body(null, 204);
});

// the user, and for coaches their plan and this month's AI notes tries
auth.get('/me', requireUser(), async (c) => {
  const u = c.get('user');
  return c.json({ ...toUser(u), planStatus: await planStatus(c.get('deps'), u) });
});

/** Public support contact for the help and privacy pages: the first active admin with a real email address. */
auth.get('/support', async (c) => {
  const admins = await c.get('deps').db.select({ email: users.email, active: users.isActive }).from(users).where(eq(users.role, 'admin')).orderBy(asc(users.createdAt));
  const a = admins.find((x) => x.active && !!x.email && /^\S+@\S+\.\S+$/.test(x.email));
  c.header('cache-control', 'public, max-age=300');
  return c.json({ email: a?.email ?? null });
});

/** Your own name and email. A new email needs the current password, and must not belong to anyone else. */
auth.patch('/me', requireUser(), async (c) => {
  const deps = c.get('deps');
  const b = await body(c, updateMeBody);
  const u = c.get('user');
  const set: { name?: string; email?: string | null; username?: string } = {};
  if (b.name !== undefined) set.name = b.name;
  const newEmail = b.email === undefined ? undefined : b.email === '' ? null : b.email;
  const signInChange = (newEmail !== undefined && newEmail !== (u.email ?? null)) || (b.username !== undefined && b.username !== u.username);
  if (signInChange && (!b.currentPassword || !(await verifyPassword(u.passwordHash, b.currentPassword))))
    throw new HttpError(400, 'Enter your current password to change how you sign in');
  if (newEmail !== undefined && newEmail !== (u.email ?? null)) {
    if (newEmail) {
      const taken = await deps.db.select({ id: users.id }).from(users).where(eq(users.email, newEmail)).limit(1);
      if (taken.length) throw new HttpError(409, 'That email is already used by another account');
    }
    set.email = newEmail;
  }
  if (b.username !== undefined && b.username !== u.username) {
    const taken = await deps.db.select({ id: users.id }).from(users).where(eq(users.username, b.username)).limit(1);
    if (taken.length) throw new HttpError(409, 'That username is taken');
    set.username = b.username;
  }
  if (Object.keys(set).length) {
    await deps.db.update(users).set(set).where(eq(users.id, u.id));
    await audit(c, set.username ? 'username_change' : set.email !== undefined ? 'email_change' : 'profile_update', { type: 'user', id: u.id });
  }
  return c.json(toUser({ ...u, ...set }));
});

auth.post('/change-password', requireUser(), async (c) => {
  const deps = c.get('deps');
  const b = await body(c, changePasswordBody);
  const u = c.get('user');
  // Right after signing in with a one-time (or too short) password, the fresh session already proves it:
  // no need to type it again. Otherwise the current password is required.
  const session = (await deps.db.select().from(sessions).where(eq(sessions.id, c.get('sessionId'))).limit(1))[0];
  const fresh = u.mustChangePassword && !!session && deps.now() - session.createdAt < 30 * 60 * 1000;
  if (b.currentPassword !== undefined && b.currentPassword !== '') {
    // given: always checked
    if (!(await verifyPassword(u.passwordHash, b.currentPassword))) throw new HttpError(400, 'Current password is not right');
  } else if (!fresh) throw new HttpError(400, 'Enter your current password');
  if (await verifyPassword(u.passwordHash, b.newPassword)) throw new HttpError(400, 'Choose a new password different from the current one');
  const now = deps.now();
  await deps.db
    .update(users)
    .set({ passwordHash: await hashPassword(b.newPassword), mustChangePassword: false, passwordChangedAt: now })
    .where(eq(users.id, u.id));
  await deleteUserSessions(deps, u.id, c.get('sessionId'));
  await audit(c, 'password_change', { type: 'user', id: u.id });
  return c.json(toUser({ ...u, mustChangePassword: false }));
});
