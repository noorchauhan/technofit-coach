# UX audit of the live app (26 Nov 2026)

Reviewed at localhost:5173 as admin and as a coach, at 1280 px and 390 px. Engine 1.3.0, notes prompt 1.2.0.

## Headline findings

| # | Problem | Evidence measured in the running app |
| --- | --- | --- |
| 1 | The run report is one very long page | 6,563 px tall at 1280 px (8.2 screens); 12,322 px at 390 px (about 14.6 screens); about 1,300 words, 136 numbers, 18 buttons, 25 links; 21 measures and a 16-row left-right table all expanded |
| 2 | The three levels are blurred | Coach home is a flat table with no search, grouping or status. The athlete page has no statement of what the athlete is working on. A run row reads "treadmill · 10 km/h · 120 fps · 13 strides · quality good" plus a focus line |
| 3 | Everyone gets the coach's view | The shared link is the full coach report minus notes and delete. The admin coach table pushes its Actions column off-screen at 390 px |
| 4 | The AI notes repeat themselves | The same finding appears in four blocks: headline, "In plain words", "What the AI saw in the key moments", "For the coach" |
| 5 | Too many controls before the finding | The player shows nine controls (play, three speeds, three overlay modes, two toggles) above the focus on phones |
| 6 | Confidence printed everywhere | Every measure shows its confidence, including "high". It only helps as a warning |

## Screen verdicts

| Screen (current route) | Verdict | Change |
| --- | --- | --- |
| Login `/login` | Keep | Add show-password toggle; add a clear message for the locked-out (429) state |
| Set password `/change-password` | Small change | Do not ask for the one-time password again |
| Coach home `/athletes` | Redesign | Spec screen B |
| Athlete `/athletes/:id` | Redesign | Spec screen C |
| Athlete form `/athletes/new`, `/athletes/:id/edit` | Keep | Add guardian consent when date of birth makes the athlete under 18 |
| New analysis `/analyse` | Small change | Two steps; advanced options hidden; guide above the button on phones |
| Analysing | Not judged | Passed too fast to assess with a keypoints file |
| Run report `/analyses/:id` | Redesign | Spec screens D and E, plus Video and Drills tabs |
| Measure detail `/analyses/:id/metric/:key` | Keep | Fix "Strides used 26" against "13 strides" on the report |
| Shared report `/share/:token` | Redesign | Spec screen F |
| Account `/account` | Small change | Remove the engine lab link for coaches; show "Coach" not "coach" |
| Admin coaches `/admin` | Small change | Spec screen G on phones; add counts |
| Admin ranges `/admin/bands` | Small change | List of measures, edit one at a time (130 inputs on one page today) |
| Admin drills, AI settings | Keep | Shorten helper text; remove fixed token prices |

## Design system check (run report page)

| Rule | Result |
| --- | --- |
| Three font families only | Pass (one stray Arial element) |
| Colours only from tokens | Pass |
| Borders, not shadows | Pass |
| State colour always with a word | Pass |
| No text under 13 px | Fail: 63 elements at 12 px, one at 11 px |
| Radius 6, 12 or pill | Minor: 21 elements at 2 or 3 px |
| Touch targets 44 px | Fail: speed buttons 44x38, scrubber 24 px tall, breadcrumb links 18 px, "Add a back-view analysis" 20 px |
| One column on phones, no sideways scroll | Pass on coach screens; admin table scrolls sideways |
