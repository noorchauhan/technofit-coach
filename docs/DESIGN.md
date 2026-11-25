# Design brief

Look: a trackside notebook crossed with a scoreboard. Chalk-white pages, near-black ink, one volt-green accent, tall condensed numerals for measurements. Full rules: `design/README.md`. Tokens: `design/tokens.css` (CSS variables) and `design/tokens.json`.

## Tokens (summary)

| Token | Value | Use |
| --- | --- | --- |
| --chalk | #F5F3EC | page background |
| --paper | #FFFFFF | cards, with 1px --line border |
| --ink | #121815 | text; dark video stage |
| --ink-muted | #55605A | secondary text, 13px+ |
| --line | #D9D5C8 | borders, scale track |
| --volt | #C8F03C | primary button, selected state, skeleton on dark. Text on it is ink. Never text on light. |
| --volt-tint | #E7EFC9 | ideal-range zone, selected rows |
| --within / --close / --outside | #1A8F7A / #B97A00 / #A8201A | metric states: marks and dots only, always with the word |

Type: Barlow Condensed 600 (display 64/60, metric 44/44) · IBM Plex Sans (title 30/36 600, heading 21/28 600, body 17/26 400, label 13/16 600 uppercase +0.06em) · IBM Plex Mono 14/20 500 for units, timestamps, frames.
Spacing: 8, 16, 24, 40. Radius: 6 (inputs, chips), 12 (cards, stage), 999 (buttons, pills). Borders, not shadows.

## Signature component: BandScale

Horizontal track (--line, 4px) · ideal zone (--volt-tint with 1px ink border) · one marker (8x24, state colour) at the value · value above in metric style · state dot + word + direction below. Props: `min, max, low, high, value, state`.

## Screens (reference markup in `design/screens/`)

| File | Screen | Notes |
| --- | --- | --- |
| Login.dc.html / MobileLogin.dc.html | Login | ink brand panel with lane arcs; no sign-up link |
| Dashboard.dc.html / MobileAthletes.dc.html | Athletes | table on desktop, cards on mobile; retest prompt; bottom tab bar on mobile |
| Analyse.dc.html / MobileAnalyse.dc.html | New analysis | setup, top-down filming diagram, checklist, record/choose, consent |
| MobileProcessing.dc.html (and step 3 in Analyse) | Analysing | dark screen, live skeleton, progress, video checks |
| Main.dc.html / MobileReport.dc.html | Report | stage first, focus card, metric cards, symmetry, drills |
| MobileMetric.dc.html | Metric detail | definition diagram, why it matters, trend, how measured |
| Admin.dc.html | Admin coaches | dark nav with Admin chip; add-coach form; one-time password |

The `.dc.html` files use inline styles and a `support.js` runtime that is not part of this project. Read them for structure, copy and sizes; rebuild as React components using CSS variables.

## Responsive rules

Mobile first at 390 px. One column on phones; two from ~900 px (stage left, focus right). Tables scroll inside an `overflow-x: auto` box or become cards. Touch targets >= 44 px. Mobile uses a top bar with back arrow and a bottom tab bar (Athletes, Analyse, Account); desktop uses a top nav.

## Not designed yet (build to the same system)

Change password, athlete form, athlete history page, admin reference bands, admin drill library, admin AI settings, shared read-only report, empty and error states, back-view report.
