import { and, eq, lt, ne } from 'drizzle-orm';
import { sessions, users } from '../db/schema';
import type { Deps, UserRow } from '../context';
import { newId, newToken, sha256 } from '../util';
import type { User } from '@stridewise/shared';

export async function createSession(deps: Deps, userId: string, userAgent: string) {
  const token = newToken();
  const now = deps.now();
  const expiresAt = now + deps.env.sessionDays * 24 * 3600 * 1000;
  await deps.db.insert(sessions).values({
    id: newId(),
    userId,
    tokenHash: sha256(token),
    expiresAt,
    createdAt: now,
    userAgent: userAgent.slice(0, 300),
  });
  return { token, expiresAt };
}

export async function findSession(deps: Deps, token: string): Promise<{ id: string; expiresAt: number; user: UserRow } | null> {
  const rows = await deps.db
    .select({ s: sessions, u: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, sha256(token)))
    .limit(1);
  const r = rows[0];
  if (!r) return null;
  return { id: r.s.id, expiresAt: r.s.expiresAt, user: r.u };
}

export const deleteSessionByToken = (deps: Deps, token: string) =>
  deps.db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
export const deleteSessionById = (deps: Deps, id: string) => deps.db.delete(sessions).where(eq(sessions.id, id));
export const deleteUserSessions = (deps: Deps, userId: string, exceptId?: string) =>
  deps.db
    .delete(sessions)
    .where(exceptId ? and(eq(sessions.userId, userId), ne(sessions.id, exceptId)) : eq(sessions.userId, userId));
export const purgeExpiredSessions = (deps: Deps) => deps.db.delete(sessions).where(lt(sessions.expiresAt, deps.now()));

/** Public shape of a user. Never includes the password hash. */
export const toUser = (u: UserRow): User => ({
  id: u.id,
  username: u.username,
  email: u.email ?? null,
  name: u.name,
  role: u.role,
  isActive: u.isActive,
  mustChangePassword: u.mustChangePassword,
  createdAt: u.createdAt,
  lastLoginAt: u.lastLoginAt ?? null,
  plan: u.role === 'coach' ? u.plan : null,
});
