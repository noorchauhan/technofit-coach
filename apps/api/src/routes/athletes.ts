import { Hono } from 'hono';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { createAthleteBody, patchAthleteBody } from '@stridewise/shared';
import type { AppEnv } from '../context';
import { athletes, analyses } from '../db/schema';
import { body, HttpError, newId } from '../util';
import { requireUser } from '../auth/middleware';
import { ownAthlete, toAthlete, toSummary, removeAnalysis } from '../analysisView';
import { audit } from '../audit';

export const athletesRoute = new Hono<AppEnv>();
athletesRoute.use('*', requireUser('coach'));

/** Whole years between an ISO date and now. */
export function ageYears(dob: string, now: number): number {
  const d = new Date(`${dob}T00:00:00Z`);
  const n = new Date(now);
  let age = n.getUTCFullYear() - d.getUTCFullYear();
  const m = n.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && n.getUTCDate() < d.getUTCDate())) age--;
  return age;
}

athletesRoute.get('/', async (c) => {
  const deps = c.get('deps');
  const rows = await deps.db
    .select()
    .from(athletes)
    .where(and(eq(athletes.coachId, c.get('user').id), isNull(athletes.deletedAt)))
    .orderBy(asc(athletes.name));
  return c.json(await Promise.all(rows.map((r) => toAthlete(deps, r))));
});

athletesRoute.post('/', async (c) => {
  const deps = c.get('deps');
  const b = await body(c, createAthleteBody);
  const now = deps.now();
  if (b.dateOfBirth) {
    const age = ageYears(b.dateOfBirth, now);
    if (!(age >= 0 && age < 120)) throw new HttpError(400, 'Check the date of birth');
    if (age < 18 && !b.guardianConsent) throw new HttpError(400, 'Guardian consent is needed for athletes under 18');
  }
  const row = {
    id: newId(),
    coachId: c.get('user').id,
    name: b.name,
    heightCm: b.heightCm,
    weightKg: b.weightKg ?? null,
    dateOfBirth: b.dateOfBirth ?? null,
    typicalPaceSPerKm: b.typicalPaceSPerKm ?? null,
    goals: b.goals ?? null,
    notes: b.notes ?? null,
    consentAt: now,
    guardianConsentAt: b.guardianConsent ? now : null,
    createdAt: now,
    deletedAt: null,
  };
  await deps.db.insert(athletes).values(row);
  return c.json(await toAthlete(deps, row), 201);
});

athletesRoute.get('/:id', async (c) => {
  const deps = c.get('deps');
  return c.json(await toAthlete(deps, await ownAthlete(deps, c.get('user').id, c.req.param('id'))));
});

athletesRoute.patch('/:id', async (c) => {
  const deps = c.get('deps');
  const a = await ownAthlete(deps, c.get('user').id, c.req.param('id'));
  const b = await body(c, patchAthleteBody);
  if (b.dateOfBirth && ageYears(b.dateOfBirth, deps.now()) < 18 && !a.guardianConsentAt)
    throw new HttpError(400, 'Guardian consent is needed for athletes under 18');
  const set: Partial<typeof athletes.$inferInsert> = {};
  for (const k of ['name', 'heightCm', 'weightKg', 'dateOfBirth', 'typicalPaceSPerKm', 'goals', 'notes'] as const)
    if (b[k] !== undefined) (set as Record<string, unknown>)[k] = b[k];
  if (Object.keys(set).length) await deps.db.update(athletes).set(set).where(eq(athletes.id, a.id));
  return c.json(await toAthlete(deps, await ownAthlete(deps, c.get('user').id, a.id)));
});

athletesRoute.delete('/:id', async (c) => {
  const deps = c.get('deps');
  const a = await ownAthlete(deps, c.get('user').id, c.req.param('id'));
  const list = await deps.db.select().from(analyses).where(eq(analyses.athleteId, a.id));
  for (const an of list) await removeAnalysis(deps, an);
  // soft delete, and clear personal details
  await deps.db
    .update(athletes)
    .set({ deletedAt: deps.now(), name: 'Deleted athlete', notes: null, goals: null, dateOfBirth: null, weightKg: null })
    .where(eq(athletes.id, a.id));
  await audit(c, 'athlete_delete', { type: 'athlete', id: a.id });
  return c.body(null, 204);
});

athletesRoute.get('/:id/analyses', async (c) => {
  const deps = c.get('deps');
  const a = await ownAthlete(deps, c.get('user').id, c.req.param('id'));
  const rows = await deps.db.select().from(analyses).where(eq(analyses.athleteId, a.id)).orderBy(desc(analyses.createdAt));
  return c.json(rows.map(toSummary));
});
