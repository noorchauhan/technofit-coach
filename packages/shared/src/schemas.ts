/**
 * Zod schemas shared by web and api. Every request body, response and JSON column is parsed with these.
 */
import { z } from 'zod';

// ---------- primitives ----------
export const id = z.string().min(1).max(64);
export const view = z.enum(['side', 'back']);
export const surface = z.enum(['treadmill', 'overground']);
/** What was filmed. Runs and jumps are never compared with each other. */
export const analysisEvent = z.enum(['running', 'long_jump', 'triple_jump']);
export type AnalysisEvent = z.infer<typeof analysisEvent>;
export const EVENT_LABEL: Record<AnalysisEvent, string> = { running: 'Running', long_jump: 'Long jump', triple_jump: 'Triple jump' };
export const confidence = z.enum(['high', 'medium', 'low']);
export const bandState = z.enum(['within', 'close', 'outside', 'info']);
export const role = z.enum(['admin', 'coach']);
const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Enter a valid email address' }))
  .refine((v) => v.length <= 254, 'Email is too long');

// ---------- auth ----------
/** Sign in with a username or an email address (older clients send it as `email`). */
export const loginBody = z.preprocess(
  (v) => (v && typeof v === 'object' && !('login' in v) && 'email' in v ? { ...(v as object), login: (v as { email: unknown }).email } : v),
  z.object({ login: z.string().trim().min(1).max(254), password: z.string().min(1).max(200) }),
);
/** 3 to 32 characters: lowercase letters, digits, dot, dash, underscore; starts with a letter or digit. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/, 'Use 3 to 32 letters, numbers, dots, dashes or underscores');
export const PASSWORD_MIN = 10;
/** PATCH /api/auth/me: your own name and email. Changing the email needs your current password. */
export const updateMeBody = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    username: usernameSchema.optional(),
    /** empty string removes the email */
    email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(200)]).optional(),
    currentPassword: z.string().max(200).optional(),
  })
  .refine((b) => b.name !== undefined || b.email !== undefined || b.username !== undefined, 'Nothing to change');

export const changePasswordBody = z.object({
  /** Not needed right after signing in with a one-time password (the server checks how fresh the session is). */
  currentPassword: z.string().max(200).optional(),
  newPassword: z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`).max(200),
});
// ---------- plans (docs/PLANS_DESIGN.md) ----------
export const PLAN_IDS = ['free', 'premium', 'ultra'] as const;
export const planId = z.enum(PLAN_IDS);
export type PlanId = z.infer<typeof planId>;
/** A monthly number of AI notes tries: a whole number, or null for unlimited. */
export const triesPerMonth = z.number().int().min(0).max(100000).nullable();
/** The signed-in coach's plan and this month's AI notes tries (India time months). */
export const planStatus = z.object({
  id: planId,
  label: z.string(),
  /** null = unlimited */
  allowance: z.number().int().nullable(),
  used: z.number().int(),
  /** null = unlimited */
  left: z.number().int().nullable(),
  /** when the count goes back to zero (ms, midnight India time on the 1st) */
  resetsAt: z.number(),
  photos: z.boolean(),
  /** true when the admin typed a number for this coach instead of the plan's */
  custom: z.boolean(),
});
export type PlanStatus = z.infer<typeof planStatus>;
/** Admin › Plans */
export const adminPlan = z.object({
  id: planId,
  label: z.string(),
  aiTriesMonth: triesPerMonth,
  visionAllowed: z.boolean(),
  coaches: z.number().int(),
  updatedAt: z.number(),
  updatedBy: z.string().nullable(),
});
export type AdminPlan = z.infer<typeof adminPlan>;
export const putPlansBody = z.object({
  plans: z
    .array(z.object({ id: planId, label: z.string().trim().min(1).max(30), aiTriesMonth: triesPerMonth, visionAllowed: z.boolean() }))
    .min(1)
    .max(3),
});

export const user = z.object({
  id,
  username: z.string(),
  email: z.string().nullable(),
  name: z.string(),
  role,
  isActive: z.boolean(),
  mustChangePassword: z.boolean(),
  createdAt: z.number(),
  lastLoginAt: z.number().nullable(),
  /** coaches only; admins have no plan */
  plan: planId.nullable(),
});
export type User = z.infer<typeof user>;
/** GET /api/auth/me: the user, and for coaches their plan and this month's AI notes tries. */
export const me = user.extend({ planStatus: planStatus.nullable() });
export type Me = z.infer<typeof me>;
/** Admin list of accounts: counts only, never athlete names, reports or video. */
export const adminUser = user.extend({
  athleteCount: z.number().int(),
  runsThisMonth: z.number().int(),
  /** the admin's custom number for this coach, or null to use the plan's */
  aiAllowance: z.number().int().nullable(),
  aiUsed: z.number().int(),
  /** null = unlimited */
  aiLeft: z.number().int().nullable(),
});
export type AdminUser = z.infer<typeof adminUser>;

// ---------- admin ----------
export const createCoachBody = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120),
  username: usernameSchema,
  email: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), email.optional()),
  plan: planId.default('free'),
});
export const createCoachResponse = z.object({ user, oneTimePassword: z.string() });
export const patchUserBody = z.union([
  z.object({ action: z.enum(['deactivate', 'reactivate', 'reset_password']) }),
  // coaches only: the plan, and/or a custom monthly number (null = use the plan's)
  z.object({ plan: planId.optional(), aiAllowance: z.number().int().min(0).max(100000).nullable().optional() }).strict(),
]);
export const patchUserResponse = z.object({ user, oneTimePassword: z.string().optional() });
/** DELETE /api/admin/users/:id (deactivated accounts only): what was removed with the account. */
export const deleteUserResponse = z.object({ athletes: z.number().int(), analyses: z.number().int() });

/** PDF report designs. The server picks one for each download; the browser only draws it. */
export const PDF_TEMPLATES = ['trackside', 'night', 'editorial', 'card', 'lanes'] as const;
export const pdfDesign = z.object({ template: z.enum(PDF_TEMPLATES) });

export const band = z.object({
  metric_key: z.string().min(1).max(64),
  view,
  low: z.number(),
  high: z.number(),
  tolerance: z.number().min(0),
  pace_slope: z.number(),
  evidence_weight: z.number().min(0).max(5),
  direction_low: z.string().max(60),
  direction_high: z.string().max(60),
  explain_within: z.string().max(300),
  explain_low: z.string().max(300),
  explain_high: z.string().max(300),
  unit: z.string().max(16).optional(),
  source: z.enum(['verified', 'convention']).optional(),
});
export type BandRow = z.infer<typeof band>;
/** Admin view of a range: who changed it last, and when (GET /api/admin/bands only). */
export const adminBand = band.extend({ updated_at: z.number().nullable().optional(), updated_by: z.string().nullable().optional() });
export type AdminBandRow = z.infer<typeof adminBand>;
export const putBandsBody = z.object({ bands: z.array(band.refine((b) => b.low <= b.high, 'Low must not exceed high')).max(100) });

export const drillLevel = z.enum(['all', 'intermediate', 'advanced']);
export const drill = z.object({
  id,
  title: z.string().min(1).max(120),
  description: z.string().max(600),
  targets: z.array(z.string().max(64)).max(12),
  level: drillLevel,
  videoUrl: z.string().url().max(500).nullable().optional(),
  active: z.boolean().default(true),
});
export type Drill = z.infer<typeof drill>;
export const createDrillBody = drill.omit({ id: true }).extend({ id: z.string().regex(/^[a-z0-9_-]{1,32}$/).optional() });
export const patchDrillBody = drill.omit({ id: true }).partial();

export const llmProvider = z.enum(['openrouter', 'gemini', 'anthropic']);
/** A model name, never a secret: keys live only in the server environment. */
export const llmModelName = z
  .string()
  .max(120)
  .refine((v) => !/^\s*(sk-|AIza|sk_)/.test(v), 'That looks like an API key. Keys go in the server .env file, not in the model field.');
export const settings = z.object({
  llmProvider,
  llmModel: llmModelName,
  visionEnabled: z.boolean(),
  /** AI-written notes across all coaches per calendar month; 0 = no limit. */
  aiMonthlyLimitTotal: z.number().int().min(0).max(1000000).default(600),
});
export type Settings = z.infer<typeof settings>;
export const keyStatus = z.object({ set: z.boolean(), source: z.enum(['app', 'env']).nullable(), last4: z.string().nullable() });
export type KeyStatus = z.infer<typeof keyStatus>;
export const settingsResponse = settings.extend({
  keys: z.object({ openrouter: z.boolean(), gemini: z.boolean(), anthropic: z.boolean() }),
  keyInfo: z.object({ openrouter: keyStatus, gemini: keyStatus, anthropic: keyStatus }),
});
export const putApiKeyBody = z.object({
  apiKey: z
    .string()
    .trim()
    .min(10, 'That key looks too short')
    .max(500, 'That key looks too long')
    .regex(/^\S+$/, 'A key has no spaces or line breaks. Paste just the key.'),
});
export const testApiKeyBody = z.object({ apiKey: z.string().trim().max(500).optional() });
export const keyTestResponse = z.object({ ok: z.boolean(), message: z.string() });

// ---------- athletes ----------
export const athleteBody = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120),
  heightCm: z.number().min(100, 'Height looks too low').max(230, 'Height looks too high'),
  weightKg: z.number().min(25).max(200).nullable().optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  typicalPaceSPerKm: z.number().min(120).max(900).nullable().optional(),
  goals: z.string().max(500).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export const createAthleteBody = athleteBody.extend({
  consent: z.literal(true, { message: 'Confirm the athlete has agreed to be filmed and analysed' }),
  guardianConsent: z.boolean().optional(),
});
export const patchAthleteBody = athleteBody.partial();
/** Squad status words: New, First run, Improving, No change, Slipping. */
export const athleteStatus = z.enum(['new', 'first_run', 'improving', 'no_change', 'slipping']);
export type AthleteStatus = z.infer<typeof athleteStatus>;

export const athlete = z.object({
  id,
  name: z.string(),
  heightCm: z.number(),
  weightKg: z.number().nullable(),
  dateOfBirth: z.string().nullable(),
  typicalPaceSPerKm: z.number().nullable(),
  goals: z.string().nullable(),
  notes: z.string().nullable(),
  consentAt: z.number(),
  guardianConsentAt: z.number().nullable(),
  createdAt: z.number(),
  lastAnalysisAt: z.number().nullable(),
  analysisCount: z.number(),
  nextRetestAt: z.number().nullable(),
  /** UX rebuild: squad status from the last two runs of the same view (see athleteStatus on the server). */
  status: athleteStatus.default('new'),
  lastRunAt: z.number().nullable().default(null),
  retestDue: z.boolean().default(false),
  /** Only on GET /api/athletes/:id: what the athlete is working on, from the latest side-view run. */
  workingOn: z
    .object({
      metricKey: z.string(),
      title: z.string(),
      cue: z.string().nullable(),
      from: z.number().nullable(),
      to: z.number(),
      sinceDate: z.number().nullable(),
      status: athleteStatus,
    })
    .nullable()
    .optional(),
});
export type Athlete = z.infer<typeof athlete>;

// ---------- analysis result (mirrors @stridewise/biomech AnalysisResult) ----------
export const metricResult = z.object({
  key: z.string(),
  value: z.number(),
  unit: z.string(),
  label: z.string().optional(),
  left: z.number().optional(),
  right: z.number().optional(),
  perStride: z.array(z.number()),
  state: bandState,
  direction: z.string().optional(),
  band: z.tuple([z.number(), z.number()]).optional(),
  confidence,
  symmetryPct: z.number().optional(),
  extra: z.record(z.string(), z.number()).optional(),
});
export type MetricResultT = z.infer<typeof metricResult>;
export const qualityCheck = z.object({
  key: z.string(),
  status: z.enum(['pass', 'warn', 'fail']),
  message: z.string(),
  value: z.number().optional(),
});
export const qualityReport = z.object({ overall: z.enum(['good', 'fair', 'poor']), checks: z.array(qualityCheck) });
export type QualityReportT = z.infer<typeof qualityReport>;
export const gaitEvent = z.object({
  foot: z.enum(['L', 'R']),
  type: z.enum(['strike', 'toeoff']),
  tMs: z.number(),
  frame: z.number().int(),
  quality: z.number(),
});
export const keyframeLabel = z.enum(['foot_strike', 'midstance', 'toe_off', 'board_touchdown', 'hop_takeoff', 'step_takeoff', 'jump_takeoff', 'landing']);
export type KeyframeLabelT = z.infer<typeof keyframeLabel>;
export const KEYFRAME_NAME: Record<KeyframeLabelT, string> = {
  foot_strike: 'Foot strike',
  midstance: 'Midstance',
  toe_off: 'Toe-off',
  board_touchdown: 'On the board',
  hop_takeoff: 'Hop take-off',
  step_takeoff: 'Step take-off',
  jump_takeoff: 'Jump take-off',
  landing: 'Landing',
};
export const keyframe = z.object({ label: keyframeLabel, frame: z.number().int(), tMs: z.number(), foot: z.enum(['L', 'R']) });
export const formScoreSchema = z.object({
  overall: z.number(),
  areas: z.array(z.object({ key: z.string(), label: z.string(), score: z.number() })),
});
export type FormScoreT = z.infer<typeof formScoreSchema>;
export const cycleCurve = z.object({ key: z.enum(['knee', 'hip', 'elbow']), L: z.array(z.number()).max(201), R: z.array(z.number()).max(201) });
export type CycleCurve = z.infer<typeof cycleCurve>;
export const eventMethod = z.enum(['stridewise', 'ochy']);

/** Long and triple jump: the contacts and scale the numbers came from (mirrors @stridewise/biomech JumpDetail). */
export const jumpContact = z.object({
  role: z.enum(['approach', 'hop', 'step', 'jump', 'landing']),
  foot: z.enum(['L', 'R']),
  tdMs: z.number().min(0),
  toMs: z.number().min(0),
});
export const jumpDetail = z.object({
  event: z.enum(['long_jump', 'triple_jump']),
  contacts: z.array(jumpContact).min(2).max(40),
  reviewed: z.boolean(),
  direction: z.union([z.literal(1), z.literal(-1)]),
  mPerPx: z.number().positive(),
  scaleFrom: z.enum(['marks', 'gravity']),
  gravityRatio: z.number().nullable(),
  slowMotion: z.number().min(1).max(16),
  calibration: z.object({ x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number(), metres: z.number().positive().max(100) }).nullable(),
  boardX: z.number().nullable(),
  technique: z.enum(['hop-dominant', 'jump-dominant', 'balanced', 'step-dominant']).optional(),
});
export type JumpDetailT = z.infer<typeof jumpDetail>;

export const analysisResult = z.object({
  engineVersion: z.string(),
  view,
  fps: z.number(),
  strideCount: z.number().int(),
  events: z.array(gaitEvent).max(2000),
  metrics: z.array(metricResult).max(60),
  priorities: z.array(z.string()).max(3),
  quality: qualityReport,
  keyframes: z.array(keyframe).max(6),
  /** True only when the key-moment stills are frames from the real video (not drawn stick figures). */
  stillsFromVideo: z.boolean().optional(),
  blocked: z.string().optional(),
  score: formScoreSchema.optional(),
  curves: z.array(cycleCurve).max(6).optional(),
  eventMethod: eventMethod.optional(),
  jump: jumpDetail.optional(),
  scale: z
    .object({ mPerPx: z.number(), legPx: z.number(), groundSlopeDeg: z.number(), direction: z.union([z.literal(1), z.literal(-1)]) })
    .optional(),
});
export type AnalysisResultT = z.infer<typeof analysisResult>;

export const keypointsFile = z.object({
  format: z.literal('stridewise-keypoints'),
  version: z.literal(1),
  width: z.number().positive(),
  height: z.number().positive(),
  frames: z.array(z.array(z.number())).max(20000),
  meta: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});
export type KeypointsFileT = z.infer<typeof keypointsFile>;

const JPEG_DATA_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
export const keyframeUpload = keyframe.extend({
  dataUrl: z.string().max(1_500_000).regex(JPEG_DATA_URL, 'Keyframes must be JPEG data URLs'),
});

export const createAnalysisBody = z.object({
  athleteId: id,
  event: analysisEvent.default('running'),
  view,
  surface,
  speedKmh: z.number().min(0).max(40).nullable().optional(),
  result: analysisResult,
  keypoints: keypointsFile,
  keyframes: z.array(keyframeUpload).max(6),
  keepVideo: z.boolean().default(false),
}).superRefine((b, c) => {
  const jump = b.result.jump?.event;
  if (b.event === 'running' ? jump : !b.result.blocked && jump !== b.event) c.addIssue({ code: 'custom', path: ['event'], message: 'The event does not match the analysis result' });
  if (b.event !== 'running' && b.view !== 'side') c.addIssue({ code: 'custom', path: ['view'], message: 'Jumps are filmed from the side' });
});
export type CreateAnalysisBody = z.infer<typeof createAnalysisBody>;

export const analysisSummary = z.object({
  id,
  athleteId: id,
  event: analysisEvent.default('running'),
  view,
  surface,
  speedKmh: z.number().nullable(),
  fps: z.number(),
  strideCount: z.number(),
  engineVersion: z.string(),
  qualityOverall: z.enum(['good', 'fair', 'poor']),
  priorities: z.array(z.string()),
  metrics: z.array(z.object({ key: z.string(), value: z.number(), state: bandState, unit: z.string(), label: z.string().optional() })),
  createdAt: z.number(),
  /** form score out of 100, or null when the run has none */
  formScore: z.number().nullable().default(null),
});
export type AnalysisSummary = z.infer<typeof analysisSummary>;

// ---------- insights ----------
export const insightFocus = z.object({
  metric: z.string(),
  finding: z.string().max(300),
  why_it_matters: z.string().max(300),
  cue: z.string().max(120),
  drill_ids: z.array(z.string()).max(3),
  certainty: confidence,
});
export const insightOutput = z.object({
  headline: z.string().min(10).max(200),
  strengths: z.array(z.string().max(200)).max(4),
  focus_areas: z.array(insightFocus).min(1).max(3),
  progress_note: z.string().max(300),
  retest_in_weeks: z.number().int().min(3).max(8),
  caveats: z.array(z.string().max(200)).max(4),
  /** Prompt 1.1.0: the whole picture in everyday words, for the athlete. */
  simple_explanation: z.string().min(40).max(900),
  /** Prompt 1.1.0: how the focus serves the athlete's goal; empty when no goal is set. */
  goal_link: z.string().max(300),
  /** Prompt 1.2.0: what the AI noticed in the key-moment photos (vision check on); empty otherwise. */
  visual_notes: z.array(z.string().max(220)).max(3),
});
export type InsightOutput = z.infer<typeof insightOutput>;

/** Stored notes: rows written by prompt 1.0.0 have no plain-language fields; read them as empty. */
export const storedInsightOutput = z.preprocess(
  (v) => (v && typeof v === 'object' ? { simple_explanation: '', goal_link: '', visual_notes: [], ...(v as object) } : v),
  insightOutput.extend({ simple_explanation: z.string().max(900) }),
);

/** POST /api/analyses/:id/insights. `regenerate` only replaces rule-based notes; AI notes are never rewritten. */
export const insightRequestBody = z.object({ regenerate: z.boolean().optional() });

export const insightRecord = z.object({
  source: z.enum(['llm', 'rules']),
  output: storedInsightOutput,
  provider: z.string().nullable(),
  model: z.string().nullable(),
  promptVersion: z.string(),
  createdAt: z.number(),
  cached: z.boolean(),
  fallbackReason: z.string().optional(),
});
export type InsightRecord = z.infer<typeof insightRecord>;
/** POST /api/analyses/:id/insights: the notes, the coach's tries after this request, and why AI was not used. */
export const insightResponse = insightRecord.extend({
  usage: planStatus.nullable(),
  /** set when these notes came from the ranges because a limit was reached */
  limit: z.enum(['plan', 'site']).nullable(),
});
export type InsightResponse = z.infer<typeof insightResponse>;

export const analysisDetail = analysisSummary.extend({
  athlete: z.object({ id, name: z.string(), heightCm: z.number() }),
  quality: qualityReport,
  metrics: z.array(metricResult),
  events: z.array(gaitEvent),
  keyframes: z.array(keyframe.extend({ url: z.string() })),
  hasVideo: z.boolean(),
  hasKeypoints: z.boolean(),
  promptVersion: z.string().nullable(),
  insight: insightRecord.nullable(),
  drills: z.array(drill),
  score: formScoreSchema.nullable().default(null),
  curves: z.array(cycleCurve).default([]),
  eventMethod: eventMethod.nullable().default(null),
  jump: jumpDetail.nullable().default(null),
});
export type AnalysisDetail = z.infer<typeof analysisDetail>;

// ---------- share ----------
export const createShareBody = z.object({ days: z.union([z.literal(1), z.literal(7), z.literal(14), z.literal(30)]).default(14) });
export const createShareResponse = z.object({ token: z.string(), url: z.string(), expiresAt: z.number() });
/**
 * What the athlete sees at /share/:token (UX rebuild screen F). Only what that page needs: first names, the
 * one focus in plain words, drills, progress and scored measures as value and state. Never a surname, coach
 * notes, ideal ranges, confidence, or the engine version.
 */
export const sharedReport = z.object({
  athleteFirstName: z.string(),
  coachFirstName: z.string(),
  createdAt: z.number(),
  expiresAt: z.number(),
  event: analysisEvent.default('running'),
  view,
  focus: z.object({ headline: z.string(), why: z.string(), cue: z.string().nullable() }).nullable(),
  drills: z.array(z.object({ id: z.string(), title: z.string(), description: z.string() })).max(3),
  progress: z
    .object({
      since: z.number(),
      changes: z.array(z.object({ key: z.string(), label: z.string(), from: z.number(), to: z.number(), unit: z.string() })).max(2),
      status: z.enum(['improving', 'no_change', 'slipping']),
    })
    .nullable(),
  measures: z.array(z.object({ key: z.string(), label: z.string(), value: z.number(), display: z.string(), unit: z.string(), state: bandState })),
  keyframes: z.array(z.object({ label: keyframeLabel, foot: z.enum(['L', 'R']), url: z.string(), frame: z.number().int().optional(), tMs: z.number().optional() })),
});
export type SharedReport = z.infer<typeof sharedReport>;

export const errorBody = z.object({ error: z.string() });
