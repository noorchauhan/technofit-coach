/** Plans: Free, Premium and Ultra cap AI notes tries per month (docs/PLANS_DESIGN.md, section 12). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import type { InsightInput } from '@stridewise/shared';
import { makeTestApp, type TestCtx } from './helpers';
import type { InsightProvider } from '../src/llm/provider';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate';
import { monthKey, nextMonthStart, refundStaleTries, STALE_RESERVATION_MS } from '../src/plans';

let t: TestCtx;
let admin: string;
let coach: Awaited<ReturnType<TestCtx['coach']>>;

function good(input: InsightInput) {
  const top = input.priorities[0] ?? input.metrics[0].key;
  return {
    headline: 'Land a little closer under your hips on each step.',
    strengths: ['Steady rhythm.'],
    focus_areas: [{ metric: top, finding: 'The foot lands ahead of the body.', why_it_matters: 'It brakes each step.', cue: 'Land under your hips.', drill_ids: [], certainty: 'medium' }],
    progress_note: '',
    retest_in_weeks: 4,
    caveats: [],
    simple_explanation: 'Your running looks relaxed. Let each foot land a little closer under your body.',
    goal_link: '',
    visual_notes: [],
  };
}
const bad = () => ({ nope: true });

/** A fake AI provider: each call takes the next reply (the last one repeats); an Error is thrown. */
function provider(replies: ((i: InsightInput) => unknown)[] = [good]) {
  const calls: { images?: unknown[] }[] = [];
  const p: InsightProvider & { calls: typeof calls } = {
    name: 'openrouter',
    calls,
    async generate(input, opts) {
      calls.push({ images: opts.images });
      const r = replies[Math.min(calls.length - 1, replies.length - 1)](input);
      if (r instanceof Error) throw r;
      return { output: r, tokensIn: 100, tokensOut: 50 };
    },
  };
  t.mock.provider = p;
  return p;
}

async function settings(json: Record<string, unknown> = {}) {
  await t.req('PUT', '/api/admin/settings', { cookie: admin, json: { llmProvider: 'openrouter', llmModel: 'test/model', visionEnabled: false, aiMonthlyLimitTotal: 0, ...json } });
}
async function setPlans(free: number | null, premium: number | null = 60, ultra: number | null = 300) {
  const r = await t.req('PUT', '/api/admin/plans', {
    cookie: admin,
    json: {
      plans: [
        { id: 'free', label: 'Free', aiTriesMonth: free, visionAllowed: false },
        { id: 'premium', label: 'Premium', aiTriesMonth: premium, visionAllowed: true },
        { id: 'ultra', label: 'Ultra', aiTriesMonth: ultra, visionAllowed: true },
      ],
    },
  });
  expect(r.status).toBe(200);
}
const patch = (id: string, json: unknown) => t.req('PATCH', `/api/admin/users/${id}`, { cookie: admin, json });
/** A new analysis for this coach, then its notes. */
async function notesFor(c = coach) {
  const athleteId = (await t.athlete(c.cookie, `Runner ${Math.random().toString(36).slice(2, 7)}`)).id;
  const id = (await t.analysis(c.cookie, athleteId)).id as string;
  return { id, rec: await (await t.req('POST', `/api/analyses/${id}/insights`, { cookie: c.cookie, json: {} })).json() };
}
const me = async (cookie = coach.cookie) => (await (await t.req('GET', '/api/auth/me', { cookie })).json()).planStatus;
const usageRows = () => t.sqlite.prepare('SELECT status, reason FROM ai_usage ORDER BY created_at').all() as { status: string; reason: string | null }[];

beforeEach(async () => {
  t = await makeTestApp();
  admin = await t.adminCookie();
  coach = await t.coach('Coach One', 'one@example.test');
  await settings();
});
afterEach(() => t.close());

describe('plan allowances', () => {
  it('new coaches start on Free (10 a month, no photos); /me shows the plan, tries and reset date', async () => {
    const s = await me();
    expect(s).toMatchObject({ id: 'free', label: 'Free', allowance: 10, used: 0, left: 10, photos: false, custom: false });
    expect(s.resetsAt).toBe(nextMonthStart(t.clock.now));
    const a = await (await t.req('GET', '/api/auth/me', { cookie: admin })).json();
    expect(a.plan).toBeNull();
    expect(a.planStatus).toBeNull();
  });

  it('Free stops at its number: the next notes come from the ranges with limit "plan"', async () => {
    await setPlans(2);
    const p = provider();
    expect((await notesFor()).rec).toMatchObject({ source: 'llm', limit: null, usage: { used: 1, left: 1 } });
    expect((await notesFor()).rec.source).toBe('llm');
    const third = (await notesFor()).rec;
    expect(third).toMatchObject({ source: 'rules', limit: 'plan', usage: { used: 2, left: 0 } });
    expect(p.calls.length).toBe(2);
  });

  it('unlimited never stops, and 0 never calls the AI', async () => {
    await setPlans(null);
    const p = provider();
    for (let i = 0; i < 3; i++) expect((await notesFor()).rec.source).toBe('llm');
    expect((await me()).left).toBeNull();
    await setPlans(0);
    expect((await notesFor()).rec).toMatchObject({ source: 'rules', limit: 'plan' });
    expect(p.calls.length).toBe(3);
  });

  it('a custom number overrides the plan; clearing it goes back to the plan', async () => {
    provider();
    expect((await patch(coach.id, { aiAllowance: 1 })).status).toBe(200);
    expect(await me()).toMatchObject({ allowance: 1, custom: true });
    await notesFor();
    expect((await notesFor()).rec.limit).toBe('plan');
    await patch(coach.id, { aiAllowance: null });
    expect(await me()).toMatchObject({ allowance: 10, used: 1, left: 9, custom: false });
  });

  it('a plan change mid-month keeps the used count', async () => {
    await setPlans(2, 60, 5);
    provider();
    await patch(coach.id, { plan: 'ultra' });
    for (let i = 0; i < 3; i++) await notesFor();
    await patch(coach.id, { plan: 'free' });
    expect(await me()).toMatchObject({ id: 'free', used: 3, left: 0 });
    expect((await notesFor()).rec.limit).toBe('plan');
    await patch(coach.id, { plan: 'ultra' });
    expect(await me()).toMatchObject({ id: 'ultra', used: 3, left: 2 });
  });

  it('the site-wide limit stops everyone first, with limit "site"', async () => {
    await settings({ aiMonthlyLimitTotal: 1 });
    provider();
    const other = await t.coach('Coach Two', 'two@example.test');
    expect((await notesFor()).rec.source).toBe('llm');
    expect((await notesFor(other)).rec).toMatchObject({ source: 'rules', limit: 'site' });
  });
});

describe('what counts as a try', () => {
  it('stored notes reused: no try; asking again with nothing new: no try', async () => {
    provider();
    const { id } = await notesFor();
    await t.req('POST', `/api/analyses/${id}/insights`, { cookie: coach.cookie, json: {} });
    await t.req('POST', `/api/analyses/${id}/insights`, { cookie: coach.cookie, json: { regenerate: true } });
    expect((await me()).used).toBe(1);
  });

  it('a reply that fails the checks and is asked again is still one try', async () => {
    const p = provider([bad, good]);
    expect((await notesFor()).rec.source).toBe('llm');
    expect(p.calls.length).toBe(2);
    expect(usageRows()).toEqual([{ status: 'used', reason: null }]);
  });

  it('two failed replies count (the AI was paid); an unreachable provider is refunded', async () => {
    provider([bad, bad]);
    expect((await notesFor()).rec.source).toBe('rules');
    expect((await me()).used).toBe(1);
    provider([() => new Error('network down')]);
    expect((await notesFor()).rec.source).toBe('rules');
    expect((await me()).used).toBe(1);
    expect(usageRows().map((r) => r.status)).toEqual(['used', 'refunded']);
    expect(usageRows()[1].reason).toMatch(/reached/);
  });

  it('no API key or no model: notes from the ranges and no try', async () => {
    await settings({ llmModel: '' });
    provider();
    await notesFor();
    t.mock.provider = null;
    await settings();
    await notesFor();
    expect(usageRows()).toEqual([]);
  });

  it('with one try left, two requests at the same moment make exactly one AI call', async () => {
    await patch(coach.id, { aiAllowance: 1 });
    const p = provider();
    const a1 = (await t.athlete(coach.cookie, 'Para One')).id;
    const a2 = (await t.athlete(coach.cookie, 'Para Two')).id;
    const id1 = (await t.analysis(coach.cookie, a1)).id;
    const id2 = (await t.analysis(coach.cookie, a2)).id;
    const recs = await Promise.all([id1, id2].map(async (id) => (await t.req('POST', `/api/analyses/${id}/insights`, { cookie: coach.cookie, json: {} })).json()));
    expect(p.calls.length).toBe(1);
    expect(recs.map((r) => r.source).sort()).toEqual(['llm', 'rules']);
  });

  it('photos go to the AI only when the admin switch is on and the plan includes them', async () => {
    await settings({ visionEnabled: true });
    const p = provider();
    await notesFor(); // Free: no photos
    await patch(coach.id, { plan: 'premium' });
    await notesFor();
    expect(p.calls[0].images).toBeUndefined();
    expect(p.calls[1].images?.length).toBeGreaterThan(0);
    expect((t.sqlite.prepare('SELECT with_photos AS w FROM ai_usage ORDER BY created_at').all() as { w: number }[]).map((r) => r.w)).toEqual([0, 1]);
  });
});

describe('months (India time)', () => {
  it('the month turns at midnight India time on the 1st', () => {
    expect(monthKey(Date.parse('2026-11-30T18:29:00Z'))).toBe('2026-11'); // 23:59 IST, 30 Nov
    expect(monthKey(Date.parse('2026-11-30T18:31:00Z'))).toBe('2026-12'); // 00:01 IST, 1 Dec
    expect(nextMonthStart(Date.parse('2026-11-15T00:00:00Z'))).toBe(Date.parse('2026-11-30T18:30:00Z'));
    expect(nextMonthStart(Date.parse('2026-12-31T19:00:00Z'))).toBe(Date.parse('2027-01-31T18:30:00Z')); // already 1 Jan in IST
  });

  it('tries come back in the new month', async () => {
    t.clock.now = Date.parse('2026-11-30T18:00:00Z');
    await patch(coach.id, { aiAllowance: 1 });
    provider();
    await notesFor();
    expect((await me()).left).toBe(0);
    t.clock.now = Date.parse('2026-11-30T18:31:00Z');
    expect(await me()).toMatchObject({ used: 0, left: 1, resetsAt: Date.parse('2026-12-31T18:30:00Z') });
  });

  it('tries reserved by a stopped process are refunded at start-up', () => {
    const now = t.clock.now;
    const add = (id: string, at: number) =>
      t.sqlite.prepare(`INSERT INTO ai_usage (id, user_id, month, status, created_at) VALUES (?, ?, ?, 'reserved', ?)`).run(id, coach.id, monthKey(now), at);
    add('old', now - STALE_RESERVATION_MS - 1000);
    add('fresh', now - 1000);
    expect(refundStaleTries(t.deps)).toBe(1);
    expect(t.sqlite.prepare(`SELECT id, status FROM ai_usage ORDER BY id`).all()).toEqual([
      { id: 'fresh', status: 'reserved' },
      { id: 'old', status: 'refunded' },
    ]);
  });
});

describe('admin', () => {
  it('only admins see and change plans; coaches get 403', async () => {
    expect((await t.req('GET', '/api/admin/plans', { cookie: coach.cookie })).status).toBe(403);
    expect((await t.req('PUT', '/api/admin/plans', { cookie: coach.cookie, json: { plans: [] } })).status).toBe(403);
    expect((await t.req('PATCH', `/api/admin/users/${coach.id}`, { cookie: coach.cookie, json: { plan: 'ultra' } })).status).toBe(403);
    const plans = await (await t.req('GET', '/api/admin/plans', { cookie: admin })).json();
    expect(plans.map((p: { id: string; aiTriesMonth: number; coaches: number }) => [p.id, p.aiTriesMonth, p.coaches])).toEqual([
      ['free', 10, 1],
      ['premium', 60, 0],
      ['ultra', 300, 0],
    ]);
  });

  it('checks the numbers; a plan change on an admin account is 404', async () => {
    const r = await t.req('PUT', '/api/admin/plans', { cookie: admin, json: { plans: [{ id: 'free', label: 'Free', aiTriesMonth: -1, visionAllowed: false }] } });
    expect(r.status).toBe(400);
    const adminId = (await (await t.req('GET', '/api/auth/me', { cookie: admin })).json()).id;
    expect((await patch(adminId, { plan: 'ultra' })).status).toBe(404);
    expect((await patch(coach.id, { plan: 'gold' })).status).toBe(400);
  });

  it('new coaches can start on a chosen plan', async () => {
    const r = await t.req('POST', '/api/admin/users', { cookie: admin, json: { name: 'Coach Ultra', username: 'coach-ultra', plan: 'ultra' } });
    expect((await r.json()).user.plan).toBe('ultra');
  });

  it('the account list has plan and tries (counts only); Activity says what changed', async () => {
    provider();
    await notesFor();
    await patch(coach.id, { plan: 'premium' });
    await patch(coach.id, { aiAllowance: 25 });
    await setPlans(5);
    const list = await (await t.req('GET', '/api/admin/users', { cookie: admin })).json();
    expect(list.find((u: { id: string }) => u.id === coach.id)).toMatchObject({ plan: 'premium', aiAllowance: 25, aiUsed: 1, aiLeft: 24 });
    const { events } = await (await t.req('GET', '/api/admin/activity', { cookie: admin })).json();
    const detail = (action: string) => events.find((e: { action: string }) => e.action === action)?.detail;
    expect(detail('plan_change')).toBe('Free → Premium');
    expect(detail('allowance_change')).toBe('plan’s number → 25 a month');
    expect(detail('plan_update')).toBe('Free: AI notes 10 a month → 5 a month');
  });
});

describe('migration 0002_plans', () => {
  it('moves existing coaches to Premium and carries this month’s AI notes over', () => {
    const dir = mkdtempSync(join(tmpdir(), 'stridewise-mig-'));
    try {
      for (const f of ['0000_init.sql', '0001_username.sql']) copyFileSync(join(MIGRATIONS_DIR, f), join(dir, f));
      const db = new DatabaseSync(':memory:');
      db.exec('PRAGMA foreign_keys = ON');
      migrate(db, dir);
      // a row with every NOT NULL column filled; enough for the migration's joins
      const insert = (table: string, values: Record<string, unknown>) => {
        const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; type: string; notnull: number; dflt_value: unknown }[];
        const row: Record<string, unknown> = {};
        for (const c of cols) if (c.notnull && c.dflt_value === null) row[c.name] = /INT|REAL/i.test(c.type) ? 0 : '[]';
        Object.assign(row, values);
        const keys = Object.keys(row);
        db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...(Object.values(row) as never[]));
      };
      const now = Date.now();
      insert('users', { id: 'c1', username: 'coach1', name: 'C', role: 'coach', password_hash: 'x' });
      insert('users', { id: 'a1', username: 'admin', name: 'A', role: 'admin', password_hash: 'x' });
      insert('athletes', { id: 'p1', coach_id: 'c1', name: 'R' });
      insert('analyses', { id: 'n1', coach_id: 'c1', athlete_id: 'p1', created_at: now });
      insert('insights', { id: 'i1', analysis_id: 'n1', source: 'llm', created_at: now, tokens_in: 7 });
      insert('insights', { id: 'i2', analysis_id: 'n1', source: 'llm', created_at: now - 62 * 24 * 3600 * 1000 }); // two months ago
      insert('insights', { id: 'i3', analysis_id: 'n1', source: 'rules', created_at: now });
      db.prepare(`INSERT INTO settings (key, value_json) VALUES ('ai_limit_coach_month', '60')`).run();

      copyFileSync(join(MIGRATIONS_DIR, '0002_plans.sql'), join(dir, '0002_plans.sql'));
      expect(migrate(db, dir)).toEqual(['0002_plans.sql']);
      expect(db.prepare('SELECT id, plan FROM users ORDER BY id').all()).toEqual([
        { id: 'a1', plan: 'free' },
        { id: 'c1', plan: 'premium' },
      ]);
      expect(db.prepare('SELECT user_id, analysis_id, month, status, tokens_in FROM ai_usage').all()).toEqual([
        { user_id: 'c1', analysis_id: 'n1', month: monthKey(now), status: 'used', tokens_in: 7 },
      ]);
      expect(db.prepare(`SELECT count(*) AS n FROM settings WHERE key = 'ai_limit_coach_month'`).get()).toEqual({ n: 0 });
      expect((db.prepare('SELECT id, ai_tries_month AS n FROM plans ORDER BY ai_tries_month').all() as { id: string }[]).map((r) => r.id)).toEqual(['free', 'premium', 'ultra']);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
