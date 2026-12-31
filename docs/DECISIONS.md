# Decisions

Choices the docs left open, and places where the build departs from `docs/ML.md` or the seeds. Newest at the bottom of each section.

## Platform and tooling

- **Repo root.** The app is built in the root of this build pack, so `docs/`, `design/` and `seed/` stay next to the code they describe. `starter/` is kept as the original reference; the working copies live in `apps/` and `packages/`.
- **Node 22.16+** (was 22.13; `statement.setReturnArrays`, used by the Drizzle bridge, arrived in 22.16). SQLite uses Node's built-in `node:sqlite` (`DatabaseSync`) behind Drizzle's `sqlite-proxy` driver. `better-sqlite3` had no prebuilt binary for the installed Node (24.x on Windows) and needs a C++ toolchain to build. `node:sqlite` needs no native build and runs anywhere Node 22.16+ runs. Migrations are generated with `drizzle-kit generate` and applied by a small migrator in `apps/api/src/db/migrate.ts`.
- **TypeScript 6.0.** TypeScript 7 (the native port) is the npm `latest`, but `typescript-eslint` supports `<6.1`. Pinned `~6.0.3`.
- **Zod 4** across shared, api and web.
- **Model download.** `pnpm fetch:models` runs `scripts/fetch-models.mjs`, a Node port of `fetch-models.sh` that works on Windows without bash. It fetches `lite` and `full` by default (`heavy` on request). The `.sh` is kept.
- **Storage.** `S3_*` blank means local files in `apps/api/data/files`. Storage sits behind a small `Storage` interface (`apps/api/src/storage.ts`). Only the local backend is implemented in v1. Adding an S3 backend is a drop-in, but it would add the AWS SDK, so it is left until someone needs it.
- **Keypoints transport.** The browser posts keypoints as JSON, rounded to 0.1 px, with visibility rounded to 0.01. The server gzips the JSON (`node:zlib`) into storage and stores the reference in `analyses.keypoints_ref`. Keyframes are posted as JPEG data URLs (at most three per view) and stored as files.
- **Test path without a camera.** The analyse flow and `/lab` accept a keypoints JSON file (the same format `/lab` downloads) in place of a video. The Playwright end-to-end test uses this, with a fixture from the synthetic gait generator, so CI does not need the pose model or a GPU. The real video path is the default in the UI.

## Biomechanics

- **Event detector.** Implements the ML_RESEARCH §2.4 structure: per-foot anchors at peak forward foot excursion (`ankle.x − midHip.x`), foot strike = descent arrest of the lowest foot point (first of heel or toe) inside a height gate, with a pelvis-velocity cross-check that lowers event quality on disagreement; toe-off = toe lift-off through a height threshold, cross-checked with peak knee extension. Heights are in body-relative units (fractions of leg length), so they do not depend on camera distance.
- **Event detector details that differ from the §2.4 sketch** (each was needed to pass the Phase 1 gate on noisy synthetic data, and each is a parameter in `DEFAULT_EVENT_CONFIG` to recalibrate in Phase 7):
  - *Arrest reference.* §2.4 fires when descent speed falls below 10% of the window's peak descent speed. With 2 px noise that crossing is nearly flat and jitters by ±10 ms per step. The detector now references the foot's descent speed as it enters the 4 cm gate (the final approach) and fires at 40% of it, where the velocity changes fastest. Per-step jitter fell to about ±5 ms.
  - *Filter lag correction.* A zero-lag filter still smears an abrupt foot arrest. `arrestLagS()` runs the same filter over an ideal "descend, then stop" signal and subtracts the measured delay, so the correction follows the cutoff and frame rate instead of being hand-tuned.
  - *Provisional `fsOffsetS = +7 ms`.* What remains is a constant offset from the shape of the final approach. It is fitted on the synthetic generator only. Phase 7 must refit it (and `toOffsetS`) on labelled clips.
  - *Arrest must hold for 20 ms*, and toe lift must stay above the threshold for 20 ms, so single-frame noise cannot trigger an event.
  - *Toe-off threshold* is `max(2 cm, 4 × filtered toe jitter)`. Jitter is estimated per keypoint from the second differences of the raw track (σ = 1.4826·MAD(Δ²)/√6). The threshold crossing is extrapolated back to ground level using the toe's upward speed, damped by 0.75 because the toe is still accelerating. §2.4 uses a fixed 3.5 cm (Patoz). That marker sits higher on the shoe than MediaPipe's foot-index point, so 2 cm is the starting value here.
  - *Steps whose stance runs past the end of the clip are dropped*, rather than falling back to knee extension.
- **Snapshot values at an event** (knee flexion and shank angle at foot strike) are read from the unfiltered (gap-filled, Hampel-cleaned) tracks. Every low-pass filter rounds off the sharp knee minimum near touchdown, by +3 to +6° at 8–12 Hz. The median over strides removes the jitter. The foot-strike angle uses the event-filtered tracks (12 Hz).
- **Synthetic generator realism.** Two generator changes moved it closer to published kinematics: the toe clears the ground at about 0.8 m/s after toe-off (it was creeping up at 0.3 m/s), and the swing foot retracts toward ground speed at touchdown with the heel landing at 0.6 m/s, so the knee is near its most extended at contact instead of making a sharp V.
- **Filter.** Zero-lag Butterworth. Default cutoff 8 Hz for angles; event signals are filtered at `min(12, fs/5)` Hz (ML_RESEARCH §2.4 step 3). The cutoff is an option to `analyse()`.
- **Foot strike angle** is the heel→toe line against the ground line at foot strike, minus the same foot's angle at midstance (foot flat). This removes the keypoint-geometry offset (ML_RESEARCH §4.7). Classes use Altman & Davis cut-offs: < −1.6° forefoot, −1.6° to 8.0° midfoot, > 8.0° rearfoot.
- **Pelvic drop** uses the peak during stance (ML_RESEARCH §4.16) rather than the value at midstance (ML.md).
- **Cadence** = 60 000 / mean step time (ML_RESEARCH §2.4 "Derived quantities") rather than median. Both agree on clean data; the mean matches the lab definition.
- **Trunk lean** keeps the ML.md definition (mean over the stride). The verified research values are for lean *at foot strike* and *peak in stance*, which are different quantities, so the trunk-lean band stays the starter convention and is marked `convention`.
- **Speed** for overground clips is estimated from midHip horizontal velocity scaled by athlete height. For treadmill clips the coach enters the speed.

## Reference bands

ML_RESEARCH §4.16 gives `mean`, `sd`, reference speed and speed slope. These are converted onto the existing `low / high / tolerance / pace_slope` columns, so the data model is unchanged:

- `low = mean − sd`, `high = mean + sd`, `tolerance = sd`. That reproduces the research banding: within for |z| ≤ 1, close for 1 < |z| ≤ 2, outside beyond.
- `sd` is widened in quadrature by the 2D method's measurement error, as §4.16 recommends.
- Values are shifted to the 10 km/h reference that `pace_slope` uses, and `pace_slope` is converted from per m/s to per km/h.
- One-sided ("lower is better") metrics get `low = 0` and an empty low-side explanation.
- Each band carries `source: verified | convention` (shown in the admin band editor).

| metric | research | stored (10 km/h) | note |
| --- | --- | --- | --- |
| cadence | 171.4 ± 10.5 spm at 12.6 km/h, +10 spm per m/s | 164.2 ± 10.5 → [154, 175], tol 10.5, slope 2.8/km/h | verified (S54) |
| ground_contact_time | 250.3 ± 20.7 ms at 11 km/h, −12.7 ms per km/h | 263 ± 25.6 (20.7 ⊕ 15 ms error) → [237, 289], tol 25.6, slope −12.7 | verified (S34) |
| vertical_oscillation | 8.7 ± 1.3 cm, lower better | [0, 10.0], tol 1.6 (1.3 ⊕ 1 cm) | verified (S45); pelvis reads higher than COM |
| knee_flexion_contact | 17.8 ± 4.0 (lab A) and 10.2 ± 4.8 (lab B) | pooled 14 ± 5.8 → [8, 20], tol 6 | verified (S45, S47), pooled across labs |
| knee_flexion_stance_peak | 46.3 ± 4.5 at 10.4 km/h | 46 ± 6 (4.5 ⊕ 4° 2D error) → [40, 52], tol 6 | verified (S45) |
| pelvic_drop | 3.7 ± 1.9, lower better | [0, 5.6], tol 2.5 | verified (S47); 2D measurability is weak, starts at low confidence |
| overstride_shank_angle | no verified mean | starter [0, 10], tol 3 | convention |
| trunk_lean | (different definition) | starter [3, 10], tol 2 | convention |
| hip_extension_toeoff | ~10° illustrative | starter [10, 20], tol 4 | convention |
| arm_carriage, knee_alignment, lateral_trunk_lean, step_width | none verified | starter values | convention |

The reference bands are starting defaults, not clinical cut-offs. Have a physiotherapist or biomechanist review them before launch.

## Product

- **Phase stops.** The kickoff prompt asks to stop after each phase. The project owner asked for an uninterrupted end-to-end build, so each phase ends with a summary in `PROGRESS.md` and work continues.
- **Share links** expire after 14 days by default (the coach can pick 1, 7, 14 or 30 days). The shared page shows the athlete's first name only.
- **Keyframes.** For each view, three keyframes are captured from the analysed video: foot strike, midstance and toe-off of the median-quality stride. The report reopens from these keyframes and the stored keypoints, with no video needed.
- **Known generator limit.** At toe-off the synthetic thigh is close to vertical (the IK knee bends forward a lot), so synthetic clips read about −4° of hip extension and get flagged "short push". The engine measures the generator's geometry correctly; real runners show about 10° (ML_RESEARCH §4.10). Hip extension is not part of the Phase 1 gate.

## API and server

- **Database.** `node:sqlite` `DatabaseSync` behind Drizzle's `sqlite-proxy` driver (`apps/api/src/db/client.ts`), with `setReturnArrays(true)` so joined columns with the same name cannot collide. Foreign keys are on; WAL for file databases. The schema lives in `src/db/schema.ts`; `drizzle-kit generate` writes SQL to `apps/api/drizzle/`. `src/db/migrate.ts` applies each file once, in a transaction, and tracks it in `__migrations`. The server and the seed both migrate on start.
- **Extra columns beyond SPEC §4:** `users.password_changed_at`; `athletes.guardian_consent_at`; `analyses.prompt_version` (set when an insight is generated), `result_json` (events, priorities, blocked, scale), `keep_video`; `insights.source` and `fallback_reason`; `drills.active`; `reference_bands.unit` and `source`. Added table `login_attempts` for the failed-login limiter, so limits survive restarts.
- **Admins are not coaches.** `/api/athletes*` and `/api/analyses*` return 403 for admins. This keeps every coach query a simple `coach_id = me` filter. Admin "viewing coach data" is therefore not possible in v1, so there is nothing of that kind to audit.
- **Password gate.** While `must_change_password` is set (true for new coaches, resets, and the seeded admin), every route except `/auth/me`, `/auth/logout` and `/auth/change-password` returns 403 "Change your password to continue". Changing the password deletes the user's other sessions.
- **One-time passwords** are 16 characters in four groups with no look-alike characters (`k7Qm-xP4r-W2nz-Hc9t`). They are returned once and never logged.
- **Login timing.** An unknown email still runs one Argon2id verify against a dummy hash, and the error message is the same as for a wrong password.
- **Rate limit.** 5 failures per 15 minutes per (email, IP), keyed by a SHA-256 of both. A success clears the counter. The IP is read from `X-Forwarded-For` only when `TRUST_PROXY=1`.
- **CSRF.** Mutating `/api` requests must be `application/json` (415 otherwise; the raw video upload is exempt). A present `Origin` header must equal `WEB_ORIGIN` or the request's own host (403 otherwise). This is on top of the SameSite=Lax cookie.
- **Security headers.** `hono/secure-headers` with a self-only CSP that allows `wasm-unsafe-eval` and blob workers, which MediaPipe needs.
- **Athlete deletion** hard-deletes their analyses, insights, share links and stored files. It soft-deletes the athlete row and blanks the personal fields (name becomes "Deleted athlete"; notes, goals, date of birth and weight are cleared).
- **Under-18 rule.** Age is computed from `date_of_birth`. Under 18 requires `guardianConsent: true`, and `guardian_consent_at` is recorded.
- **Insights cache key** = SHA-256(input JSON + `PROMPT_VERSION` + provider + model). A cached `llm` record is always reused. A cached `rules` record is reused only while no provider or model is configured, so adding a key later produces a real LLM insight. Every stored output is parsed with `insightOutput` first, so invalid output can never reach the table.
- **Retry.** One retry. The second request carries the Zod and `checkInsight` problems in a "your previous reply was rejected" note. A transport error retries once with no note.
- **Default Anthropic model** when none is set: `claude-sonnet-5-5`. OpenRouter and Gemini need a model set in Admin › AI settings, otherwise the rule-based text is used.
- **Keyframes** must be real JPEGs (magic bytes checked), at most 6 per analysis. JSON bodies are capped at 25 MB; video uploads at 300 MB (streamed to disk and cut off at the limit).
- **Share links**: the token is 32 random bytes, and only its SHA-256 is stored. Links last 1, 7, 14 (default) or 30 days. The payload omits athlete id, full name, notes, goals and date of birth, and is sent `no-store` and `noindex`. Deleting the analysis or the athlete kills the link.
- **Static hosting.** With `WEB_DIST` set, the API serves the Vite build, with SPA fallback to `index.html` for non-`/api` paths. One container serves everything (`apps/api/Dockerfile`, Node 24 slim).
- **`app` export.** `src/app.ts` exports `createApp(deps)`, `createDeps(overrides)` and a lazy `getApp()` rather than an eagerly built `app`, so importing the module never opens the production database.

## Web app

- **Pose worker.** MediaPipe’s loader calls `importScripts`, which ES-module workers lack. In dev the worker is a module with a small synchronous-XHR `importScripts` shim. Production builds it as a classic IIFE worker (`worker.format: 'iife'` plus `{ type: 'classic' }`), so no eval is needed under the API’s CSP. If the worker cannot start, inference falls back to the main thread, yielding between frames.
- **Two poses.** The worker asks for up to two poses. The engine follows the runner (nearest to the previous frame, else the tallest) and counts frames with a second sizeable person for the multiple-people check. The UI warns rather than asking the coach to pick a person.
- **Keyframe stills** are captured after analysis by seeking a `<video>` element to the three keyframe timestamps, at the analysed frame size. When the source is a keypoints file, the stills are the skeleton drawn on the dark stage.
- **Decoder fallback** for files mp4box/WebCodecs cannot handle (WebM, unsupported codecs): the `<video>` element is stepped frame by frame, with the frame rate measured by `requestVideoFrameCallback`. Slower, but frame-accurate.
- **Insights load on first open** of a report (POST, then cached server-side). Coaches never trigger the LLM by accident on list screens.
- **Lab and labelling tools** (`/lab`, `/lab/label`) work without an account and save nothing to the server. They use the default reference ranges unless a coach is signed in.
- **Fonts** are OFL-1.1 (see LICENSES.md). They are named by the design brief, and OFL is a permissive font licence.
- **Analysis length cap.** Only the first 20 s of a clip are analysed (the protocol asks for 8–15 s). `/lab` has a "seconds to analyse" field. A 70 s clip otherwise ran for over an hour on a machine without GPU inference.

## Ochy techniques, no trained models (2026-11-25)

The project owner asked for a system built from Ochy's published techniques and research, with no model training.

- **No trained models.** The only neural network is Google's pretrained MediaPipe Pose Landmarker, used as published. The v2 1D-CNN/LSTM event detector in ML.md is dropped. Accuracy improves by recalibrating rule thresholds and offsets on labelled clips.
- **Ochy's published event method** (white paper, May 2025) is implemented as `eventMethod: 'ochy'`: median filter then 4 Hz Butterworth; foot strike = peak downward pelvis velocity minus 15 ms (Milner & Paquette 2015), with the foot furthest forward at that moment; toe-off = peak knee extension after the stance flexion peak (Fellin 2010). It is selectable in `/lab` and recorded on the result.
- **Default stays the Stridewise detector** (ML_RESEARCH §2.4), which uses the same two Ochy-cited heuristics as cross-checks. On the synthetic grid both get cadence within 0.25 spm. Contact-time MAE is 5–10 ms for the default against about 28 ms for the published method, which matches the 30 ms MAE Ochy reports. Revisit on labelled real clips with `pnpm compare`.
- **Ochy report items added:** swing time (validated in Ochy's paper), back knee at landing (Ochy's "back leg angle"), head position (Ochy's "head angle"), running style (Bounce/Hop/Push/Stick/Sit, after van Oeveren 2021, the taxonomy Ochy uses), an overall form score with per-area scores, and knee/hip/elbow curves over the cycle with left and right overlaid.
- **Running style** z-scores cadence against the pace-shifted cadence band and duty factor against a speed-matched reference (0.41 at 2.3 m/s falling to 0.36 at 3.3 m/s, sd 0.03). Push if both |z| < 0.5, otherwise the quadrant. ML_RESEARCH marks the exact boundaries as unverified, so it is descriptive only and never scored.
- **Form score.** Ochy publishes no formula, so this one is ours. Per metric: within = 100, close = 100 down to 50 across one tolerance, outside = 50 down to 0 across two more. Weights are evidence weight × confidence factor. Areas: landing, legs, posture, rhythm and bounce, arms, hips and knees.
- **Walking guard (pelvis phase).** A running tool must not report on walking. The first version (both feet within 4 cm of the ground in over 15% of frames) failed on real video in both directions: it passed a real walking clip (4%, because of far-foot dropouts and 1.5 cm toe jitter) and blocked two real runners (23% and 31% against 6% and 0% from markers). It was replaced by a pelvis-phase test that needs only hips and ankles. In running the pelvis is lowest when the feet pass each other; in walking it is highest. The test is the correlation of detrended pelvis height with the horizontal ankle gap; below +0.1 is walking. On real phone keypoints (Zenodo 19720803) the 6 runners scored +0.32 to +0.88 and all 12 walking trials −0.11 to −0.82, so 12 of 12 walks are refused and 6 of 6 runs accepted. The synthetic generator cannot produce a realistic walk (its pelvis is running-like), so this guard is tested on real fixtures only.
- **Cadence from pelvis-based steps.** On the same real data, cadence from Ochy's pelvis-based steps (Milner & Paquette) matched OptiTrack marker cadence with MAE 0.37 spm (max 1.6) against 0.79 spm (max 2.7) for foot-based steps. Phone foot keypoints are the noisiest. Cadence and step length therefore come from pelvis-based steps whichever method is chosen; contact, flight and swing timing come from the selected detector.
- `ENGINE_VERSION` 1.2.0 (cadence source changed; 1.1.0 added the Ochy outputs).


## Claude model selection (2026-11-25)

- Admin › AI settings: with Anthropic as the provider, the model is a dropdown of current Claude models (Opus 5.5 default, Sonnet 5.5, Haiku 5.5, Fable 5.2, and the previous Opus 5 / Sonnet 5 / Haiku 4.5) plus "Other" to type any model ID. The list lives in `packages/shared/src/llmModels.ts`. Mythos is left out (verified organizations only).
- The Anthropic adapter now uses the official SDK (`@anthropic-ai/sdk`, Apache-2.0) with structured outputs (`betaZodOutputFormat` on the insight schema). It sends no `temperature`: current Claude models reject sampling parameters, which made the old raw-HTTP adapter fail every call and silently fall back to rules. Effort is `medium` where supported. On Opus 5.5 / Opus 5 / Sonnet 5.5 / Fable it sends the server-side refusal fallback (`fallbacks: "default"`); Haiku has none. A refusal that still stands counts as a failure, so the rule-based notes are used. SDK retries are off because the insights service retries once with the validation errors.
- Default Anthropic model changed from `claude-sonnet-5-5` to `claude-opus-5-5`.
- The model field refuses values that look like API keys (`sk-…`, `AIza…`). Keys go only in the server `.env`.
- **API keys in the admin UI.** Admins can save, test and remove a key per provider in Admin › AI settings. Keys are write-only: responses carry only `{set, source: app|env, last4}`. They are stored AES-256-GCM encrypted in the `settings` table (`api_key:<provider>`). The encryption key is `SETTINGS_SECRET` or a random `apps/api/data/secret.key` (gitignored and dockerignored; back it up separately from the database). A saved key wins over `.env`; removing it falls back to `.env`; a key that cannot be decrypted is logged and falls back too. "Test" uses free lookups (Anthropic `models.retrieve`, OpenRouter `/key`, Gemini model list). Setting and removing are audited without the value.
- **Coaching notes are written once per analysis (2026-11-25).** The first request writes the notes (AI, or rule-based if the AI is unavailable) and stores one record. Every later request, including every report open, returns the stored record without calling the AI. Changing the model, drills or key never rewrites notes. Concurrent requests share one generation (single-flight per analysis). The only rewrite is an explicit "Try AI-written notes" on rule-based notes (`regenerate: true`), which replaces them and keeps one record. AI-written notes are never regenerated. Before this change, a configured but failing provider was called again on every report open, and changes to the input hash caused rewrites.

## Force-plate validation and default event method (2026-11-26)

- **Data.** Fukuchi, Fukuchi & Duarte 2017 (PeerJ 5:e3298, figshare 4543435, CC BY 4.0): 6 runners × 3 treadmill speeds (9, 12.6, 16.2 km/h), 30 s each, markers at 150 Hz and vertical GRF at 300 Hz. Knee, ankle and hip joint centres come from the static trial and are carried by the thigh/shank marker clusters (Kabsch fit). They are projected to a side camera (0.35 px/mm, 2 px noise) at 60 and 150 fps in the 33-point layout. Truth: contact = Fz > 20 N; foot strike angle = heel→toe angle at contact minus standing (Altman & Davis). Converter: `sample-clips/fukuchi/convert.py` (outside the repo); two 15 s excerpts are fixtures.
- **What this tests and what it does not.** It tests the event and angle logic on real foot, knee and pelvis motion against force plates. It does not test MediaPipe error on real video (markers are cleaner than pose keypoints). It does not test trunk metrics (there are no upper-body markers). Two of 18 trials have long marker gaps and are refused by the visibility gate, which is correct.
- **Result before calibration** (16 trials): cadence MAE 0.05 spm for both methods. Contact time MAE was 19–20 ms per trial for the Ochy method and 19–22 ms for the foot-height method. Event timing MAE: Ochy strike 9 ms and toe-off 13 ms; foot-height strike 27–29 ms (bias −14 ms) and toe-off 18–20 ms (bias −17 to −19 ms). Foot strike angle MAE 2–3.4°, with 14/16 trials in the right strike class.
- **Speed calibration.** Ochy residual bias drifts with speed: strike ≈ +0.6 − 3.1·(v−12.6) ms and toe-off ≈ +2.2 + 3.5·(v−12.6) ms. Applied in `OCHY_CONFIG`, clamped to 8–18 km/h, using the athlete's entered speed or the speed estimated from hip travel (treadmill clips fall back to the reference offsets). Leave-one-runner-out contact-time MAE drops from 20 to 14 ms at 60 fps, and from 19 to 14 ms at 150 fps. In-sample after calibration: 11.7 ms per trial, 12.6–13.2 ms per step, strike MAE 6 ms, toe-off MAE 9 ms. The 60 fps target (< 25 ms) is met; the 120 fps target (< 15 ms) is at the edge.
- **Default changed to the Ochy method** (pelvis-velocity strike, peak-knee-extension toe-off). It was more accurate on real runners, while the foot-height detector only wins on the synthetic generator, whose pelvis and knee are not realistic. Synthetic timing tests now pin `eventMethod: 'stridewise'` explicitly. `ENGINE_VERSION` 1.3.0.
- **Real smartphone keypoints (pose-model error included).** Zenodo 19720803 (CC BY 4.0): 6 people on a treadmill at about 7.7 km/h, side-view phone keypoints at 30 fps, recorded at the same time as OptiTrack at 120 Hz. The dataset has no force plates, so truth comes from a marker-only rule that was checked against the Fukuchi force plates first. Strike = foot starts moving at belt speed, minus 6 ms. Toe-off = toe 18 mm above its stance low. Its contact time is within ±6 ms of the force plate at 9, 12.6 and 16.2 km/h (`scripts/validation/`). The belt runs diagonally in the lab, so velocities are projected on the main heel-motion axis and the belt speed is read from the data (2.08–2.18 m/s).
- **Result on real phone keypoints, default method:** contact-time MAE 26 ms over 48 app-length 15 s clips, and 28 ms over the 6 full 2-minute trials. Errors run from −39 to +37 ms per person, with no consistent sign, so no further calibration was applied. This matches Ochy's published 30 ms (at 60 Hz). At 30 fps a frame is 33 ms, and the engine already marks contact time as low confidence below 50 fps. Foot strike angle cannot be tested on this data, because COCO-17 has no heel or toe points.
- **Walking guard note:** two of the 8 km/h trials (04, 08) have contact longer than a step, meaning double support, so they are fast walking at the walk–run transition. The guard did not refuse them (pelvis-phase score 0.43 and 0.61). They were kept in the contact-time numbers; refusing them would need more borderline examples than two. A borderline warning was tested and rejected. On 15 s clips, the walkers' scores fall inside the runners' ranges. Engine duty factor (contact ÷ step time): walkers 0.91–1.01, runners 0.84–1.04. Pelvis-phase score: walkers 0.40–0.62, runners 0.25–0.91. Any threshold that flags the walkers also flags real runners (subjects 02, 05, 06), so the guard stays as it is. It still refuses ordinary walking (12 of 12 at 2–5 km/h). Running at the walk–run transition speed is a known limit.
- **Still open:** phone video at 60 fps or more, with force plates or hand-labelled events (`/lab/label` + `pnpm compare`), to confirm the 60/120 fps targets with pose error included.

## Coaching notes prompt 1.1.0: plain-language summary, goals and coach notes (2026-11-26)

- **Two new output fields.**
  - `simple_explanation`: 4–6 sentences for the athlete, in everyday words, with no metric names or numbers. The server rejects digits in it.
  - `goal_link`: how the top focus serves the athlete's goal. It must be empty when there is no goal.
  - The rule-based fallback writes both from templates.
- **Coach notes now reach the AI.** This was requested by the owner, and it reverses the earlier "notes are never sent" rule.
  - Before sending, `redactNotes` swaps the athlete's name parts for "the athlete" and removes emails, phone numbers and links. The text is capped at 500 characters.
  - The athlete form hint now says this.
  - Shared reports still omit goals and notes: the share route blanks `goal_link`, and the prompt keeps `simple_explanation` to general words like "your race".
- **Stored 1.0.0 notes still read.** `storedInsightOutput` fills the new fields with empty strings.
  - The one-time `regenerate` request now also rewrites notes from an older prompt version, so a coach can add the summary with one click.
  - Current AI notes are still never rewritten.
- **Bug found while testing with real Claude calls.** Haiku's notes were failing the number check every time because they advised "re-film at 60 fps", and 60 is not in the input. So reports silently fell back to rule-based notes. Filming-advice frame rates (30, 60, 120, 240) are now allowed. Real Haiku generations now pass on all five local analyses.

## Overlay look (2026-11-26)

- The default overlay is now a soft "body" figure, not a stick wireframe.
  - Limbs are tapered translucent capsules with a bright glowing edge.
  - The trunk is a rounded shape with a spine line, and the head a light disc.
  - Joint dots appear only at hip, knee and ankle.
  - The far leg is a chalk ghost.
- Optional layers: a 0.4 s foot path, a glow under the foot on the ground (from the engine's events), and two-tone angle chips placed clear of the body.
- The report has controls: Body / Lines / Video only, Angles, and Foot path, plus a legend.
  - The precise stick figure ("Lines") stays available, and the labelling page always uses it.
- **Display-only smoothing.** `smoothAt` is a centred, visibility-weighted binomial over about ±25 ms, with no lag. It removes jitter from the drawing. The live preview uses a light exponential blend. Measurements never use either.

## Designed PDF report with five templates (2026-11-26)

- "Download PDF" replaces "Print" on the coach report and the shared report. The browser builds a **vector PDF** with pdf-lib (MIT) and @pdf-lib/fontkit (MIT). It is not a snapshot of the web page.
  - It embeds the app's own fonts (IBM Plex Sans and Mono, Barlow Condensed).
  - Colours come from the design tokens.
  - Only the three key-moment photos are images. They are redrawn with the body overlay, cropped around the runner and saved as JPEG.
  - Nothing is uploaded.
- **Five designs:**
  - Trackside: light pages with an ink cover band.
  - Night session: dark pages with a hero photo.
  - Editorial: white magazine layout with a giant score numeral and a pull-quote cue.
  - Coach card: a dense tile dashboard.
  - Lanes: an athletics-track motif.
  - Each report picks one at random. The coach can also choose one.
  - All five share the same chart blocks, so the measurements read the same in every design. Every chart carries a small key, and state is always colour plus a word.
- **Privacy:** first name only, with no goals and no coach notes, matching the share-link rules.
- **Fonts:** @pdf-lib/fontkit cannot read WOFF in the browser, so `pdf/woff.ts` converts WOFF to SFNT with the built-in `DecompressionStream`. The embedded fonts are Latin subsets, and `clean()` maps or drops characters outside that set so AI text can never break an export.
- **Bundle size:** the PDF code (about 515 kB gzip, mostly fontkit) is a separate chunk that loads only when a PDF is requested.
- **Chart keys in the app:** band scales, trend charts, score bars and joint curves now each have a small key.

## Deleting deactivated accounts; server-chosen PDF design; report playback (2026-11-26)

- **Deleting accounts:** `DELETE /api/admin/users/:id`, admin only.
  - It works only on accounts that are already deactivated (409 otherwise), and never on your own (400).
  - It removes everything the coach owned: analyses and their files (keypoints, keyframes, video), insights and share links (these cascade), athletes, and sessions. Then it removes the account itself and writes `user_delete` to the audit log.
  - The admin page shows "Delete account" on deactivated rows, behind a confirmation that spells out what will be lost.
- **PDF design:** coaches no longer choose. `GET /api/analyses/:id/pdf-design` (coach-scoped, so other coaches get 404) and `GET /api/share/:token/pdf-design` return one of `PDF_TEMPLATES`, picked at random with `crypto.randomInt` for each download. The browser draws whichever design the server returns.
- **Report playback:**
  - Play/Pause plays the saved video with the overlay following it frame by frame (`requestVideoFrameCallback` where available). It loops over the analysed part of the clip.
  - Speeds are 1×, ½× and ¼×. Without a saved video it steps through the keypoints in real time.
  - Scrubbing or picking a key moment pauses playback, and playback starts from the frame on screen.

## Vision check and installable app (2026-11-27)

- **Vision check (prompt 1.2.0).** The admin switch was saved but unused until now.
  - When it is on, the three stored key-moment JPEGs (foot strike, midstance, toe-off) go to the provider with the numbers. Only those stills are sent, never the video, and only when the switch is on (CLAUDE.md "Do not").
  - Supported on Anthropic (image blocks), Gemini (`inlineData`) and OpenRouter (`image_url`).
  - The input gains `key_moments` so the model knows which photo is which, and the cache hash changes with it.
  - Output gains `visual_notes` (up to 3). These are refused when no photos were sent, and they go through the same number check, so the AI cannot read an angle off a photo.
  - The prompt forbids estimating numbers, contradicting the measures, or commenting on body shape, looks or identity.
  - Notes stored before 1.2.0 read with `visual_notes: []`.
  - Verified with one real Claude Haiku call on a stored analysis: three photos, about 8.5k input tokens, two sensible notes, checks passed.
- **Anthropic adapter:** a reply that breaks a limit structured outputs don't enforce (such as string length) is now handed back to the insights service. The retry then lists the exact problems; before, it was treated as "provider unreachable" and retried blind.
- **Installable app (web-only, per CLAUDE.md rule 1).**
  - Manifest: standalone display, chalk theme, icons including a maskable one. The icon is drawn from the tokens: a volt "S" with a stride bar on the ink stage, with lane lines behind.
  - iOS home-screen tags.
  - Service worker `public/sw.js`, registered in production only:
    - never touches `/api`;
    - pages are network-first with the cached shell as the offline fallback;
    - hashed assets, models, icons and fonts are cache-first;
    - the shell, its linked assets and the Latin font files are precached at install;
    - `ignoreVary` is used because module scripts are CORS requests and the server sends `Vary: Origin`.
  - `/sw.js` is served `no-cache`.
  - Install card in the coach app: Android uses `beforeinstallprompt`, iPhone shows "Share, then Add to Home Screen". It hides when installed or for 30 days after "Not now"; that preference is kept in localStorage and is not auth.
  - Chrome reports no installability errors on the production build.
  - Offline, the app opens to its shell; only the live session call needs the network.
  - Install and the service worker need HTTPS (or localhost), so plain `http://<LAN IP>` won't offer install. The Oracle deployment is HTTPS.

## Processing screen and wording (2026-11-27)

- **Wording.** User-facing copy no longer says where the analysis runs. Removed: "Analysing on this device", "The video stays on this device", "analysed on this device / in your browser / on your device", and "Record with this device". The "Pose model" option is now "Detail".
  - Technical errors from the decoder or pose worker are mapped to plain messages that say what to do. The raw message goes to the console.
- **One processing flow, one screen.** Steps:
  1. Getting ready
  2. Tracking the runner
  3. Measuring the stride
  4. Picking the key moments
  5. Building the report
  6. Storing the video (only when "keep video" is on)
  7. Report ready
- **How the screen behaves:**
  - One overall bar, weighted by how long each step takes. The fill is transform-only, for smoothness. A sheen runs only while working. Step boundaries are marked.
  - A large percentage and an honest time line: seconds left while tracking, "A few seconds" while getting ready, "Almost there" near the end.
  - Steps without a frame count creep forward (capped at 90% of the step), so the bar never looks stuck.
  - The step list shows done, active (spinner) and waiting.
  - A rotating "While you wait" line explains what is measured.
  - The video upload reports real progress (XHR upload events).
  - A brief "Report ready" check, then the report opens.
- **Managing the process:**
  - Screen Wake Lock while running, taken again after returning to the app.
  - A "Welcome back" note if the app was in the background, where browsers slow the work down.
  - `beforeunload` confirmation while running.
  - Progress shown in the tab title.
  - Cancel offered only while it can still stop the work.
  - Reduced motion: no sheen, pulse or slide.

## Username sign-in (2026-11-27, owner request)

- Every account has a unique, lowercase username (3–32 characters: letters, digits, `.`, `-`, `_`). It is required when an admin creates a coach.
- Email is now optional: unique when set, and needed only for contact and recovery.
- The sign-in field is "Username or email": a value containing "@" is matched against email, anything else against username. The API accepts `login`, and still accepts `email` from older clients.
- Migration `0001_username.sql` rebuilds `users`, because SQLite cannot drop NOT NULL in place. Existing accounts take the part of their email before "@"; a clash adds 4 id characters. An account whose "email" was not an address (the seeded `admin`) keeps it as its username, with email empty.
- The runner turns foreign keys off around migrations marked `-- disable-foreign-keys` and runs `foreign_key_check` before commit. Checked on a copy of the live database: accounts mapped to admin, test and qa.coach; athletes, analyses and sessions unchanged.
- Changing a username or email on the Account page needs the current password. Seeding takes `ADMIN_USERNAME`; `reset-admin` accepts a username or an email.

## UX rebuild (branch ux-rebuild, 2026-11-26)

Built from `stridewise-ux-rebuild-pack/` (PROMPT.md, REBUILD_SPEC.md, COMPONENTS.md, design/screens-v2). The full plan and the spec-to-code mapping are in `docs/UX_REBUILD_PLAN.md`.

- **Three levels.**
  - Squad (`/athletes`): grouped list, search, filter chips, a status word per athlete.
  - Athlete (`/athletes/:id`): what they are working on, and their runs with a form score.
  - Run (`/analyses/:id/{summary,measures,video,drills}`): one tab per question. Old report URLs redirect to `/summary`, and `#drills` goes to the Drills tab.
- **Athlete status** is computed on the server from the last two runs of the same view: new, first run, improving, no change or slipping. A change counts only when it moves a priority measure by at least one tolerance step. "Retest due" means 28 days since the last run.
- **Desktop workspace** (1024 px and up): athletes, runs and the open run side by side, on the same URLs, so links stay shareable. The empty states carry the page's `main` landmark.
- **Athlete's shared page** (screen F):
  - The share API now returns an athlete-only payload: first names, date, one focus in plain words, up to three drills, progress against the previous run of the same view, and scored measures as value and state.
  - It never contains a surname, notes, ideal ranges, confidence, priorities or the engine version, and a test checks that.
  - Drill ticks are kept in that browser's `localStorage` (not auth data; private mode falls back to the visit). The shared page no longer offers the PDF.
- **Admin** (screen G):
  - The account list adds athlete and run counts per coach (counts only), filters for Active / Awaiting first login / Deactivated, and stacked cards under 768 px.
  - Reference ranges are one row per measure, each with its own edit panel showing Save, Reset to default, and who changed it last and when.
  - On phones the admin sections use the TabBar.
- **New analysis:**
  - Step 1 is "Who and how". Step 2 is "The video": the filming guide first on phones, then a consent reminder.
  - "More options" holds Detail, Keep the video and Import a keypoints file.
- **Run report:** each tab is wrapped in its own error boundary, so one failing section leaves the header and the other tabs working, and the error is reported to Activity.
- **Layout rules are tested:** Playwright visits every coach, athlete, public and admin route at 390 and 1280 px and fails on sideways scroll, text under 13 px, or a control under 44 px. Links inside a sentence are exempt, as WCAG 2.5.8 allows.

## Hosting on the BookMyHost server beside the CRMS (2026-11-30, owner request)

- **Folder and address (owner's choice):**
  - It installs into `/stridewise`, the folder the owner made; `STRIDEWISE_BASE` overrides that on the first install. Every script finds the folder from `STRIDEWISE_ROOT` in the settings.
  - With no domain yet, the address is `<server-ip>.sslip.io`, so HTTPS works without DNS.
  - Running the installer again with `DOMAIN=` swaps the address: the settings and the marked Caddy block are updated, with the same validate-or-restore step.
- **Same server, kept apart:**
  - Stridewise lives in `/stridewise`, under its own `stridewise` user and `stridewise` service.
  - It listens on 127.0.0.1:8790; the CRMS uses 8787.
  - It has its own address in the existing Caddy, as one marked block. The installer validates the whole Caddyfile before reloading and restores it on any failure.
  - No Docker, matching the CRMS setup.
- **Release, not a checkout:**
  - `scripts/build-release.mjs` bundles the API with esbuild into plain ESM (`server.mjs`, `seed.mjs`, `reset-admin.mjs`) and packs it with the web build, the migrations and the seed files.
  - The server needs only Node and npm, which installs the one native package, `@node-rs/argon2`, for Linux. There is no pnpm, no tsx and no build step on the shared machine.
  - The repo has no remote, so the tarball is copied with `scp`.
- **Paths:** `STRIDEWISE_ROOT` points the API at the release folder for migrations, seed files and the web build. Without it, the repo layout applies unchanged. `HOST` sets the listen address. The secret key file now sits next to the database, which is the same place as before in the repo.
- **Seeding:** the first admin can be created with a username alone (`ADMIN_USERNAME`); email stays optional.
- **Node 22.16+**, because the Drizzle bridge uses `statement.setReturnArrays`, which arrived in 22.16.
- **Memory:** systemd caps the service at 768 MB, next to the CRMS's 3 GB on a 4 GB machine. The server work is light because pose estimation runs in the browser.
- **Releases:** each update keeps the last three releases, takes a `predeploy` backup first, and switches back by itself if the new release fails its health check.
- **Backups:**
  - Local tarballs: 14 days of nightly copies and the last 5 predeploy copies.
  - Optional restic copies to the CRMS's BookMyHost bucket, using its keys but a separate repository folder and password.
  - The settings file is included in backups, because `SETTINGS_SECRET` is needed to read saved AI keys.
- **Assets:** fingerprinted files under `/assets` are cached for a year.
- **Tested:**
  - The full e2e suite passes against the bundled release (`E2E_RELEASE=release/stridewise pnpm e2e`).
  - A production-mode smoke run checked username sign-in, headers, caching, the model file, a localhost-only listener and `reset-admin`.
  - Not run on the real server yet.

## Plans: Free, Premium and Ultra (2026-11-30, owner request; built)

The design is in `docs/PLANS_DESIGN.md`, and the owner accepted all its proposals.

- **What a plan controls:** only the number of AI notes tries a month. Analyses are never counted.
- **Default numbers:** Free 10, Premium 60, Ultra 300. Key-moment photos are included on Premium and Ultra only.
- **Custom numbers:** the admin can type a custom number for one coach, which overrides the plan.
- **Site-wide limit:** the 600 a month stays as a guard on the bill.
- **What counts as a try:**
  - One try is one request that reaches the AI, including the second attempt inside it.
  - A reply that fails the checks twice still counts.
  - An unreachable provider is refunded.
  - Reused notes are free.
- **How tries are tracked:**
  - Tries go into an `ai_usage` ledger: reserved inside a `BEGIN IMMEDIATE` transaction, then marked used or refunded.
  - Tries reserved by a stopped process are refunded at start-up.
  - Months are calendar months in India time.
- **Migration `0002_plans.sql`:**
  - Existing coaches move to Premium, so they keep their 60.
  - This month's AI notes carry over into the ledger.
  - The per-coach setting is retired.
  - The audit log gains a `detail` column, so Activity can say "Free → Premium".
- **Screens:** Admin › Plans; the plan chip, AI count, filters and "Change plan" panel in Coaches; the plan choice when creating a coach; "Your plan" on Account; the notes card shows tries left and the out-of-tries message.

## Runs that got stuck on phones (2026-12-31)

- **A refused video looked like a stuck one.** When the engine refuses a clip (runner out of view, too few strides, walking), the progress panel stayed up at 99% "Building the report · Almost there", with the real message below the fold on a phone. The panel now shows only while work is going on; a refusal, a failed run and a failed save each replace it and are scrolled into view.
- **Waiting has a limit that a slow phone does not trip** (`video/watchdog.ts`). The decoder is given up on after 10 s with nothing decoded, fed or processed. Time the pose model is working, and time the page is frozen in the background, does not count. This replaces the fixed 8 s limits of 262b137, which made slow phones start again.
- **A decoder that never finishes `flush()`** is accepted if at least 95% of the frames arrived; otherwise the video-element fallback reads the clip from the start.
- **A second pass starts clean.** Frames from the first pass are dropped, so no frame is counted twice. The pose worker's clock keeps moving forward.
- **The pose model stops answering:** the run starts again once on the processor instead of the graphics chip. Same model, so the numbers mean the same.
- **Memory.** Only the index of an MP4/MOV is loaded and frames are read from the file one at a time (fragmented files are still read whole). Decoder frames are copied and released at once. The live preview is at most 640 px.
- **Frame times in the fallback.** If the browser does not report a frame's time, the frame's start (`k / fps`) is used, as `mediaTime` would give, not its middle. `ENGINE_VERSION` stays 1.4.0: nothing in `packages/biomech` changed how it calculates.
- **Saving** gives up after 90 s and offers "Try saving again"; a kept-video upload that stops moving for 60 s no longer holds back the report.

## Long jump and triple jump (2026-12-31, owner request)

Method, ranges and sources are in `docs/JUMPS.md`.

- **One still phone, further back.** No panning: published attempts to undo it were not accurate enough.
- **The coach always checks the moments** before a jump is measured. Published automatic tracking of long jump is too unreliable alone.
- **Scale from two marks**, else from free fall, which is marked low confidence.
- **Jumps have no form score.** There is no agreed way to add jump measures into one number.
- **Same pipeline as running** for decoding, retries and saving. `analyses.event` tells them apart (migration `0003_jumps.sql`; everything older is running). Trends, status and comparisons only use the same event.
- **No report for a person who does not cross the picture.** An early trial on real video followed an official and still produced numbers.
- **No praise without evidence.** With no measure in range, or some out of range but uncertain, the built-in notes ask for a clearer video. This also applies to runs.
- `ENGINE_VERSION` 1.5.0, `PROMPT_VERSION` 1.3.0. Running measures are unchanged.
