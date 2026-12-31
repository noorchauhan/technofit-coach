/**
 * Insights service: build input -> cache -> provider (one retry with validation errors) -> server checks
 * -> rule-based fallback. Invalid LLM output is never stored.
 */
import { and, desc, eq, lt, ne } from 'drizzle-orm';
import { z } from 'zod';
import {
  buildInsightInput,
  checkInsight,
  insightInput as insightInputSchema,
  insightOutput,
  storedInsightOutput,
  insightRecord,
  metricResult,
  qualityReport,
  ruleBasedInsight,
  INSIGHT_JSON_SCHEMA,
  formScoreSchema,
  cycleCurve,
  eventMethod,
  jumpDetail,
  KEYFRAME_NAME,
  type InsightInput,
  type InsightRecord,
} from '@stridewise/shared';
import type { Deps } from '../context';
import { analyses, athletes, insights, users } from '../db/schema';
import { photosAllowed, reserveTry, settleTry } from '../plans';
import { storedKeyframes } from '../analysisView';
import { listBands, listDrills, getSettings } from '../repo';
import { newId, parseJson, sha256 } from '../util';
import { PROMPT_VERSION } from './prompt';
import { TIMEOUT_MS, type InsightImage } from './provider';
import { ANTHROPIC_DEFAULT_MODEL } from './anthropic';
import { resolveApiKey } from '../repo';

type AnalysisRow = typeof analyses.$inferSelect;
type AthleteRow = typeof athletes.$inferSelect;
type InsightRow = typeof insights.$inferSelect;

export const resultExtra = z.object({
  events: z.array(z.any()).default([]),
  priorities: z.array(z.string()).default([]),
  blocked: z.string().optional(),
  scale: z.any().optional(),
  score: formScoreSchema.optional(),
  curves: z.array(cycleCurve).optional(),
  eventMethod: eventMethod.optional(),
  jump: jumpDetail.optional(),
  stillsFromVideo: z.boolean().optional(),
});

export function recordFromRow(r: InsightRow, cached: boolean): InsightRecord {
  return insightRecord.parse({
    source: r.source,
    output: parseJson(storedInsightOutput, r.outputJson, 'insight'),
    provider: r.provider,
    model: r.model,
    promptVersion: r.promptVersion,
    createdAt: r.createdAt,
    cached,
    ...(r.fallbackReason ? { fallbackReason: r.fallbackReason } : {}),
  });
}

export async function latestInsight(deps: Deps, analysisId: string): Promise<InsightRecord | null> {
  const r = (await deps.db.select().from(insights).where(eq(insights.analysisId, analysisId)).orderBy(desc(insights.createdAt)).limit(1))[0];
  return r ? recordFromRow(r, true) : null;
}

/**
 * Coaching notes are written once per analysis and stored. Every later request returns the stored notes:
 * changing the model, the drill library or the API key never rewrites them, and opening a report never
 * calls the AI again. The exceptions are explicit requests (`regenerate`) to replace rule-based notes with
 * AI notes, or to rewrite notes from an older prompt version once with the current one (this is how notes
 * written before prompt 1.1.0 gain the plain-language summary). Concurrent requests for the same analysis
 * share one generation, so two tabs cannot both call the AI.
 */
const inflight = new Map<string, Promise<InsightRecord>>();

export function ensureInsight(deps: Deps, a: AnalysisRow, athlete: AthleteRow, opts: { regenerate?: boolean } = {}): Promise<InsightRecord> {
  const running = inflight.get(a.id);
  if (running) return running;
  const job = (async () => {
    const stored = await latestInsight(deps, a.id);
    const outdated = stored ? stored.source === 'rules' || stored.promptVersion !== PROMPT_VERSION : false;
    if (stored && !(opts.regenerate && outdated)) return stored;
    return generateInsight(deps, a, athlete);
  })().finally(() => inflight.delete(a.id));
  inflight.set(a.id, job);
  return job;
}

export async function buildInputFor(deps: Deps, a: AnalysisRow, athlete: AthleteRow): Promise<InsightInput> {
  const metrics = parseJson(z.array(metricResult), a.metricsJson, 'metrics');
  const quality = parseJson(qualityReport, a.qualityJson, 'quality');
  const extra = parseJson(resultExtra, a.resultJson, 'result');
  const prev = (
    await deps.db
      .select()
      .from(analyses)
      .where(and(eq(analyses.athleteId, a.athleteId), eq(analyses.view, a.view), eq(analyses.event, a.event), lt(analyses.createdAt, a.createdAt)))
      .orderBy(desc(analyses.createdAt))
      .limit(1)
  )[0];
  const previous = prev
    ? {
        date: new Date(prev.createdAt).toISOString().slice(0, 10),
        metrics: parseJson(z.array(metricResult), prev.metricsJson, 'metrics').map((m) => ({ key: m.key, value: m.value })),
      }
    : undefined;
  const input = buildInsightInput({
    athlete: {
      heightCm: athlete.heightCm,
      weightKg: athlete.weightKg,
      typicalPaceSPerKm: athlete.typicalPaceSPerKm,
      goals: athlete.goals,
      notes: athlete.notes,
      name: athlete.name,
    },
    capture: { event: a.event, view: a.view, surface: a.surface, fps: a.fps, strides: a.strideCount },
    quality,
    metrics,
    priorities: extra.priorities,
    previous,
    drills: await listDrills(deps, true),
  });
  return insightInputSchema.parse(input);
}

/**
 * Vision check (admin setting, off by default): the stored key-moment stills go to the AI with the numbers.
 * Only those three JPEGs, never the video. Returns nothing when the setting is off or no stills are stored.
 */
async function keyMomentPhotos(deps: Deps, a: AnalysisRow): Promise<{ images: InsightImage[]; moments: NonNullable<InsightInput['key_moments']> }> {
  // never on drawn stick figures (keypoints imports): only frames from the real video
  if (parseJson(resultExtra, a.resultJson, 'result').stillsFromVideo !== true) return { images: [], moments: [] };
  const kfs = parseJson(storedKeyframes, a.keyframesJson, 'keyframes');
  const images: InsightImage[] = [];
  const moments: NonNullable<InsightInput['key_moments']> = [];
  for (const k of kfs.slice(0, 3)) {
    const buf = k.ref ? await deps.storage.get(k.ref) : null;
    if (!buf || buf.length > 2_000_000) continue;
    const foot = k.foot === 'L' ? 'left' : 'right';
    images.push({ caption: `Photo ${images.length + 1}: ${KEYFRAME_NAME[k.label].toLowerCase()}, ${foot} foot.`, jpegBase64: buf.toString('base64') });
    moments.push({ moment: k.label, foot });
  }
  return { images, moments };
}

/** Why notes came from the ranges when a limit stopped the AI call (also used to tell the coach which limit). */
export const PLAN_LIMIT_REASON = 'This month’s AI notes tries on your plan are used';
export const SITE_LIMIT_REASON = 'This month’s AI notes limit for everyone is reached';

export async function generateInsight(deps: Deps, a: AnalysisRow, athlete: AthleteRow): Promise<InsightRecord> {
  const input = await buildInputFor(deps, a, athlete);
  const s = await getSettings(deps);
  const coach = (await deps.db.select().from(users).where(eq(users.id, a.coachId)).limit(1))[0];
  // photos go to the AI only when the admin's switch is on AND the coach's plan includes them
  const withPhotos = s.visionEnabled && !!coach && (await photosAllowed(deps, coach));
  const vision = withPhotos ? await keyMomentPhotos(deps, a) : { images: [], moments: [] };
  if (vision.images.length) input.key_moments = vision.moments;
  const providerName = s.llmProvider;
  const model = s.llmModel || (providerName === 'anthropic' ? ANTHROPIC_DEFAULT_MODEL : '');
  const inputHash = sha256(JSON.stringify(input) + PROMPT_VERSION + providerName + model);

  const existing = await deps.db
    .select()
    .from(insights)
    .where(and(eq(insights.analysisId, a.id), eq(insights.inputHash, inputHash)))
    .orderBy(desc(insights.createdAt));
  const cachedLlm = existing.find((r) => r.source === 'llm');
  if (cachedLlm) return recordFromRow(cachedLlm, true);

  const provider = deps.provider(providerName, await resolveApiKey(deps, providerName));
  let fallbackReason: string | null = !provider ? 'No API key is set for the AI provider' : !model ? 'No AI model is set' : !coach ? 'No coach account' : null;

  // one try for this request (plans.ts), whatever happens inside: settled below as used or refunded
  let tryId: string | null = null;
  if (!fallbackReason && coach) {
    const r = await reserveTry(deps, coach, a.id, vision.images.length > 0);
    if (r.ok) tryId = r.id;
    else fallbackReason = r.limit === 'plan' ? PLAN_LIMIT_REASON : SITE_LIMIT_REASON;
  }

  if (fallbackReason) {
    const cachedRules = existing.find((r) => r.source === 'rules');
    if (cachedRules) return { ...recordFromRow(cachedRules, true), fallbackReason };
  }

  let tokensIn = 0,
    tokensOut = 0;
  // did the AI answer at all? An answer that fails the checks was still paid for, so the try counts.
  let answered = false;
  const settle = () => {
    if (!tryId) return;
    settleTry(deps, tryId, answered ? 'used' : 'refunded', { tokensIn, tokensOut, reason: answered ? undefined : (fallbackReason ?? 'not sent') });
    tryId = null;
  };
  if (!fallbackReason && provider) {
    try {
      let retryNote: string | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await provider.generate(input, {
            model,
            system: deps.systemPrompt,
            jsonSchema: INSIGHT_JSON_SCHEMA,
            retryNote,
            ...(vision.images.length ? { images: vision.images } : {}),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          answered = true;
          tokensIn += res.tokensIn;
          tokensOut += res.tokensOut;
          const parsed = insightOutput.safeParse(res.output);
          const problems = parsed.success
            ? checkInsight(parsed.data, input)
            : parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || 'reply'}: ${i.message}`);
          if (parsed.success && problems.length === 0) {
            console.info(`[insights] ${providerName} ${model} ok tokens_in=${tokensIn} tokens_out=${tokensOut}`);
            settle();
            return store(deps, a.id, { source: 'llm', provider: providerName, model, inputHash, output: parsed.data, tokensIn, tokensOut, fallbackReason: null });
          }
          retryNote = problems.join('\n');
          fallbackReason = 'The AI reply did not pass checks';
        } catch (e) {
          fallbackReason = e instanceof Error && e.name === 'TimeoutError' ? 'The AI provider timed out' : 'The AI provider could not be reached';
          retryNote = undefined;
          if (attempt === 1) break;
        }
      }
      console.info(`[insights] ${providerName} ${model} fallback tokens_in=${tokensIn} tokens_out=${tokensOut}`);
    } finally {
      settle();
    }
  }

  const output = ruleBasedInsight(input, await listBands(deps));
  return store(deps, a.id, {
    source: 'rules',
    provider: provider ? providerName : null,
    model: model || null,
    inputHash,
    output,
    tokensIn,
    tokensOut,
    fallbackReason: fallbackReason ?? 'Rule-based explanation',
  });
}

async function store(
  deps: Deps,
  analysisId: string,
  r: {
    source: 'llm' | 'rules';
    provider: string | null;
    model: string | null;
    inputHash: string;
    output: unknown;
    tokensIn: number;
    tokensOut: number;
    fallbackReason: string | null;
  },
): Promise<InsightRecord> {
  const output = insightOutput.parse(r.output); // never store anything that fails the schema
  const row = {
    id: newId(),
    analysisId,
    source: r.source,
    provider: r.provider,
    model: r.model,
    promptVersion: PROMPT_VERSION,
    inputHash: r.inputHash,
    outputJson: JSON.stringify(output),
    fallbackReason: r.fallbackReason,
    tokensIn: r.tokensIn,
    tokensOut: r.tokensOut,
    createdAt: deps.now(),
  };
  await deps.db.insert(insights).values(row);
  // one stored record per analysis: drop any earlier notes (e.g. rule-based notes replaced by AI notes)
  await deps.db.delete(insights).where(and(eq(insights.analysisId, analysisId), ne(insights.id, row.id)));
  await deps.db.update(analyses).set({ promptVersion: PROMPT_VERSION }).where(eq(analyses.id, analysisId));
  return recordFromRow(row, false);
}
