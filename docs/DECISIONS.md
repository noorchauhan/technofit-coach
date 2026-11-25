# Decisions

Choices the docs left open, and places where the build departs from `docs/ML.md` or the seeds. Newest at the bottom of each section.

## Platform and tooling

- **Repo root.** The app is built in the root of this build pack, so `docs/`, `design/` and `seed/` stay next to the code they describe. `starter/` is kept as the original reference; the working copies live in `apps/` and `packages/`.
- **Node 22.13+.** SQLite uses Node's built-in `node:sqlite` (`DatabaseSync`) behind Drizzle's `sqlite-proxy` driver. `better-sqlite3` had no prebuilt binary for the installed Node (24.x on Windows) and needs a C++ toolchain to build. `node:sqlite` needs no native build and runs anywhere Node 22.13+ runs. Migrations are generated with `drizzle-kit generate` and applied by a small migrator in `apps/api/src/db/migrate.ts`.
- **TypeScript 6.0.** TypeScript 7 (the native port) is the npm `latest`, but `typescript-eslint` supports `<6.1`. Pinned `~6.0.3`.
- **Zod 4** across shared, api and web.
- **Model download.** `pnpm fetch:models` runs `scripts/fetch-models.mjs`, a Node port of `fetch-models.sh` that works on Windows without bash. It fetches `lite` and `full` by default (`heavy` on request). The `.sh` is kept.
- **Storage.** `S3_*` blank means local files in `apps/api/data/files`. Storage sits behind a small `Storage` interface (`apps/api/src/storage.ts`). Only the local backend is implemented in v1. Adding an S3 backend is a drop-in, but it would add the AWS SDK, so it is left until someone needs it.
- **Keypoints transport.** The browser posts keypoints as JSON, rounded to 0.1 px, with visibility rounded to 0.01. The server gzips the JSON (`node:zlib`) into storage and stores the reference in `analyses.keypoints_ref`. Keyframes are posted as JPEG data URLs (at most three per view) and stored as files.
- **Test path without a camera.** The analyse flow and `/lab` accept a keypoints JSON file (the same format `/lab` downloads) in place of a video. The Playwright end-to-end test uses this, with a fixture from the synthetic gait generator, so CI does not need the pose model or a GPU. The real video path is the default in the UI.

## Biomechanics

- **Event detector.** Implements the ML_RESEARCH §2.4 structure: per-foot anchors at peak forward foot excursion (`ankle.x − midHip.x`), foot strike = descent arrest of the lowest foot point (first of heel or toe) inside a height gate, with a pelvis-velocity cross-check that lowers event quality on disagreement; toe-off = toe lift-off through a height threshold, cross-checked with peak knee extension. Heights are in body-relative units (fractions of leg length), so they do not depend on camera distance.
- **Event detector details that differ from the §2.4 sketch** (each was needed to pass the Phase 1 gate on noisy synthetic data, and each is a parameter in `DEFAULT_EVENT_CONFIG` to recalibrate in Phase 7):
  - *Arrest reference.* §2.4 fires when descent speed falls below 10% of the window's peak descent speed. With 2 px noise that crossing is nearly flat and jitters by ±10 ms per step. The detector now references the foot's descent speed as it enters the 4 cm gate (the final approach) and fires at 40% of it, where the velocity changes fastest. Per-step jitter fell to about ±5 ms.
  - *Filter lag correction.* A zero-lag filter still smears an abrupt foot arrest. `arrestLagS()` runs the same filter over an ideal "descend, then stop" signal and subtracts the measured delay, so the correction follows the cutoff and frame rate instead of being hand-tuned.
  - *Provisional `fsOffsetS = +7 ms`.* What remains is a constant offset from the shape of the final approach. It is fitted on the synthetic generator only. Phase 7 must refit it (and `toOffsetS`) on labelled clips.
  - *Arrest must hold for 20 ms*, and toe lift must stay above the threshold for 20 ms, so single-frame noise cannot trigger an event.
  - *Toe-off threshold* is `max(2 cm, 4 × filtered toe jitter)`. Jitter is estimated per keypoint from the second differences of the raw track (σ = 1.4826·MAD(Δ²)/√6). The threshold crossing is extrapolated back to ground level using the toe's upward speed, damped by 0.75 because the toe is still accelerating. §2.4 uses a fixed 3.5 cm (Patoz). That marker sits higher on the shoe than MediaPipe's foot-index point, so 2 cm is the starting value here.
  - *Steps whose stance runs past the end of the clip are dropped*, rather than falling back to knee extension.
- **Snapshot values at an event** (knee flexion and shank angle at foot strike) are read from the unfiltered (gap-filled, Hampel-cleaned) tracks. Every low-pass filter rounds off the sharp knee minimum near touchdown, by +3 to +6° at 8–12 Hz. The median over strides removes the jitter. The foot-strike angle uses the event-filtered tracks (12 Hz).
- **Synthetic generator realism.** Two generator changes moved it closer to published kinematics: the toe clears the ground at about 0.8 m/s after toe-off (it was creeping up at 0.3 m/s), and the swing foot retracts toward ground speed at touchdown with the heel landing at 0.6 m/s, so the knee is near its most extended at contact instead of making a sharp V.
- **Filter.** Zero-lag Butterworth. Default cutoff 8 Hz for angles; event signals are filtered at `min(12, fs/5)` Hz (ML_RESEARCH §2.4 step 3). The cutoff is an option to `analyse()`.
- **Foot strike angle** is the heel→toe line against the ground line at foot strike, minus the same foot's angle at midstance (foot flat). This removes the keypoint-geometry offset (ML_RESEARCH §4.7). Classes use Altman & Davis cut-offs: < −1.6° forefoot, −1.6° to 8.0° midfoot, > 8.0° rearfoot.
- **Pelvic drop** uses the peak during stance (ML_RESEARCH §4.16) rather than the value at midstance (ML.md).
- **Cadence** = 60 000 / mean step time (ML_RESEARCH §2.4 "Derived quantities") rather than median. Both agree on clean data; the mean matches the lab definition.
- **Trunk lean** keeps the ML.md definition (mean over the stride). The verified research values are for lean *at foot strike* and *peak in stance*, which are different quantities, so the trunk-lean band stays the starter convention and is marked `convention`.
- **Speed** for overground clips is estimated from midHip horizontal velocity scaled by athlete height. For treadmill clips the coach enters the speed.

## Reference bands

ML_RESEARCH §4.16 gives `mean`, `sd`, reference speed and speed slope. These are converted onto the existing `low / high / tolerance / pace_slope` columns, so the data model is unchanged:

- `low = mean − sd`, `high = mean + sd`, `tolerance = sd`. That reproduces the research banding: within for |z| ≤ 1, close for 1 < |z| ≤ 2, outside beyond.
- `sd` is widened in quadrature by the 2D method's measurement error, as §4.16 recommends.
- Values are shifted to the 10 km/h reference that `pace_slope` uses, and `pace_slope` is converted from per m/s to per km/h.
- One-sided ("lower is better") metrics get `low = 0` and an empty low-side explanation.
- Each band carries `source: verified | convention` (shown in the admin band editor).

| metric | research | stored (10 km/h) | note |
| --- | --- | --- | --- |
| cadence | 171.4 ± 10.5 spm at 12.6 km/h, +10 spm per m/s | 164.2 ± 10.5 → [154, 175], tol 10.5, slope 2.8/km/h | verified (S54) |
| ground_contact_time | 250.3 ± 20.7 ms at 11 km/h, −12.7 ms per km/h | 263 ± 25.6 (20.7 ⊕ 15 ms error) → [237, 289], tol 25.6, slope −12.7 | verified (S34) |
| vertical_oscillation | 8.7 ± 1.3 cm, lower better | [0, 10.0], tol 1.6 (1.3 ⊕ 1 cm) | verified (S45); pelvis reads higher than COM |
| knee_flexion_contact | 17.8 ± 4.0 (lab A) and 10.2 ± 4.8 (lab B) | pooled 14 ± 5.8 → [8, 20], tol 6 | verified (S45, S47), pooled across labs |
| knee_flexion_stance_peak | 46.3 ± 4.5 at 10.4 km/h | 46 ± 6 (4.5 ⊕ 4° 2D error) → [40, 52], tol 6 | verified (S45) |
| pelvic_drop | 3.7 ± 1.9, lower better | [0, 5.6], tol 2.5 | verified (S47); 2D measurability is weak, starts at low confidence |
| overstride_shank_angle | no verified mean | starter [0, 10], tol 3 | convention |
| trunk_lean | (different definition) | starter [3, 10], tol 2 | convention |
| hip_extension_toeoff | ~10° illustrative | starter [10, 20], tol 4 | convention |
| arm_carriage, knee_alignment, lateral_trunk_lean, step_width | none verified | starter values | convention |

The reference bands are starting defaults, not clinical cut-offs. Have a physiotherapist or biomechanist review them before launch.

## Product

- **Phase stops.** The kickoff prompt asks to stop after each phase. The project owner asked for an uninterrupted end-to-end build, so each phase ends with a summary in `PROGRESS.md` and work continues.
- **Share links** expire after 14 days by default (the coach can pick 1, 7, 14 or 30 days). The shared page shows the athlete's first name only.
- **Keyframes.** For each view, three keyframes are captured from the analysed video: foot strike, midstance and toe-off of the median-quality stride. The report reopens from these keyframes and the stored keypoints, with no video needed.
