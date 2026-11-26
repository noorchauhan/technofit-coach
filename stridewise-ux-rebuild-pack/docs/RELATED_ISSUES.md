# Related issues

## 1. Small UI bugs to fix during step 12

| Where | Issue | Fix |
| --- | --- | --- |
| New analysis | After an empty attempt, switching to Overground leaves "Enter the treadmill speed in km/h." under a field now marked optional | Clear field errors when the surface changes |
| Run report, left-right | Shank angle shows 3 and 3 but is flagged "12.5% · uneven" | Use an absolute threshold for small angles (for example flag only when the difference is over 2 degrees) |
| Report vs detail | "13 strides" on the report, "Strides used 26" on the measure detail | Use one unit and one word |
| Vertical oscillation | Ideal range shown as "0.0 to 10.0" | Show "up to 10" for one-sided ranges |
| Set password | Coach must retype the one-time password just used to log in | Skip it within the same session; add a show-password toggle |
| Account | Role shown as "coach"; engine lab linked for every coach | Capitalise; show the lab link to admins only |
| Analyse | Three file inputs are unnamed for screen readers | Add accessible names |
| Admin ranges | Intro text shows `docs/ML_RESEARCH.md` | Remove the file name |
| AI settings | Fixed per-token prices in helper text | Remove, or link to the provider's pricing page |
| Phone report | Two share buttons (top bar and header) | Keep the top-bar one |

## 2. Out of scope for this pack: measurement accuracy

Do NOT change engine behaviour as part of the UX rebuild. This is recorded here so it is not lost.

On a synthetic clip with known answers (the repo's `synthGait` generator: 120 fps, 10 s, cadence 160, contact 265 ms,
trunk lean 4 deg, overstride 0.28 m, vertical oscillation 10 cm, knee flexion at contact 12 deg, noise 1.5 px,
height 172 cm, treadmill, 2.78 m/s, seed 7), imported through the analyse screen's keypoints option, engine 1.3.0
reported:

| Measure | Truth | Reported |
| --- | --- | --- |
| Cadence | 160 | 160 |
| Trunk lean | 4.0 | 4.0 |
| Vertical oscillation | 10 cm | 9.9 cm |
| Knee bend in stance, peak | 61.5 | 61 |
| Ground contact time | 265 ms | 310 ms |
| Flight time | 110 ms | 65 ms |
| Shank angle at landing | 13.5 | 3 |
| Knee bend at landing | 12 | 28 |
| Foot strike angle | 12 | 8.5 |

The wrong values were all labelled "confidence high". The pattern is consistent with foot strike being detected late.
This was one clip through one route; reproduce it in the engine tests before drawing conclusions. It should be fixed
in a separate change, ahead of launch, and the UX rebuild must not hide or soften it.

## 3. Also outside this pack

Seeded accounts with five-character passwords; no password reset by email; the AI vision check running on
keypoint-only analyses; production hosting, backups and monitoring; privacy policy and consent wording. See the
go-live readiness report.
