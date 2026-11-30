/**
 * Plans (docs/PLANS_DESIGN.md): how many AI notes tries a coach gets each month. The only module that knows
 * the rules. Analyses are never counted. A try is reserved before the AI call and then marked used, or refunded
 * when the provider could not be reached. Months are calendar months in India time (UTC+5:30, no DST).
 */
import { asc, eq } from 'drizzle-orm';
import type { AdminPlan, PlanId, PlanStatus } from '@stridewise/shared';
import type { Deps } from './context';
import { plans, users } from './db/schema';
import { newId } from './util';
import { getSettings } from './repo';

const IST_MS = 330 * 60 * 1000;
/** A reserved try older than this belongs to a call that never finished (the process stopped). */
export const STALE_RESERVATION_MS = 10 * 60 * 1000;

/** '2026-12' for the India-time calendar month containing `ms`. */
export function monthKey(ms: number): string {
  return new Date(ms + IST_MS).toISOString().slice(0, 7);
}

/** Midnight India time on the 1st of the month after `ms`, as a UTC timestamp. */
export function nextMonthStart(ms: number): number {
  const d = new Date(ms + IST_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - IST_MS;
}

type UserLike = { id: string; role: string; plan: PlanId; aiAllowance: number | null };
type PlanRow = typeof plans.$inferSelect;

export async function listPlans(deps: Deps): Promise<PlanRow[]> {
  const rows = await deps.db.select().from(plans);
  const order: PlanId[] = ['free', 'premium', 'ultra'];
  return rows.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

async function planFor(deps: Deps, id: PlanId): Promise<PlanRow> {
  const row = (await deps.db.select().from(plans).where(eq(plans.id, id)).limit(1))[0];
  // the migration seeds all three; a missing row means a broken database, so fail closed (no AI tries)
  return row ?? { id, label: id, aiTriesMonth: 0, visionAllowed: false, updatedBy: null, updatedAt: 0 };
}

/** The coach's monthly number: the admin's custom number, else the plan's. null = unlimited. */
export function allowanceOf(u: UserLike, p: PlanRow): number | null {
  return u.aiAllowance ?? p.aiTriesMonth ?? null;
}

const countSql = `SELECT count(*) AS n FROM ai_usage WHERE month = ? AND status IN ('reserved', 'used')`;
function usedBy(deps: Deps, userId: string, month: string): number {
  return (deps.sqlite.prepare(`${countSql} AND user_id = ?`).get(month, userId) as { n: number }).n;
}
function usedBySite(deps: Deps, month: string): number {
  return (deps.sqlite.prepare(countSql).get(month) as { n: number }).n;
}

/** What the coach sees: plan, tries used and left this month, and when they come back. */
export async function planStatus(deps: Deps, u: UserLike): Promise<PlanStatus | null> {
  if (u.role !== 'coach') return null;
  const p = await planFor(deps, u.plan);
  const allowance = allowanceOf(u, p);
  const now = deps.now();
  const used = usedBy(deps, u.id, monthKey(now));
  return {
    id: u.plan,
    label: p.label,
    allowance,
    used,
    left: allowance === null ? null : Math.max(0, allowance - used),
    resetsAt: nextMonthStart(now),
    photos: p.visionAllowed,
    custom: u.aiAllowance !== null,
  };
}

/** May this coach's AI tries include the key-moment photos? (The admin's global switch is checked separately.) */
export async function photosAllowed(deps: Deps, u: UserLike): Promise<boolean> {
  return u.role === 'coach' && (await planFor(deps, u.plan)).visionAllowed;
}

export type Reservation = { ok: true; id: string } | { ok: false; limit: 'plan' | 'site' };

/**
 * Takes one try for this coach if the site-wide limit and the coach's allowance both have room. The count and
 * the insert run in one immediate transaction on the single SQLite connection, with no await in between, so
 * two requests can never both take the last try.
 */
export async function reserveTry(
  deps: Deps,
  u: UserLike,
  analysisId: string,
  withPhotos: boolean,
): Promise<Reservation> {
  const allowance = allowanceOf(u, await planFor(deps, u.plan));
  const siteCap = (await getSettings(deps)).aiMonthlyLimitTotal; // 0 = no site-wide limit
  const now = deps.now();
  const month = monthKey(now);
  const db = deps.sqlite;
  db.exec('BEGIN IMMEDIATE');
  try {
    let result: Reservation;
    if (siteCap && usedBySite(deps, month) >= siteCap) result = { ok: false, limit: 'site' };
    else if (allowance !== null && usedBy(deps, u.id, month) >= allowance) result = { ok: false, limit: 'plan' };
    else {
      const id = newId();
      db.prepare(
        `INSERT INTO ai_usage (id, user_id, analysis_id, month, status, with_photos, created_at) VALUES (?, ?, ?, ?, 'reserved', ?, ?)`,
      ).run(id, u.id, analysisId, month, withPhotos ? 1 : 0, now);
      result = { ok: true, id };
    }
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** Marks a reserved try as used (the AI answered) or refunded (the provider could not be reached). */
export function settleTry(
  deps: Deps,
  id: string,
  status: 'used' | 'refunded',
  r: { tokensIn?: number; tokensOut?: number; reason?: string } = {},
) {
  deps.sqlite
    .prepare(
      `UPDATE ai_usage SET status = ?, tokens_in = ?, tokens_out = ?, reason = ?, settled_at = ? WHERE id = ? AND status = 'reserved'`,
    )
    .run(status, r.tokensIn ?? 0, r.tokensOut ?? 0, r.reason ?? null, deps.now(), id);
}

/** At start-up: tries reserved by a process that stopped mid-call are given back. Returns how many. */
export function refundStaleTries(deps: Deps): number {
  return Number(
    deps.sqlite
      .prepare(
        `UPDATE ai_usage SET status = 'refunded', reason = 'stale', settled_at = ? WHERE status = 'reserved' AND created_at < ?`,
      )
      .run(deps.now(), deps.now() - STALE_RESERVATION_MS).changes,
  );
}

/** Admin › Plans: the three plans with their numbers, coach counts, and who changed each last. */
export async function adminPlans(deps: Deps): Promise<AdminPlan[]> {
  const rows = await listPlans(deps);
  const counts = new Map(
    (
      deps.sqlite.prepare(`SELECT plan, count(*) AS n FROM users WHERE role = 'coach' GROUP BY plan`).all() as {
        plan: string;
        n: number;
      }[]
    ).map((r) => [r.plan, r.n]),
  );
  const names = new Map(
    (await deps.db.select({ id: users.id, name: users.name }).from(users).orderBy(asc(users.createdAt))).map((u) => [
      u.id,
      u.name,
    ]),
  );
  return rows.map((p) => ({
    id: p.id,
    label: p.label,
    aiTriesMonth: p.aiTriesMonth ?? null,
    visionAllowed: p.visionAllowed,
    coaches: counts.get(p.id) ?? 0,
    updatedAt: p.updatedAt,
    updatedBy: p.updatedBy ? (names.get(p.updatedBy) ?? null) : null,
  }));
}

/** Tries used this month per coach, for the admin's account list (counts only). */
export function usageByCoach(deps: Deps): Map<string, number> {
  const rows = deps.sqlite
    .prepare(
      `SELECT user_id AS id, count(*) AS n FROM ai_usage WHERE month = ? AND status IN ('reserved', 'used') GROUP BY user_id`,
    )
    .all(monthKey(deps.now())) as { id: string; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}

/** "10 a month", "Unlimited" */
export const triesText = (n: number | null) => (n === null ? 'Unlimited' : `${n} a month`);
