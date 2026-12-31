# Product and system specification

## 1. Scope

A coach films a runner for 8–15 seconds (side view, later back view), the browser measures running form, and the app explains the result and tracks change over time. The same flow also covers one long jump or triple jump (`JUMPS.md`). Two roles: **admin** and **coach**. No public sign-up. Web app only.

Inspiration: Ochy (ochy.io). Ochy publishes no algorithms; this product is rebuilt from public science (see `ML_RESEARCH.md`, `SOURCES.md`). Do not copy Ochy's UI, text or exercises.

## 2. Architecture

```
Browser (React SPA)
  video file / camera
    -> decoder.ts        WebCodecs + mp4box.js; fallback requestVideoFrameCallback. Emits ImageBitmap + true timestamp.
    -> pose.worker.ts    MediaPipe Pose Landmarker (33 keypoints). GPU delegate, CPU fallback.
    -> @stridewise/biomech   smoothing -> normalise -> gait events -> metrics -> bands -> quality report
    -> report UI         skeleton overlay, band scales, history
  POST analysis JSON + compressed keypoints + keyframe JPEGs
        |
API server (Hono, Node)
  auth (sessions)  admin  athletes  analyses  insights (LLM proxy)  share
        |                         |
  SQLite (Drizzle)        S3-compatible storage (keyframes, opt-in video)
                                  |
                          LLM provider (OpenRouter | Gemini | Anthropic) — receives metrics JSON only
```

Principles: inference is client-side; the server is thin; the LLM never sees video and never produces numbers.

Browser support: WebAssembly + Web Workers required. WebGPU/WebGL optional (speed). WebCodecs optional (fallback provided). Test iPhone Safari early.

## 3. Repository layout

```
apps/web/src/
  routes/        login, change-password, athletes, athlete/:id, analyse, analyses/:id, analyses/:id/metric/:key, admin/*, share/:token
  video/decoder.ts
  workers/pose.worker.ts
  components/    AppNav, MobileTabBar, MetricCard, BandScale, SkeletonStage, KeyframeChips, QualityBadge,
                 FocusCard, SymmetryCard, TrendChart, FilmingGuide, ProgressPanel, DataTable, Field, Button, Chip
  styles/tokens.css   (copy of design/tokens.css)
apps/api/src/
  routes/        auth.ts admin.ts athletes.ts analyses.ts insights.ts share.ts
  db/schema.ts   db/client.ts
  auth/          sessions.ts password.ts middleware.ts ratelimit.ts
  llm/           provider.ts openrouter.ts gemini.ts anthropic.ts prompt.ts
  seed.ts
packages/biomech/src/
  keypoints.ts filters.ts normalise.ts events.ts angles.ts
  metrics/side.ts metrics/back.ts bands.ts quality.ts confidence.ts index.ts version.ts
  synth/gait.ts          synthetic gait generator for tests
packages/shared/src/
  schemas.ts (Zod: Athlete, Analysis, Metric, QualityReport, InsightInput, InsightOutput, auth bodies)
```

## 4. Data model (SQLite via Drizzle)

| Table | Columns |
| --- | --- |
| users | id, email (unique, lowercased), name, password_hash, role ('admin' \| 'coach'), is_active, must_change_password, created_by, created_at, last_login_at |
| sessions | id, user_id, token_hash, expires_at, created_at, user_agent |
| athletes | id, coach_id, name, height_cm, weight_kg, date_of_birth (nullable), typical_pace_s_per_km, goals, notes, consent_at, created_at, deleted_at |
| analyses | id, athlete_id, coach_id, view ('side' \| 'back'), surface ('treadmill' \| 'overground'), speed_kmh, fps, stride_count, engine_version, quality_json, metrics_json, keypoints_ref, keyframes_json, video_ref (nullable), status, created_at |
| insights | id, analysis_id, provider, model, prompt_version, input_hash, output_json, tokens_in, tokens_out, created_at |
| reference_bands | id, metric_key, view, low, high, tolerance, pace_slope, evidence_weight, direction_low, direction_high, explain_within, explain_low, explain_high, updated_by, updated_at |
| drills | id, title, description, targets_json (metric keys), level, video_url |
| share_links | id, analysis_id, token_hash, expires_at, created_at |
| settings | key, value_json (llm_provider, llm_model, vision_enabled) |
| audit_log | id, actor_id, action, target_type, target_id, ip, created_at |

## 5. API

All bodies and responses are Zod schemas in `packages/shared`. Cookie session auth. JSON errors `{ error: string }`.

| Method and path | Role | Purpose |
| --- | --- | --- |
| POST /api/auth/login | public | email + password -> session cookie. Rate limit 5 per 15 min per email+IP. |
| POST /api/auth/logout | user | delete session, clear cookie |
| GET /api/auth/me | user | current user |
| POST /api/auth/change-password | user | required when must_change_password |
| GET, POST /api/admin/users | admin | list, create coach (returns one-time password once) |
| PATCH /api/admin/users/:id | admin | deactivate / reactivate / reset password (kills sessions) |
| GET, PUT /api/admin/bands | admin | reference bands |
| GET, POST, PATCH /api/admin/drills | admin | drill library |
| GET, PUT /api/admin/settings | admin | LLM provider, model, vision toggle |
| GET, POST /api/athletes | coach | own athletes |
| GET, PATCH, DELETE /api/athletes/:id | coach (own) | athlete record (soft delete) |
| GET /api/athletes/:id/analyses | coach (own) | history |
| POST /api/analyses | coach | save metrics, quality, keypoints, keyframes |
| GET /api/analyses/:id | coach (own) | report |
| POST /api/analyses/:id/insights | coach (own) | generate or return cached insights |
| POST /api/analyses/:id/share | coach (own) | create expiring share link |
| GET /api/share/:token | public | read-only report, first name only |
| GET /api/bands | user | bands for the engine |

## 6. Auth flow

1. Admin enters coach name + email. Server creates user with random one-time password, `must_change_password = true`, returns the password once.
2. Login: verify Argon2id hash; create session (random 32-byte token, store SHA-256 hash, 14-day expiry); set `sid` cookie HttpOnly, Secure, SameSite=Lax.
3. First login forces password change (min 10 chars).
4. Middleware loads session + user on every request, checks expiry, `is_active`, role; scopes queries by `coach_id`.
5. Logout deletes the session. Deactivation deletes all of that user's sessions.
6. First admin created by `seed.ts` from `ADMIN_EMAIL` / `ADMIN_INITIAL_PASSWORD`.
7. Audit: login, logout, user create/deactivate/reset, admin viewing coach data.

## 7. Capture protocol (show in the analyse flow)

| Rule | Side view | Back view |
| --- | --- | --- |
| Camera | Square-on to the running line, hip height, 3–4 m away so the runner fills most of the frame height (the pose model card puts subjects beyond about 4 m out of scope; crop to the runner before inference if filmed from farther) | Directly behind, hip height |
| Movement | Fixed (tripod or resting) | Fixed |
| Frame rate | 60 fps minimum, 120–240 preferred | 60 fps |
| Length | 8–15 s, at least 6 strides in frame | 8–15 s |
| Framing | Whole body and both feet | Whole body and both feet |
| Scene | One person, even light, fitted clothing if possible | Same |

## 8. Quality gates (run before metrics; results stored in quality_json and shown in UI)

| Check | Method | On failure |
| --- | --- | --- |
| Frame rate | median of real frame timestamp deltas | < 50 fps: warn, timing metrics low confidence. < 25 fps: block |
| Person found | pose present in >= 90% of frames | block |
| Feet visible | heel+toe visibility >= threshold in >= 80% of frames | block foot metrics only |
| Camera angle | side view: projected shoulder width / torso length small; back view: large | warn, lower angle confidence |
| Camera shake | drift of estimated ground line / background across clip | warn |
| Stride count | valid gait cycles | < 4 warn, < 2 block |
| Multiple people | more than one pose | ask coach to pick |

## 9. Report contents

Header (athlete, date, view, surface, speed, fps, strides, quality badge) · skeleton stage with keyframe chips (foot strike, midstance, toe-off) and scrubber with event ticks · focus card (LLM, top 3 priorities) · metric cards with band scale, state word, direction, confidence · left/right symmetry · drills · per-metric detail screen (definition, diagram, why it matters, trend, how measured) · share · print.

## 10. Non-goals for v1

Rearfoot pronation (needs custom heel/Achilles keypoints), 3D kinematics, force or power estimates, native apps, payments, multi-organisation tenancy.

## 11. Privacy and safety

On-device processing by default; athlete consent tick-box with timestamp; guardian consent for under-18s; deletion removes analyses, keypoints, keyframes and video; coaching aid, not a medical device; no diagnosis wording.
