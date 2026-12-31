import { sqliteTable, text, integer, real, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  /** Sign-in name, lowercase, unique, required. */
  username: text('username').notNull().unique(),
  /** Optional; unique when set. */
  email: text('email').unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['admin', 'coach'] }).notNull(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  mustChangePassword: integer('must_change_password', { mode: 'boolean' }).notNull().default(true),
  createdBy: text('created_by'),
  createdAt: integer('created_at').notNull(),
  lastLoginAt: integer('last_login_at'),
  passwordChangedAt: integer('password_changed_at'),
  /** coaches: Free, Premium or Ultra, set by the admin (ignored for admins) */
  plan: text('plan', { enum: ['free', 'premium', 'ultra'] }).notNull().default('free'),
  /** the admin's custom monthly AI notes tries for this coach; null = the plan's number */
  aiAllowance: integer('ai_allowance'),
});

/** The admin's numbers for each plan (docs/PLANS_DESIGN.md). */
export const plans = sqliteTable('plans', {
  id: text('id', { enum: ['free', 'premium', 'ultra'] }).primaryKey(),
  label: text('label').notNull(),
  /** AI notes tries per month; null = unlimited */
  aiTriesMonth: integer('ai_tries_month'),
  visionAllowed: integer('vision_allowed', { mode: 'boolean' }).notNull().default(false),
  updatedBy: text('updated_by'),
  updatedAt: integer('updated_at').notNull(),
});

/** One row per AI notes try: reserved before the AI call, then used or refunded. */
export const aiUsage = sqliteTable(
  'ai_usage',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    analysisId: text('analysis_id'),
    /** '2026-12': the calendar month in India time */
    month: text('month').notNull(),
    status: text('status', { enum: ['reserved', 'used', 'refunded'] }).notNull(),
    withPhotos: integer('with_photos', { mode: 'boolean' }).notNull().default(false),
    reason: text('reason'),
    tokensIn: integer('tokens_in').notNull().default(0),
    tokensOut: integer('tokens_out').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    settledAt: integer('settled_at'),
  },
  (t) => [index('ai_usage_user_month').on(t.userId, t.month), index('ai_usage_month').on(t.month)],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
    userAgent: text('user_agent').notNull().default(''),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const athletes = sqliteTable(
  'athletes',
  {
    id: text('id').primaryKey(),
    coachId: text('coach_id')
      .notNull()
      .references(() => users.id),
    name: text('name').notNull(),
    heightCm: real('height_cm').notNull(),
    weightKg: real('weight_kg'),
    dateOfBirth: text('date_of_birth'),
    typicalPaceSPerKm: real('typical_pace_s_per_km'),
    goals: text('goals'),
    notes: text('notes'),
    consentAt: integer('consent_at').notNull(),
    guardianConsentAt: integer('guardian_consent_at'),
    createdAt: integer('created_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => [index('athletes_coach_idx').on(t.coachId)],
);

export const analyses = sqliteTable(
  'analyses',
  {
    id: text('id').primaryKey(),
    athleteId: text('athlete_id')
      .notNull()
      .references(() => athletes.id),
    coachId: text('coach_id')
      .notNull()
      .references(() => users.id),
    event: text('event', { enum: ['running', 'long_jump', 'triple_jump'] }).notNull().default('running'),
    view: text('view', { enum: ['side', 'back'] }).notNull(),
    surface: text('surface', { enum: ['treadmill', 'overground'] }).notNull(),
    speedKmh: real('speed_kmh'),
    fps: real('fps').notNull(),
    strideCount: integer('stride_count').notNull(),
    engineVersion: text('engine_version').notNull(),
    promptVersion: text('prompt_version'),
    qualityJson: text('quality_json').notNull(),
    metricsJson: text('metrics_json').notNull(),
    resultJson: text('result_json').notNull(), // events, priorities, scale
    keypointsRef: text('keypoints_ref'),
    keyframesJson: text('keyframes_json').notNull(),
    videoRef: text('video_ref'),
    keepVideo: integer('keep_video', { mode: 'boolean' }).notNull().default(false),
    status: text('status').notNull().default('complete'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('analyses_athlete_idx').on(t.athleteId), index('analyses_coach_idx').on(t.coachId)],
);

export const insights = sqliteTable(
  'insights',
  {
    id: text('id').primaryKey(),
    analysisId: text('analysis_id')
      .notNull()
      .references(() => analyses.id, { onDelete: 'cascade' }),
    source: text('source', { enum: ['llm', 'rules'] }).notNull(),
    provider: text('provider'),
    model: text('model'),
    promptVersion: text('prompt_version').notNull(),
    inputHash: text('input_hash').notNull(),
    outputJson: text('output_json').notNull(),
    fallbackReason: text('fallback_reason'),
    tokensIn: integer('tokens_in').notNull().default(0),
    tokensOut: integer('tokens_out').notNull().default(0),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('insights_analysis_idx').on(t.analysisId), index('insights_hash_idx').on(t.inputHash)],
);

export const referenceBands = sqliteTable(
  'reference_bands',
  {
    id: text('id').primaryKey(),
    metricKey: text('metric_key').notNull(),
    view: text('view', { enum: ['side', 'back'] }).notNull(),
    unit: text('unit'),
    source: text('source', { enum: ['verified', 'convention'] }),
    low: real('low').notNull(),
    high: real('high').notNull(),
    tolerance: real('tolerance').notNull(),
    paceSlope: real('pace_slope').notNull().default(0),
    evidenceWeight: real('evidence_weight').notNull().default(1),
    directionLow: text('direction_low').notNull().default(''),
    directionHigh: text('direction_high').notNull().default(''),
    explainWithin: text('explain_within').notNull().default(''),
    explainLow: text('explain_low').notNull().default(''),
    explainHigh: text('explain_high').notNull().default(''),
    updatedBy: text('updated_by'),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [uniqueIndex('bands_metric_view_idx').on(t.metricKey, t.view)],
);

export const drills = sqliteTable('drills', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  targetsJson: text('targets_json').notNull().default('[]'),
  level: text('level', { enum: ['all', 'intermediate', 'advanced'] }).notNull().default('all'),
  videoUrl: text('video_url'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
});

export const shareLinks = sqliteTable(
  'share_links',
  {
    id: text('id').primaryKey(),
    analysisId: text('analysis_id')
      .notNull()
      .references(() => analyses.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('share_analysis_idx').on(t.analysisId)],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
});

export const auditLog = sqliteTable('audit_log', {
  id: text('id').primaryKey(),
  actorId: text('actor_id'),
  action: text('action').notNull(),
  targetType: text('target_type'),
  targetId: text('target_id'),
  ip: text('ip'),
  /** a short note such as "Free → Premium" */
  detail: text('detail'),
  createdAt: integer('created_at').notNull(),
});

export const loginAttempts = sqliteTable(
  'login_attempts',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('login_attempts_key_idx').on(t.key)],
);
