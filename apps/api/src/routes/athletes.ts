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
  return c.json(await toAthlete(deps, await ownAthlete(deps, c.get('user').id, c.req.param('id')), { workingOn: true }));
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

/** Everything held about one athlete, as JSON, for a data request. Files (stills, video) are listed by date, not embedded. */
athletesRoute.get('/:id/export', async (c) => {
  const deps = c.get('deps');
  const a = await ownAthlete(deps, c.get('user').id, c.req.param('id'));
  const rows = await deps.db.select().from(analyses).where(eq(analyses.athleteId, a.id)).orderBy(asc(analyses.createdAt));
  const notes = deps.sqlite.prepare('SELECT analysis_id AS id, source, output_json AS o, created_at AS at FROM insights WHERE analysis_id IN (SELECT id FROM analyses WHERE athlete_id = ?)').all(a.id) as {
    id: string;
    source: string;
    o: string;
    at: number;
  }[];
  const data = {
    exportedAt: new Date(deps.now()).toISOString(),
    athlete: {
      name: a.name,
      heightCm: a.heightCm,
      weightKg: a.weightKg ?? null,
      dateOfBirth: a.dateOfBirth ?? null,
      typicalPaceSPerKm: a.typicalPaceSPerKm ?? null,
      goals: a.goals ?? null,
      notes: a.notes ?? null,
      consentAt: a.consentAt ? new Date(a.consentAt).toISOString() : null,
      guardianConsentAt: a.guardianConsentAt ? new Date(a.guardianConsentAt).toISOString() : null,
      createdAt: new Date(a.createdAt).toISOString(),
    },
    analyses: rows.map((r) => {
      const n = notes.find((x) => x.id === r.id);
      return {
        date: new Date(r.createdAt).toISOString(),
        view: r.view,
        surface: r.surface,
        speedKmh: r.speedKmh,
        fps: r.fps,
        strides: r.strideCount,
        engineVersion: r.engineVersion,
        quality: JSON.parse(r.qualityJson),
        measurements: JSON.parse(r.metricsJson),
        coachingNotes: n ? { source: n.source, writtenAt: new Date(n.at).toISOString(), ...JSON.parse(n.o) } : null,
        videoKept: !!r.videoRef,
      };
    }),
  };
  await audit(c, 'athlete_export', { type: 'athlete', id: a.id });
  const file = `${a.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'athlete'}-data.json`;
  c.header('content-disposition', `attachment; filename="${file}"`);
  c.header('cache-control', 'no-store');
  return c.json(data);
});

/** All share links that still work for this athlete's runs (screen C, "Shared links"). Tokens are never shown. */
athletesRoute.get('/:id/shares', async (c) => {
  const deps = c.get('deps');
  const a = await ownAthlete(deps, c.get('user').id, c.req.param('id'));
  const rows = deps.sqlite
    .prepare(
      `SELECT s.id, s.analysis_id AS analysisId, s.created_at AS createdAt, s.expires_at AS expiresAt, n.created_at AS runAt, n.view
       FROM share_links s JOIN analyses n ON n.id = s.analysis_id
       WHERE n.athlete_id = ? AND s.expires_at > ? ORDER BY s.created_at DESC`,
    )
    .all(a.id, deps.now());
  return c.json(rows);
});

athletesRoute.get('/:id/analyses', async (c) => {
  const deps = c.get('deps');
  const a = await ownAthlete(deps, c.get('user').id, c.req.param('id'));
  const rows = await deps.db.select().from(analyses).where(eq(analyses.athleteId, a.id)).orderBy(desc(analyses.createdAt));
  return c.json(rows.map(toSummary));
});
