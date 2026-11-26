# Build order

One step at a time. Each step ends with its check passing, a commit and a short summary. Do not start the next step
until the user says go.

| # | Step | Check |
| --- | --- | --- |
| 0 | Plan: write `docs/UX_REBUILD_PLAN.md` mapping spec screens to files; list data gaps | User approves the plan |
| 1 | Components: TabBar, ListRow, Status, Chip; add to the component folder with a small demo route `/lab/components` (admin only) | Unit tests render each; all controls are at least 44 px tall |
| 2 | Run report routes: split `/analyses/:id` into `summary`, `measures`, `video`, `drills` with the shared run header and TabBar; old URL redirects to `summary`; move Delete and PDF into the header menu | Each tab loads directly by URL and after refresh; back and forward work; existing report tests updated and passing |
| 3 | Summary tab (screen D) | At 390 px the focus card and the first priority measure are visible without scrolling; page height is under 1,400 px |
| 4 | Measures tab (screen E) with filters, groups, collapsed in-range groups, left-right summary, notes disclosure | Default view shows only measures that are close or outside; confidence text appears only for medium and low |
| 5 | Video and Drills tabs | Player works as before; phone shows play, speed and scrubber with other controls in a "View" menu |
| 6 | API: athlete `status`, `lastRunAt`, `retestDue`, `workingOn`; run `formScore` in the list | Tests for each status rule: new, first run, improving, slipping, no change, retest due |
| 7 | Athlete page (screen C) | Renders correctly with 0, 1 and 10 runs; Compare is disabled with fewer than two same-view runs |
| 8 | Coach home (screen B) with search, filters and groups | Renders correctly with 1, 12 and 60 athletes; search filters as you type; empty groups hidden |
| 9 | Desktop workspace (screen A) at 1024 px and wider | Selecting an athlete then a run updates columns without a full reload; URLs stay shareable; below 1024 px the single screens show |
| 10 | Shared page for the athlete (screen F) and the share-link list with revoke | Share payload test: no surname, notes, ranges or confidence; revoked link returns the existing "expired" page |
| 11 | Admin: coach cards on phones and counts (screen G); reference ranges as a list with per-measure edit | Admin users response has counts and no athlete fields; at 390 px every action is reachable without sideways scrolling |
| 12 | Clean-up: minimum 13 px text, 44 px controls, radii, new-analysis two-step flow, the items in `RELATED_ISSUES.md` section 1 | Playwright checks at 390 and 1280 px on every route: no horizontal overflow, no text under 13 px, no control under 44 px |

## Final acceptance walk-through

On a 390 px viewport, as a coach with at least three athletes and one athlete with three runs:

1. Open Athletes. Within one screen you can see who needs a retest.
2. Tap an athlete. Within one screen you can see what they are working on and their runs.
3. Tap the latest run. Within one screen you can see the one thing to work on and the numbers behind it.
4. Open Measures. Only the measures that need work are open.
5. Tap a measure, read its detail, go back twice and land where you were.
6. Send the report to the athlete, open the link logged out, and see the athlete page, not the coach report.
7. Log in as admin on the phone and deactivate then reactivate a coach without scrolling sideways.
