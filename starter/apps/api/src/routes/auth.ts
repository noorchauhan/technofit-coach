import { Hono } from 'hono';
import { setCookie, deleteCookie, getCookie } from 'hono/cookie';
import { verify } from '@node-rs/argon2';
import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
// Implement these against the Drizzle schema in ../db
import { findUserByEmail, createSession, deleteSessionByHash, findSessionByHash, touchLastLogin } from '../auth/sessions';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const DAYS = Number(process.env.SESSION_DAYS ?? 14);
const MAX_AGE = 60 * 60 * 24 * DAYS;
const COOKIE = process.env.SESSION_COOKIE_NAME ?? 'sid';
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

export const auth = new Hono();

auth.post('/login', async (c) => {
  const body = loginSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: 'Invalid email or password' }, 401);
  const user = await findUserByEmail(body.data.email.toLowerCase());
  const ok = !!user && user.isActive && (await verify(user.passwordHash, body.data.password));
  if (!ok || !user) return c.json({ error: 'Invalid email or password' }, 401);

  const token = randomBytes(32).toString('base64url');
  await createSession({ userId: user.id, tokenHash: sha256(token), expiresAt: Date.now() + MAX_AGE * 1000, userAgent: c.req.header('user-agent') ?? '' });
  await touchLastLogin(user.id);
  setCookie(c, COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'Lax', path: '/', maxAge: MAX_AGE });
  return c.json({ id: user.id, name: user.name, role: user.role, mustChangePassword: user.mustChangePassword });
});

auth.post('/logout', async (c) => {
  const token = getCookie(c, COOKIE);
  if (token) await deleteSessionByHash(sha256(token));
  deleteCookie(c, COOKIE, { path: '/' });
  return c.body(null, 204);
});

/** requireUser() for any signed-in user, requireUser('admin') for admin-only routes. */
export const requireUser = (role?: 'admin') => async (c: any, next: () => Promise<void>) => {
  const token = getCookie(c, COOKIE);
  const session = token ? await findSessionByHash(sha256(token)) : null;
  if (!session || session.expiresAt < Date.now() || !session.user.isActive) return c.json({ error: 'Unauthorised' }, 401);
  if (role && session.user.role !== role) return c.json({ error: 'Forbidden' }, 403);
  c.set('user', session.user);
  await next();
};
