# Kickoff prompt for Claude Code

Paste everything below the line into Claude Code, started in the root of this unzipped pack.

---

You are building **Stridewise** (placeholder name), a web app that lets running coaches analyse an athlete's running form from a phone video. It is a WEB APP ONLY: one responsive site that works in phone, tablet and desktop browsers. Do not create native Android or iOS projects.

## Read first, in this order

1. `CLAUDE.md` — standing rules for this repo. Follow them for the whole project.
2. `docs/SPEC.md` — product scope, architecture, data model, API, auth, quality gates.
3. `docs/ML.md` — the analysis pipeline, gait event detection, every metric and how to compute it.
4. `docs/ML_RESEARCH.md` — sourced research on Ochy and the underlying science. Where it gives a verified formula, threshold or reference value that differs from `docs/ML.md` or `seed/reference-bands.json`, prefer the verified research value and note the change in `docs/DECISIONS.md`.
5. `docs/INSIGHTS.md` — the LLM contract.
6. `docs/DESIGN.md`, `design/tokens.css`, `design/README.md`, and the reference screens in `design/screens/` (desktop and 390 px mobile).
7. `docs/BUILD_PLAN.md` — the phases and their acceptance gates.

`starter/` and `seed/` contain code and data to copy into place and extend, not finished implementations.

## What to build

- **Browser analysis engine.** The coach selects or records a video. The browser decodes frames, runs a pose model (MediaPipe Pose Landmarker, 33 keypoints) in a Web Worker, cleans the signal, detects foot strike and toe-off, computes the metrics in `docs/ML.md`, bands them against reference ranges, and produces a quality report. Video never leaves the device unless the coach opts in.
- **Coach web app.** Login and logout; athletes; new analysis flow with filming guide and live skeleton progress; report with skeleton overlay, focus list, metric cards with band scales, left/right symmetry, per-metric detail and history; share link; print stylesheet.
- **Admin.** Admin creates, deactivates and resets coach accounts. There is no public sign-up. Admin edits reference bands, drill library and LLM settings.
- **LLM insights.** A server-side proxy sends the finished metrics (never video) to an LLM through a provider adapter (OpenRouter first; Gemini and Anthropic adapters behind the same interface) and returns validated JSON.

## How to work

1. Start by writing `docs/DECISIONS.md` with any choices you make that the docs leave open, then scaffold the monorepo exactly as laid out in `docs/SPEC.md`.
2. Work through `docs/BUILD_PLAN.md` one phase at a time. Do not start a phase until the previous phase's acceptance gate passes. After each phase: run typecheck, lint and tests; commit with a clear message; append a short entry to `docs/PROGRESS.md` (what works, what is stubbed, how to try it).
3. The biomechanics package must be pure TypeScript with no browser or Node APIs, and fully unit-tested using the synthetic gait generator described in `docs/BUILD_PLAN.md`. Write the generator and tests before the algorithms.
4. Match the design: use the tokens in `design/tokens.css` as CSS variables, the type and spacing rules in `design/README.md`, and the layouts in `design/screens/`. The `.dc.html` files are reference markup with inline styles; rebuild them as React components, do not load them at runtime. Every screen must work at 390 px wide and at 1280 px wide.
5. Use test or seed data only. Never invent accuracy claims in UI copy. Every metric shows its confidence level.
6. Keep secrets in `.env` (see `seed/env.example`). Never commit keys. LLM keys live only on the server.

## Constraints

- TypeScript everywhere; pnpm workspaces; Vite + React for web; Hono on Node for the API; SQLite via Drizzle; Zod for all request, response and LLM schemas.
- Only Apache-2.0 or MIT licensed models and libraries. Do not use OpenPose or Ultralytics YOLO models.
- No medical or diagnostic wording anywhere. This is a coaching aid.
- Do not copy Ochy's text, UI, branding or exercise content. Build from the science in the docs.
- Accessibility: real buttons, links, labels; 4.5:1 text contrast; 44 px touch targets; state is never shown by colour alone.

## Ask me before

- Adding a paid service, a new runtime dependency over ~200 KB gzipped in the web bundle, or any dependency with a non-permissive licence.
- Changing the data model in a way that breaks saved analyses.
- Anything that would send video to a server by default.

## Definition of done

- `pnpm install && pnpm dev` starts web and API; `pnpm test` and `pnpm typecheck` pass.
- `pnpm seed` creates the first admin from environment variables.
- An admin can create a coach; the coach can log in, must change password, add an athlete, analyse a side-view clip in the browser, see the report with insights, reopen it later without the video, share it, and log out.
- A coach cannot read another coach's athletes or analyses (covered by tests).
- With the LLM key unset, reports still render with rule-based explanations.
- `README.md` at the repo root explains setup, environment variables, how to fetch the pose model, and how to deploy.

Begin with Phase 0 now. When you finish each phase, stop and give me a three-line summary before continuing.
