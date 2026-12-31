/**
 * LLM insight contract (docs/INSIGHTS.md) and the rule-based fallback.
 * The LLM never measures; it writes prose from finished metrics. The fallback writes from reference_bands.explain_*.
 */
import { z } from 'zod';
import { analysisEvent, confidence, keyframeLabel, view, surface, bandState, type InsightOutput, type BandRow, type Drill } from './schemas';
import { METRIC_INFO, formatValue, metricName } from './metricInfo';
import { JUMP_CUES, isJumpMetric } from './jumpInfo';

export const insightMetricInput = z.object({
  key: z.string(),
  value: z.number(),
  unit: z.string(),
  band: z.tuple([z.number(), z.number()]).optional(),
  state: bandState,
  direction: z.string().optional(),
  confidence,
});

export const insightInput = z.object({
  athlete: z.object({
    height_cm: z.number(),
    weight_kg: z.number().optional(),
    pace_min_per_km: z.number().optional(),
    goal: z.string().optional(),
    experience: z.string().optional(),
    /** Coach's notes on the athlete, with names, emails and phone numbers removed (prompt 1.1.0). */
    coach_notes: z.string().max(600).optional(),
  }),
  /** `event` is present for jumps only. `strides` counts ground contacts in a jump. */
  capture: z.object({ event: analysisEvent.optional(), view, surface, fps: z.number(), strides: z.number() }),
  quality: z.object({ overall: z.enum(['good', 'fair', 'poor']), warnings: z.array(z.string()) }),
  metrics: z.array(insightMetricInput),
  priorities: z.array(z.string()).max(3),
  previous: z
    .object({ date: z.string(), changes: z.array(z.object({ key: z.string(), from: z.number(), to: z.number() })) })
    .optional(),
  allowed_drills: z.array(z.object({ id: z.string(), title: z.string(), targets: z.array(z.string()) })),
  /** Vision check only: the photos attached to the request, in order. Absent when no photos are sent. */
  key_moments: z.array(z.object({ moment: keyframeLabel, foot: z.enum(['left', 'right']) })).max(3).optional(),
});
export type InsightInput = z.infer<typeof insightInput>;

/** JSON schema for structured output (kept in step with insightOutput in schemas.ts). */
export const INSIGHT_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'strengths', 'focus_areas', 'progress_note', 'retest_in_weeks', 'caveats', 'simple_explanation', 'goal_link', 'visual_notes'],
  properties: {
    headline: { type: 'string', minLength: 10, maxLength: 200 },
    strengths: { type: 'array', maxItems: 4, items: { type: 'string', maxLength: 200 } },
    focus_areas: {
      type: 'array',
      minItems: 1,
      maxItems: 3,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['metric', 'finding', 'why_it_matters', 'cue', 'drill_ids', 'certainty'],
        properties: {
          metric: { type: 'string' },
          finding: { type: 'string', maxLength: 300 },
          why_it_matters: { type: 'string', maxLength: 300 },
          cue: { type: 'string', maxLength: 120 },
          drill_ids: { type: 'array', maxItems: 3, items: { type: 'string' } },
          certainty: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
      },
    },
    progress_note: { type: 'string', maxLength: 300 },
    retest_in_weeks: { type: 'integer', minimum: 3, maximum: 8 },
    caveats: { type: 'array', maxItems: 4, items: { type: 'string', maxLength: 200 } },
    simple_explanation: { type: 'string', minLength: 40, maxLength: 900 },
    goal_link: { type: 'string', maxLength: 300 },
    visual_notes: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 220 } },
  },
} as const;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Coach-written text goes to the AI only after removing what identifies a person: the athlete's name parts,
 * email addresses, phone numbers and web links. Trimmed to 500 characters.
 */
export function redactNotes(notes: string, name?: string | null): string {
  let s = notes
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/https?:\/\/\S+/g, '[link]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[phone]');
  for (const part of (name ?? '').split(/\s+/).filter((w) => w.length >= 2)) {
    s = s.replace(new RegExp(`\\b${escapeRe(part)}\\b`, 'gi'), 'the athlete');
  }
  return s.replace(/\s+/g, ' ').trim().slice(0, 500);
}

/** Numbers allowed in prose: everything in the input, plus small counts and the retest window. */
export function allowedNumbers(input: InsightInput): Set<string> {
  const out = new Set<string>();
  const add = (n: number) => {
    if (!Number.isFinite(n)) return;
    for (const d of [0, 1, 2]) out.add(String(Number(n.toFixed(d))));
    out.add(String(Math.round(n)));
    out.add(String(Math.abs(Math.round(n))));
  };
  for (const m of input.metrics) {
    add(m.value);
    if (m.band) {
      add(m.band[0]);
      add(m.band[1]);
    }
  }
  for (const c of input.previous?.changes ?? []) {
    add(c.from);
    add(c.to);
    add(c.to - c.from);
  }
  add(input.capture.fps);
  add(input.capture.strides);
  add(input.athlete.height_cm);
  if (input.athlete.weight_kg) add(input.athlete.weight_kg);
  if (input.athlete.pace_min_per_km) add(input.athlete.pace_min_per_km);
  // numbers the coach wrote in the goal or notes ("sub-20 5k", "8 weeks out") may be quoted back
  for (const t of [input.athlete.goal, input.athlete.coach_notes]) for (const m of (t ?? '').matchAll(/\d+(?:\.\d+)?/g)) add(Number(m[0]));
  for (let i = 0; i <= 10; i++) out.add(String(i)); // counts, retest weeks, "3 drills"
  for (const fps of [30, 60, 120, 240]) out.add(String(fps)); // filming advice: "re-film at 60 fps or more" (the app's own guide)
  return out;
}

/** Server-side checks after Zod (docs/INSIGHTS.md). Returns a list of problems; empty means accepted. */
export function checkInsight(out: InsightOutput, input: InsightInput): string[] {
  const problems: string[] = [];
  const keys = new Set(input.metrics.map((m) => m.key));
  const drills = new Map(input.allowed_drills.map((d) => [d.id, d]));
  for (const f of out.focus_areas) {
    if (!keys.has(f.metric)) problems.push(`focus metric "${f.metric}" is not in the input`);
    for (const id of f.drill_ids) {
      const d = drills.get(id);
      if (!d) problems.push(`drill "${id}" is not in allowed_drills`);
      else if (!d.targets.includes(f.metric)) problems.push(`drill "${id}" does not target ${f.metric}`);
    }
  }
  const allowed = allowedNumbers(input);
  const prose = [out.headline, ...out.strengths, out.progress_note, ...out.caveats, out.simple_explanation, out.goal_link, ...out.visual_notes, ...out.focus_areas.flatMap((f) => [f.finding, f.why_it_matters, f.cue])];
  if (!input.key_moments?.length && out.visual_notes.length) problems.push('visual_notes must be empty when no photos were attached');
  if (!input.athlete.goal && out.goal_link.trim()) problems.push('goal_link must be empty when no goal is given');
  if (/\d/.test(out.simple_explanation)) problems.push('simple_explanation must use everyday words, with no numbers');
  for (const text of prose) {
    for (const match of text.matchAll(/-?\d+(?:\.\d+)?/g)) {
      const n = Number(match[0]);
      const variants = [match[0], String(n), String(Math.abs(n))];
      if (!variants.some((v) => allowed.has(v))) problems.push(`number ${match[0]} does not appear in the input`);
    }
  }
  return problems;
}

/** Build the LLM input from a saved analysis. Never includes name, email or date of birth. */
export function buildInsightInput(args: {
  athlete: { heightCm: number; weightKg?: number | null; typicalPaceSPerKm?: number | null; goals?: string | null; notes?: string | null; name?: string | null };
  capture: { event?: 'running' | 'long_jump' | 'triple_jump'; view: 'side' | 'back'; surface: 'treadmill' | 'overground'; fps: number; strides: number };
  quality: { overall: 'good' | 'fair' | 'poor'; checks: { status: string; message: string }[] };
  metrics: { key: string; value: number; unit: string; band?: [number, number]; state: 'within' | 'close' | 'outside' | 'info'; direction?: string; confidence: 'high' | 'medium' | 'low'; label?: string }[];
  priorities: string[];
  previous?: { date: string; metrics: { key: string; value: number }[] };
  drills: Drill[];
}): InsightInput {
  const jump = !!args.capture.event && args.capture.event !== 'running';
  const measured = new Set(args.metrics.map((m) => m.key));
  // a jumper gets drills for what was measured; a runner never gets jump drills
  const suits = (d: Drill) => (jump ? d.targets.some((t) => measured.has(t)) : !d.targets.every(isJumpMetric));
  const metrics = args.metrics
    .filter((m) => m.unit !== 'class')
    .map((m) => ({
      key: m.key,
      value: m.value,
      unit: m.unit,
      ...(m.band ? { band: m.band } : {}),
      state: m.state,
      ...(m.direction ? { direction: m.direction } : {}),
      confidence: m.confidence,
    }));
  const changes = args.previous
    ? args.previous.metrics
        .map((p) => {
          const now = args.metrics.find((m) => m.key === p.key);
          return now && args.priorities.includes(p.key) ? { key: p.key, from: p.value, to: now.value } : null;
        })
        .filter((x): x is { key: string; from: number; to: number } => !!x)
    : [];
  const notes = args.athlete.notes ? redactNotes(args.athlete.notes, args.athlete.name) : '';
  return {
    athlete: {
      height_cm: args.athlete.heightCm,
      ...(args.athlete.weightKg ? { weight_kg: args.athlete.weightKg } : {}),
      ...(args.athlete.typicalPaceSPerKm ? { pace_min_per_km: Number((args.athlete.typicalPaceSPerKm / 60).toFixed(2)) } : {}),
      ...(args.athlete.goals ? { goal: redactNotes(args.athlete.goals, args.athlete.name).slice(0, 200) } : {}),
      ...(notes ? { coach_notes: notes } : {}),
    },
    capture: { ...(jump ? { event: args.capture.event } : {}), view: args.capture.view, surface: args.capture.surface, fps: args.capture.fps, strides: args.capture.strides },
    quality: { overall: args.quality.overall, warnings: args.quality.checks.filter((c) => c.status !== 'pass').map((c) => c.message) },
    metrics,
    priorities: args.priorities.slice(0, 3),
    ...(args.previous ? { previous: { date: args.previous.date, changes } } : {}),
    allowed_drills: args.drills.filter((d) => d.active !== false && suits(d)).map((d) => ({ id: d.id, title: d.title, targets: d.targets })),
  };
}

const CUES: Record<string, string> = {
  ...JUMP_CUES,
  cadence: 'Quick, light steps.',
  ground_contact_time: 'Light feet, like the ground is hot.',
  overstride_shank_angle: 'Land under your hips.',
  knee_flexion_contact: 'Soft knee as you land.',
  knee_flexion_stance_peak: 'Stay tall through the hips.',
  hip_extension_toeoff: 'Push the ground away behind you.',
  trunk_lean: 'Tall, with a slight lean from the ankles.',
  vertical_oscillation: 'Run forward, not up.',
  arm_carriage: 'Relaxed elbows, hands brush the hips.',
  pelvic_drop: 'Keep the hips level.',
  knee_alignment: 'Knee over the second toe.',
  step_width: 'Feet either side of a line.',
  lateral_trunk_lean: 'Stay centred over the hips.',
};

/** Rule-based insight from band explanations: used when no LLM key is set or the LLM output fails checks. */
export function ruleBasedInsight(input: InsightInput, bands: BandRow[]): InsightOutput {
  const bandFor = (key: string) => bands.find((b) => b.metric_key === key && b.view === input.capture.view);
  const byKey = new Map(input.metrics.map((m) => [m.key, m]));
  const pri = input.priorities.filter((k) => byKey.has(k)).slice(0, 3);
  const focus = pri.map((key) => {
    const m = byKey.get(key)!;
    const b = bandFor(key);
    const below = m.band ? m.value < m.band[0] : false;
    const explain = (b ? (below ? b.explain_low : b.explain_high) || b.explain_within : '') || 'Worth working on.';
    const info = METRIC_INFO[key];
    const unit = info?.unitLabel ?? '';
    const val = `${formatValue(key, m.value)}${unit ? (unit === '°' || unit === '%' ? unit : ' ' + unit) : ''}`;
    const drills = input.allowed_drills.filter((d) => d.targets.includes(key)).slice(0, 2).map((d) => d.id);
    return {
      metric: key,
      finding: `${metricName(key)}: ${val}${m.direction ? `, ${m.direction}` : ''}.`.slice(0, 300),
      why_it_matters: explain.slice(0, 300),
      cue: (CUES[key] ?? 'Small, steady changes.').slice(0, 120),
      drill_ids: drills,
      certainty: m.confidence,
    };
  });
  if (!focus.length) {
    // nothing outside range: keep the strongest message about consistency
    const first = input.metrics.find((m) => m.state === 'within') ?? input.metrics[0];
    focus.push({
      metric: first?.key ?? 'cadence',
      finding: input.metrics.some((m) => m.state === 'close' || m.state === 'outside') ? 'Nothing stands out clearly enough on this clip to work on first.' : 'Every scored measure is within its range.',
      why_it_matters: input.metrics.some((m) => m.state === 'within') ? 'Keep the current form and re-film after a training block to track change.' : 'A clearer video is needed before changing anything.',
      cue: 'Keep it relaxed.',
      drill_ids: [],
      certainty: first?.confidence ?? 'medium',
    });
  }
  const strengths = input.metrics
    .filter((m) => m.state === 'within' && bandFor(m.key)?.explain_within)
    .sort((a, b) => (bandFor(b.key)?.evidence_weight ?? 0) - (bandFor(a.key)?.evidence_weight ?? 0))
    .slice(0, 3)
    .map((m) => bandFor(m.key)!.explain_within.slice(0, 200));
  const caveats: string[] = [];
  if (input.quality.overall !== 'good') caveats.push('Video quality was not ideal; re-film to confirm these results.');
  if (focus.some((f) => f.certainty !== 'high')) caveats.push('Some measures have lower confidence from a single camera; treat them as a guide.');
  const top = focus[0];
  // out of range but too uncertain, or nothing in range at all: never report that as good form
  const unclear = !pri.length && (input.metrics.some((m) => m.state === 'close' || m.state === 'outside') || !input.metrics.some((m) => m.state === 'within'));
  const headline = pri.length
    ? `Main focus: ${metricName(top.metric).toLowerCase()}. ${CUES[top.metric] ?? ''}`.trim()
    : unclear
      ? 'Nothing clear enough to work on from this video. Film again for a better look.'
      : 'Form looks consistent. Keep building and re-test after your next block.';
  let progress = '';
  if (input.previous?.changes.length) {
    progress = input.previous.changes
      .map((c) => `${metricName(c.key)} ${formatValue(c.key, c.from)} → ${formatValue(c.key, c.to)}`)
      .join('; ')
      .slice(0, 300);
  }
  const goalLink = input.athlete.goal
    ? (pri.length
        ? `Working on ${metricName(top.metric).toLowerCase()} is one small step towards your goal: ${input.athlete.goal.replace(/\.$/, '')}.`
        : unclear
          ? `A clearer video will help us work towards your goal: ${input.athlete.goal.replace(/\.$/, '')}.`
        : `Your form is in good shape for your goal: ${input.athlete.goal.replace(/\.$/, '')}. Keep training consistently.`
      ).slice(0, 300)
    : '';
  return {
    headline: headline.length >= 10 ? headline.slice(0, 200) : 'Main focus for the next block.',
    strengths,
    focus_areas: focus,
    progress_note: progress,
    retest_in_weeks: 4,
    caveats: caveats.slice(0, 4),
    simple_explanation: plainSummary(input, focus, pri.length > 0),
    goal_link: goalLink,
    visual_notes: [],
  };
}

/** Everyday-words summary for the rule-based notes: what we saw, the one thing to try, how sure we are. */
function plainSummary(input: InsightInput, focus: { metric: string; cue: string; certainty: string }[], hasPriority: boolean): string {
  const parts: string[] = [];
  const jump = !!input.capture.event;
  const move = jump ? 'jump' : 'run';
  // measures out of range but too uncertain to act on: do not call them healthy
  const unsure = !hasPriority && input.metrics.some((m) => m.state === 'close' || m.state === 'outside');
  const within = input.metrics.filter((m) => m.state === 'within').length;
  if (!hasPriority) {
    parts.push(`We looked at how you ${move} in this video, and ${unsure ? 'nothing stood out clearly enough to work on first' : 'everything we measure sits in a healthy range'}.`);
    parts.push(unsure ? 'A clearer video from the side would tell us more. Film again after your next block of training.' : `There is nothing you need to change right now. ${jump ? 'Keep jumping freely' : 'Keep running relaxed'} and film again after your next block of training.`);
  } else {
    const top = focus[0];
    const what = (METRIC_INFO[top.metric]?.definition ?? '').replace(/\.$/, '');
    parts.push(`We looked at how you ${move} in this video.${within ? ' A lot of it already looks good.' : ''}`);
    parts.push(`The one thing to work on first is ${metricName(top.metric).toLowerCase()}${what ? ` (${what.charAt(0).toLowerCase()}${what.slice(1)})` : ''}.`);
    parts.push(`While you ${move}, think: "${top.cue.replace(/^["“]|["”]$/g, '').replace(/\.$/, '')}". Small changes, a few minutes at a time, work best.`);
    if (focus.length > 1) parts.push(`Later, we can look at ${focus.slice(1).map((f) => metricName(f.metric).toLowerCase()).join(' and ')}.`);
  }
  if (input.quality.overall !== 'good' || focus.some((f) => f.certainty !== 'high')) parts.push('The video was not perfect for measuring, so treat this as a guide.');
  return parts.join(' ').slice(0, 900);
}
