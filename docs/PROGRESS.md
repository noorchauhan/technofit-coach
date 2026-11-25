# Progress

## Phase 0 — Scaffold (done)

- pnpm workspace: `apps/web` (Vite 8 + React 19), `apps/api` (Hono on Node), `packages/biomech`, `packages/shared`.
- ESLint (flat config), Prettier, Vitest projects, strict TS configs; root scripts `dev`, `test`, `typecheck`, `lint`, `seed`, `fetch:models`, `e2e`.
- Tokens copied to `apps/web/src/styles/tokens.css`; fonts self-hosted with `@fontsource/*`.
- Starter files copied into place; MediaPipe WASM copied to `apps/web/public/mediapipe/wasm` by the web `postinstall`.
- Gate: `pnpm dev` serves the styled page on :5173 and `GET /api/health` returns `{ ok: true }` (direct and through the Vite proxy); `pnpm test`, `pnpm typecheck` and `pnpm lint` pass.
