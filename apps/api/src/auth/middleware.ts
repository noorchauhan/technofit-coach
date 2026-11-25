import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppEnv } from '../context';
import { findSession, deleteSessionById } from './sessions';
import { HttpError } from '../util';

/** Paths a user who must change their password may still call. */
const PASSWORD_GATE_ALLOW = new Set(['/api/auth/me', '/api/auth/logout', '/api/auth/change-password']);

/**
 * requireUser() for any signed-in user; requireUser('admin') or requireUser('coach') to restrict by role.
 * Checks session expiry and is_active on every request, so deactivation takes effect immediately.
 */
export const requireUser =
  (role?: 'admin' | 'coach'): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const deps = c.get('deps');
    const token = getCookie(c, deps.env.cookieName);
    const s = token ? await findSession(deps, token) : null;
    if (!s) throw new HttpError(401, 'Sign in to continue');
    if (s.expiresAt < deps.now() || !s.user.isActive) {
      await deleteSessionById(deps, s.id);
      throw new HttpError(401, 'Sign in to continue');
    }
    if (s.user.mustChangePassword && !PASSWORD_GATE_ALLOW.has(c.req.path)) throw new HttpError(403, 'Change your password to continue');
    if (role && s.user.role !== role) throw new HttpError(403, 'Forbidden');
    c.set('user', s.user);
    c.set('sessionId', s.id);
    await next();
  };
