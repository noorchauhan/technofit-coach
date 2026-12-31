import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  analysisDetail,
  analysisSummary,
  storedInsightOutput,
  keyframe,
  metricResult,
  qualityReport,
  gaitEvent,
  type AnalysisDetail,
  type AnalysisSummary,
  type Athlete,
  type AthleteStatus as AthleteStatusT,
  type BandRow,
  type InsightOutput as InsightOutputT,
  type MetricResultT,
  METRIC_INFO,
  metricName,
} from '@stridewise/shared';
import type { Deps } from './context';
import { analyses, athletes, insights } from './db/schema';
import { listBands, listDrills } from './repo';
import { latestInsight, resultExtra } from './llm/insights';
import { notFound, parseJson } from './util';

export type AnalysisRow = typeof analyses.$inferSelect;
export type AthleteRow = typeof athletes.$inferSelect;

export const storedKeyframe = keyframe.extend({ ref: z.string() });
export const storedKeyframes = z.array(storedKeyframe);

export async function ownAthlete(deps: Deps, coachId: string, id: string): Promise<AthleteRow> {
  const r = (
    await deps.db
      .select()
      .from(athletes)
      .where(and(eq(athletes.id, id), eq(athletes.coachId, coachId), isNull(athletes.deletedAt)))
      .limit(1)
  )[0];
  if (!r) throw notFound('Athlete not found');
  return r;
}

export async function ownAnalysis(deps: Deps, coachId: string, id: string): Promise<{ a: AnalysisRow; athlete: AthleteRow }> {
  const a = (await deps.db.select().from(analyses).where(and(eq(analyses.id, id), eq(analyses.coachId, coachId))).limit(1))[0];
  if (!a) throw notFound('Analysis not found');
  const athlete = (await deps.db.select().from(athletes).where(and(eq(athletes.id, a.athleteId), isNull(athletes.deletedAt))).limit(1))[0];
  if (!athlete) throw notFound('Analysis not found');
  return { a, athlete };
}

export function toSummary(a: AnalysisRow): AnalysisSummary {
  const metrics = parseJson(z.array(metricResult), a.metricsJson, 'metrics');
  const quality = parseJson(qualityReport, a.qualityJson, 'quality');
  const extra = parseJson(resultExtra, a.resultJson, 'result');
  return analysisSummary.parse({
    id: a.id,
    athleteId: a.athleteId,
    event: a.event,
    view: a.view,
    surface: a.surface,
    speedKmh: a.speedKmh ?? null,
    fps: a.fps,
    strideCount: a.strideCount,
    engineVersion: a.engineVersion,
    qualityOverall: quality.overall,
    priorities: extra.priorities,
    metrics: metrics.map((m) => ({ key: m.key, value: m.value, state: m.state, unit: m.unit, ...(m.label ? { label: m.label } : {}) })),
    createdAt: a.createdAt,
    formScore: extra.score?.overall ?? null,
  });
}

type RunLite = { id: string; event?: string; view: string; createdAt: number; metrics: MetricResultT[]; priorities: string[] };

/** Only the same event filmed from the same side can be compared. */
const sameKind = (a: RunLite, b: RunLite) => a.view === b.view && (a.event ?? 'running') === (b.event ?? 'running');

/** Distance outside the band in tolerance steps (0 inside it). */
function stepsOutside(v: number, band: [number, number] | undefined, tol: number) {
  if (!band || !Number.isFinite(v)) return NaN;
  const t = tol > 0 ? tol : Math.max(1e-6, (band[1] - band[0]) / 2);
  return v < band[0] ? (band[0] - v) / t : v > band[1] ? (v - band[1]) / t : 0;
}

/**
 * Squad status (UX rebuild spec, screen B): New (no runs), First run (one run of that view),
 * Improving / Slipping when the latest run's top-priority measure moved toward / away from its range by at
 * least one tolerance step since the previous run of the same view (or moved into range), else No change.
 */
export function athleteStatus(runs: RunLite[], bands: BandRow[]): AthleteStatusT {
  if (!runs.length) return 'new';
  const [latest] = runs;
  const prev = runs.find((r) => r.id !== latest.id && sameKind(r, latest));
  if (!prev) return 'first_run';
  const key = latest.priorities[0] ?? prev.priorities[0];
  if (!key) return 'no_change';
  const now = latest.metrics.find((m) => m.key === key),
    then = prev.metrics.find((m) => m.key === key);
  if (!now || !then) return 'no_change';
  const tol = bands.find((b) => b.metric_key === key && b.view === latest.view)?.tolerance ?? 0;
  const dNow = stepsOutside(now.value, now.band ?? then.band, tol),
    dThen = stepsOutside(then.value, then.band ?? now.band, tol);
  if (!Number.isFinite(dNow) || !Number.isFinite(dThen)) return 'no_change';
  if ((dThen > 0 && dNow === 0) || dNow <= dThen - 1) return 'improving';
  if (dNow >= dThen + 1) return 'slipping';
  return 'no_change';
}

async function runsFor(deps: Deps, athleteId: string): Promise<RunLite[]> {
  const rows = await deps.db
    .select({ id: analyses.id, event: analyses.event, view: analyses.view, createdAt: analyses.createdAt, metricsJson: analyses.metricsJson, resultJson: analyses.resultJson })
    .from(analyses)
    .where(eq(analyses.athleteId, athleteId))
    .orderBy(desc(analyses.createdAt));
  return rows.map((r) => ({
    id: r.id,
    event: r.event,
    view: r.view,
    createdAt: r.createdAt,
    metrics: parseJson(z.array(metricResult), r.metricsJson, 'metrics'),
    priorities: parseJson(resultExtra, r.resultJson, 'result').priorities,
  }));
}

export async function toDetail(deps: Deps, a: AnalysisRow, athlete: AthleteRow, urlBase: string): Promise<AnalysisDetail> {
  const metrics = parseJson(z.array(metricResult), a.metricsJson, 'metrics');
  const quality = parseJson(qualityReport, a.qualityJson, 'quality');
  const extra = parseJson(resultExtra, a.resultJson, 'result');
  const kfs = parseJson(storedKeyframes, a.keyframesJson, 'keyframes');
  return analysisDetail.parse({
    ...toSummary(a),
    athlete: { id: athlete.id, name: athlete.name, heightCm: athlete.heightCm },
    quality,
    metrics,
    events: z.array(gaitEvent).parse(extra.events),
    keyframes: kfs.map(({ ref: _ref, ...k }) => ({ ...k, url: `${urlBase}/keyframes/${k.label}` })),
    hasVideo: !!a.videoRef,
    hasKeypoints: !!a.keypointsRef,
    promptVersion: a.promptVersion ?? null,
    insight: await latestInsight(deps, a.id),
    drills: await listDrills(deps, true),
    score: extra.score ?? null,
    curves: extra.curves ?? [],
    eventMethod: extra.eventMethod ?? null,
    jump: extra.jump ?? null,
  });
}

export async function toAthlete(deps: Deps, r: AthleteRow, opts: { workingOn?: boolean } = {}): Promise<Athlete> {
  const runs = await runsFor(deps, r.id);
  const last = runs[0];
  let nextRetestAt: number | null = null;
  let ins: InsightOutputT | null = null;
  if (last) {
    const row = (
      await deps.db.select({ o: insights.outputJson }).from(insights).where(eq(insights.analysisId, last.id)).orderBy(desc(insights.createdAt)).limit(1)
    )[0];
    if (row) {
      const p = storedInsightOutput.safeParse(JSON.parse(row.o));
      if (p.success) ins = p.data;
    }
    nextRetestAt = last.createdAt + (ins?.retest_in_weeks ?? 4) * 7 * 24 * 3600 * 1000;
  }
  const bands = runs.length ? await listBands(deps) : [];
  const status = athleteStatus(runs, bands);
  return {
    id: r.id,
    name: r.name,
    heightCm: r.heightCm,
    weightKg: r.weightKg ?? null,
    dateOfBirth: r.dateOfBirth ?? null,
    typicalPaceSPerKm: r.typicalPaceSPerKm ?? null,
    goals: r.goals ?? null,
    notes: r.notes ?? null,
    consentAt: r.consentAt,
    guardianConsentAt: r.guardianConsentAt ?? null,
    createdAt: r.createdAt,
    lastAnalysisAt: last?.createdAt ?? null,
    analysisCount: runs.length,
    nextRetestAt,
    status,
    lastRunAt: last?.createdAt ?? null,
    retestDue: nextRetestAt !== null && deps.now() > nextRetestAt,
    ...(opts.workingOn ? { workingOn: await workingOn(deps, runs, bands) } : {}),
  };
}

/** The latest side-view analysis's first focus (a run or a jump), and how its value moved since the earliest run that has it. */
async function workingOn(deps: Deps, runs: RunLite[], bands: BandRow[]): Promise<Athlete['workingOn']> {
  const newest = runs.find((x) => x.view === 'side');
  const side = newest ? runs.filter((x) => sameKind(x, newest)) : [];
  const latest = side[0];
  if (!latest) return null;
  const row = (await deps.db.select({ o: insights.outputJson }).from(insights).where(eq(insights.analysisId, latest.id)).orderBy(desc(insights.createdAt)).limit(1))[0];
  const out = row ? storedInsightOutput.safeParse(JSON.parse(row.o)) : null;
  const focus = out?.success ? out.data.focus_areas[0] : undefined;
  const key = focus?.metric ?? latest.priorities[0];
  if (!key) return null;
  const now = latest.metrics.find((m) => m.key === key);
  if (!now) return null;
  const earliest = [...side].reverse().find((x) => x.id !== latest.id && x.metrics.some((m) => m.key === key));
  return {
    metricKey: key,
    title: METRIC_INFO[key]?.name ?? metricName(key),
    cue: focus?.cue?.replace(/^["“]|["”]$/g, '') ?? null,
    from: earliest?.metrics.find((m) => m.key === key)?.value ?? null,
    to: now.value,
    sinceDate: earliest?.createdAt ?? null,
    status: athleteStatus(side, bands),
  };
}

/** Removes an analysis row, its insights and share links (cascade) and its stored files. */
export async function removeAnalysis(deps: Deps, a: AnalysisRow) {
  await deps.db.delete(analyses).where(eq(analyses.id, a.id));
  await deps.storage.deletePrefix(`analyses/${a.id}`);
}
