/** Failed-login limiter: 5 failures per 15 minutes per email+IP, stored in SQLite so it survives restarts. */
import { and, eq, gt, lt } from 'drizzle-orm';
import { loginAttempts } from '../db/schema';
import type { Deps } from '../context';
import { newId, sha256 } from '../util';

export const WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILURES = 5;

const keyOf = (email: string, ip: string) => sha256(`${email.toLowerCase()}|${ip}`);

export async function isLimited(deps: Deps, email: string, ip: string): Promise<boolean> {
  const since = deps.now() - WINDOW_MS;
  const rows = await deps.db
    .select({ id: loginAttempts.id })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.key, keyOf(email, ip)), gt(loginAttempts.createdAt, since)));
  return rows.length >= MAX_FAILURES;
}

export async function recordFailure(deps: Deps, email: string, ip: string) {
  await deps.db.insert(loginAttempts).values({ id: newId(), key: keyOf(email, ip), createdAt: deps.now() });
  await deps.db.delete(loginAttempts).where(lt(loginAttempts.createdAt, deps.now() - WINDOW_MS));
}

export async function clearFailures(deps: Deps, email: string, ip: string) {
  await deps.db.delete(loginAttempts).where(eq(loginAttempts.key, keyOf(email, ip)));
}
