# Rebuild specification

Source of truth for the UX rebuild. Reference markup for each screen is in `design/screens-v2/`.

## 1. Principle: three levels, one per screen

| Level | Question it answers | Screen | A row shows |
| --- | --- | --- | --- |
| Squad | Who needs attention? | B Coach home | Athlete name, last-run date, one status word |
| Athlete | What is this person working on, and how have their runs gone? | C One athlete | Run date, view and surface, form score |
| Run | What did this run show? | D Summary, E Measures, Video, Drills | One measure: name, value, state |

Going deeper is always one tap on a row. Going back is always the back arrow in the top bar (phones) or the column
to the left (desktop).

## 2. Who sees what

| Role | Sees | Never sees |
| --- | --- | --- |
| Admin | Coaches, account state, counts per coach; ranges, drills, AI settings | Athlete names, reports, video |
| Coach | Own athletes, their runs and reports | Other coaches' data; the engine lab |
| Athlete, via shared link | Screen F | Coach notes, ideal ranges, confidence labels |

## 3. Routes

| New route | Screen | Replaces |
| --- | --- | --- |
| `/athletes` | B Coach home (A on desktop, nothing selected) | same URL |
| `/athletes/:id` | C One athlete (A with athlete selected) | same URL |
| `/analyses/:id` | redirect to `/analyses/:id/summary` | old single-page report |
| `/analyses/:id/summary` | D | new |
| `/analyses/:id/measures` | E | new |
| `/analyses/:id/video` | Player tab | new (player moved from the report) |
| `/analyses/:id/drills` | Drills tab | new (drill cards moved from the report) |
| `/analyses/:id/metric/:key` | Measure detail | unchanged |
| `/share/:token` | F | same URL, new content |
| `/admin` | G on phones, table on desktop | same URL |

Old in-page anchors, if any, must still land on the right tab. The back-view report of the same session keeps its
"Side view / Back view" switch, placed in the run header beside the date.

## 4. Screens

### A. Desktop workspace (1024 px and wider) — `V2Workspace.dc.html`

Three columns under the top nav, driven by the routes above.

- **Column 1, athletes (240 to 300 px, paper background):** label "Athletes · N", search, one row per athlete with a
  status dot at the right. Selected row uses `--volt-tint`. Same grouping and filters as screen B are available from a
  filter control above the list.
- **Column 2, runs (300 to 380 px):** athlete name (Barlow 36), height and pace in mono, the "Working on" card
  (focus title + status), label "Runs · N" with "score" at the right, then one row per run. Selected run uses
  `--volt-tint`.
- **Column 3, run:** the tab content from D, E, Video or Drills. Tabs are left-aligned text tabs.
- With no athlete selected, columns 2 and 3 show a single empty state: "Choose an athlete".
- With an athlete but no runs: column 3 shows "No runs yet" and a "Film a first run" button.
- Below 1024 px the columns become the separate screens B, C, D.

### B. Coach home — `V2Athletes.dc.html`

Order on the page:

1. Top bar: product name; account chip with the coach's first name (opens Account).
2. Title "Athletes" with "N in your squad" in mono.
3. Search by name (filters as you type).
4. Filter chips with counts: "All N" (default), "Retest due N", "Not filmed N". One active at a time.
5. Groups, each with an uppercase label, hidden when empty: **Retest due**, **Recently filmed**, **Not filmed yet**.
6. Primary button "New analysis" (full width on phones).
7. Bottom tab bar on phones: Athletes, Analyse, Account.

Each athlete row (`ListRow`): name in bold; one mono line ("Last run 12 Nov" or "Added 20 Nov"); one status.

**Status rules** (computed on the server, see section 5):

| Status | Dot colour token | Rule |
| --- | --- | --- |
| New | `--ink-muted` | No runs |
| Improving | `--within` | Top-priority measure of the latest run moved toward its range since the previous run of the same view by at least one tolerance step, or moved into range |
| Slipping | `--outside` | It moved away from its range by at least one tolerance step |
| No change | `--close` | Two or more runs and neither of the above |
| First run | `--ink-muted` | Exactly one run |

**Retest due:** the latest run is older than its suggested retest interval (`retest_in_weeks` from the insight, default 4).

Hidden on this screen: pace, goals, focus text, monthly totals, per-athlete run counts.

States: loading (three skeleton rows), empty squad (existing "No athletes yet" message), search with no match
("No athlete called '...'"), error (existing pattern with Try again).

Must hold with 1, 12 and 60 athletes. With more than 20, groups stay but the list is not paginated; search is the tool.

### C. One athlete — `V2Athlete.dc.html`

1. Top bar: back to Athletes; title "Athlete"; "Edit" link.
2. Name (Barlow 44) and one mono line: height, pace, run count.
3. **Working on** card: the top focus of the latest side-view run (title), its cue, one mono trend line
   ("Landing angle 18° to 14° since Aug") and the status. If only one run: no trend line. If no runs: the card is
   replaced by the existing "Film a first run" empty state.
4. **Runs** list, newest first. Header row: label "Runs", mono "form score / 100". Each row: date in bold (latest
   marked "· latest"), one mono line "Side · treadmill · good video", the form score (Barlow 30) at the right.
5. Two buttons side by side: "New analysis" (primary) and "Compare runs" (secondary; disabled with fewer than two
   runs of the same view). Compare opens the existing trend view.
6. Rows at the bottom: "Profile, goals and consent" (opens the existing edit form), "Shared links" with the count of
   active links (opens a list with expiry dates and a Revoke action).

Hidden: frame rate, stride count, speed, engine version, the per-run focus sentence.

### D. One run: summary — `V2RunSummary.dc.html`

Run header (shared by all four tabs): top bar with back to the athlete, athlete name, "Share"; then one mono line
(date · view · surface and speed), title "Run report", and the video-quality status with stride count. A "…" menu in
the top bar holds "Download PDF" and "Delete analysis".

Tab bar: Summary, Measures, Video, Drills.

Summary content, in order:

1. **One thing to work on** (ink card, volt label): the first focus area's headline and cue only.
2. **The three numbers behind it:** the three priority measures as rows: name, state dot and words, value (Barlow 30).
   Each row opens the measure detail.
3. **In-range card:** "9 of 12 measures are in range" with a one-line summary of the good areas and a "See all" link to
   the Measures tab. Count only scored measures, not "for context" ones.
4. **Since <previous date>:** up to two changed measures as "name: from to to". Hidden on a first run.
5. Buttons: "Send to <first name>" (opens the share dialog), "Plan a retest in N weeks".

Hidden on this tab: the player, form-score breakdown, angle curves, all other measures, the left-right table, the
long AI text. The full AI notes move to a "More from the coach notes" disclosure at the end of the Measures tab.

If the AI notes are unavailable, use the rule-based explanation of the top-priority measure for the headline and omit
the cue line.

If the video-quality check is "fair" or "poor", show its warnings in a `--volt-tint` strip directly under the run
header on every tab.

### E. One run: measures — `V2RunMeasures.dc.html`

1. Filter chips with counts: "Needs work N" (default), "In range N", "For context N".
2. Groups in this order: Landing, Legs, Posture, Rhythm and bounce, Arms (the existing form-score areas).
   - A group with something to work on is an open card: group name, summary status ("1 to work on", "2 close"), then
     each measure in the current filter with label, value and unit, band scale, state words.
   - A group with nothing to work on is a closed `ListRow` with "N in range". Tapping opens it in place.
3. "Left and right" as a closed row with a summary status: "Balanced" or "N uneven". Opened, it shows only the
   measures over the threshold first, then "Show all".
4. Help line: how to open a measure; that confidence appears only when it is medium or low.
5. "More from the coach notes" disclosure with the full AI text, and the form-score breakdown and angle curves under
   "More detail".

Confidence: show a small "confidence medium" or "confidence low" line under a measure only for those two levels.

### Video tab

The existing player, key-moment buttons and overlay controls, unchanged in function. On phones collapse the overlay
controls into one "View" menu; keep play, speed and the scrubber visible. All controls 44 px tall.

### Drills tab

The existing drill cards for this run, each naming the measure it targets. No other content.

### F. What the athlete sees — `V2AthleteView.dc.html`

Served at `/share/:token`. Written to the athlete in second person.

1. Top bar: product name; "from Coach <first name>".
2. Date; title "<First name>, here is your one thing".
3. Ink card: label "This month", the focus in plain words, one sentence of why, the cue.
4. **Your drills:** up to three drills as a checklist. Ticks are saved in the browser only (wrap storage in try/catch).
5. **Your progress:** up to two "from to to" lines and one status line. Hidden on a first run.
6. Rows: "See your numbers" (opens a simple list of the scored measures with value and state word only, no ranges,
   no confidence) and "Watch your key moments" (the three key frames).
7. Footer: shared by your coach; expiry date; coaching aid, not medical advice.

Never shown: surname, coach notes, ideal-range numbers, confidence, engine version, delete or share controls.

### G. Admin: coaches — `V2AdminCoaches.dc.html`

Under 768 px the coach table becomes cards. Filters: "Active N", "Awaiting first login N", "Deactivated N".
Each card: name, status, email, one mono line "N athletes · N runs this month · last login <date>", and the actions
for that state (Reset password and Deactivate; or Issue new one-time password; or Reactivate and Delete account).
Keep the existing inline confirmation for Deactivate. "Add coach" is a primary button that opens the existing form.
A line states that the admin sees counts only. On desktop keep the table and add the two count columns.

### New analysis (described, not drawn; see `design/screens-v1/MobileAnalyse.dc.html`)

- Step 1 "Who and how": athlete, camera view, surface, speed. Step 2 "The video": filming guide first, then Record
  and Choose, then consent reminder. A "More options" disclosure holds Detail level, Keep the video, and
  "Import a keypoints file".
- Clear field errors when the surface changes.

### Admin reference ranges (described, not drawn)

A `ListRow` per measure: name, view, current range, "Verified" or "Convention". Tapping opens an edit panel for that
measure only, with its own Save, "Reset to default", and "last changed by, on". Remove the developer file name from
the intro text.

## 5. Data and API additions

Use existing responses wherever they already carry the data. Add only these:

| Addition | Where | Notes |
| --- | --- | --- |
| `status`, `lastRunAt`, `retestDue` per athlete | `GET /api/athletes` | Computed on the server from the last two runs of the same view using the rules in screen B |
| `workingOn` on an athlete: `{ metricKey, title, cue, from, to, sinceDate, status }` | `GET /api/athletes/:id` | From the latest side-view run's first focus area and the earliest run that has the same metric |
| `formScore`, `view`, `surface`, `quality` per run | `GET /api/athletes/:id/analyses` | Most of this likely exists; confirm |
| `athleteCount`, `runsThisMonth` per coach | `GET /api/admin/users` | Counts only. Must not include names or ids of athletes |
| Share-link list and revoke | `GET /api/analyses/:id/share`, `DELETE /api/share/:id` | Coach-scoped |
| Athlete-facing payload | `GET /api/share/:token` | Return only what screen F needs: first name, date, focus (plain headline, why, cue), drills, progress, scored measures as key, label, value, unit, state |

Add tests: admin response contains no athlete fields; coach A cannot list or revoke coach B's share links; the share
payload contains no surname, notes or ranges.

## 6. Copy

Sentence case. Short. Coach voice. Use "run" for one analysis in the interface ("Runs", "Run report"); keep
"analysis" for the action ("New analysis"). Use "strides" consistently for full left-right cycles and say which you
mean on the detail page. Status words are exactly: New, First run, Improving, No change, Slipping.

## 7. Accessibility and layout checks

- Tab bar is a `nav` with links, the active one marked `aria-current="page"`.
- Rows are links or buttons, at least 44 px tall, with the status text inside the accessible name.
- Collapsed groups are buttons with `aria-expanded`.
- File inputs have accessible names.
- No horizontal scroll at 390 px or 1280 px on any screen. No text below 13 px. Contrast 4.5:1.
