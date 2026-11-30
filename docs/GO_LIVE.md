# Go-live status (branch `go-live-fixes`, 27 Nov 2026)

Answer to the go-live readiness audit of 26 Nov 2026. Each item says what changed in code, or what is needed from the owner because code cannot do it.

## Fixed in code

| # | Audit item | What changed |
|---|---|---|
| 1 | Foot-strike timing late on the known-answer clip | Reproduced. Real force-plate data shows the default method is accurate: knee bend at landing is within about 1° and strike within about 6 ms over 16 trials. The synthetic runner was unphysical: its hips moved in a sine wave, while real runners fall freely until touchdown, which biased pelvis-based strike detection on synthetic clips only. The generator now uses a ballistic flight. On the audit clip, contact time is 266 ms (truth 265) and flight time 109 ms (truth 110) at 60, 120 and 240 fps. The audit clip and the force-plate knee check are now permanent tests. Remaining gap: on the synthetic runner, knee at landing still reads about 6° high, because the synthetic knee bends unusually fast; this is covered by item 2. |
| 2 | Wrong values labelled "confidence high" | Event-certainty check: each landing-dependent measure is re-measured with the second, independent event method. A gap larger than real runners show (tolerances set on 32 force-plate clips) makes the measure low confidence. Landing angles are low confidence under 50 fps and medium under 100 fps. Low-confidence measures can never become the focus, the headline or the main AI advice. |
| 4 | Advice built on wrong values | Follows from item 2: priorities exclude low-confidence measures, and the notes are told the confidence. |
| 5 | Vision check ran on stick figures | The vision check now only ever sends real video frames: each analysis records whether its stills came from the video. It is off by default, its wording is tentative, and it is labelled "AI observations". |
| 6 | Images to an AI provider | Athlete consent wording and the privacy notice say so. The admin setting warns to cover it in consent before turning it on. |
| 7 | Five-character passwords | Any sign-in with a password under 10 characters is forced to set a new one before anything opens. This includes the seeded admin. |
| 8 | Admin has no email; no recovery | The Account page lets anyone set their name and email (email needs the current password), and warns while the admin has no real email. Server recovery: `pnpm --filter @stridewise/api reset-admin`. Email-based reset needs an email provider (see below). |
| 9 | 25 fps clips | Timing and landing measures are low confidence at 25–30 fps and never set the focus. Tested in the audit-clip suite. |
| 10 | Report too long on phones | Summary first: video, focus, scored measures, drills. Everything else sits under one "More detail" section. |
| 11 | Admin table off-screen on phones | Coach table becomes stacked cards under 600 px. |
| 12 | Ranges: one big save, no undo, no history | Only changed ranges are saved. Each row has "Reset to default", unsaved rows are marked, and every change is recorded in Activity. |
| 13 | Engine lab linked for coaches | Shown to admins only; admin-only in production. |
| 14 | No usage view or audit screen | Admin › Activity: usage per coach this month (athletes, analyses, AI notes) and a readable log grouped by day. |
| 15 | Fixed token prices | Removed; links go to the providers' pricing pages. |
| 16 | Guardian consent | Already in place: the checkbox appears when the date of birth is under 18, and the server enforces it. |
| 17 | Stale speed error | Cleared when the surface changes. |
| 18 | "12.5% uneven" for 3 vs 3 | Flagged only when over 10% and over a meaningful amount for the unit (2° for angles). |
| 19 | Strides vs steps | The detail page says "Steps used". |
| 20 | "0.0 to 10.0" | One-sided ranges read "up to 10.0". |
| 21 | Retype one-time password; no show-password | No retype right after signing in with a one-time password. Every password field has Show/Hide. |
| 22 | Polish | File pickers named; filming guide before the form on phones; 44 px touch targets; one Share button on phones; no developer file names; role shown as "Coach" or "Admin". |
| — | Share link revoke | The share dialog lists links that still work, each with Revoke. |
| — | Data requests | Athlete page › Download data (JSON of everything held). Deleting an athlete removes all their data. |
| — | Error monitoring | Screen crashes and server errors appear in Admin › Activity (short message only) and in the server log. |
| — | Spending cap | Admin › AI settings: AI notes per coach per month (default 60) and in total (default 600). Over a limit, notes come from the reference ranges. |
| — | Backups | Nightly backup already ran (`backup.sh`). `restore.sh` is new. |
| — | Help, privacy, first run | Public Help and Privacy pages, linked from login and Account. A three-step first-run guide on an empty athlete list. |
| — | Runs by date and time | The athlete page groups analyses under Today, Yesterday or the date, one compact row each: time, view and the one focus. Reports show date and time. |

## Needs the owner (cannot be done in code)

1. **Film and compare real runners (audit item 3).** Film 10 or more side-on clips at 60 fps or more (slow-motion mode), 3 to 4 m away. Analyse each. Then, for a few of them, open `/lab/label` as admin, mark foot strikes, and run `pnpm compare`. Decide from the results which measures ship at launch.
2. **Deploy with HTTPS.** On the BookMyHost server beside the CRMS: `deploy/bookmyhost/README.md` (build the release on your PC, copy it over, run `install.sh` with the chosen address). Camera recording and app install need HTTPS. The app sets its security headers, HSTS included, on every page in production. The Oracle Cloud kit in `deploy/oracle/` remains as an alternative.
3. **Test a restore once.** `bash deploy/oracle/restore.sh <a backup from ~/stridewise-backups>`. Copy backups off the VM now and then.
4. **Set a real admin email** on the Account page, and sign in once so the short password is replaced.
5. **Legal review.** Have the privacy notice (`/privacy`) and the consent wording reviewed against India's DPDP Act, especially for minors and for any photos sent to an AI provider. Add your organisation's name.
6. **Email provider (before scaling past a pilot).** For password-reset emails. A free tier is enough. Until then, admins issue one-time passwords from Admin › Coaches.
7. **Name and logo** to replace the "Stridewise" placeholder.
8. **Pilot.** 3 to 5 coaches for 2 to 4 weeks. Watch Admin › Activity for errors and usage, and collect their clips for item 1.
