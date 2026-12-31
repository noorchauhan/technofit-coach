# Progress

## Phase 0 — Scaffold (done)

- pnpm workspace: `apps/web` (Vite 8 + React 19), `apps/api` (Hono on Node), `packages/biomech`, `packages/shared`.
- ESLint (flat config), Prettier, Vitest projects, strict TS configs; root scripts `dev`, `test`, `typecheck`, `lint`, `seed`, `fetch:models`, `e2e`.
- Tokens copied to `apps/web/src/styles/tokens.css`; fonts self-hosted with `@fontsource/*`.
- Starter files copied into place; MediaPipe WASM copied to `apps/web/public/mediapipe/wasm` by the web `postinstall`.
- Gate: `pnpm dev` serves the styled page on :5173 and `GET /api/health` returns `{ ok: true }` (direct and through the Vite proxy); `pnpm test`, `pnpm typecheck` and `pnpm lint` pass.

## Phase 1 — Biomechanics library (done)

- `packages/biomech`: synthetic gait generator (`synth/gait.ts`, side and back view), filters (gap fill, Hampel, zero-lag Butterworth, resampling), `normalise.ts` (uniform resampling, L/R swap correction, direction, ground line, scale, noise estimate), `events.ts` (ML_RESEARCH §2.4 detector with pelvis and knee cross-checks), `metrics/side.ts`, `metrics/back.ts`, `bands.ts`, `confidence.ts`, `quality.ts`, `catalog.ts`, `defaultBands.ts`, `keypointsFile.ts`, `analyse()` in `index.ts`. `ENGINE_VERSION = 1.0.0`.
- 57 tests: the Phase 1 gate (10 cadence/contact combinations at 120 fps, 2 px noise), a 24-case grid (30–240 fps, cadence 150–190, contact 180–320 ms, noise 0–4 px, dropout 0–10%), robustness (empty, all-missing, zero visibility, single stride, < 25 fps, variable frame rate, left-facing runner, label swaps, overground speed, missing feet, angled camera), back view, bands and the keypoints fixture.
- Gate results: cadence error ≤ 1 spm; per-step contact-time MAE ≤ 10 ms in every case; knee flexion at contact within 3°; trunk lean within 2°; foot-strike class correct in all 36 classification cases.
- Stubbed or provisional: `fsOffsetS` is fitted on synthetic data only (see DECISIONS). 30 fps contact times are rough by design and flagged low confidence.
- Try it: `pnpm test --project biomech`; regenerate the fixture with `pnpm exec tsx packages/biomech/scripts/make-fixture.ts`.

## Phase 2 — Browser engine prototype (done; real-clip gate pending real clips)

- `apps/web/src/video/decoder.ts`: mp4box.js demux + WebCodecs with real container timestamps, rotation from the track matrix, downscale to 1280 px, backpressure. Fallback: `<video>` stepped frame by frame, frame rate from `requestVideoFrameCallback`.
- `apps/web/src/workers/pose.worker.ts` + `engine/pose.ts`: MediaPipe Pose Landmarker (full or lite), GPU then CPU delegate, main-thread fallback, two poses for the multiple-people check.
- `engine/run.ts`: decode → pose → `analyse()` → keyframe stills, with live progress and skeleton.
- `/lab`: pick a video or keypoints file, watch the skeleton draw, see metrics, quality and raw events, download keypoints and result JSON.
- **Real-data gate (cadence within 2 steps/min on 3+ real clips): passed.** Six real runners at 8 km/h on a treadmill, from Zenodo 19720803 (CC BY 4.0). Side-view smartphone pose keypoints (30 Hz) went through the engine and were compared with cadence from synchronised OptiTrack 120 Hz heel/toe markers: 6 of 6 within 2 spm, MAE 0.37 spm, bias −0.17, limits of agreement −1.56 to +1.23 spm. The same people walking at 2 and 5 km/h are refused (12 of 12). A 15 s run and a 15 s walk excerpt are regression fixtures (`packages/biomech/test/fixtures/README.md`).
- The keypoints in that dataset come from the authors' pose model (COCO-17, no heel/toe), not from this app's MediaPipe worker. The app's own video → MediaPipe path was checked separately on real H.264 and WebM clips in Edge and Chromium. A coach's own 60 fps+ clips are still the best final check, especially for contact time and foot angles, which the dataset cannot test.
- Real-video smoke test (`LAB_CLIP=… pnpm e2e e2e/lab-video.spec.ts --project desktop`) on a public-domain NASA treadmill clip (ISS, Wikimedia Commons, WebM): mp4box rejected the WebM as expected; the `<video>` fallback decoded 235 frames at a measured 59 fps; the pose worker ran MediaPipe (GPU delegate) in the production build under the CSP with no page errors; the engine correctly blocked the result (0 strides: the clip is not a usable side-view gait capture). The pipeline works mechanically. Accuracy still needs proper clips. In headless Chromium without GPU, pose runs at about 1 frame/s, so clips are capped at 20 s.

## Phase 3 — Accounts (done)

- Drizzle schema + SQL migration + migrator on `node:sqlite`; `pnpm seed`.
- Sessions: random 32-byte token in an HttpOnly, SameSite=Lax cookie (Secure in production), SHA-256 hash stored. Argon2id. 14-day expiry. Rate limit of 5 failures per 15 min per email+IP. Audit log. Forced password change.
- Admin: list, create (one-time password shown once), deactivate (kills sessions), reactivate, reset.
- Screens: login, change password, admin coaches (desktop and mobile).
- Tests prove: coach → admin routes 403; coach A → coach B's athlete/analysis 404 on every route; deactivation ends sessions immediately; passwords never appear in responses or logs.

## Phase 4 — Athletes, analyses, report (done)

- Athlete CRUD with consent timestamp and under-18 guardian consent. Delete removes analyses, files and share links.
- Analyse flow: setup → filming guide → video (choose, record, or keypoints import) → dark processing stage with live skeleton, progress and checks → saved report.
- `POST /api/analyses` stores the result, gzipped keypoints and JPEG keyframes; the opt-in video upload is separate.
- Report: skeleton stage (keyframe chips, scrubber with strike ticks, shank annotation), focus card, metric cards with band scales, left/right, drills, metric detail with diagram, trend and how-measured, athlete history with trends.
- Gate: Playwright reloads the report and checks it renders identically with no video. Every screen has been captured at 390 px and 1280 px with no sideways scroll (`SCREENSHOTS=1 pnpm e2e e2e/screens.spec.ts`). Keyboard focus order is covered on login; all controls are native buttons, links and inputs.

## Phase 5 — Insights (done)

- Provider interface with OpenRouter (json_schema), Gemini (responseSchema) and Anthropic adapters. Prompt from `seed/system-prompt.md`, `PROMPT_VERSION 1.0.0`, temperature 0.2, 30 s timeout, one retry carrying the validation errors, cache keyed by input hash + prompt version + provider + model, token logging.
- Server checks after Zod: metric exists, drill allowed and on target, no invented numbers. Otherwise the rule-based fallback from `reference_bands.explain_*`.
- Admin screens: AI settings, drill library, reference ranges.
- Gate (API tests with a mocked provider): invalid JSON → fallback, nothing invalid stored; valid → focus card data with source `llm` and a cached second call; no key → everything works (also covered end to end).

## Phase 6 — Back view, sharing, print, polish (done)

- Back-view metrics (pelvic drop, knee alignment, step width, lateral trunk lean, cadence), report view switch, all quality gates with plain-language messages.
- Share links: 32-byte token, hashed, 1/7/14/30 days, first name only, no notes, `no-store`.
- Print stylesheet: white page, ink text, hairline rules, no nav or buttons.
- Empty, loading and error states on every screen. README with setup and deploy; Dockerfile (API + static web).
- Gate: `pnpm e2e` covers admin → coach → add athlete → analyse fixture → report (rule-based notes) → hard refresh → metric detail → share link (logged out, first name only) → logout, at 1280 px and 390 px.

## Phase 7 — Validation tooling (done; needs labelled clips)

- `/lab/label`: frame-by-frame stepping on real timestamps, keyboard marking of left/right strike and toe-off, label export.
- `pnpm compare`: engine vs labels or wearable CSV. Prints bias, 95% limits of agreement, MAE and RMSE per metric, event timing errors, and pass/fail against the phase 7 targets. Statistics live in `packages/biomech/src/validation.ts` (tested).
- Next for the humans: label 3+ real clips, run `pnpm compare`, set `fsOffsetS`/`toOffsetS` from the measured bias, bump `ENGINE_VERSION`, and have the reference ranges reviewed.

## Force-plate validation (2026-11-26)

- Real runners against force plates (Fukuchi 2017, 6 runners × 3 speeds; markers projected to a side camera at 60 and 150 fps). Default (Ochy) method, after speed calibration: cadence MAE 0.05 spm; contact time MAE 12 ms per trial and 13 ms per step (held-out 14 ms); foot strike angle MAE 2.3–2.5°. Details and limits in `docs/DECISIONS.md`.
- Default event method is now the Ochy method, speed-calibrated. `ENGINE_VERSION` 1.3.0. Force-plate gate tests on two fixtures (9 and 16 km/h). 177 tests pass.
- Real smartphone keypoints at 30 fps (Zenodo, 6 people, OptiTrack truth via a marker rule checked on force plates): contact-time MAE 26 ms per 15 s clip, which matches Ochy's published 30 ms. Scripts in `scripts/validation/`.

## Skeleton overlay redesign (2026-11-26)

- `apps/web/src/lib/draw.ts` rewritten. Every stage uses it: live analysis, report scrubber, keyframe stills, labelling.
  - Sizes follow the runner: line width is set from body height, with the trunk as a fallback when the feet or head are out of frame.
  - Each segment has an ink casing under a coloured core. Joints are ring nodes, largest at hip, knee and ankle.
  - Trunk is a spine with shoulder and hip bars, plus a neck to a head ring with a facing tick.
  - Feet are drawn ankle → heel → toe.
  - Low-visibility segments (v 0.3–0.6) are dashed and faded.
  - Camera-side leg is volt; far leg is chalk, thinner and faded. The side is inferred from leg visibility (`nearSideOf`), not hard-coded to left. When it can't be told, left is volt and right is chalk.
  - Callouts:
    - knee flexion: dashed thigh extension plus an arc;
    - shank angle at foot strike: plumb line plus an arc;
    - each label sits in an ink pill with a hairline leader, placed on the side farthest from the figure.
  - The frame label is a pill, with a volt dot during live analysis.
- Display only: no engine numbers changed. The overlay's knee angle is the raw per-frame angle, not the filtered metric.

## Notes prompt 1.1.0 and overlay redesign (2026-11-26)

- Coaching notes now include:
  - a plain-language summary for the athlete;
  - a goal line;
  - context from the redacted coach notes.
- PROMPT_VERSION is 1.1.0. Older notes get an "Add a plain-language summary" button.
- Fixed Claude notes always falling back to rules: the number check had rejected "60 fps" advice.
- Real AI notes were regenerated for the five local analyses (Claude Haiku 5.5, prompt 1.1.0).
- Overlay redesign: soft body figure, foot path, contact glow, angle chips, overlay controls and a legend; display-only smoothing.
- 182 unit tests and 4 e2e tests pass.

## Report scrubber: video now follows the skeleton (2026-11-26)

- Cause: `GET /api/analyses/:id/video` sent the whole file with no `Accept-Ranges`. Browsers seek a `<video>` with byte-range requests, so seeking failed. The skeleton (drawn from stored keypoints) moved while the picture stayed put.
- Fixes:
  - The route now answers `Range` requests with 206 / `Content-Range`, or 416 when out of range.
  - The container type is read from the file's first bytes (mp4 / webm / quicktime).
  - The scrubber seeks half a frame interval past each frame's start time.
  - The stage redraws only when the seek lands, so video and skeleton stay on the same frame.
- New API test covers full, middle, open-ended, suffix and out-of-range requests.
- The local API had been started without watch mode, so it was restarted to load today's changes (prompt 1.1.0 included).

## Designed PDF reports and chart keys (2026-11-26)

- `apps/web/src/pdf/` holds the PDF code:
  - `kit` (layout over pdf-lib);
  - `model` (report data and key-moment images);
  - `blocks` (shared charts);
  - `templates` (five designs);
  - `woff` (font unwrapping);
  - `PdfButton`.
- Checked by generating all five designs from a real stored analysis (its metrics, keypoints, keyframe photos and Claude notes) and reviewing the rendered pages.
- Chart keys were added to metric band scales, trend charts and form-score bars.
- 183 unit tests and 4 e2e tests pass. Typecheck, lint and the production build are clean.

## Account deletion, automatic PDF design, play/pause (2026-11-26)

- Admins can delete deactivated accounts and all their data.
- The PDF design is now chosen by the server for each download; there is no picker in the UI.
- The report stage has Play/Pause with slow motion (1×, ½×, ¼×); checked in the browser on a stored analysis with its saved video.
- 186 unit tests (3 new) and 4 e2e tests pass. Typecheck and lint are clean.

## Vision check and installable app (2026-11-27)

- Vision check implemented end to end:
  - providers;
  - prompt 1.2.0;
  - checks;
  - the report section "What the AI saw in the key moments";
  - the PDF;
  - the admin copy.
- 3 new tests, and one real Claude call verified it.
- Installable app: manifest, icons, iOS tags, service worker with offline shell, and an install card for Android and iPhone.
- Checked the production build with Chrome's installability API (no errors) and an offline reload.
- 189 unit tests and 4 e2e tests pass. Typecheck and lint are clean.

## Processing screen redesign (2026-11-27)

- New processing screen with steps, a weighted progress bar, time left, wake lock, a background-return note, a leave guard, upload progress and a ready state.
- Device and browser wording removed from all screens. Friendly error messages.
- Checked at 412 px for each step: getting ready, tracking, measuring, storing the video, done.
- 189 unit tests and 4 e2e tests pass. Typecheck and lint are clean.

## Go-live fixes (branch go-live-fixes, 2026-11-27)

- Every item in the 26 Nov readiness audit is answered in `docs/GO_LIVE.md`: fixed in code, or listed as an owner task.
- Engine 1.4.0 (event agreement, low-fps landing angles, no low-confidence priorities); prompt unchanged at 1.2.0.
- 203 unit tests (24 new) and 4 e2e tests pass. Typecheck and lint are clean. Phone screenshot pass captured.

## UX rebuild (branch ux-rebuild, 2026-11-26)

- Steps 1–12 of `docs/UX_REBUILD_PLAN.md` are done:
  - username sign-in and the components;
  - the run tabs and the athlete and squad screens;
  - the desktop workspace;
  - the athlete's shared page;
  - the admin coaches and ranges screens;
  - the new-analysis steps and the layout cleanup.
- Fixed: a crash on the Video tab ("OverlayHolder is not defined") seen while the stage was being edited. Each run tab now has its own error boundary. An opt-in end-to-end test analyses a real clip with "keep video" on and opens the Video tab on desktop and phone: `REPRO_CLIP=… pnpm e2e e2e/video-real.spec.ts`.
- Checks: 219 unit tests, 18 end-to-end tests (including layout sweeps of every route at 390 and 1280 px), typecheck and lint all pass.
- Final acceptance walk-through from the pack is now an end-to-end test (`e2e/acceptance.spec.ts`, 390 px): all seven steps pass. The measure detail page says "Strides used: N full left–right strides · M foot contacts measured", matching "N strides" on the report.

## Plans (branch plans, 2026-11-30)

- Built as designed in `docs/PLANS_DESIGN.md`: 20 API tests (`apps/api/test/plans.test.ts`, including the migration) and an end-to-end test (`e2e/plans.spec.ts`). Admin › Plans is in the layout sweep.
- Checks: 239 unit tests and 19 end-to-end tests pass; typecheck and lint are clean.

## Stuck runs on phones (2026-12-31)

- Fixed the runs that never reached a result on phones; reasons in `docs/DECISIONS.md`, "Runs that got stuck on phones".
- New opt-in browser test `e2e/phone-stalls.spec.ts` breaks the decoder, pose worker and frame callbacks the way phones do, and checks that a report still opens with the right cadence. The version live until now (f845230) fails two of its cases: a decoder that never finishes, and a refused video.
- Checks: 245 unit tests, typecheck and lint pass. Tested in desktop Chrome at phone size, not yet on a real phone.

## Long jump and triple jump (branch feat/long-triple-jump, 2026-12-31)

- Built end to end: event choice and filming guide, close-up tracking of a far-away athlete, the coach's check of each moment, scale from two marks, report, drills, trends, shared page and PDF. See `docs/JUMPS.md`.
- New browser test `e2e/jumps.spec.ts` runs both events from clip to shared report at 390 and 1280 px. `JUMP_CLIP=…` runs a real clip through the decoder and pose model.
- Fixed a race in `e2e/plans.spec.ts`: it left the page before the new athlete was saved.
- Open: accuracy on real jumps is not tested, and the ranges need a jumps coach's review.
