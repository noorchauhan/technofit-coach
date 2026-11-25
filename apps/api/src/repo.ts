/** Row <-> contract mapping for bands, drills and settings. JSON columns are Zod-parsed on read. */
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { band as bandSchema, drill as drillSchema, settings as settingsSchema, type BandRow, type Drill, type Settings } from '@stridewise/shared';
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
    llmModel: read('llm_model', z.string(), deps.env.llmModel),
    visionEnabled: read('vision_enabled', z.boolean(), false),
  });
}

export async function putSettings(deps: Deps, s: Settings) {
  for (const [key, value] of [
    ['llm_provider', s.llmProvider],
    ['llm_model', s.llmModel],
    ['vision_enabled', s.visionEnabled],
  ] as const) {
    await deps.db
      .insert(settings)
      .values({ key, valueJson: JSON.stringify(value) })
      .onConflictDoUpdate({ target: settings.key, set: { valueJson: JSON.stringify(value) } });
  }
}

export const keyPresence = (deps: Deps) => ({
  openrouter: !!deps.env.keys.openrouter,
  gemini: !!deps.env.keys.gemini,
  anthropic: !!deps.env.keys.anthropic,
});
