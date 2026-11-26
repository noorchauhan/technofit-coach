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
} from '@stridewise/shared';
import type { Deps } from './context';
import { analyses, athletes, insights } from './db/schema';
import { listDrills } from './repo';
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
  });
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
  });
}

export async function toAthlete(deps: Deps, r: AthleteRow): Promise<Athlete> {
  const list = await deps.db
    .select({ id: analyses.id, createdAt: analyses.createdAt })
    .from(analyses)
    .where(eq(analyses.athleteId, r.id))
    .orderBy(desc(analyses.createdAt));
  const last = list[0];
  let nextRetestAt: number | null = null;
  if (last) {
    const ins = (
      await deps.db.select({ o: insights.outputJson }).from(insights).where(eq(insights.analysisId, last.id)).orderBy(desc(insights.createdAt)).limit(1)
    )[0];
    let weeks = 4;
    if (ins) {
      const p = storedInsightOutput.safeParse(JSON.parse(ins.o));
      if (p.success) weeks = p.data.retest_in_weeks;
    }
    nextRetestAt = last.createdAt + weeks * 7 * 24 * 3600 * 1000;
  }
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
    analysisCount: list.length,
    nextRetestAt,
  };
}

/** Removes an analysis row, its insights and share links (cascade) and its stored files. */
export async function removeAnalysis(deps: Deps, a: AnalysisRow) {
  await deps.db.delete(analyses).where(eq(analyses.id, a.id));
  await deps.storage.deletePrefix(`analyses/${a.id}`);
}
