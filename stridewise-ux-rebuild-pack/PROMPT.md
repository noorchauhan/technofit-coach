# Kickoff prompt

Paste everything below the line into Claude Code, started in the root of the existing Stridewise repo.

---

You are restructuring the user interface of the existing Stridewise web app (running form analysis for coaches).
The app works; an audit found that it shows too much at once and does not separate its three levels: the coach's
squad, one athlete, and one run. Your job is to rebuild the navigation and screens around those levels. This is a
front-end change with two small API additions. Do not change the analysis engine, the metric maths, the database
schema for existing tables, or the LLM prompt.

## Read first, in this order

1. `stridewise-ux-rebuild-pack/docs/UX_AUDIT.md` — what is wrong and why.
2. `stridewise-ux-rebuild-pack/docs/REBUILD_SPEC.md` — the target, screen by screen. This is the source of truth.
3. `stridewise-ux-rebuild-pack/docs/COMPONENTS.md` — new and changed components.
4. `stridewise-ux-rebuild-pack/design/DESIGN_SYSTEM.md`, `design/tokens.css`, `design/v2-reference.css`.
5. `stridewise-ux-rebuild-pack/design/screens-v2/*.dc.html` — reference markup for screens A to G. These use
   inline styles, hard-coded hex values and a `support.js` runtime that is not part of this project. Read them for
   structure, copy and sizes; rebuild them as React components with CSS variables. Do not load them at runtime.
6. `stridewise-ux-rebuild-pack/docs/BUILD_ORDER.md` — the steps and their checks.
7. `stridewise-ux-rebuild-pack/docs/RELATED_ISSUES.md` — small UI bugs to fix in passing, and what is out of scope.

Then read the existing code before changing it: `apps/web/src` (routes, components, styles, `api/client.ts`),
`apps/api/src/routes`, and `packages/shared`. The spec describes behaviour seen in the running app, not the
source, so where names differ, follow the code's existing conventions and note the mapping in `docs/DECISIONS.md`.

## Rules

- Design tokens only: every colour, type size, spacing and radius comes from the CSS variables. No hex values in
  components. Borders, not shadows. No text under 13 px. Every control at least 44 px tall.
- State is a coloured dot plus a word, never colour alone.
- One question and one primary button per screen. A list row carries a title, one line of detail and one status
  or number, nothing more.
- Mobile first at 390 px, then 1280 px. No horizontal scrolling at either width.
- Keep every existing URL working: old links must redirect to the new routes.
- Keep all existing tests passing. Add tests for each new route and each new API field.
- Admin responses must never include athlete names, reports or video. Coaches see only their own data.
- Use the existing data wherever possible. Add API fields only where `REBUILD_SPEC.md` says so.
- Do not copy sample names or numbers from the reference screens into code or seed data.

## How to work

1. Write a short plan in `docs/UX_REBUILD_PLAN.md` mapping each spec screen to the files you will change, and list
   anything in the spec that the current data cannot support. Stop and show me the plan before coding.
2. Follow `BUILD_ORDER.md` in order. After each step: run typecheck, lint and tests, commit, and give me a
   three-line summary with the URL to look at. Wait for my go-ahead before the next step.
3. Take a screenshot-free approach to checking layout: write Playwright tests that assert no horizontal overflow,
   minimum control height and the presence of the key elements at 390 and 1280 px.

## Ask me before

- Removing any screen, field or measure that exists today.
- Changing the database schema beyond what the spec lists.
- Adding a dependency.

## Done when

Every check in `BUILD_ORDER.md` passes, old URLs redirect, `pnpm test` and `pnpm typecheck` pass, and a coach can go
squad -> athlete -> run -> measure and back on a phone without ever seeing more than one screen of content before
the first decision.
