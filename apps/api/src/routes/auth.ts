import { Hono } from 'hono';
import { setCookie, deleteCookie, getCookie } from 'hono/cookie';
import { eq } from 'drizzle-orm';
import { loginBody, changePasswordBody } from '@stridewise/shared';
import type { AppEnv } from '../context';
import { users } from '../db/schema';
import { body, clientIp, HttpError } from '../util';
import { verifyPassword, hashPassword, dummyHash } from '../auth/password';
import { createSession, deleteSessionByToken, deleteUserSessions, toUser } from '../auth/sessions';
import { isLimited, recordFailure, clearFailures } from '../auth/ratelimit';
import { requireUser } from '../auth/middleware';
import { audit } from '../audit';

export const auth = new Hono<AppEnv>();

const INVALID = 'Invalid email or password';

auth.post('/login', async (c) => {
  const deps = c.get('deps');
  const b = await body(c, loginBody);
  const email = b.email.toLowerCase();
  const ip = clientIp(c, deps.env.trustProxy);
  if (await isLimited(deps, email, ip)) throw new HttpError(429, 'Too many attempts. Wait 15 minutes and try again.');

  const user = (await deps.db.select().from(users).where(eq(users.email, email)).limit(1))[0];
  const ok = user ? await verifyPassword(user.passwordHash, b.password) : (await verifyPassword(await dummyHash(), b.password), false);
  if (!user || !ok || !user.isActive) {
    await recordFailure(deps, email, ip);
    await audit(c, 'login_failed', user ? { type: 'user', id: user.id } : undefined, null);
    throw new HttpError(401, INVALID);
  }
  await clearFailures(deps, email, ip);
  const { token } = await createSession(deps, user.id, c.req.header('user-agent') ?? '');
  const now = deps.now();
  await deps.db.update(users).set({ lastLoginAt: now }).where(eq(users.id, user.id));
  setCookie(c, deps.env.cookieName, token, {
    httpOnly: true,
    secure: deps.env.nodeEnv === 'production',
    sameSite: 'Lax',
    path: '/',
    maxAge: deps.env.sessionDays * 24 * 3600,
  });
  await audit(c, 'login', { type: 'user', id: user.id }, user.id);
  return c.json(toUser({ ...user, lastLoginAt: now }));
});

auth.post('/logout', requireUser(), async (c) => {
  const deps = c.get('deps');
  const token = getCookie(c, deps.env.cookieName);
  if (token) await deleteSessionByToken(deps, token);
  deleteCookie(c, deps.env.cookieName, { path: '/' });
  await audit(c, 'logout', { type: 'user', id: c.get('user').id });
  return c.body(null, 204);
});

auth.get('/me', requireUser(), (c) => c.json(toUser(c.get('user'))));

auth.post('/change-password', requireUser(), async (c) => {
  const deps = c.get('deps');
  const b = await body(c, changePasswordBody);
  const u = c.get('user');
  if (!(await verifyPassword(u.passwordHash, b.currentPassword))) throw new HttpError(400, 'Current password is not right');
  if (b.currentPassword === b.newPassword) throw new HttpError(400, 'Choose a new password different from the current one');
  const now = deps.now();
  await deps.db
    .update(users)
    .set({ passwordHash: await hashPassword(b.newPassword), mustChangePassword: false, passwordChangedAt: now })
    .where(eq(users.id, u.id));
  await deleteUserSessions(deps, u.id, c.get('sessionId'));
  await audit(c, 'password_change', { type: 'user', id: u.id });
  return c.json(toUser({ ...u, mustChangePassword: false }));
});
