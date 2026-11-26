/** Row <-> contract mapping for bands, drills and settings. JSON columns are Zod-parsed on read. */
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { band as bandSchema, drill as drillSchema, settings as settingsSchema, llmModelName, type BandRow, type Drill, type Settings } from '@stridewise/shared';
import { decryptSecret, encryptSecret } from './secrets';
import { referenceBands, drills, settings } from './db/schema';
import type { Deps } from './context';
import { parseJson } from './util';

type BandDb = typeof referenceBands.$inferSelect;

export const bandFromRow = (r: BandDb): BandRow =>
  bandSchema.parse({
    metric_key: r.metricKey,
    view: r.view,
    low: r.low,
    high: r.high,
    tolerance: r.tolerance,
    pace_slope: r.paceSlope,
    evidence_weight: r.evidenceWeight,
    direction_low: r.directionLow,
    direction_high: r.directionHigh,
    explain_within: r.explainWithin,
    explain_low: r.explainLow,
    explain_high: r.explainHigh,
    ...(r.unit ? { unit: r.unit } : {}),
    ...(r.source ? { source: r.source } : {}),
  });

export const bandToRow = (b: BandRow) => ({
  metricKey: b.metric_key,
  view: b.view,
  unit: b.unit ?? null,
  source: b.source ?? null,
  low: b.low,
  high: b.high,
  tolerance: b.tolerance,
  paceSlope: b.pace_slope,
  evidenceWeight: b.evidence_weight,
  directionLow: b.direction_low,
  directionHigh: b.direction_high,
  explainWithin: b.explain_within,
  explainLow: b.explain_low,
  explainHigh: b.explain_high,
});

export async function listBands(deps: Deps): Promise<BandRow[]> {
  const rows = await deps.db.select().from(referenceBands);
  return rows.map(bandFromRow).sort((a, b) => a.view.localeCompare(b.view) || a.metric_key.localeCompare(b.metric_key));
}

type DrillDb = typeof drills.$inferSelect;
const targets = z.array(z.string());

export const drillFromRow = (r: DrillDb): Drill =>
  drillSchema.parse({
    id: r.id,
    title: r.title,
    description: r.description,
    targets: parseJson(targets, r.targetsJson, 'drill targets'),
    level: r.level,
    videoUrl: r.videoUrl ?? null,
    active: r.active,
  });

export async function listDrills(deps: Deps, activeOnly: boolean): Promise<Drill[]> {
  const rows = activeOnly ? await deps.db.select().from(drills).where(eq(drills.active, true)) : await deps.db.select().from(drills);
  return rows.map(drillFromRow).sort((a, b) => a.id.localeCompare(b.id));
}

export async function getSettings(deps: Deps): Promise<Settings> {
  const rows = await deps.db.select().from(settings);
  const map = new Map(rows.map((r) => [r.key, r.valueJson]));
  const read = <T>(key: string, schema: z.ZodType<T>, fallback: T): T => {
    const v = map.get(key);
    if (v === undefined) return fallback;
    const r = schema.safeParse(JSON.parse(v));
    return r.success ? r.data : fallback;
  };
  return settingsSchema.parse({
    llmProvider: read('llm_provider', settingsSchema.shape.llmProvider, deps.env.llmProvider),
    llmModel: read('llm_model', llmModelName, llmModelName.safeParse(deps.env.llmModel).success ? deps.env.llmModel : ''),
    visionEnabled: read('vision_enabled', z.boolean(), false),
    aiMonthlyLimitPerCoach: read('ai_limit_coach_month', z.number().int().min(0), 60),
    aiMonthlyLimitTotal: read('ai_limit_total_month', z.number().int().min(0), 600),
  });
}

export async function putSettings(deps: Deps, s: Settings) {
  for (const [key, value] of [
    ['llm_provider', s.llmProvider],
    ['llm_model', s.llmModel],
    ['vision_enabled', s.visionEnabled],
    ['ai_limit_coach_month', s.aiMonthlyLimitPerCoach],
    ['ai_limit_total_month', s.aiMonthlyLimitTotal],
  ] as const) {
    await deps.db
      .insert(settings)
      .values({ key, valueJson: JSON.stringify(value) })
      .onConflictDoUpdate({ target: settings.key, set: { valueJson: JSON.stringify(value) } });
  }
}

// ---------- API keys entered in the admin UI (encrypted at rest, never returned) ----------
type Provider = Deps['env']['llmProvider'];
const PROVIDERS: Provider[] = ['openrouter', 'gemini', 'anthropic'];
const keyRow = (p: Provider) => `api_key:${p}`;
const storedKeySchema = z.object({ enc: z.string(), last4: z.string(), updatedAt: z.number(), updatedBy: z.string().nullable() });

async function readStoredKey(deps: Deps, p: Provider) {
  const row = (await deps.db.select().from(settings).where(eq(settings.key, keyRow(p))).limit(1))[0];
  if (!row) return null;
  const r = storedKeySchema.safeParse(JSON.parse(row.valueJson));
  return r.success ? r.data : null;
}

/** The key to use for a provider: one saved in the admin UI first, then the server environment. */
export async function resolveApiKey(deps: Deps, p: Provider): Promise<string> {
  const stored = await readStoredKey(deps, p);
  if (stored) {
    try {
      return decryptSecret(deps.secretKey(), stored.enc);
    } catch {
      console.error(`Saved ${p} API key could not be decrypted (was data/secret.key or SETTINGS_SECRET changed?). Using the environment key if any.`);
    }
  }
  return deps.env.keys[p] ?? '';
}

export async function setApiKey(deps: Deps, p: Provider, key: string, userId: string | null) {
  const value = JSON.stringify({ enc: encryptSecret(deps.secretKey(), key), last4: key.slice(-4), updatedAt: deps.now(), updatedBy: userId });
  await deps.db.insert(settings).values({ key: keyRow(p), valueJson: value }).onConflictDoUpdate({ target: settings.key, set: { valueJson: value } });
}

export async function removeApiKey(deps: Deps, p: Provider) {
  await deps.db.delete(settings).where(eq(settings.key, keyRow(p)));
}

export type KeyStatus = { set: boolean; source: 'app' | 'env' | null; last4: string | null };

/** Status for the admin screen: whether a key is set, where from, and its last 4 characters. Never the key. */
export async function keyInfo(deps: Deps): Promise<Record<Provider, KeyStatus>> {
  const out = {} as Record<Provider, KeyStatus>;
  for (const p of PROVIDERS) {
    const stored = await readStoredKey(deps, p);
    const env = deps.env.keys[p];
    out[p] = stored
      ? { set: true, source: 'app', last4: stored.last4 }
      : env
        ? { set: true, source: 'env', last4: env.slice(-4) }
        : { set: false, source: null, last4: null };
  }
  return out;
}

export async function settingsResponse(deps: Deps) {
  const info = await keyInfo(deps);
  return {
    ...(await getSettings(deps)),
    keys: { openrouter: info.openrouter.set, gemini: info.gemini.set, anthropic: info.anthropic.set },
    keyInfo: info,
  };
}
