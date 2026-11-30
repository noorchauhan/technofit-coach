import { Hono } from 'hono';
import { and, asc, eq } from 'drizzle-orm';
import {
  createCoachBody,
  patchUserBody,
  deleteUserResponse,
  putBandsBody,
  createDrillBody,
  patchDrillBody,
  settings as settingsSchema,
  llmProvider as llmProviderSchema,
  putApiKeyBody,
  testApiKeyBody,
  putPlansBody,
} from '@stridewise/shared';
import type { AppEnv } from '../context';
import { users, referenceBands, drills, athletes, analyses, plans } from '../db/schema';
import { adminPlans, allowanceOf, listPlans, monthKey, triesText, usageByCoach } from '../plans';
import { removeAnalysis } from '../analysisView';
import { body, HttpError, newId, notFound } from '../util';
import { hashPassword, oneTimePassword } from '../auth/password';
import { deleteUserSessions, toUser } from '../auth/sessions';
import { requireUser } from '../auth/middleware';
import { audit } from '../audit';
import { bandFromRow, bandToRow, listBands, listDrills, drillFromRow, getSettings, putSettings, settingsResponse, setApiKey, removeApiKey, resolveApiKey } from '../repo';

export const admin = new Hono<AppEnv>();
admin.use('*', requireUser('admin'));

// ---------- coaches ----------
admin.get('/users', async (c) => {
  const deps = c.get('deps');
  const rows = await deps.db.select().from(users).orderBy(asc(users.createdAt));
  const d = new Date(deps.now());
  const monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  // counts only: the admin never sees athletes, reports or video
  const athletesBy = new Map(
    (deps.sqlite.prepare('SELECT coach_id AS id, count(*) AS n FROM athletes WHERE deleted_at IS NULL GROUP BY coach_id').all() as { id: string; n: number }[]).map((r) => [r.id, r.n]),
  );
  const runsBy = new Map(
    (deps.sqlite.prepare('SELECT coach_id AS id, count(*) AS n FROM analyses WHERE created_at >= ? GROUP BY coach_id').all(monthStart) as { id: string; n: number }[]).map((r) => [
      r.id,
      r.n,
    ]),
  );
  const plansById = new Map((await listPlans(deps)).map((p) => [p.id, p]));
  const aiUsed = usageByCoach(deps);
  return c.json(
    rows.map((u) => {
      const used = aiUsed.get(u.id) ?? 0;
      const allowance = u.role === 'coach' ? allowanceOf(u, plansById.get(u.plan)!) : null;
      return {
        ...toUser(u),
        athleteCount: athletesBy.get(u.id) ?? 0,
        runsThisMonth: runsBy.get(u.id) ?? 0,
        aiAllowance: u.role === 'coach' ? (u.aiAllowance ?? null) : null,
        aiUsed: used,
        aiLeft: allowance === null ? null : Math.max(0, allowance - used),
      };
    }),
  );
});

admin.post('/users', async (c) => {
  const deps = c.get('deps');
  const b = await body(c, createCoachBody);
  if ((await deps.db.select({ id: users.id }).from(users).where(eq(users.username, b.username)).limit(1)).length)
    throw new HttpError(409, 'That username is taken');
  if (b.email && (await deps.db.select({ id: users.id }).from(users).where(eq(users.email, b.email)).limit(1)).length)
    throw new HttpError(409, 'A user with that email already exists');
  const password = oneTimePassword();
  const row = {
    id: newId(),
    username: b.username,
    email: b.email ?? null,
    name: b.name,
    passwordHash: await hashPassword(password),
    role: 'coach' as const,
    isActive: true,
    mustChangePassword: true,
    createdBy: c.get('user').id,
    createdAt: deps.now(),
    lastLoginAt: null,
    passwordChangedAt: null,
    plan: b.plan,
    aiAllowance: null,
  };
  await deps.db.insert(users).values(row);
  await audit(c, 'user_create', { type: 'user', id: row.id }, undefined, `Plan: ${(await listPlans(deps)).find((p) => p.id === b.plan)?.label ?? b.plan}`);
  return c.json({ user: toUser(row), oneTimePassword: password }, 201);
});

admin.patch('/users/:id', async (c) => {
  const deps = c.get('deps');
  const b = await body(c, patchUserBody);
  const id = c.req.param('id');
  const u = (await deps.db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  if (!u) throw notFound('User not found');
  if (!('action' in b)) {
    // plan and custom monthly number: coaches only (admins have no plan)
    if (u.role !== 'coach') throw notFound('User not found');
    const labels = new Map((await listPlans(deps)).map((p) => [p.id, p.label]));
    if (b.plan !== undefined && b.plan !== u.plan) {
      await deps.db.update(users).set({ plan: b.plan }).where(eq(users.id, id));
      await audit(c, 'plan_change', { type: 'user', id }, undefined, `${labels.get(u.plan)} → ${labels.get(b.plan)}`);
    }
    if (b.aiAllowance !== undefined && b.aiAllowance !== u.aiAllowance) {
      await deps.db.update(users).set({ aiAllowance: b.aiAllowance }).where(eq(users.id, id));
      const txt = (n: number | null) => (n === null ? 'plan’s number' : `${n} a month`);
      await audit(c, 'allowance_change', { type: 'user', id }, undefined, `${txt(u.aiAllowance ?? null)} → ${txt(b.aiAllowance)}`);
    }
    const updated = (await deps.db.select().from(users).where(eq(users.id, id)).limit(1))[0];
    return c.json({ user: toUser(updated) });
  }
  const me = c.get('user');
  if (u.id === me.id && b.action !== 'reactivate') throw new HttpError(400, 'You cannot deactivate or reset your own account here');
  let oneTime: string | undefined;
  if (b.action === 'deactivate') {
    await deps.db.update(users).set({ isActive: false }).where(eq(users.id, id));
    await deleteUserSessions(deps, id);
    await audit(c, 'user_deactivate', { type: 'user', id });
  } else if (b.action === 'reactivate') {
    await deps.db.update(users).set({ isActive: true }).where(eq(users.id, id));
    await audit(c, 'user_reactivate', { type: 'user', id });
  } else {
    oneTime = oneTimePassword();
    await deps.db
      .update(users)
      .set({ passwordHash: await hashPassword(oneTime), mustChangePassword: true })
      .where(eq(users.id, id));
    await deleteUserSessions(deps, id);
    await audit(c, 'user_reset_password', { type: 'user', id });
  }
  const updated = (await deps.db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  return c.json({ user: toUser(updated), ...(oneTime ? { oneTimePassword: oneTime } : {}) });
});

/**
 * Permanently delete an account. Only deactivated accounts can be deleted (deactivate first, so this is
 * always a deliberate second step), and never your own. Everything the coach owned goes with it:
 * athletes, analyses, stored keypoints, keyframes, videos, insights and share links.
 */
admin.delete('/users/:id', async (c) => {
  const deps = c.get('deps');
  const id = c.req.param('id');
  const u = (await deps.db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  if (!u) throw notFound('User not found');
  if (u.id === c.get('user').id) throw new HttpError(400, 'You cannot delete your own account');
  if (u.isActive) throw new HttpError(409, 'Deactivate the account before deleting it');
  const owned = await deps.db.select().from(analyses).where(eq(analyses.coachId, id));
  for (const a of owned) await removeAnalysis(deps, a); // insights and share links cascade; files removed from storage
  const people = await deps.db.select({ id: athletes.id }).from(athletes).where(eq(athletes.coachId, id));
  await deps.db.delete(athletes).where(eq(athletes.coachId, id));
  await deleteUserSessions(deps, id);
  await deps.db.delete(users).where(eq(users.id, id));
  await audit(c, 'user_delete', { type: 'user', id });
  return c.json(deleteUserResponse.parse({ athletes: people.length, analyses: owned.length }));
});

// ---------- reference bands ----------
admin.get('/bands', async (c) => {
  const deps = c.get('deps');
  // add who changed each range last, and when
  const meta = deps.sqlite
    .prepare('SELECT b.metric_key AS k, b.view AS v, b.updated_at AS at, u.name AS who FROM reference_bands b LEFT JOIN users u ON u.id = b.updated_by')
    .all() as { k: string; v: string; at: number | null; who: string | null }[];
  return c.json(
    (await listBands(deps)).map((b) => {
      const m = meta.find((x) => x.k === b.metric_key && x.v === b.view);
      return { ...b, updated_at: m?.who ? m.at : null, updated_by: m?.who ?? null };
    }),
  );
});

admin.put('/bands', async (c) => {
  const deps = c.get('deps');
  const b = await body(c, putBandsBody);
  const now = deps.now();
  const me = c.get('user').id;
  for (const band of b.bands) {
    const row = { ...bandToRow(band), updatedBy: me, updatedAt: now };
    const existing = await deps.db
      .select()
      .from(referenceBands)
      .where(and(eq(referenceBands.metricKey, band.metric_key), eq(referenceBands.view, band.view)))
      .limit(1);
    if (existing.length) {
      // only rows that really changed are written and recorded, one history entry per range
      const before = JSON.stringify(bandFromRow(existing[0]));
      if (before === JSON.stringify(bandFromRow({ ...existing[0], ...row }))) continue;
      await deps.db.update(referenceBands).set(row).where(eq(referenceBands.id, existing[0].id));
    } else await deps.db.insert(referenceBands).values({ id: newId(), ...row });
    await audit(c, 'band_update', { type: 'reference_band', id: `${band.metric_key}:${band.view}` });
  }
  return c.json(await listBands(deps));
});

// ---------- plans: Free, Premium, Ultra (docs/PLANS_DESIGN.md) ----------
admin.get('/plans', async (c) => c.json(await adminPlans(c.get('deps'))));

admin.put('/plans', async (c) => {
  const deps = c.get('deps');
  const b = await body(c, putPlansBody);
  const before = new Map((await listPlans(deps)).map((p) => [p.id, p]));
  for (const p of b.plans) {
    const old = before.get(p.id);
    if (old && old.label === p.label && (old.aiTriesMonth ?? null) === p.aiTriesMonth && old.visionAllowed === p.visionAllowed) continue;
    await deps.db
      .update(plans)
      .set({ label: p.label, aiTriesMonth: p.aiTriesMonth, visionAllowed: p.visionAllowed, updatedBy: c.get('user').id, updatedAt: deps.now() })
      .where(eq(plans.id, p.id));
    const parts: string[] = [];
    if (old && (old.aiTriesMonth ?? null) !== p.aiTriesMonth) parts.push(`AI notes ${triesText(old.aiTriesMonth ?? null)} → ${triesText(p.aiTriesMonth)}`);
    if (old && old.visionAllowed !== p.visionAllowed) parts.push(p.visionAllowed ? 'photos on' : 'photos off');
    if (old && old.label !== p.label) parts.push(`renamed from ${old.label}`);
    await audit(c, 'plan_update', { type: 'plan', id: p.id }, undefined, `${p.label}: ${parts.join(', ') || 'saved'}`);
  }
  return c.json(await adminPlans(deps));
});

// ---------- activity: usage per coach and the audit log ----------
admin.get('/activity', async (c) => {
  const deps = c.get('deps');
  const d = new Date(deps.now());
  const monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  const usage = deps.sqlite
    .prepare(
      `SELECT u.id, u.name, u.email, u.is_active AS active, u.last_login_at AS lastLoginAt,
        (SELECT count(*) FROM athletes a WHERE a.coach_id = u.id AND a.deleted_at IS NULL) AS athletes,
        (SELECT count(*) FROM analyses n WHERE n.coach_id = u.id) AS analysesTotal,
        (SELECT count(*) FROM analyses n WHERE n.coach_id = u.id AND n.created_at >= ?) AS analysesMonth,
        (SELECT count(*) FROM ai_usage g WHERE g.user_id = u.id AND g.month = ? AND g.status IN ('reserved', 'used')) AS aiNotesMonth,
        (SELECT max(created_at) FROM analyses n WHERE n.coach_id = u.id) AS lastAnalysisAt
       FROM users u WHERE u.role = 'coach' ORDER BY u.name`,
    )
    .all(monthStart, monthKey(deps.now()));
  const events = deps.sqlite
    .prepare(
      `SELECT l.created_at AS at, l.action, l.target_type AS targetType, l.target_id AS targetId, l.detail, u.name AS actor
       FROM audit_log l LEFT JOIN users u ON u.id = l.actor_id ORDER BY l.created_at DESC LIMIT 150`,
    )
    .all();
  return c.json({ usage, events });
});

// ---------- drills ----------
admin.get('/drills', async (c) => c.json(await listDrills(c.get('deps'), false)));

admin.post('/drills', async (c) => {
  const deps = c.get('deps');
  const b = await body(c, createDrillBody);
  const id = b.id ?? `d${newId().slice(0, 8).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
  const exists = await deps.db.select({ id: drills.id }).from(drills).where(eq(drills.id, id)).limit(1);
  if (exists.length) throw new HttpError(409, 'A drill with that id already exists');
  await deps.db.insert(drills).values({
    id,
    title: b.title,
    description: b.description,
    targetsJson: JSON.stringify(b.targets),
    level: b.level,
    videoUrl: b.videoUrl ?? null,
    active: b.active ?? true,
  });
  await audit(c, 'drill_create', { type: 'drill', id });
  const row = (await deps.db.select().from(drills).where(eq(drills.id, id)).limit(1))[0];
  return c.json(drillFromRow(row), 201);
});

admin.patch('/drills/:id', async (c) => {
  const deps = c.get('deps');
  const id = c.req.param('id');
  const b = await body(c, patchDrillBody);
  const existing = (await deps.db.select().from(drills).where(eq(drills.id, id)).limit(1))[0];
  if (!existing) throw notFound('Drill not found');
  const set: Partial<typeof drills.$inferInsert> = {};
  if (b.title !== undefined) set.title = b.title;
  if (b.description !== undefined) set.description = b.description;
  if (b.targets !== undefined) set.targetsJson = JSON.stringify(b.targets);
  if (b.level !== undefined) set.level = b.level;
  if (b.videoUrl !== undefined) set.videoUrl = b.videoUrl;
  if (b.active !== undefined) set.active = b.active;
  if (Object.keys(set).length) await deps.db.update(drills).set(set).where(eq(drills.id, id));
  await audit(c, 'drill_update', { type: 'drill', id });
  const row = (await deps.db.select().from(drills).where(eq(drills.id, id)).limit(1))[0];
  return c.json(drillFromRow(row));
});

// ---------- settings ----------
admin.get('/settings', async (c) => c.json(await settingsResponse(c.get('deps'))));

admin.put('/settings', async (c) => {
  const deps = c.get('deps');
  const b = await body(c, settingsSchema);
  await putSettings(deps, b);
  await audit(c, 'settings_update', { type: 'settings', id: 'llm' });
  return c.json(await settingsResponse(deps));
});

// API keys entered in the UI: write-only (never returned), encrypted at rest, audited without the value.
const providerParam = (v: string) => {
  const r = llmProviderSchema.safeParse(v);
  if (!r.success) throw new HttpError(404, 'Unknown provider');
  return r.data;
};

admin.put('/settings/keys/:provider', async (c) => {
  const deps = c.get('deps');
  const p = providerParam(c.req.param('provider'));
  const b = await body(c, putApiKeyBody);
  await setApiKey(deps, p, b.apiKey, c.get('user').id);
  await audit(c, 'settings_key_set', { type: 'api_key', id: p });
  return c.json(await settingsResponse(deps));
});

admin.delete('/settings/keys/:provider', async (c) => {
  const deps = c.get('deps');
  const p = providerParam(c.req.param('provider'));
  await removeApiKey(deps, p);
  await audit(c, 'settings_key_removed', { type: 'api_key', id: p });
  return c.json(await settingsResponse(deps));
});

/** Check a pasted key (before saving) or the key in use, with a free lookup. */
admin.post('/settings/keys/:provider/test', async (c) => {
  const deps = c.get('deps');
  const p = providerParam(c.req.param('provider'));
  const b = await body(c, testApiKeyBody);
  const key = b.apiKey || (await resolveApiKey(deps, p));
  if (!key) return c.json({ ok: false, message: 'No key to test. Paste one first.' });
  const s = await getSettings(deps);
  return c.json(await deps.testApiKey(p, key, s.llmProvider === p ? s.llmModel : ''));
});
