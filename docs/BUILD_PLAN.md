# Build plan and acceptance gates

Complete phases in order. A phase is done only when its gate passes. Log each in `docs/PROGRESS.md`.

## Phase 0 — Scaffold

- pnpm workspace: `apps/web` (Vite + React + TS), `apps/api` (Hono + TS), `packages/biomech`, `packages/shared`.
- ESLint, Prettier, Vitest, strict tsconfig, root scripts (`dev`, `test`, `typecheck`, `lint`, `seed`, `fetch:models`).
- Copy `design/tokens.css` to `apps/web/src/styles/tokens.css`; load Barlow Condensed, IBM Plex Sans, IBM Plex Mono (self-host with `@fontsource/*`).
- Copy `starter/` files into place. Copy `scripts/fetch-models.sh`; copy the MediaPipe WASM folder from `node_modules/@mediapipe/tasks-vision/wasm` to `apps/web/public/mediapipe/wasm` in a postinstall script.

**Gate:** `pnpm dev` serves a blank styled page and `GET /api/health` returns ok; `pnpm test` and `pnpm typecheck` pass.

## Phase 1 — Biomechanics library (no UI)

1. `synth/gait.ts`: a synthetic side-view gait generator. Inputs: fps, duration, cadence, contact time, foot-strike angle, trunk lean, knee flexion at contact, vertical oscillation, noise sigma, dropout rate. Output: `Frame[]` of 33 keypoints in pixels plus the ground-truth events and values. Model each leg as a two-segment chain driven by periodic hip and knee angle curves; pin the foot to the ground during stance.
2. `filters.ts` (gap interpolation, zero-lag Butterworth), `normalise.ts`, `events.ts`, `angles.ts`, `metrics/side.ts`, `bands.ts`, `confidence.ts`, `quality.ts`, `index.ts` (`analyse(frames, athlete, bands, options) -> AnalysisResult`).
3. Tests against the generator across a grid: fps 30/60/120/240, cadence 150–190, contact 180–320 ms, noise 0–4 px, dropout 0–10%.

**Gate (on synthetic data, noise 2 px, 120 fps):** cadence error <= 1 step/min; contact time mean abs error <= 10 ms; knee flexion at contact error <= 3 deg; trunk lean error <= 2 deg; foot-strike class correct in >= 90% of cases; no crash on empty, single-stride or all-missing input.

## Phase 2 — Browser engine prototype (no login)

- `video/decoder.ts`: WebCodecs + mp4box.js path with real timestamps; `requestVideoFrameCallback` fallback; rotation metadata handled.
- `workers/pose.worker.ts`: init with GPU then CPU fallback; frames in, landmarks out; progress events.
- `/lab` route: pick a video, watch the skeleton draw live, see the metric table, quality report and raw events; download the keypoints JSON as a fixture.

**Gate:** a 10 s 60 fps clip completes on a mid-range phone browser and a laptop; cadence matches a manual step count within 2 steps/min on at least three real clips (ask the user to supply clips; until then, use any public-domain treadmill running clip and note it in PROGRESS.md).

## Phase 3 — Accounts

- Drizzle schema, migrations, `seed.ts`.
- Auth routes, session middleware, rate limit, audit log, change-password flow.
- Admin: coach list, create (one-time password shown once), deactivate, reactivate, reset.
- Screens: Login, Change password, Admin coaches (desktop + mobile).

**Gate:** tests prove a coach cannot call admin routes (403) or read another coach's athlete (404); deactivation ends sessions immediately; passwords are never returned or logged.

## Phase 4 — Athletes, analyses, report

- Athlete CRUD with consent timestamp.
- Analyse flow: setup -> filming guide -> video -> processing screen with live skeleton, progress and checks -> report.
- `POST /api/analyses` stores metrics, quality, gzip keypoints, keyframes.
- Report: SkeletonStage (canvas overlay on keyframes or video), KeyframeChips, MetricCard + BandScale, SymmetryCard, QualityBadge, metric detail route with TrendChart and "how measured".
- Athlete page with history.

**Gate:** a saved report reopens identically after a hard refresh with no video present; all screens pass at 390 px and 1280 px; keyboard navigation reaches every control.

## Phase 5 — Insights

- `llm/provider.ts` interface + OpenRouter adapter (structured JSON output), Gemini and Anthropic adapters behind the same interface.
- `prompt.ts` builds the input from the analysis, previous analysis and allowed drills; system prompt from `seed/system-prompt.md`.
- Zod-validate; one retry with the validation error; cache by input hash + prompt version; token logging.
- Rule-based fallback text from `reference_bands.explain_*` when no key or on failure.
- Admin settings screen for provider and model; drill library screen.

**Gate:** with a mocked provider returning invalid JSON the UI shows the fallback and no invalid data is stored; with a valid mock the focus card renders; with no API key set everything still works.

## Phase 6 — Back view, sharing, print, polish

- Back-view metrics and keyframes; view switch on the report.
- All quality gates with plain-language messages.
- Share links (expiring, hashed token, first name only).
- Print stylesheet: white background, ink text, hairline rules, large type, no solid blocks.
- Empty, loading and error states for every screen; README with setup and deployment (Dockerfile for the API; static build for web).

**Gate:** Definition of done in `PROMPT.md` passes end to end; Playwright test covers login -> add athlete -> analyse fixture video -> report -> logout.

## Phase 7 — Validation tooling (for the humans)

- `/lab/label`: step through a clip frame by frame and mark foot strike / toe-off; export labels.
- A script that compares engine output with labels or wearable CSV and prints bias, limits of agreement and mean absolute error per metric.
- Targets: cadence within 2 steps/min; contact time MAE < 15 ms at 120 fps, < 25 ms at 60 fps; knee angle RMSE < 6 deg; trunk lean within 3 deg.
