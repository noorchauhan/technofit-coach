# Stridewise

A web app that lets running coaches analyse an athlete’s running form from a phone video. The browser decodes the clip, finds 33 body keypoints with MediaPipe in a Web Worker, detects foot strike and toe-off, measures the form, bands each measure against reference ranges, and writes coaching notes. **Video never leaves the device** unless the coach ticks “keep video”. Only measurements, keypoints and three keyframe images are saved.

Stridewise is a placeholder name and a coaching aid, not a medical device.

## Quick start

Needs **Node 22.13 or newer** (SQLite uses Node’s built-in `node:sqlite`) and **pnpm 9**.

```bash
pnpm install              # also copies the MediaPipe WASM runtime into apps/web/public/mediapipe
pnpm fetch:models         # downloads the pose models (Apache-2.0) into apps/web/public/models
cp .env.example .env      # then set ADMIN_EMAIL, ADMIN_NAME, ADMIN_INITIAL_PASSWORD (10+ characters)
pnpm seed                 # creates the first admin, reference ranges, drills and settings
pnpm dev                  # web on http://localhost:5173, API on http://localhost:8787
```

Log in as the admin. You must set your own password first. Then create a coach account; its one-time password is shown once. Log in as the coach, set a password, add an athlete, and start a new analysis.

No video to hand? The analyse screen and `/lab` also accept a keypoints file. `packages/biomech/test/fixtures/synthetic-side-120fps.json` is a synthetic 120 fps side-view clip.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Vite web app and Hono API together |
| `pnpm test` | Vitest across all packages (biomech, shared, api, web) |
| `pnpm typecheck` | `tsc --noEmit` in every package |
| `pnpm lint` | ESLint |
| `pnpm seed` | migrations, first admin from env, reference ranges, drills, settings (safe to re-run) |
| `pnpm fetch:models` | download `pose_landmarker_lite` and `_full` (`pnpm fetch:models heavy` for the heavy model) |
| `pnpm e2e` | Playwright: builds the web app, starts a throwaway server and DB, runs the full flow at 1280 px and 390 px |
| `pnpm compare …` | compare engine output with hand labels or wearable data (see Validation) |

## Environment variables (`.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` turns on the Secure cookie flag |
| `PORT` | `8787` | API port |
| `WEB_ORIGIN` | `http://localhost:5173` | allowed `Origin` for state-changing requests |
| `DATABASE_URL` | `file:./data/app.db` | SQLite file, relative to `apps/api` |
| `FILES_DIR` | `apps/api/data/files` | keyframes, gzipped keypoints, opt-in videos |
| `SESSION_COOKIE_NAME` / `SESSION_DAYS` | `sid` / `14` | session cookie |
| `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_INITIAL_PASSWORD` | | used once by `pnpm seed` |
| `LLM_PROVIDER` | `openrouter` | `openrouter`, `gemini` or `anthropic` (also editable in Admin › AI settings) |
| `LLM_MODEL` | | model name; Anthropic defaults to `claude-sonnet-5-5` |
| `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` | | server-side only; leave blank to use rule-based notes |
| `SETTINGS_SECRET` | | encrypts API keys entered in Admin › AI settings (16+ characters). If unset, a random key file `apps/api/data/secret.key` is created. Back it up separately from the database: losing it means re-entering saved keys. |
| `WEB_DIST` | | when set, the API also serves the built web app (single-server deploy) |
| `TRUST_PROXY` | | `1` to read the client IP from `X-Forwarded-For` behind a proxy |
| `S3_*` | | reserved; only local file storage is implemented |

API keys can also be entered by an admin in **Admin › AI settings**. They are stored encrypted, never shown again (only the last 4 characters), and take priority over `.env`. The Anthropic model is picked from a list of current Claude models (or typed in).

With no LLM key, every report still renders, using the explanations stored with the reference ranges.

## Filming

Side view: camera square-on to the running line at hip height, 3–4 m away, held still. 120 fps or more (60 fps minimum), 8–15 seconds, whole body and both feet in frame, one person in shot. Back view: directly behind, hip height, 60 fps. The app checks frame rate, visibility, feet, camera angle, steadiness, stride count and extra people before it reports, and every measure shows its confidence.

## Deploy

One container serves the API and the static web build:

```bash
docker build -f apps/api/Dockerfile -t stridewise .
docker run -p 8787:8787 --env-file .env -e NODE_ENV=production -e WEB_ORIGIN=https://your.host \
  -v stridewise-data:/app/apps/api/data stridewise
```

Put it behind HTTPS (the session cookie is `Secure` in production; camera recording needs HTTPS). The image fetches the pose models at build time. Data (SQLite plus files) lives in the volume; back it up.

Static alternative: `pnpm --filter @stridewise/web build` and serve `apps/web/dist` from any static host that proxies `/api` to the API. Copy `apps/web/public/models` along with it, and keep the security headers: the pose model needs `wasm-unsafe-eval`, and the pose worker is a classic same-origin script.

## Layout

```
apps/web          Vite + React: routes, components, video decoder, pose worker, analysis pipeline
apps/api          Hono on Node: auth (sessions, Argon2id), admin, athletes, analyses, insights (LLM proxy), share
packages/biomech  Pure TypeScript engine: filters, normalise, gait events, metrics, bands, confidence, quality,
                  synthetic gait generator, validation statistics
packages/shared   Zod schemas, metric copy, insight contract and rule-based notes
docs/             SPEC, ML, ML_RESEARCH, INSIGHTS, DESIGN, BUILD_PLAN, DECISIONS, PROGRESS
e2e/              Playwright tests
```

## Validation (phase 7)

1. In `/lab`, analyse a clip and download its keypoints.
2. In `/lab/label`, load the same clip (and the keypoints), step frame by frame, mark foot strikes and toe-offs, and export the labels.
3. Run `pnpm compare --keypoints clip.keypoints.json --labels clip.labels.json --height 172 --speed 10`, or pass a manifest with several clips and optional wearable CSV values. You get bias, 95% limits of agreement and MAE per metric, plus event timing errors, checked against the phase 7 targets.
4. Use the strike and toe-off bias to recalibrate `fsOffsetS` / `toOffsetS` in `packages/biomech/src/events.ts`, then bump `ENGINE_VERSION`.

The reference ranges are starting defaults (verified rows from published studies, the rest coaching convention). Have a physiotherapist or biomechanist review them in Admin › Reference ranges before launch.

## Licences

See [LICENSES.md](LICENSES.md).
