# Plans: Free, Premium and Ultra

Status: **built** (30 Nov 2026), with the proposals in section 14 accepted by the owner ("go with your proposals").
Two details changed while building: a coach calling an admin route gets 403, as every admin route already did, and
the coach's row button reads "Change plan".

## 1. What is asked, in one paragraph

Every coach account has one of three plans: **Free**, **Premium** or **Ultra**. Only the admin chooses it.
The plan sets how many **AI notes tries** the coach can use each month. The admin types these numbers in
by hand, per plan, and can type a different number for one coach. The **analysis itself** (pose model, measures,
ranges, video, drills, PDF, sharing) is **never capped**. It runs in the coach's browser and costs nothing per
use. When a coach runs out of AI tries, they still get notes, written from the reference ranges, as today when
no AI key is set.

How this reading maps to the request:

| Request | Design |
| --- | --- |
| "each user created will have a tier of the three" | `users.plan`: `free`, `premium` or `ultra`, required for coaches. Admin accounts have no plan. |
| "selected by admin only" | Only `PATCH /api/admin/users/:id` can change it. Coaches see their plan but cannot change or request it in the app. |
| "the admin can type manually the notes and AI usage" | Admin › Plans: one number per plan, "AI notes tries per month", typed in, blank meaning unlimited. Admin › Coaches › a coach: an optional custom number for that coach. |
| "except the ML model" | Analyses are not counted or capped on any plan. |
| "capped at the number of tries the user can submit to the AI call every month according to tier" | A **try** is one request that reaches the AI provider (section 5). Tries are counted per coach per calendar month and stop at the plan's number. |

## 2. Architecture (updated)

```
 Coach's browser                                   Server (Node, one process)                     Outside
 ───────────────                                   ─────────────────────────                     ───────
 Video ─► pose model (MediaPipe, WASM) ─► measures ─► POST /api/analyses ─────────► analyses table
          never counted, never capped                      │
                                                           ▼
 Report ◄── notes ◄─────────────── POST /api/analyses/:id/insights
                                          │
                                          ▼
                                   insights service (llm/insights.ts)
                                   1. same input already has AI notes?  ──► reuse, no try counted
                                   2. provider key and model set?        ──► no: notes from ranges
                                   3. plans.reserveTry(coach)  ◄── NEW ─────► ai_usage ledger (NEW)
                                        ├─ site-wide monthly cap reached? ──► notes from ranges
                                        └─ coach's allowance used up?     ──► notes from ranges
                                   4. call the AI provider (1 try, up to 2 attempts inside) ──────────► OpenRouter /
                                   5. plans.settleTry(ok | refunded | failed)                           Gemini /
                                   6. store notes (insights table)                                      Anthropic

 Admin's browser ─► Admin › Plans      GET/PUT /api/admin/plans         ─► plans table (NEW)
                 ─► Admin › Coaches    PATCH /api/admin/users/:id       ─► users.plan, users.ai_allowance (NEW)
                                       GET /api/admin/users (+ usage)   ◄─ ai_usage counts
 Coach's browser ─► Account, report    GET /api/auth/me (+ plan, usage) ◄─ plans + ai_usage
```

New pieces:

- **`apps/api/src/plans.ts`** (new module). It is the only place that knows plan rules. It holds:
  - `allowanceFor(user)` and `usageFor(user, month)`;
  - `reserveTry` and `settleTry`;
  - `monthKey(now)`, which works in Asia/Kolkata time (section 6).
- **`plans` table**: the admin's numbers for the three plans.
- **`ai_usage` table**: an append-only ledger, one row per try.
- **`users.plan`** and **`users.ai_allowance`**: the coach's plan, and the admin's custom number for that coach, if any.

Unchanged:
- the pose engine, measures, bands, sharing and PDF;
- the rule that numbers come from geometry, never from the AI;
- the rule that admins see counts only, never athlete data. The new usage numbers are counts too.

## 3. Data model

Migration `0002_plans.sql`:

```sql
CREATE TABLE plans (
  id                TEXT PRIMARY KEY CHECK (id IN ('free','premium','ultra')),
  label             TEXT NOT NULL,                 -- "Free", "Premium", "Ultra" (admin may rename the label only)
  ai_tries_month    INTEGER,                        -- NULL = unlimited; 0 = no AI notes
  vision_allowed    INTEGER NOT NULL DEFAULT 0,    -- may this plan's AI tries include the key-moment photos
  updated_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at        INTEGER NOT NULL
);

ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','premium','ultra'));
ALTER TABLE users ADD COLUMN ai_allowance INTEGER;   -- NULL = use the plan's number; a number overrides it for this coach

CREATE TABLE ai_usage (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  analysis_id  TEXT REFERENCES analyses(id) ON DELETE SET NULL,  -- deleting a report never gives a try back
  month        TEXT NOT NULL,                     -- '2026-12', Asia/Kolkata calendar month
  status       TEXT NOT NULL CHECK (status IN ('reserved','used','refunded')),
  with_photos  INTEGER NOT NULL DEFAULT 0,
  reason       TEXT,                              -- why refunded, e.g. 'provider_unreachable'
  tokens_in    INTEGER NOT NULL DEFAULT 0,
  tokens_out   INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  settled_at   INTEGER
);
CREATE INDEX ai_usage_user_month ON ai_usage (user_id, month);
CREATE INDEX ai_usage_month ON ai_usage (month);
```

Seed values, which the admin can change:

| Plan | AI notes tries per month | Photos to the AI (vision) |
| --- | --- | --- |
| Free | 10 | No |
| Premium | 60 | Yes |
| Ultra | 300 | Yes |

Settings change:
- The current per-coach setting `ai_limit_coach_month` (60) is retired; plans replace it.
- The site-wide `ai_limit_total_month` (600) **stays**. It is a spending guard on top of all plans, so a
  mistake in plan numbers can never run up the AI bill.

Why a ledger and not a counter column:
- Counts per month come from a simple `COUNT(*)`.
- A refund is a status change, not arithmetic that can drift.
- Admin › Activity can list tries.
- A plan change mid-month needs no reset.
- Old months stay as history, which is useful for deciding plan numbers.

## 4. Who can do what

| Action | Coach | Admin |
| --- | --- | --- |
| See own plan, tries used, tries left, reset date | Yes (Account page, report notes) | — |
| Change any plan or allowance | No | Yes |
| Set the three plans' numbers and the photo option | No | Yes (Admin › Plans) |
| Give one coach a custom number | No | Yes (Admin › Coaches › coach) |
| See each coach's plan and usage | Own only | All coaches; counts only |
| Run analyses | Unlimited on every plan | Admins do not analyse athletes |

New coach accounts start on **Free** unless the admin picks a plan in the create form; the form shows a plan
choice with Free selected. Admin accounts carry no plan: the column holds `free` for the database's sake, but
it is ignored and never shown for admins.

## 5. What counts as a try

A **try** is one request for AI notes that is actually sent to the AI provider for that coach.

| Situation | Counts? |
| --- | --- |
| Notes are created for a new analysis, using the AI | Yes, 1 |
| "Write these notes with AI" on a report that has notes from the ranges | Yes, 1 |
| The AI's first reply fails the checks and the service asks again (the existing second attempt) | Still 1 (one try, up to two attempts inside it) |
| The same report opened again, or the notes fetched again (stored notes are reused) | No |
| Two tabs ask at the same moment (shared in-flight request) | 1 |
| No AI key or no model is set, so notes come from the ranges | No |
| The plan allowance or the site-wide cap is used up, so notes come from the ranges | No |
| The provider times out or cannot be reached (not the coach's fault) | Reserved, then **refunded** |
| The provider answers, but both attempts fail the checks | **Counts**: the AI was used and paid for; the coach gets notes from the ranges |
| The coach deletes the report afterwards | Still counts (the AI was used) |
| Analyses, re-analysis, video, PDF, sharing | Never |

Reserve and settle:
- `reserveTry` runs inside one SQLite `BEGIN IMMEDIATE` transaction. It counts this month's `reserved` and `used`
  rows for the coach and for the site, compares them with the allowance and the site cap, and inserts a
  `reserved` row only if both have room.
- Two requests can therefore never both take the last try.
- `settleTry` marks the row `used` or `refunded`.
- A `reserved` row older than 10 minutes (the process died mid-call) is treated as `refunded` and tidied up at
  start-up.

## 6. Months and resets

- Tries reset at **midnight, Asia/Kolkata time, on the 1st** of each month. The business and its coaches are
  in India. The current code uses UTC, which resets at 05:30 IST and would confuse people.
- Unused tries do not carry over.
- The reset date shown to coaches is "1 Jan", computed with the same time zone.

## 7. The coach's allowance

```
allowance(coach) = coach.ai_allowance   if the admin typed a number for this coach
                 = plan.ai_tries_month  otherwise          (NULL = unlimited)
used(coach)      = this month's ai_usage rows with status 'reserved' or 'used'
left(coach)      = max(0, allowance - used)                (unlimited when allowance is NULL)
```

- **Plan changed mid-month:** the new number applies at once and the used count carries on. A coach who used
  15 and is moved to Free (10) has 0 left until the 1st. Moved to Ultra, they have 285 left.
- **Plan numbers edited:** this applies at once to every coach on that plan without a custom number.
- **Custom number:** it stays with the coach when their plan changes. Plan changes and custom numbers are
  independent, and the coach page shows both. Clearing the field returns the coach to their plan's number.
- **Photos (vision):**
  - Photos are sent only when the admin's global "Allow the vision check" is on, the coach's plan has
    "Photos to the AI" on, and the video stills exist.
  - A try with photos counts as 1, like any other try.
  - Section 14 asks whether photo tries should count more.

## 8. API

| Method and path | Who | Change |
| --- | --- | --- |
| `GET /api/auth/me` | coach | adds `plan: { id, label, allowance, used, left, resetsAt, photos }`; `allowance: null` means unlimited |
| `POST /api/analyses/:id/insights` | coach | the response adds `usage` (as above, after this request) and, when notes came from the ranges because of a limit, `limit: 'plan' \| 'site'` |
| `GET /api/admin/plans` | admin | the three plans with numbers, the photo option, who changed each last and when, and how many coaches are on each |
| `PUT /api/admin/plans` | admin | body `{ plans: [{ id, label, aiTriesMonth: number \| null, visionAllowed }] }`; Zod-checked (whole number 0 to 100000, or null); writes `plan_update` to Activity per changed plan |
| `GET /api/admin/users` | admin | each coach adds `plan`, `aiAllowance` (custom or null), `aiUsed`, `aiLeft` (counts only) |
| `POST /api/admin/users` | admin | body may include `plan` (default `free`) |
| `PATCH /api/admin/users/:id` | admin | **new**: `{ plan?, aiAllowance?: number \| null }`; coaches only (404 for admins and unknown ids); writes `plan_change` / `allowance_change` to Activity with old and new values |
| `GET /api/admin/activity` | admin | shows the new events, plus `ai_limit_reached` once per coach per month |

All bodies are Zod-validated (rule 8). A coach calling an admin route gets 403, as on every admin route today.

## 9. Screens

### Admin › Plans (new tab beside Ranges, Drills, AI, Activity)

```
 Plans
 Coaches on each plan get this many AI notes tries a month. Analyses are never limited.

 ┌──────────────────────────────────────────────────────────────┐
 │ Free                                            4 coaches  › │
 │ 10 AI notes tries a month · no photos                         │
 ├──────────────────────────────────────────────────────────────┤
 │ Premium                                        11 coaches  › │
 │ 60 AI notes tries a month · photos                            │
 ├──────────────────────────────────────────────────────────────┤
 │ Ultra                                           2 coaches  › │
 │ Unlimited AI notes · photos                                   │
 └──────────────────────────────────────────────────────────────┘
 Site-wide limit: 600 AI notes a month (Admin › AI settings). 214 used this month.
```

Tapping a plan opens its edit panel, the same pattern as Ranges:
- **Name**, the label only;
- **AI notes tries per month**, a number field with an "Unlimited" checkbox;
- **Send key-moment photos to the AI**, a checkbox;
- Save and Cancel;
- "Last changed by Site admin, 30 Nov 2026, 14:02".

Saving shows "Applies now to 11 coaches."

### Admin › Coaches

- **List:** each card or row adds a plan chip ("Premium") and "AI 12 of 60". Filters gain plan chips:
  All plans / Free / Premium / Ultra, with counts.
- **Create coach form:** adds a "Plan" segmented choice, with Free selected.
- **Coach row › "Plan and AI notes" panel:**
  - Plan: Free / Premium / Ultra (segmented, 44 px).
  - AI notes this month: "12 used of 60 · resets 1 Dec".
  - Custom number for this coach, optional. It is blank by default, and the hint reads "Leave blank to use the plan's 60".
  - Save. The change shows in Activity: "Plan changed: Free → Premium, by Site admin".

### Coach › Account

A "Your plan" card:
- "Premium";
- "AI notes: 12 of 60 used this month";
- a bar;
- "Resets on 1 Dec";
- "Analyses are unlimited on every plan."
- "To change your plan, ask your admin." (no buy button; plans are set by the admin).

### Coach › Run report, notes card

- **Normal:** no plan text. Usage stays quiet until it matters.
- **Last 20% of tries:** one small line under the notes: "8 AI notes left this month."
- **Out of tries:** the notes from the ranges show as usual, with a calm note in place of the "AI" badge:
  "Written from the reference ranges. You've used this month's 60 AI notes; they come back on 1 Dec."
- **Site-wide limit:** "AI notes are paused for everyone until 1 Dec. These notes come from the reference ranges."
- **"Write these notes with AI" button:**
  - when the coach has tries left, it shows "(uses 1 of your 8 left)";
  - when they have none, it is disabled, with the reset date.

### New analysis and processing screen

No change. The plan never blocks or delays an analysis.

## 10. Edge cases

| Case | Behaviour |
| --- | --- |
| Allowance set to 0 | The coach always gets notes from the ranges. The Account page says "AI notes are not included in your plan." |
| Coach deactivated, then reactivated | Usage for the month is kept. |
| Coach deleted | Their usage rows go with them; site totals for past months drop accordingly (accepted). |
| Admin lowers a plan below what coaches have already used | Those coaches have 0 left until the 1st. Nothing is taken back. |
| Server restarts mid-call | The `reserved` row expires after 10 minutes and is refunded at start-up. |
| Clock change or month rollover during a call | The try belongs to the month in which it was reserved. |
| Shared link viewer (athlete) | Never triggers AI calls; shared pages show stored notes only. |
| Old reports from before plans | Their stored notes stay. Past months' AI notes are not back-filled into `ai_usage`; this month's are, so the counts are right on day one (section 11). |

## 11. Migration and rollout

1. `0002_plans.sql` creates the tables, adds the columns and seeds the three plans.
2. **Existing coaches:** all move to **Premium**, whose 60 matches today's per-coach limit, so nothing changes for
   them on the day of the update. The admin then sets each coach's plan. Section 14 asks to confirm this.
3. **This month's usage:**
   - Insights the AI wrote this month (`insights.source = 'llm'`) are copied into `ai_usage` as `used`, so
     today's counts carry over.
   - Earlier months are not copied.
4. `ai_limit_coach_month` is removed from settings and from Admin › AI settings. That page links to Admin › Plans instead.
5. **Deploy** with the existing `install.sh` update:
   - It takes the predeploy backup first.
   - The migration runs at start-up.
   - If the health check fails, it switches back by itself.
   - Going back after the migration needs the predeploy backup restored, because the old code does not know
     the new columns.

## 12. Tests (before the code, per project rules)

API (Vitest, in-memory DB):
- Each plan's allowance:
  - Free stops at its number; the next request returns notes from the ranges with `limit: 'plan'`.
  - Unlimited never stops.
  - 0 never calls the provider.
- A custom number overrides the plan; clearing it restores the plan number.
- Plan change mid-month keeps the used count (15 used, moved to Free 10, has 0 left).
- Site-wide cap stops everyone, with `limit: 'site'`, before plan limits matter.
- Counting rules (section 5):
  - stored notes reused: no try;
  - the second attempt inside one try: 1;
  - provider timeout: refunded;
  - both attempts fail checks: counted;
  - no key: no try.
- Concurrency: with 1 try left, two parallel requests produce exactly one AI call.
- Month boundary in Asia/Kolkata:
  - a try at 23:59 IST on the 30th counts for that month;
  - a try at 00:01 IST on the 1st counts for the new month.
- Stale `reserved` rows are refunded at start-up.
- Admin routes:
  - only admins can change plans; coaches get 403;
  - `PATCH` on an admin account returns 404;
  - Activity gets one row per change with old and new values;
  - the admin user list has counts and no athlete fields.
- `GET /api/auth/me` shows the plan, used, left and reset date; admins get no plan.
- Photos are sent only when the global switch and the plan both allow them.

End-to-end (Playwright, 390 and 1280 px):
1. The admin edits the three plan numbers and assigns a coach to Free (2).
2. The coach analyses three runs. The third run's notes come from the ranges, with the "used this month's 2" message.
3. The admin moves the coach to Premium, and the "Write these notes with AI" button works again.
4. The Account page shows the usage.
5. The layout checks pass on the new screens.

## 13. Build order (each step: tests, code, check, commit)

1. Migration, `plans.ts` (allowance, month key, reserve, settle), unit tests.
2. Insights service uses reserve/settle; photos follow the plan; route responses carry `usage` and `limit`.
3. Admin API: plans GET/PUT, users list with usage, `PATCH` user, create with plan, Activity events.
4. Admin screens: Plans tab; the coach plan panel; plan chips and filters.
5. Coach screens: Account "Your plan"; the notes card messages and the "Write with AI" button.
6. Migration of existing data, e2e flow, layout checks, docs (`SPEC.md`, `DECISIONS.md`, `PROGRESS.md`), and a
   release for the server.

## 14. Decisions needed from the owner

1. **Default numbers:** Free 10, Premium 60, Ultra 300 a month. Or should Ultra be unlimited? (The site-wide
   600 still guards the bill either way.)
2. **Existing coaches:** move them all to Premium, so nothing changes on the day, or to Free?
3. **A failed AI reply** (both attempts rejected by the checks): count it as a try, as proposed (the AI was
   paid for), or refund it like a timeout?
4. **Photos:** include them in Premium and Ultra only, as proposed? Should a try with photos count as 2,
   since it costs more?
5. **Per-coach custom number:** keep it, as proposed, or is the plan number enough?
6. **Is anything else different between plans** (for example how long videos are kept, or the number of
   athletes)? This design changes AI notes only; anything else is a separate addition.
