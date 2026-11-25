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
