# Stridewise — project rules for Claude Code

Stridewise (placeholder name) is a browser-based running form analysis web app for coaches. Read `docs/SPEC.md` and `docs/ML.md` before changing code.

## Commands

- `pnpm dev` — run web (Vite) and API (Hono) together
- `pnpm test` — Vitest across all packages
- `pnpm typecheck` — `tsc --noEmit` across all packages
- `pnpm lint` — ESLint
- `pnpm seed` — create the first admin, seed reference bands and drills
- `pnpm fetch:models` — download the pose model into `apps/web/public/models`

## Layout

```
apps/web        Vite + React. Routes, components, video decoder, pose worker.
apps/api        Hono on Node. Auth, admin, athletes, analyses, insights, share.
packages/biomech   Pure TS. Filters, gait events, angles, metrics, bands, quality. No DOM, no Node APIs.
packages/shared    Zod schemas and types shared by web and api.
docs/           Specs, decisions, progress log.
design/         Tokens and reference screens. Read-only reference.
seed/           Reference bands, drills, LLM system prompt, env example.
```

## Rules

1. **Web app only.** No React Native, Capacitor, Android or iOS code.
2. **Numbers come from geometry, never from the LLM.** The LLM only writes prose from finished metrics.
3. **Measure and judge separately.** `metrics/*` compute values; `bands.ts` assigns state and direction. Never mix them.
4. **Every metric has a confidence** (`high | medium | low`) derived from frame rate, visibility, camera angle and stride count.
5. **Version everything that changes numbers.** `ENGINE_VERSION` in `packages/biomech`, `PROMPT_VERSION` in the insights service. Store both on every saved row.
6. **Scope every query by coach.** Coaches see only their own athletes and analyses. Return 404, not 403, for other coaches' records. Add a test for each new route.
7. **Sessions, not JWTs.** HttpOnly, Secure, SameSite=Lax cookie holding a random token; only its SHA-256 hash in the database. Argon2id for passwords.
8. **Validate at the edges.** Zod-parse every request body, every LLM response and every row read from JSON columns.
9. **Design tokens only.** Colours, type sizes, spacing and radii come from `design/tokens.css` variables. No hard-coded hex values in components. Borders, not shadows.
10. **Mobile first.** Build each screen at 390 px, then widen. One column on phones; the video stage always comes first.
11. **State is never colour alone.** Pair each state colour with its word and a position on the band scale.
12. **Copy voice.** Short, specific, calm, like a coach at the track. Sentence case. No medical or diagnostic claims. No accuracy claims that are not in `docs/`.
13. **Licences.** Apache-2.0 / MIT / BSD only. Record each model and its licence in `LICENSES.md`.
14. **Tests before algorithms** in `packages/biomech`: use the synthetic gait generator and JSON fixtures in `packages/biomech/test/fixtures`.
15. **Log decisions** in `docs/DECISIONS.md` and progress in `docs/PROGRESS.md` at the end of each phase.

## Do not

- Send video or keyframes to the LLM unless the admin has enabled the vision option.
- Store raw video on the server unless the coach ticked "keep video".
- Use `localStorage` for auth.
- Add analytics or third-party scripts.
