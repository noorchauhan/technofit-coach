# Analysis pipeline and metric definitions

Only stage 2 uses a neural network. Everything else is deterministic TypeScript in `packages/biomech`.
Where `ML_RESEARCH.md` gives a verified method or value that differs from this file, prefer the research and log it in `DECISIONS.md`.

## Research findings to act on first (details and sources in ML_RESEARCH.md)

- Ochy's own white paper validated classical heuristics on 2D keypoints at 60 Hz: foot strike after Milner & Paquette, toe-off as peak knee extension after Fellin et al., median filter then a 4 Hz Butterworth low-pass. Reported errors against force plates: step frequency MAE about 1.9 steps/min, contact time MAE about 30 ms, knee angle ICC 0.79, hip 0.48, ankle 0.16. Stock MediaPipe on the same trials: 3.3 steps/min, 36 ms, knee ICC 0.63, and no usable output in about 19% of trials. Treat these as the bar to match, and treat ankle and elbow angles as low confidence.
- Implement the event detector recommended in ML_RESEARCH.md section 2.4 (heel-or-toe descent arrest for strike, toe lift-off for toe-off, pelvis and knee cross-checks) rather than the threshold-only starter in `starter/`.
- Seed reference ranges from the verified table in ML_RESEARCH.md section 4.16 (mean, sd, reference speed, speed slope) and band by z-score (within |z| <= 1, close 1-2, outside > 2), widening sd by the method's measurement error. Rows without a verified value keep the starter defaults in `seed/reference-bands.json` and are marked `convention`.
- Foot strike classes (Altman & Davis, confirmed through citing papers): foot strike angle < -1.6 deg forefoot, -1.6 to 8.0 midfoot, > 8.0 rearfoot.
- MediaPipe model card: subjects beyond about 4 m are out of scope. Film at 3-4 m or crop to the runner's bounding box before inference. Compare VIDEO mode (tracks and smooths) with per-frame IMAGE mode on real clips and keep the better one.
- Filter cutoff is a tuning parameter: 4 Hz (Ochy) flattens peaks; test 6-12 Hz against the synthetic generator and real clips.

## Coordinate conventions

- Pixels, origin top-left, y down. MediaPipe returns x,y normalised 0–1 per axis: multiply by frame width/height before any geometry.
- After normalisation the runner always faces +x (mirror x if not).
- `Frame = { tMs: number; pts: Pt[33] }`, `Pt = { x, y, v }` where v is visibility 0–1.
- Keypoint indices (MediaPipe Pose): shoulders 11/12, elbows 13/14, wrists 15/16, hips 23/24, knees 25/26, ankles 27/28, heels 29/30, foot index (toe) 31/32. Odd = left, even = right.

Long and triple jump have their own stages, measures and ranges: see `JUMPS.md`.

## Stages

1. **Decode** every frame with its real presentation timestamp (never assume fps). Downscale so the long side is <= 1280 px.
2. **Pose**: `PoseLandmarker.detectForVideo(bitmap, tMs)`, `numPoses: 1`, model `pose_landmarker_full.task` (offer lite on slow devices).
3. **Clean**: mark points with v < 0.5 missing; linearly interpolate gaps <= 5 frames (scale with fps); zero-lag 2nd-order Butterworth low-pass (forward + backward), cutoff ~8 Hz default (configurable 6–12 Hz).
4. **Normalise**: detect direction from mean hip x-velocity (overground) or toe-ahead-of-heel sign (treadmill); mirror; estimate ground line as a robust linear fit through the lowest foot points; body pixel height = median (ankle-to-head distance) -> scale px to metres with athlete height.
5. **Gait events** per foot (below).
6. **Metrics** per stride, then median across valid strides; keep left and right separately.
7. **Bands + confidence + quality**.

## Gait events (v1, rule-based)

Signals per foot: `footY = max(heel.y, toe.y)` (lowest point, y down), its velocity and acceleration; `footXrel = ankle.x - midHip.x` and its velocity.

- `groundY` = 95th percentile of footY over the clip (or the fitted ground line at that x). `band` = 2.5% of body pixel height.
- **Foot strike**: first frame of a cycle where `groundY - footY < band` and downward velocity has dropped below a small threshold. Cross-check: `d(footXrel)/dt` changes from positive (swinging forward) to negative within +-2 frames; if the two disagree by more than 3 frames, lower the event confidence.
- **Toe-off**: last frame with `groundY - toe.y < band` before toe vertical acceleration peaks upward.
- Sub-frame refinement: linear interpolation of the threshold crossing.
- Validity: 100 ms < contact < 500 ms; left and right alternate; stride time within +-25% of the clip median.
- Side-view left/right: the model labels sides, but swaps occur in profile. Enforce alternation and continuity of the foot track; if labels flip, re-assign by trajectory continuity.

No learned event model (project owner's decision, 2026-11-25): events stay rule-based, using Ochy's published techniques and the research they cite. Improve accuracy by recalibrating thresholds and offsets on labelled clips (`/lab/label`, `pnpm compare`), not by training. See DECISIONS.md.

## Side-view metrics

| key | Definition | Unit |
| --- | --- | --- |
| cadence | 60000 / median(time between consecutive foot strikes, either foot) | steps/min |
| ground_contact_time | toe-off minus foot strike, same foot | ms |
| flight_time | next foot strike (other foot) minus toe-off | ms |
| duty_factor | contact time / stride time (same-foot strike to strike) | % |
| foot_strike_angle | angle of heel->toe segment vs ground line at foot strike; positive = heel lower | deg |
| foot_strike_pattern | classify foot_strike_angle into rearfoot / midfoot / forefoot (cut-offs from research; descriptive, not good/bad) | enum |
| overstride_shank_angle | shank (knee->ankle) angle forward of vertical at foot strike | deg |
| overstride_distance | (ankle.x - midHip.x) at foot strike / leg length (hip->ankle standing) | ratio |
| knee_flexion_contact | 180 - angle(hip, knee, ankle) at foot strike | deg |
| knee_flexion_stance_peak | max of the same between foot strike and toe-off | deg |
| hip_extension_toeoff | angle of thigh (hip->knee) behind the trunk line (midShoulder->midHip) at toe-off | deg |
| trunk_lean | angle of midHip->midShoulder vs vertical, mean over stride; positive forward | deg |
| vertical_oscillation | peak-to-peak midHip height per step, px -> cm; also % of height | cm |
| heel_kick | max knee flexion during swing | deg |
| arm_carriage | mean angle(shoulder, elbow, wrist) | deg |
| speed | treadmill: entered. Overground fixed camera: midHip dx/dt in body heights/s x height | km/h |
| step_length | speed x step time | m |

## Back-view metrics

| key | Definition | Unit |
| --- | --- | --- |
| pelvic_drop | tilt of hip-hip line vs horizontal at midstance, swing side lower; per stance side | deg |
| knee_alignment | frontal-plane projection angle hip-knee-ankle at midstance, deviation from straight | deg |
| step_width | lateral ankle offset from body midline at foot strike / pelvis width | ratio |
| lateral_trunk_lean | midHip->midShoulder vs vertical at midstance | deg |

Midstance = frame of minimum midHip height within the stance phase (side) or midpoint of stance (back view, where events come from foot vertical motion and apparent size change).

## Symmetry

`symmetry_pct = |L - R| / mean(L, R) * 100` for each left/right metric. Flag above 10%.

## Bands

`applyBands(metric, band, athlete)`: band has `low`, `high`, `tolerance`, optional `pace_slope` (shift per km/h from a 10 km/h reference). State: `within` if low <= v <= high; `close` if within one tolerance outside; else `outside`. Direction label from `direction_low` / `direction_high`. Seeds: `seed/reference-bands.json` (starter defaults; replace with verified values from `ML_RESEARCH.md`).

## Confidence

Start `high`; drop one level for each: fps < 100 (timing metrics only); fps < 50 (timing -> low); camera-angle warning (angles); mean visibility of the involved keypoints < 0.7; fewer than 6 valid strides; metric intrinsically weak in 2D (ankle angles, arm carriage, pelvic drop start at `medium` or `low`).

## Priority ranking

`priority = distance_outside_band (in tolerance units) x evidence_weight x confidence_factor` (high 1, medium 0.7, low 0.4). Top three feed the focus card and the LLM. Evidence weights: 3 = vertical_oscillation, knee_flexion_stance_peak, overstride_shank_angle, trunk_lean, pelvic_drop; 2 = cadence, ground_contact_time, duty_factor; 1 = others.

## Expected accuracy (from published work on similar pipelines)

Sagittal joint angles from single-camera 2D pose: RMSE roughly 3–8 deg against marker-based capture. Timing: about +-1 frame per event (8 ms at 120 fps, 17 ms at 60 fps, 33 ms at 30 fps). Average over many strides. See `SOURCES.md`.

## Outputs

```ts
type MetricResult = {
  key: string; value: number; unit: string;
  left?: number; right?: number; perStride: number[];
  state: 'within' | 'close' | 'outside' | 'info';
  direction?: string; band?: [number, number];
  confidence: 'high' | 'medium' | 'low';
};
type AnalysisResult = {
  engineVersion: string; view: 'side' | 'back'; fps: number; strideCount: number;
  events: { foot: 'L' | 'R'; type: 'strike' | 'toeoff'; tMs: number; frame: number }[];
  metrics: MetricResult[]; priorities: string[];
  quality: { overall: 'good' | 'fair' | 'poor'; checks: { key: string; status: 'pass' | 'warn' | 'fail'; message: string }[] };
  keyframes: { label: 'foot_strike' | 'midstance' | 'toe_off'; frame: number; tMs: number }[];
};
```
