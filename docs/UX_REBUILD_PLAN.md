# UX rebuild plan (branch `ux-rebuild`, on top of `go-live-fixes`)

Source: `stridewise-ux-rebuild-pack/` (spec, components, build order). Engine, metric maths, existing tables and the LLM
prompt are not changed, except for the username addition the owner asked for (section 4).

## 1. Spec screen to files

| Spec | Route(s) | Files (new = N, changed = C) |
| --- | --- | --- |
| Components | `/lab/components` (admin) | N `components/TabBar.tsx`, `ListRow.tsx`, `Status.tsx`, `Chip.tsx`, `routes/ComponentsLab.tsx`; C `styles/app.css` (v2 classes from `v2-reference.css`, token-only) |
| D, E, Video, Drills: run report | `/analyses/:id` redirects to `/analyses/:id/summary`; `/summary`, `/measures`, `/video`, `/drills`; `/metric/:key` unchanged | N `routes/run/RunLayout.tsx` (shared header, TabBar, quality strip, "…" menu with Download PDF and Delete), `RunSummary.tsx`, `RunMeasures.tsx`, `RunVideo.tsx`, `RunDrills.tsx`; C `ReportPage.tsx` (keeps the share dialog, becomes the layout), `components/report.tsx` (FocusCard becomes the ink card; MetricCard row variant), `SkeletonStage.tsx` (phone "View" menu) |
| C: one athlete | `/athletes/:id` | C `routes/AthletePage.tsx`; N `components/WorkingOn.tsx`, share-links sheet |
| B: coach home | `/athletes` | C `routes/AthletesPage.tsx` (search, chips, groups, ListRow) |
| A: desktop workspace (1024 px and up) | same routes | N `routes/Workspace.tsx` (three columns around B, C and the run outlet); C `App.tsx` route tree, `Layout.tsx` (desktop top nav with "New analysis") |
| F: athlete view | `/share/:token` | C `routes/SharePage.tsx` (rewritten), `api/src/routes/share.ts` (trimmed payload) |
| G: admin coaches | `/admin` | C `routes/admin/CoachesPage.tsx` (cards under 768 px, filters, counts) |
| Admin ranges | `/admin/bands` | C `routes/admin/BandsPage.tsx` (list of measures, one edit panel at a time) |
| New analysis two-step | `/analyse` | C `routes/AnalysePage.tsx` (step 1 "Who and how", step 2 "The video", "More options" disclosure) |

Old URLs: `/analyses/:id` redirects to `/summary`; `#drills` lands on the Drills tab; everything else keeps its URL.

## 2. Data and API

| Spec need | Today | Plan |
| --- | --- | --- |
| Athlete `status`, `lastRunAt`, `retestDue` | `lastAnalysisAt`, `nextRetestAt`, `analysisCount` exist | Add `status` (New, First run, Improving, No change, Slipping) computed from the last two same-view runs and band tolerances; `lastRunAt` is the existing `lastAnalysisAt`; `retestDue` from `nextRetestAt` |
| `workingOn` | not present | Add on `GET /api/athletes/:id`: latest side-view run's first focus (metric, title, cue), value then and now since the earliest run with that metric, status |
| Run `formScore`, `view`, `surface`, `quality` | view, surface and quality exist; score sits in result JSON | Add `formScore` to the run list |
| Admin `athleteCount`, `runsThisMonth` | Activity endpoint has them | Add to `GET /api/admin/users` (counts only) |
| Share list and revoke | built on go-live as `GET /api/analyses/:id/shares`, `DELETE /api/analyses/:id/shares/:shareId` | Keep these names (coach-scoped); the spec's names map to them, noted in DECISIONS |
| Athlete-facing share payload | full coach detail minus notes | New trimmed payload: first name, date, focus (plain headline, why, cue), drills, progress, scored measures (key, label, value, unit, state). No ranges or confidence |

## 3. Gaps and choices (please confirm)

1. **"Plan a retest in N weeks"** (screen D): there is no reminder system. Plan: the button downloads a calendar event (.ics) for the retest date. No server or email needed.
2. **"Compare runs"** (screen C): this opens the existing trend charts in a panel. No new comparison view.
3. **Shared page PDF**: screen F has no PDF button, so the athlete page drops it. Coaches still download the PDF from the run "…" menu.
4. **Drill ticks on the athlete page** are kept in the browser only (localStorage, wrapped in try/catch). This is a UI preference, not authentication.
5. **"Working on" title**: the metric's plain name plus the AI cue. If notes are rule-based, the band explanation.

## 4. Username sign-in (owner request, outside the pack)

- Schema migration `0001_username.sql`:
  - add `username` (unique, case-insensitive);
  - make `email` optional, which needs a table rebuild in SQLite;
  - backfill existing users with the part of their email before "@", made unique ("admin" stays "admin").
- Creating a coach: **username required**, email optional.
- Signing in: one field, "Username or email".
- Account page: change your username.
- Admin and support pages show the username where there is no email.
- Tests: sign in by username and by email, duplicate usernames refused, coach created without an email.

## 5. Order

Follows `BUILD_ORDER.md` steps 1 to 12, with username sign-in as step 0b, before the screens. Each step ends with typecheck, lint, tests, a commit and a short summary. New Playwright checks at 390 and 1280 px cover no horizontal overflow, text of at least 13 px and controls of at least 44 px.
