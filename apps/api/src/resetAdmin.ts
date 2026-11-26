/**
 * Admin recovery, run on the server: issues a one-time password for an admin account, reactivates it and
 * signs it out everywhere. The admin must set a new password at the next sign-in.
 *
 *   pnpm --filter @stridewise/api reset-admin              (the first admin)
 *   pnpm --filter @stridewise/api reset-admin you@club.org (a specific admin)
 *
 * On the Oracle VM: sudo docker compose exec app pnpm --filter @stridewise/api reset-admin
 */
import { and, asc, eq } from 'drizzle-orm';
import { readEnv } from './env';
import { openDb } from './db/client';
import { migrate } from './db/migrate';
import { users, sessions, auditLog } from './db/schema';
import { hashPassword, oneTimePassword } from './auth/password';
import { newId } from './util';

async function main() {
  const env = readEnv();
  const h = openDb(env.databaseUrl);
  migrate(h.sqlite);
  const email = process.argv[2]?.toLowerCase();
  const admin = (
    await h.db
      .select()
      .from(users)
      .where(email ? and(eq(users.role, 'admin'), email.includes('@') ? eq(users.email, email) : eq(users.username, email)) : eq(users.role, 'admin'))
      .orderBy(asc(users.createdAt))
      .limit(1)
  )[0];
  if (!admin) {
    console.error(email ? `No admin account with the email ${email}.` : 'No admin account found. Run pnpm seed to create the first admin.');
    h.close();
    process.exit(1);
  }
  const pw = oneTimePassword();
  await h.db.update(users).set({ passwordHash: await hashPassword(pw), mustChangePassword: true, isActive: true }).where(eq(users.id, admin.id));
  await h.db.delete(sessions).where(eq(sessions.userId, admin.id));
  await h.db.insert(auditLog).values({ id: newId(), actorId: null, action: 'admin_reset_cli', targetType: 'user', targetId: admin.id, ip: null, createdAt: Date.now() });
  console.log(`One-time password for ${admin.username}:\n\n  ${pw}\n\nSign in with it and set a new password. It replaces the old one now.`);
  h.close();
}

void main();
