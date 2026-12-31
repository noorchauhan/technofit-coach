/**
 * pnpm seed: applies migrations, creates the first admin from ADMIN_* env vars (if no admin exists),
 * upserts reference bands and drills, and writes default settings. Safe to run more than once.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { eq, and } from 'drizzle-orm';
import { z } from 'zod';
import { DEFAULT_BANDS, JUMP_BANDS } from '@stridewise/biomech';
import { PASSWORD_MIN } from '@stridewise/shared';
import { readEnv } from './env';
import { openDb, SEED_DIR, type Db } from './db/client';
import { migrate } from './db/migrate';
import { users, referenceBands, drills, settings } from './db/schema';
import { hashPassword } from './auth/password';
import { bandToRow } from './repo';
import { newId } from './util';

const drillFile = z.object({
  drills: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      description: z.string(),
      targets: z.array(z.string()),
      level: z.enum(['all', 'intermediate', 'advanced']),
      video_url: z.string().optional(),
    }),
  ),
});

export async function seed(db: Db, env: Record<string, string | undefined>, log = console.log) {
  const now = Date.now();
  const e = readEnv(env);

  // first admin
  const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, 'admin')).limit(1);
  if (!admins.length) {
    const email = (env.ADMIN_EMAIL ?? '').trim().toLowerCase();
    const pw = env.ADMIN_INITIAL_PASSWORD ?? '';
    if ((!email && !(env.ADMIN_USERNAME ?? '').trim()) || !pw)
      throw new Error('Set ADMIN_USERNAME (or ADMIN_EMAIL) and ADMIN_INITIAL_PASSWORD in .env to create the first admin.');
    if (pw.length < PASSWORD_MIN) throw new Error(`ADMIN_INITIAL_PASSWORD must be at least ${PASSWORD_MIN} characters.`);
    const username = ((env.ADMIN_USERNAME ?? '').trim() || (email.includes('@') ? email.split('@')[0] : email) || 'admin').toLowerCase();
    await db.insert(users).values({
      id: newId(),
      username,
      email: email.includes('@') ? email : null,
      name: (env.ADMIN_NAME ?? '').trim() || 'Admin',
      passwordHash: await hashPassword(pw),
      role: 'admin',
      isActive: true,
      mustChangePassword: true,
      createdBy: null,
      createdAt: now,
      lastLoginAt: null,
      passwordChangedAt: null,
    });
    log(`Created admin "${username}". They must change the password at first login.`);
  } else log('Admin already exists; leaving accounts unchanged.');

  // reference bands: insert missing rows only, so admin edits survive a re-seed
  const allBands = [...DEFAULT_BANDS, ...JUMP_BANDS];
  let added = 0;
  for (const b of allBands) {
    const ex = await db
      .select({ id: referenceBands.id })
      .from(referenceBands)
      .where(and(eq(referenceBands.metricKey, b.metric_key), eq(referenceBands.view, b.view)))
      .limit(1);
    if (!ex.length) {
      await db.insert(referenceBands).values({ id: newId(), ...bandToRow(b), updatedBy: null, updatedAt: now });
      added++;
    }
  }
  log(`Reference bands: ${added} added, ${allBands.length - added} already present.`);

  const file = drillFile.parse(JSON.parse(readFileSync(resolve(SEED_DIR, 'drills.json'), 'utf8')));
  let dAdded = 0;
  for (const d of file.drills) {
    const ex = await db.select({ id: drills.id }).from(drills).where(eq(drills.id, d.id)).limit(1);
    if (!ex.length) {
      await db.insert(drills).values({
        id: d.id,
        title: d.title,
        description: d.description,
        targetsJson: JSON.stringify(d.targets),
        level: d.level,
        videoUrl: d.video_url ?? null,
        active: true,
      });
      dAdded++;
    }
  }
  log(`Drills: ${dAdded} added, ${file.drills.length - dAdded} already present.`);

  for (const [key, value] of [
    ['llm_provider', e.llmProvider],
    ['llm_model', e.llmModel],
    ['vision_enabled', false],
  ] as const) {
    await db.insert(settings).values({ key, valueJson: JSON.stringify(value) }).onConflictDoNothing();
  }
  log('Settings ready.');
}

// run directly: `tsx src/seed.ts` in the repo, or `node seed.mjs` in a release
const isMain = process.argv[1] && /(src\/seed\.ts|seed\.mjs)$/.test(resolve(process.argv[1]).replace(/\\/g, '/'));
if (isMain) {
  const env = readEnv();
  const h = openDb(env.databaseUrl);
  migrate(h.sqlite);
  seed(h.db, process.env)
    .then(() => h.close())
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      h.close();
      process.exit(1);
    });
}
