import { z } from 'zod';

export const PROMPT_VERSION = '1.2.0';

export const metricInput = z.object({
  key: z.string(), value: z.number(), unit: z.string(),
  band: z.tuple([z.number(), z.number()]).optional(),
  state: z.enum(['within', 'close', 'outside', 'info']),
  direction: z.string().optional(),
  confidence: z.enum(['high', 'medium', 'low']),
});

export const insightInput = z.object({
  athlete: z.object({ height_cm: z.number(), weight_kg: z.number().optional(), pace_min_per_km: z.number().optional(), goal: z.string().optional(), experience: z.string().optional(), coach_notes: z.string().max(600).optional() }),
  capture: z.object({ view: z.enum(['side', 'back']), surface: z.enum(['treadmill', 'overground']), fps: z.number(), strides: z.number() }),
  quality: z.object({ overall: z.enum(['good', 'fair', 'poor']), warnings: z.array(z.string()) }),
  metrics: z.array(metricInput),
  priorities: z.array(z.string()).max(3),
  previous: z.object({ date: z.string(), changes: z.array(z.object({ key: z.string(), from: z.number(), to: z.number() })) }).optional(),
  allowed_drills: z.array(z.object({ id: z.string(), title: z.string(), targets: z.array(z.string()) })),
});

export const insightOutput = z.object({
  headline: z.string().min(10).max(200),
  strengths: z.array(z.string().max(200)).max(4),
  focus_areas: z.array(z.object({
    metric: z.string(),
    finding: z.string().max(300),
    why_it_matters: z.string().max(300),
    cue: z.string().max(120),
    drill_ids: z.array(z.string()).max(3),
    certainty: z.enum(['high', 'medium', 'low']),
  })).min(1).max(3),
  progress_note: z.string().max(300),
  retest_in_weeks: z.number().int().min(3).max(8),
  caveats: z.array(z.string().max(200)).max(4),
  simple_explanation: z.string().min(40).max(900),
  goal_link: z.string().max(300),
  visual_notes: z.array(z.string().max(220)).max(3),
});

export type InsightInput = z.infer<typeof insightInput>;
export type InsightOutput = z.infer<typeof insightOutput>;
