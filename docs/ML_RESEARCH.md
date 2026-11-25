# ML_RESEARCH.md — Running form analysis from phone video: how Ochy works and the science needed to rebuild that class of system

Research date: 2026-11-25. Audience: a coding agent building a browser-based (TypeScript, MediaPipe / ONNX Runtime Web) running-form engine.

## 0. How to read this file

**Verification tags**

- **[V]** VERIFIED: the value was read from the cited page during this research session. Pages were read through an automated fetch-and-extract tool, not by eye on the raw PDF/HTML, so treat [V] as "the source page says this" and spot-check any number that becomes a hard-coded constant.
- **[V2]** verified only through a second paper that quotes the original (original not opened).
- **[U]** UNVERIFIED: from memory, from a search snippet, or my own derivation/estimate. Derivations are labelled "derived".
- **[INF]** my inference about Ochy. Not stated by Ochy.

**Source references** are `[S#]`, resolved in the numbered list in section 9.

**Access problems that shaped this file**: PubMed and PMC article pages returned a bot-check page; Wiley, Taylor & Francis, Springer, Nature, SAGE and ResearchGate refused the fetch. Where possible I used institutional repositories, publisher abstract pages, or the NCBI BioC full-text API instead. Section 8 lists everything that could not be verified.

---

## 1. Ochy's own material

### 1.1 What Ochy states about its architecture [S1]

Three layers [V]:

1. Computer-vision layer: a proprietary, running-specific pose estimator that tracks joints, computes joint angles, detects foot strike and toe-off, and from those derives cadence, ground contact time and flight time.
2. Biomechanics layer: combines the measured data with personal inputs ("morphology", running habits) and literature to define an "optimal" posture and performance parameters for that runner.
3. Corrective layer: compares the runner with that optimum and proposes exercises.

Other claims on the page [V]: "200+" papers behind the model; results in under 60 s; six ongoing research collaborations; three named university collaborations (University of Suffolk: validation of spatiotemporal and angular measures from monocular video; University of Rennes 2: validation of angular precision and spatiotemporal robustness of "the new Ochy engine"; Mohi-ud-Din Islamic University: gait differences between obese and normal-weight women in Mirpur, AJK). The page links no paper for any of the three collaborations. Papers linked: the Ochy white paper [S2], Milner & Paquette [S30], Lussiana [S51], Fellin [S31], Skejø (Fourier-series description of running kinematics), Moore [S53], Folland [S46].

### 1.2 The white paper: "Precision of a smartphone application to perform running form analysis" (Ochy, May 2025) [S2]

URL: https://ai.ochy.io/hubfs/Ochy_AI_Validation.pdf. No individual authors or affiliations listed [V]. Ethics approval came from COERLE, the Inria ethics committee [V]. [INF] This is very probably the Rennes work (Inria Rennes / M2S share a campus with Rennes 2), but the paper does not name M2S, Rennes 2 or ENS Rennes.

**Design [V]**

| Item | Value |
|---|---|
| Participants | 9 recreational runners (6 M, 3 F), 1.782 ± 0.071 m, 69.32 ± 9.3 kg |
| Trials | 12 overground trials each, 4 per speed; 108 trials analysed |
| Speeds | slow 2.53 ± 0.08, comfortable 3.41 ± 0.11, fast 4.33 ± 0.16 m/s (self-selected) |
| Reference | Qualisys, 23 IR cameras at 240 Hz, 42 markers, two AMTI force plates at 500 Hz; markers low-passed at 12 Hz, 4th-order zero-lag Butterworth |
| Reference events | vertical GRF threshold 20 N |
| Video | eight Qualisys Miqus RGB cameras (2 sagittal, 2 frontal, rest at 45°), 60 Hz. Resolution and camera distance not reported |
| Models compared | Google MediaPipe BlazePose vs Ochy's custom running model (architecture, keypoint count and training data not disclosed) |
| Markerless filtering | median filter for outliers, then low-pass Butterworth at **4 Hz** (order not stated) |
| Markerless foot strike | "the approach described by" Milner & Paquette 2015; the paper describes it as using patterns such as vertical position and velocity of the ankle marker |
| Markerless toe-off | Fellin et al. 2010 method: peak knee extension |
| Failure handling | unreliable parameters set to −1 |
| Angles | sagittal 2D hip, knee, ankle, elbow; landmarks per angle not listed |
| Cycle | time-normalised between successive ipsilateral foot strikes |

Note the title says "smartphone application" but the video came from lab RGB cameras at 60 Hz [V]. The fetch tool also flagged that the abstract describes a single-camera setup while the methods describe eight cameras [V].

**Spatiotemporal results [V]**

| Parameter | MAE MediaPipe | MAE Ochy | % error MediaPipe | % error Ochy | Pearson r (MP / Ochy) | ICC(2,1) MP | ICC(2,1) Ochy |
|---|---|---|---|---|---|---|---|
| Step frequency | 3.347 spm | 1.907 spm | 2.10 % | 1.15 % | 0.789 / 0.972 | 0.773 | 0.972 |
| Ground contact time | 0.036 s | 0.030 s | 13.94 % | 11.29 % | 0.688 / 0.849 | 0.609 | 0.680 |
| Swing time | 0.040 s | 0.032 s | 8.65 % | 6.96 % | 0.205 / 0.431 | 0.203 | 0.332 |

Bland-Altman, Ochy [V]: GCT bias −0.012 s (spread ±0.076 s); swing time bias +0.013 s (±0.078 s); step frequency bias −0.4 spm, limits ±5.03 spm. MediaPipe: GCT −0.004 (±0.088) s; swing +0.008 (±0.103) s; step frequency +1.25 spm, limits ±17.05.

Tracking robustness [V]: MediaPipe failed to yield at least one spatiotemporal parameter in 21 of 108 trials (19.4 %); Ochy failed in 1.

**How the marketing "accuracy" numbers arise [V + derived]**: the paper's section 4.2 reports "global precision" of 98.95 %, 88.71 % and 93.04 % for step frequency, GCT and swing time. These equal 100 − percentage error (100 − 11.29 = 88.71; 100 − 6.96 = 93.04). For step frequency 100 − 1.15 = 98.85, which is the figure used in the product announcements [S3][S4]; the paper's 98.95 looks like a typo. So "88.71 % accurate GCT" means a mean absolute error of 30 ms on a roughly 250 ms quantity at 60 Hz. "Flight time 93.04 %" in the announcements is the paper's swing-time figure [V]; swing time (toe-off to next same-foot strike) is not flight time (both feet airborne), so the label in the marketing is loose.

**Joint angles, ICC(2,1) [V]**

| Joint | MediaPipe | Ochy |
|---|---|---|
| Knee | 0.63 | 0.79 |
| Hip | 0.33 | 0.48 |
| Ankle | 0.09 | 0.16 |
| Elbow | 0.10 | 0.11 |

Per-joint MAE in degrees is shown only in a figure, not as numbers [V]. Model effect on MAE significant for knee and ankle, not for hip (p = 0.077) or elbow [V]. Speed affected GCT and swing errors and knee/ankle errors [V].

**Limitations acknowledged [V]**: 60 Hz frame rate limits event timing, especially toe-off; no timing alignment or camera calibration correction; overground only; shoe colour close to the force-plate colour hurt foot tracking; n = 9.

**Takeaways for a rebuild [INF]**

- Ochy's public evidence supports cadence strongly, GCT moderately, swing/flight weakly, knee angle moderately, hip weakly, ankle and elbow not at all. Ochy says the same in softer words in its update post (knee best, hip "performs well", ankle and elbow limited by 2D pose) [S4].
- The event logic it validated is two classical heuristics on 2D keypoints, not a learned event detector.
- A 4 Hz cutoff is very low for running (stride frequency is about 1.4 Hz, so only the first two or three harmonics survive). It will flatten peak knee flexion and blur events. It is probably a pragmatic choice against keypoint jitter at 60 Hz.

### 1.3 Later event-detection work Ochy describes [S5] (blog, 12 Apr 2025)

Ochy benchmarked several unnamed new algorithms for side-view treadmill foot landing on one treadmill video set [V]. Reported: best initial-contact method 99.6 % "accuracy", described as off by less than one video frame; second-best 97.4 % with 2 false positives; both "2 to 3 times better" than production; best toe-off method 92.7 %; "up to 85 % fewer errors" overall [V]. No algorithm description, dataset size, frame rate or definition of "accuracy" is given, and the methods were "moving into user testing" [V].

### 1.4 Back-view update [S6] (blog, 5 Sep 2025)

A new back-view model replaced the old one [V]. Stated: keypoint precision 12 px; average angle error below 2.5°; a "48 %" accuracy improvement (baseline not defined); pronation/supination neutral band **−3° to +3°**; angles displayed as means with two decimals; an example stride moved from −13° on the old scale to −2.39° (neutral) on the new one; running-style classification was re-tuned because the "Gazelle" class had been over-represented [V]. No reference system or sample is given for the 2.5° figure [V].

### 1.5 Inputs, filming protocol, metrics, scoring: what Ochy publishes

**User inputs**

- Height and weight are requested at recording or upload (App Store listing) [S25] [V].
- Running speed is now estimated from the video itself (update of 4 Jul 2025); no method is given [S4] [V]. The task brief says Ochy asks for pace; I did not find a public Ochy page that says so [U]. A consumer blog post says there is no manual input [S20] [V], which conflicts with the App Store text.
- Retail flow adds a customer questionnaire before filming [S9] [V].

**Filming protocol [V unless marked]**

| Item | Overground (help centre) [S8] | Retail / treadmill [S9][S10] | Other sources |
|---|---|---|---|
| Camera motion | fixed, do not pan; runner passes through frame | tripod or counter | level guide and "phone moved" warning in app [S25] |
| Orientation | landscape | treadmill full-body: portrait; treadmill pronation clip: portrait, framed feet to hips | landscape or portrait accepted [S25] |
| Distance | about 7 m from runner | side view 3 to 4 m; back view 2 to 3 m, directly behind | |
| Camera height | not stated | lens at hip height (side view) | |
| Duration | not stated | about 5 to 10 s continuous running at natural pace | "10-second video" [S20][S26] |
| Space | | treadmill, or flat lane of at least 10 m | |
| People | one person only | one person only | group shots confuse the model [S26] |
| Framing | whole body, head to toe | runner must fit an on-screen silhouette guide | |
| Clothing / light | | shorts or tight kit; bright even light, no hard shadows; little background motion | |
| Frame rate | not stated anywhere by Ochy | not stated | a third-party review advises 60 fps or more when filming outside the app [S27] |
| Processing | | results typically under 1 min | upload includes a trim step [S25] |

**Side-view outputs [S11][S13][S25] [V]**

Body-segment items (each gets a score, a diagram and exercises):

| Ochy item | Ochy's definition | Measured when |
|---|---|---|
| Head position / head angle | head relative to a level straight line | not stated |
| Arm flexion / arm angle | elbow angle | at foot strike |
| Torso lean / back angle | torso relative to a straight (vertical) line | not stated |
| Front knee / front leg angle | knee flexion of the leading leg | at foot strike |
| Back knee ("heel kick") / back leg angle | knee flexion of the opposite (trailing) leg | at foot strike |
| Overstride | foot position relative to the body's centre of gravity | at landing |
| Foot landing / foot strike angle | described as the relation between foot and tibia; classes heel, flat (midfoot), forefoot | at landing |

Spatiotemporal items: running speed, time of flight, ground contact time, duty factor, step frequency, stride length, step length [S11]; the retail manual lists step frequency, step length, GCT, swing time, duty factor [S13]. "Vertical oscillation" and "leg cycle" appear in the App Store description [S25]. Ochy's help text describes duty factor as a ratio of contact to flight phases [S11], which is not the standard definition (section 4.4).

Joint-angle graphs over the cycle: knee, hip, elbow [S11]; the blog also names the ankle; left and right curves are overlaid to show asymmetry [S18].

Running style: five classes, **Bounce, Hop, Push, Stick, Sit**, derived from flight time, contact time, duty factor, step frequency and step length [S11] [V]. [INF] These are exactly the style names of van Oeveren et al. 2021 [S56], whose two axes are duty factor and step frequency, so Ochy's style classifier is almost certainly a partition of that plane. The older "Gazelle" label [S6] suggests an earlier, different taxonomy.

**Back-view outputs [S12][S13][S6] [V]**

| Ochy item | Ochy's definition | Published threshold |
|---|---|---|
| Pelvic drop | angle of the left-right hip line against horizontal while one foot is on the ground | more than 4° suggests asymmetry or glute weakness [S12] |
| Knee alignment (abduction/adduction) | knee position relative to the hip-ankle line; knee inward = "abduction" (valgus), outward = "adduction" | none |
| Foot pronation angle | inward/outward roll of the foot after contact, "an angle calculation at the rear of the foot" [S17] | neutral −3° to +3° [S6] |
| Overall symmetry | left vs right | none |

Back view exists for treadmill, overground (Feb 2026) and walking (Sep 2026, retailers) [S22][S29] [V].

**Scoring and banding**

- The report shows an overall gait score as a percentage (a screenshot shows 75 %) and a score per body part [S14][S21] [V].
- The "within / close to / outside ideal range" wording in the task brief was not found on any public page I could read [U]. No band thresholds, no weighting and no formula for the overall score are published [V that they are absent from the pages read].
- How ranges are personalised by height, weight or pace is not published. Ochy only says the biomechanics layer uses morphology and habits [S1], and a third-party review says the comparison is against a reference posture "calculated for your build" [S27].

**API [S7]**: announced 19 Jun 2026; can trigger a full analysis and return "structured insights", has schemas and user-management endpoints; documentation is gated behind a request form (https://forms.ochy.io/r/2Ex2Yb) [V]. No public endpoint list, JSON schema or metric list was found.

**Company facts**: founders Khaldon Evans (CEO), Perrine Chapot (COO / biomechanics), Victor Dequidt (CTO, Epitech, joined March 2022); incorporated in France 27 Jul 2021; first MVP analyses were done manually [S23][S24] [V]. €1.7 M pre-seed, Feb 2025 [S26] [V].

### 1.6 Patents, theses, third-party studies

- **Patents**: none found. Searches for assignee "Ochy" with the three founders' names returned nothing relevant; Google Patents could not be queried directly (robots block). Treat as "not found", not "none exist" [U].
- **University of Suffolk and Rennes 2 validation studies**: no paper, abstract, poster or thesis found beyond the white paper [U].
- **Mohi-ud-Din Islamic University study**: not found [U].
- **Third-party use**: Hatchett et al. 2025 used Ochy as the gait tool across four running surfaces, with at least 30 s recorded per condition, but report only correlations between undefined Ochy variable codes and anthropometrics, give no camera protocol and make no validity claim; two of its tables are identical, so data quality is doubtful [S28] [V]. Recent scoping reviews of smartphone markerless capture do not mention Ochy [S75][S77] [V].

### 1.7 What I infer a faithful re-creation needs [INF]

1. A 2D keypoint model with heel and toe points, robust to side-on runners at 3 to 7 m.
2. Median/Hampel outlier rejection plus a low-pass filter.
3. Heuristic foot-strike and toe-off detection, with calibration offsets.
4. Per-event "snapshot" angles (at foot strike, mid-stance, toe-off) plus cycle curves.
5. Spatiotemporal metrics, with duty factor and cadence feeding a style classifier.
6. Reference ranges conditioned on speed and body size, a three-band label per metric, and a weighted overall score.
7. A rule table mapping out-of-range metrics to exercises.

---

## 2. Gait event detection

### 2.1 Published kinematic algorithms (marker data unless stated)

Sign convention where given: positive = kinematic event later than force plate.

| Method | Foot strike (FS) rule | Toe-off (TO) rule | Validation | Error vs force plate | Source |
|---|---|---|---|---|---|
| **Milner & Paquette 2015** | time of **peak downward vertical velocity of the pelvis** (strike-pattern independent). Compared with two heel methods from Fellin | none | 22 runners (11 rearfoot, 11 non-rearfoot), overground, 200 Hz | offset 3 frames (about 15 ms), identical for both strike groups; random error about 7 frames (35 ms). Heel methods: random error 6 to 9 frames, offsets 4 or 7 frames **depending on strike pattern** [V, abstract only; threshold details not visible] | [S30] DOI 10.1016/j.jbiomech.2015.07.036 |
| **Fellin et al. 2010** | best two: (a) minimum vertical position of the distal heel marker; (b) heel vertical velocity changing from negative to positive | best: **peak knee extension** (second extension peak) | 40 runners (20 overground, 20 instrumented treadmill), 3.35 m/s; five methods compared | FS absolute error 22.4 to 24.6 ms (both modes); TO absolute error 4.9 ms overground, 5.2 ms treadmill [V, abstract only] | [S31] J Sci Med Sport 13(6):646-650 |
| **Smith et al. 2015 (Salford)**, new algorithm | first maximum of vertical displacement between heel marker and PSIS (pelvis) marker | local extremum of vertical displacement between 2nd metatarsal head and PSIS, nearest to the second knee-extension peak | 20 elite runners, 5.6 m/s, 6 rearfoot / 8 midfoot / 6 forefoot; 240 Hz markers (10 Hz filter), 1200 Hz force, 20 N threshold | FS +1.2 ± 17.1 ms, RMS 14.1; TO +4.7 ± 5.9 ms, RMS 9.2; contact time +3.5 ± 18.2 ms, RMS 18.4 (true 167.6 ms). FS RMS by pattern: rearfoot 5.9, midfoot 14.0, forefoot 22.4 ms [V] | [S32] |
| Alton (as adapted by Fellin), in Smith 2015 | minimum vertical heel position | minimum of 2nd metatarsal vertical position nearest second knee-extension peak | same | FS +32.0 ± 14.1 (RMS 32.3); TO −3.8 ± 4.2 (RMS 6.1, best TO) [V] | [S32] |
| Dingwell, in Smith 2015 | first peak of knee extension | second peak of knee extension | same | FS −27.4 ± 7.4 (RMS 27.9); TO +13.8 ± 10.5 (RMS 19.7) [V] | [S32] |
| Hreljac & Stergiou, in Smith 2015 | minimum foot angular acceleration nearest first knee-extension peak | minimum shank angular acceleration nearest second peak | same | FS −20.0 ± 8.6 (RMS 23.1); TO +34.1 ± 50.7 (RMS 66.6) [V] | [S32] |
| Zeni (walking method), in Smith 2015 | maximum fore-aft heel-to-PSIS displacement | maximum fore-aft toe-to-PSIS displacement | same | FS +18.7 ± 81.4 (RMS 151.7); TO +91.4 ± 22.5 (RMS 106.4). Unsuitable for fast running [V] | [S32] |
| **Handsaker et al. 2016** | search window opens when heel fore-aft velocity first falls below 1.5 m/s and closes at next minimum of vertical heel position. FS = **first of the vertical-acceleration peaks of heel and first-metatarsal markers** (TDA) | window opens 100 ms after FS, closes when vertical toe position exceeds 0.1 m or peaks. TO = **vertical jerk peak of the toe (hallux) marker** (TOJ) | 20 runners, 3 self-selected speeds, 538 contacts, about 2/3 rearfoot; 1000 Hz capture, 15 Hz filter, downsampled to 250 Hz; 5 N threshold | FS +3.1 ms (95 % limits −11.8 to +18.1), RMSE 8.3; TO +2.1 ms (−8.1 to +12.2), RMSE 5.6; contact time −1.1 ms (−18.6 to +16.4), RMSE 9.0. Acceleration-peak TO was worse (+12.3 ms, RMSE 13.1) [V] | [S33] |
| **Patoz et al. 2021** | "mid-toe" = midpoint of 1st and 5th metatarsal heads, height re-zeroed to its global minimum. In a 120 ms window centred on mid-toe height crossing 3.5 cm on descent, FS = **first of the heel and mid-toe vertical-acceleration maxima** | **mid-toe height reaches 3.5 cm on ascent** (fallback 4 cm, then 4.5 cm) | 100 recreational runners, non-instrumented-style protocol on instrumented treadmill at 9, 11, 13 km/h; 200 Hz, 20 Hz filter; 20 N threshold | FS bias −4.4 / −4.8 / −4.6 ms, RMSE about 8 ms; TO bias +3.5 / +0.2 / −1.8 ms, RMSE 6.6 to 8.6 ms; contact time bias +7.9 / +5.1 / +2.8 ms, RMSE 13.7 / 11.2 / 9.9 ms (about 4.5 to 4.9 %). FS RMSE by pattern: forefoot 4.1, midfoot 10.0, rearfoot 11.1 ms [V] | [S34] DOI 10.1016/j.jbiomech.2021.110737 |
| **Leitch et al. 2011** | rearfoot strikers: vertical acceleration of posterior-heel marker plus vertical position of hallux marker. Midfoot strikers: vertical velocity of the mean of heel and metatarsal markers | vertical acceleration and position of the hallux marker, best for all strike types | overground and treadmill; 10 N threshold | numbers not in the abstract text retrieved [V for rules; errors U] | [S35] |
| Okada et al. 2016 (ISBS) | per-step strike classification from foot angle (±7° rules), then height threshold above each step's minimum: heel (heel strikers, offset is a linear function of speed) or 5th metatarsal (others, fixed 0.01 m) | 5th metatarsal rising above a speed-dependent height threshold | 16 men, treadmill 150 to 400 m/min, 250 Hz; reference = 200 fps video | RMS 4.5 to 7.8 ms (FS), 4.9 to 8.8 ms (TO); about 95 % within one 60 Hz frame [V] | [S37] |
| **Alvim et al. 2015** | five kinematic methods on treadmill walking and running at several speeds | | | abstract not retrieved [U] | [S36] |

### 2.2 Learned methods and methods built for 2D pose keypoints

| Method | Input | Model / rule | Data | Result | Source |
|---|---|---|---|---|---|
| **FootNet** (Rivadulla et al. 2021) | 4 marker-derived signals: distal tibia fore-aft velocity, ankle plantar/dorsiflexion angle, foot-COM fore-aft velocity, foot-COM vertical velocity; 10 Hz filter; 200 Hz | 2 × Bi-LSTM (400 units), dense 200 ReLU, sigmoid contact/no-contact per sample | 5 treadmill datasets, 3 labs, 36,212 cycles; test set 22 runners / 8,712 cycles | FS RMSE 5 ms (limits −10 to +7), TO RMSE 6 ms (−10 to +10), contact time RMSE 8 ms (±15) [V]. Code: github.com/adrianrivadulla/FootNet; no LICENSE file in the repo root (404) [V] | [S38] |
| **Young et al. 2023** (single smartphone, BlazePose) | hip-knee-ankle "leg extension angle" from 2D keypoints, 5-sample moving average | peaks above the 90th percentile of that angle (two per stride); the peak preceded by the deeper minimum is IC, the other is final contact | 31 runners, treadmill, iPhone 13 about 1.8 m away, side view (paper says 240 fps in methods and 60 fps in discussion); Vicon 200 Hz reference | contact/swing/step time ICC(2,1) ≥ 0.751, mean error 0.011 to 0.014 s (near leg) and 0.014 to 0.033 s (far leg); cadence ICC 0.981, error 1.2 steps; knee flexion ICC 0.961 / 0.979; foot angle ICC 0.981 near side, 0.844 far side (underestimated); strike-type accuracy 95.2 % / 89.8 % [V] | [S39] |
| **Mundt et al. 2024** | 2D keypoints (OpenPose) vs projected 3D markers | a threshold algorithm designed for 3D markers, run at four frame rates | sprint/running data | needs **at least 100 Hz**; a 20 ms touchdown offset changed knee angle at touchdown by up to 20°; conclusion: event detection is the bottleneck and 3D-derived rules transfer poorly to 2D video [V, abstract] | [S40] DOI 10.1111/sms.14693 |
| Mundt, Colyer, Alderson 2024 (ISBS) | 2D keypoints from nine camera views, walking and running | LSTM | not stated in abstract | detection accuracy 86.3 to 96.1 %, F1 76.2 to 92.5 %; view-dependence remains a problem [V, abstract] | [S41] |
| Zhang et al. (arXiv 2503.00794), **walking** | pelvis, heel, toe marker positions and velocities | LSTM(128) + dense; compared with Zeni, Desailly, O'Connor, Ghoussayni, Hreljac, Hsue, Bonci | 588 adults, 4,363 cycles, 200 Hz | heel strike: LSTM −0.72 ± 9.56 ms, Zeni +4.78 ± 9.56 ms; fixed velocity thresholds (Ghoussayni) biased by about 50 to 60 ms [V] | [S42] |
| Ochy white paper | 2D keypoints at 60 Hz | Milner & Paquette-style FS; Fellin knee-extension TO | 9 runners overground | GCT MAE 30 ms, swing MAE 32 ms, step frequency MAE 1.9 spm [V] | [S2] |

No public dataset of running video with frame-level contact labels designed for training a 2D-keypoint event network was found, other than the request-access BioCV set (section 7) [U].

### 2.3 What the evidence implies for noisy MediaPipe keypoints

1. **Frame rate is the hard limit.** One frame is 33.3 ms at 30 fps, 16.7 ms at 60, 8.3 ms at 120, 4.2 ms at 240. Contact time is a difference of two events, so with nearest-frame events its quantisation error alone has SD of about frame/√6 (derived [U]): 13.6 ms at 30 fps, 6.8 ms at 60 fps. Mundt's 100 Hz minimum [S40] and Ochy's 11 % GCT error at 60 Hz [S2] are consistent with that. Recommend 120 fps or more for GCT and flight time; flag those metrics as low confidence below 60 fps; always interpolate events to sub-frame time.
2. **Acceleration and jerk peaks (Handsaker, Patoz) are the most accurate marker methods but are the least usable on pose keypoints**, because double differentiation of 1 to 2 px jitter at 30 to 60 fps swamps the signal. Use them only at 120 fps or more with good foot confidence.
3. **Position/velocity rules survive noise.** Usable families: foot-height threshold on ascent (Patoz TO, Okada), heel/toe vertical velocity sign change (Fellin FS), pelvis peak downward velocity (Milner & Paquette), peak knee extension (Fellin TO), foot-to-pelvis vertical displacement extremum (Smith).
4. **Use "first of heel or toe" for foot strike**, as Handsaker and Patoz do, so forefoot strikers are not detected late. Heel-only rules have strike-pattern-dependent offsets [S30][S32].
5. **Pelvis peak downward velocity is the best cross-check**: it does not need foot keypoints at all and has the same offset for all strike patterns [S30]. Physics note (derived [U]): the centre of mass reaches peak downward velocity when vertical GRF equals body weight, which is shortly after contact, so this event should lag true contact; the 15 ms offset is consistent with that. Subtract a calibrated offset.
6. **Peak knee extension for toe-off** is accurate at 3.35 m/s (about 5 ms [S31]) but drifted late (+13.8 ms) at 5.6 m/s in elites [S32]. Prefer the toe-height rule and use knee extension as fallback or consistency check.
7. **Far-side leg is worse** (Young: far-leg timing error up to 33 ms; Wade: occluded-side variability 40 to 108 % higher) [S39][S74]. Weight near-side events more heavily, or film both sides.
8. **Fixed velocity thresholds do not transfer across speeds** [S42]; make any velocity threshold relative to running speed or to the in-window peak.

### 2.4 Recommended algorithm ("first-of-heel-or-toe descent arrest" + "toe lift-off", pelvis and knee cross-checks)

This is my synthesis of [S30][S31][S33][S34], not a published, validated algorithm. Every threshold is a starting value to be calibrated on labelled data (section 7).

**Inputs per frame**: time `t` (s, from container timestamps); for each side `hip, knee, ankle, heel, toe` keypoints with confidence (MediaPipe indices in section 5.1).

**Pre-processing**

1. Drop keypoints with visibility below 0.5; fill gaps of at most 0.1 s by cubic interpolation; reject longer gaps.
2. Resample every coordinate to a uniform grid at `fs = round(median native fps)`.
3. Hampel filter (window 7 samples, 3 scaled MAD), then zero-lag 4th-order Butterworth low-pass: `fcEvent = min(12, fs/5)` Hz for coordinates used in event detection; `fcAngle = min(8, fs/5)` Hz for joint angles.
4. Coordinate frame: flip y so up is positive; multiply x by `dir` so the running direction is +x (`dir` = sign of mean `toe.x − heel.x` over frames where the foot is low); for overground with a fixed camera estimate a ground line `y = a + b·x` through the lowest 10 % of foot points and subtract it (camera roll and slope).
5. Scale: `L` = 95th percentile of `|hip−knee| + |knee−ankle|` on the near side (pixels). Convert thresholds given in metres with `mPerPx = legLengthM / L`, where `legLengthM` is measured or estimated from height (the common anthropometric estimate hip-centre-to-ankle ≈ 0.49 × height is [U]).

```ts
// All arrays are uniform at fs, filtered, in the frame described above.
type Ev = { tFS: number; tTO: number; side: 'L'|'R'; quality: number };

function detectEvents(sig: Signals, fs: number, cfg = DEFAULTS): Ev[] {
  const hipY = mid(sig.L.hip.y, sig.R.hip.y), hipX = mid(sig.L.hip.x, sig.R.hip.x);
  const hipVy = ddt(hipY, fs);                         // central difference
  const out: Ev[] = [];
  for (const side of ['L','R'] as const) {
    const s = sig[side];
    const low   = minPerSample(s.heel.y, s.toe.y);     // lowest foot point, up-positive
    const g     = percentile(low, 5);                  // ground level for this foot
    const h     = sub(low, g);                         // height above ground (px)
    const hToe  = sub(s.toe.y, percentile(s.toe.y, 5));
    const vLow  = ddt(low, fs);
    const vToe  = ddt(s.toe.y, fs);
    const xRel  = sub(s.ankle.x, hipX);                // foot ahead of pelvis = positive
    const knee  = kneeFlexion(s.hip, s.knee, s.ankle); // 0 = straight
    const T     = stridePeriod(xRel, fs, 0.45, 1.1);   // autocorrelation peak, seconds
    // one anchor per stride: foot furthest forward (shortly before contact)
    const anchors = localMaxima(xRel, Math.round(0.6 * T * fs));

    for (const a of anchors) {
      // ---------- foot strike ----------
      const w0 = a - Math.round(0.10 * T * fs), w1 = a + Math.round(0.20 * T * fs);
      const vPeakDown = Math.min(...vLow.slice(w0, w1));          // most negative
      const vEps = cfg.arrestFrac * Math.abs(vPeakDown);           // 0.10
      let iFS = firstIndex(w0 + 1, w1, i =>
        h[i] < cfg.hOnM / sig.mPerPx &&                            // 0.04 m
        vLow[i - 1] < -vEps && vLow[i] >= -vEps);                  // descent arrested
      let tFS = iFS >= 0 ? crossTime(vLow, iFS, -vEps, fs)         // linear sub-frame
                         : NaN;
      // cross-check / fallback: peak downward pelvis velocity minus offset
      const iPel = argMin(hipVy, w0, w1 + Math.round(0.05 * fs));
      const tPel = parabolicPeakTime(hipVy, iPel, fs) - cfg.pelvisOffsetS; // 0.015 s
      let q = 1;
      if (Number.isNaN(tFS)) { tFS = tPel; q = 0.5; }
      else if (Math.abs(tFS - tPel) > cfg.maxDisagreeS) q = 0.6;   // 0.04 s
      tFS += cfg.fsOffsetS;                                        // calibration, default 0

      // ---------- toe-off ----------
      const iMin = Math.round((tFS + cfg.minContactS) * fs);       // 0.10 s, as Handsaker
      const iMax = Math.round((tFS + 0.65 * T) * fs);
      const iFlexPk = argMax(knee, Math.round(tFS * fs), iMax);    // mid-stance knee flexion
      const iExt = firstLocalMin(knee, iFlexPk, iMax);             // peak knee extension (Fellin)
      const iLift = firstIndex(Math.max(iMin, iFlexPk), iMax, i =>
        hToe[i - 1] < cfg.hOffM / sig.mPerPx &&                    // 0.035 m (Patoz)
        hToe[i] >= cfg.hOffM / sig.mPerPx && vToe[i] > 0);
      let tTO: number;
      if (iLift >= 0) {
        tTO = crossTime(hToe, iLift, cfg.hOffM / sig.mPerPx, fs);
        if (iExt >= 0 && Math.abs(tTO - iExt / fs) > 0.05) q *= 0.7;
      } else if (iExt >= 0) { tTO = iExt / fs; q *= 0.6; }
      else continue;
      tTO += cfg.toOffsetS;                                        // calibration, default 0
      out.push({ tFS, tTO, side, quality: q });
    }
  }
  return validate(out);
}
```

**`validate`**: sort by `tFS`; require left/right alternation; require contact time in 0.10 to 0.45 s; require step time within ±25 % of the median; drop the first and last partial steps; for a runner crossing a fixed frame keep only steps in the central 60 % of the image width (least perspective distortion).

**Derived quantities**

```
contactTime_i  = tTO_i − tFS_i
stepTime_i     = tFS_(i+1, other foot) − tFS_i
flightTime_i   = tFS_(i+1, other foot) − tTO_i      (negative => grounded running or walking; report 0 and flag)
strideTime     = tFS_(next, same foot) − tFS_i
cadence (spm)  = 60 / mean(stepTime)
dutyFactor     = contactTime / strideTime            (section 4.4)
```

**Scene-specific cross-checks (cheap, add when available)**

- Fixed camera, overground: the stance foot is stationary in the image. Contact ≈ frames where foot keypoint speed < 0.2 × pelvis horizontal speed and `h` is small.
- Treadmill: during stance the foot moves backward at the constant belt speed. Contact ≈ plateau of foot horizontal velocity; its value in m/s is also a belt-speed estimate.

**Calibration plan**: run the detector on video with force-plate events (BioCV [S87]) at 30, 60, 120 and 200 fps (decimate), fit `fsOffsetS`, `toOffsetS`, `pelvisOffsetS`, `hOnM`, `hOffM` per frame-rate bucket and per strike type, and report bias and limits of agreement in the same form as [S34].

---

## 3. End-to-end pipeline implied by sections 1 and 2 (design summary, [INF])

Task-list mapping: task 1 = section 1; task 2 = section 2; task 3 = section 4; task 4 = section 5; task 5 = section 6; task 6 = section 7.

| Stage | Input | Output | Key choices (section) |
|---|---|---|---|
| 1. Demux and decode | MP4/MOV file | frames + per-frame timestamps, true fps, rotation | WebCodecs + mp4box.js, rVFC fallback (6.3); slow-motion check (6.2) |
| 2. Pose | frames | per-frame keypoints with confidence (hip, knee, ankle, heel, toe, shoulder, elbow, wrist, ear/nose) | MediaPipe full/heavy default, RTMPose Halpe-26 accuracy tier (5) |
| 3. Clean | raw keypoints | uniform-rate, gap-filled, swap-corrected, filtered trajectories; scale in m/px; ground line; running direction | Hampel + zero-lag Butterworth (6.1) |
| 4. Events | trajectories | foot strike and toe-off times per foot with quality score | section 2.4 |
| 5. Spatiotemporal | events + scale | cadence, contact, flight, duty factor, step/stride length, speed, vertical oscillation | 4.1 to 4.6, 6.5 |
| 6. Snapshot angles | trajectories at event times | foot strike angle, overstride, shank angle, knee flexion at contact and peak, trunk lean, hip/thigh extension at toe-off, elbow; back view: pelvic drop, knee alignment, step width | 4.7 to 4.15 |
| 7. Reference and banding | metrics + speed + height | per-metric band, style class, confidence | 4.5, 4.16 |
| 8. Report | bands | scores, curves (time-normalised 0 to 100 % between same-foot strikes), left/right comparison | 1.5 |

Confidence should travel with every metric: frame rate bucket, keypoint visibility, event quality, number of steps averaged (aim for at least 7 per side [S49]) and camera-angle warnings.

---

## 4. Metric definitions and reference values

General cautions:

- 2D angles are projections; 3D lab angles are Cardan angles between segment coordinate systems, often expressed relative to a standing trial. Absolute values differ between labs by several degrees for the same runner (compare knee flexion at contact: 17.8° in [S45] vs 10.2° in [S47]).
- Souza's clinical review states outright that validated cut-offs for "abnormal" running kinematics do not exist [S48] [V]. Every band below is a population reference, not a diagnosis.
- The 2024 meta-analysis of 51 studies (1,115 runners) found only cadence, vertical displacement, vertical stiffness and leg stiffness significantly related to running economy, and biomechanics explained roughly 4 to 12 % of between-runner variance [S52] [V].

### 4.1 Cadence (step frequency)

- **Definition**: steps per minute = 60 / mean step time. Stride rate = half of that.
- **Values [V]**: recreational, preferred speed 2.9 ± 0.5 m/s: 172.6 ± 8.8 spm (n = 45) [S45]. Regular runners on a treadmill: 80.82 ± 4.63, 85.68 ± 5.27, 91.74 ± 6.69 strides/min at 2.5, 3.5, 4.5 m/s, i.e. about 161.6, 171.4, 183.5 spm (n = 28) [S54]. Recreational runners at 2.3 m/s: median 1.36 strides/s (about 163 spm), range 1.18 to 1.48 [S55].
- **Speed effect (derived from [S54])**: about +10 spm per +1 m/s between 2.5 and 3.5 m/s, +12 spm per m/s between 3.5 and 4.5 m/s.
- **Evidence**: economy r = −0.20 (95 % CI −0.35 to −0.05), small but significant [S52]. Raising cadence 10 % lowered COM excursion (8.7 to 7.3 cm), heel-to-COM distance (9.2 to 7.0 cm), braking impulse and knee energy absorption (9.2 to 6.1 J/kg) [S45]. Trained runners self-select within about 3 % of their economical optimum, novices about 8 % [S53]. "180 spm" is a rule of thumb from economy research, not an injury threshold [S48].
- **Evidence strength**: strong for the direction of mechanical effects; moderate for economy; convention only for a universal 180.

### 4.2 Ground contact time (GCT)

- **Definition**: foot strike to toe-off of the same foot. Lab reference: vertical GRF above 5 to 20 N.
- **Values [V]**: recreational runners, treadmill (n = 100): 278.6 ± 24.9 ms at 9 km/h, 250.3 ± 20.7 ms at 11 km/h, 227.9 ± 18.4 ms at 13 km/h [S34]. Elite at 5.6 m/s: 167.6 ± 8.9 ms [S32]. Mixed group over slow to fast self-selected speeds: 256 ± 56 ms, range 139 to 475 [S33].
- **Speed effect (derived from [S34])**: about −12.7 ms per +1 km/h (−46 ms per m/s) between 9 and 13 km/h; flattens at higher speed.
- **Evidence**: pooled correlation with economy −0.02, not significant [S52]; Moore calls the literature conflicting [S53]; shorter GCT relates to performance level (r = −0.35 to −0.37 with performance z-scores) [S46].
- **Evidence strength**: strong as a descriptor and for speed dependence; weak as an economy target.

### 4.3 Flight time

- **Definition**: toe-off of one foot to foot strike of the other. Not the same as swing time (toe-off to next strike of the same foot); swing = stride time − contact time.
- **Values (derived, cross-study, [U])**: step time − GCT. Combining [S54] cadence with [S34] contact times gives roughly 371 − 279 ≈ 92 ms at 2.5 m/s and about 350 − 232 ≈ 118 ms at 3.5 m/s. Use only as a seed.
- **Evidence**: pooled correlation with economy +0.11, not significant [S52]. Lower-duty-factor runners have longer flight [S51].
- **Evidence strength**: descriptor only.

### 4.4 Duty factor (DF)

- **Definition**: fraction of the stride that one foot is on the ground: `DF = tc / (tc + tswing) = tc / strideTime`. [S46] and [S51] both use it as a stride-level ratio (formula image in [S51] not readable, consistent with the values) [V for values, U for exact formula wording]. Ochy's help text calls it a contact-to-flight ratio [S11]; do not copy that.
- **Values [V]**: trained runners averaged over 10 to 18 km/h: low-DF group 0.330 ± 0.018, high-DF group 0.385 ± 0.028 [S51]. Recreational at 2.3 m/s: median 41.25 % (35.6 to 46.7) [S55]; an earlier report cited there gives 42.5 to 56.5 % at 2.1 to 2.6 m/s [S55]. Derived check at 2.5 m/s from [S34]/[S54]: 279 / 742 ≈ 0.375 [U].
- **Speed effect**: falls as speed rises (contact shortens faster than stride time) [S51].
- **Evidence**: both high- and low-DF strategies were similarly economical at endurance speeds [S51]; pooled economy correlation −0.06, n.s. [S52]. Higher DF went with lower peak vertical GRF (R² = 0.585) and lower knee and ankle joint reaction forces at fixed speed [S55]. DF adds 4.5 to 6.4 % explained variance for performance [S46].
- **Evidence strength**: strong as a style axis; no "better" direction.

### 4.5 Running style (dual-axis framework)

van Oeveren et al. 2021 [S56] place runners on two axes at a given speed, duty factor and step frequency, and name five regions: Stick, Bounce, Push, Hop, Sit [V via S55 and the abstract]. The full text was not accessible, so the following are [U]: step frequency is normalised by leg length (commonly `SF · sqrt(l0 / g)`); Stick = high cadence with high DF; Bounce = high cadence with low DF; Hop = low cadence with low DF; Sit = low cadence with high DF; Push = intermediate cadence and DF with long propulsion. DF and stride frequency were uncorrelated in recreational runners (r = 0.036) [S55], so the two axes are independent in practice. Implementation suggestion: z-score both axes against speed-matched references, call |z| < 0.5 on both "Push" (centre) and assign the quadrant otherwise; confirm the mapping against the paper before shipping.

### 4.6 Vertical oscillation

- **Definition (lab)**: vertical range of the centre of mass (or pelvis) per step: highest point in flight minus lowest point in stance [S48]. Folland's strongest variable was pelvis vertical range **during ground contact**, normalised to height [S46].
- **Values [V]**: COM excursion 8.7 ± 1.3 cm at preferred cadence, 2.9 m/s; 10.7 cm at −10 % cadence; 7.3 cm at +10 % [S45].
- **Evidence**: economy r = +0.35 pooled (more bounce costs more) [S52]; in Folland it alone explained 27.7 % of energy-cost variance (r = 0.534) [S46]. Moore: lower is better provided the runner does not lower COM height by "sitting" [S53].
- **2D difference**: use hip-midpoint vertical range per step × metres-per-pixel. A pelvis point is not the COM and tends to give larger values than COM [U]; camera roll and the runner moving toward/away from the camera contaminate it.
- **Evidence strength**: strong.

### 4.7 Foot strike angle and classification

- **Definition (Altman & Davis 2012)**: sagittal foot-segment angle at initial contact minus the same angle in quiet standing; positive = heel down [S44].
- **Cut-offs [V2, two independent citing papers agree]**: forefoot strike below **−1.6°**; midfoot **−1.6° to 8.0°**; rearfoot above **8.0°** [S34][S44]. Strike-index equivalents: rearfoot 0 to 33.3 %, midfoot 33.4 to 66.6 %, forefoot 66.7 to 100 % [S44]. The original paper was not opened.
- **Values [V]**: foot inclination at contact 5.5 ± 7.6° at preferred cadence, falling to 1.2° at +10 % cadence [S45]. Strike distribution in 28 regular runners: about 61 to 68 % rearfoot, 14 to 21 % midfoot, 14 to 18 % forefoot, unchanged by speed from 2.5 to 4.5 m/s [S54].
- **Agreement of visual 2D vs 3D**: rearfoot vs non-rearfoot κ = 0.95; three-class κ = 0.71; forefoot vs midfoot only κ = 0.33 (240 fps video) [S44]. So two classes are reliable, three are not.
- **2D difference**: no standing trial. Use the heel-to-toe keypoint line against the ground line, and remove the keypoint-geometry offset by subtracting the same foot's angle at foot-flat (mid-stance) [INF]. Classify from the frame at interpolated `tFS`; at 30 fps the foot rotates several degrees per frame, so interpolate the angle to the event time.
- **Evidence**: economy effect of strike pattern negligible [S53]; injury evidence limited [S48]. Higher foot inclination goes with higher knee extensor moment, peak vertical GRF and braking impulse [S48].
- **Evidence strength**: strong for the classification thresholds; weak for "better/worse".

### 4.8 Overstride

- **Lab definitions**: horizontal distance from COM to heel at initial contact [S45]; shank (tibia) angle to vertical at contact [S46][S49]; clinical 2D: vertical line through the lateral malleolus at loading response, overstriding if it falls in front of the pelvis [S48].
- **Values [V]**: COM-to-heel distance 9.2 ± 4.0 cm at preferred cadence (2.9 m/s), 11.4 cm at −10 %, 7.0 cm at +10 % [S45]. No verified population mean for shank angle at contact was retrieved [U].
- **Evidence**: shank angle at touchdown explained 10.0 % (race performance) and 19.0 % (lactate-turnpoint speed) of variance, more vertical being better [S46]; heel-to-COM distance predicts knee extensor moment and braking impulse [S48].
- **2D difference**: use ankle x minus hip-midpoint x at `tFS` (metres via scale, or normalised by leg length), and the ankle-knee line vs vertical at `tFS`. Hip midpoint is not the COM; trunk lean shifts the COM forward of the hips.
- **Evidence strength**: moderate.

### 4.9 Knee flexion at initial contact; peak stance knee flexion

- **Values [V]**: at contact 17.8 ± 4.0° [S45] (2.9 m/s); healthy 10.2 ± 4.8° vs injured 6.0 ± 4.9° at 3.2 m/s [S47]. Peak in stance 46.3 ± 4.5° (50.6° at −10 % cadence, 42.8° at +10 %) [S45]; clinical guide: about 45° at mid-stance, under 40° seen in some patellofemoral subgroups [S48].
- **Evidence**: each additional degree of knee flexion at contact lowered the odds of being in the injured group (OR 0.87, 95 % CI 0.78 to 0.97) [S47]. Smaller knee flexion (larger minimum knee angle) in stance correlated with lower energy cost (r = −0.53 for minimum included knee angle) and explained 9.2 % of economy variance [S46]. These pull in opposite directions (injury association vs economy), so do not score "more is better" or "less is better" monotonically.
- **2D difference**: hip-knee-ankle angle on the camera-side leg. This is the best-validated 2D joint: knee RMSE and ICC are consistently the best in monocular studies [S2][S39].
- **Evidence strength**: moderate.

### 4.10 Hip extension at toe-off

- No normative value; Souza gives about 10° as an illustrative figure [S48] [V]. Less leg extension at toe-off associated with better economy [S53] [V].
- **2D difference**: thigh angle relative to the trunk line (shoulder-hip-knee) mixes hip extension, anterior pelvic tilt and lumbar extension; the lab angle is thigh relative to pelvis. Report "thigh extension angle" (thigh vs vertical) alongside, which is less ambiguous.
- **Evidence strength**: convention only. Hip angles from monocular video are weak (Ochy ICC 0.48) [S2].

### 4.11 Trunk forward lean

- **Values [V]**: at contact, healthy 3.9 ± 2.9° vs injured 5.7 ± 3.9°; peak in stance, healthy 9.5 ± 2.9° vs injured 12.0 ± 4.9° (3.2 m/s, 3D thorax vs lab) [S47].
- **Evidence**: more lean in injured runners [S47]; but about 7° more lean lowered patellofemoral stress in a healthy cohort [S48]; economy evidence conflicting [S53]; mean lean relative to standing explains about 4 % of performance variance [S46].
- **2D difference**: hip-midpoint to shoulder-midpoint line vs image vertical; sensitive to camera roll (use the phone's level, or the estimated ground line).
- **Evidence strength**: moderate, direction ambiguous.

### 4.12 Contralateral pelvic drop (CPD)

- **Lab definition**: peak pelvic obliquity during stance (pelvis segment, 3D) [S47]. 2D clinical: angle between the horizontal and the line joining the two ASIS (frontal view) or PSIS (posterior view) at mid-stance [S49][S15].
- **Values [V]**: healthy 3.7 ± 1.9°, injured 6.4 ± 2.1° [S47]. Ochy flags above 4° [S12].
- **Evidence**: OR 1.87 per degree (95 % CI 1.41 to 2.49) for membership of the injured group, retrospective case-control, so not causal [S47]. 2D video also separated knee-injured from healthy runners (CPD p = 0.035, femoral adduction p = 0.021, hip adduction p = 0.001) [S50].
- **2D reliability [V]**: ICC 0.59 to 0.77, smallest detectable difference 2.7 to 2.8°, with skin markers and 120 fps [S49]. The between-group difference (2.7°) is the same size as the measurement's detectable difference.
- **2D difference**: pose models output hip joint centres, not ASIS/PSIS, and no published validation of markerless CPD in running was found [U]. Expect this metric to be noisy; average at least 7 steps per side (the count Dingenen found necessary [S49]).
- **Evidence strength**: strong association in 3D; weak measurability in markerless 2D.

### 4.13 Knee frontal-plane projection angle (FPPA) / knee alignment

- **Definition (2D)**: angle between the hip-knee line and the knee-ankle line in the frontal image, or equivalently knee offset from the hip-ankle line (Ochy's wording [S12]). Related 2D measures: femoral adduction (thigh line vs horizontal through ASIS) and hip adduction = femoral adduction minus CPD [S49].
- **Values [V]**: 3D peak hip adduction, healthy 9.7 ± 3.5° vs injured 13.0 ± 3.9° [S47]; 10.4 ± 3.3° at preferred cadence [S45]. No verified normative FPPA for running was retrieved [U].
- **Limits**: in walking, 2D frontal knee angle from OpenPose had limits of agreement around ±4.2° against a 12 ± 5° range of motion [S74].
- **Evidence strength**: moderate for hip adduction in 3D; convention only for markerless FPPA.

### 4.14 Step width / crossover

- **Definition**: mediolateral distance between the heels of the two feet at their initial contacts [S57] [V]. Clinical sign: from behind, left and right footprints should not overlap [S48].
- **Values**: no verified preferred value in cm retrieved [U]. Experimental conditions used 0 % (narrow) and 20 % of leg length (wide) [S57] [V].
- **Evidence [V]**: narrower steps raise hip adduction, peak rearfoot eversion, knee abduction moment, iliotibial band strain and tibial stress; wider steps lower them (Meardon, Brindle, Pohl studies summarised in [S57]).
- **2D difference**: from behind, use the mediolateral distance between successive stance-foot ankle or heel points, normalised by pelvis width or leg length; perspective changes scale as the runner moves away overground.
- **Evidence strength**: moderate.

### 4.15 Rearfoot eversion ("pronation")

- **Lab definition**: rearfoot (calcaneus) segment relative to shank, frontal plane; peak during stance. 2D clinical: angle between the heel-counter bisection line and the lower-leg line from behind [S48].
- **Values [V]**: peak eversion healthy 2.6 ± 3.2° vs injured 4.0 ± 3.5° (p = 0.047, not significant at the study's 0.01 level); inversion at contact 8.7 ± 6.1° vs 6.2 ± 4.5° [S47]. Ochy's neutral band ±3° [S6]. Published 3D values vary widely with the marker model; other cohorts report larger peaks [U].
- **2D difference**: generic body-pose models give ankle, heel and toe only; they do not give a heel-counter line or a shank bisection. A dedicated rear-view heel/Achilles keypoint model or segmentation is needed. Ochy's "12 px keypoint precision" language suggests it trained such keypoints [INF].
- **Evidence strength**: weak.

### 4.16 Seed table for a reference-range config

`mean` and `sd` apply at `refSpeed`. `speedSlope` is per m/s. Evidence: S = strong, M = moderate, C = convention only. "direction" says how to score: `band` = two-sided around the reference, `lowerBetter`, `higherBetter`, `descriptor` = show but do not score.

| id | unit | view | event | mean | sd | refSpeed (m/s) | speedSlope | direction | evidence | sources | tag |
|---|---|---|---|---|---|---|---|---|---|---|---|
| cadence | spm | side | all steps | 171.4 | 10.5 | 3.5 | +10 below 3.5, +12 above | band (soft low limit) | S descriptor / M economy | S54, S45, S52 | V |
| cadence_alt | spm | side | all steps | 172.6 | 8.8 | 2.9 | n/a | band | M | S45 | V |
| contact_time | ms | side | FS to TO | 250.3 | 20.7 | 3.06 | −46 | descriptor | S | S34 | V |
| contact_time_slow | ms | side | | 278.6 | 24.9 | 2.5 | | descriptor | S | S34 | V |
| contact_time_fast | ms | side | | 227.9 | 18.4 | 3.61 | | descriptor | S | S34 | V |
| flight_time | ms | side | TO to contralateral FS | 105 | 25 | 3.0 | +25 | descriptor | C | derived from S34, S54 | U |
| duty_factor | ratio | side | tc / stride time | 0.36 | 0.03 | 3.3 to 5 (trained) | negative | descriptor / style axis | S | S51 | V (group means 0.330, 0.385) |
| duty_factor_slow | ratio | side | | 0.41 | 0.03 | 2.3 | | descriptor | S | S55 | V (median, range 0.356 to 0.467) |
| vertical_oscillation | cm | side | per step, pelvis | 8.7 | 1.3 | 2.9 | small | lowerBetter | S | S45, S46, S52 | V (COM, not pelvis) |
| foot_strike_angle | deg | side | at FS, minus foot-flat | 5.5 | 7.6 | 2.9 | | classify: < −1.6 FFS; −1.6 to 8.0 MFS; > 8.0 RFS | S thresholds / C scoring | S45, S34, S44 | V / V2 |
| overstride_distance | cm | side | ankle or heel ahead of COM at FS | 9.2 | 4.0 | 2.9 | positive | lowerBetter | M | S45, S48 | V |
| shank_angle_at_fs | deg | side | at FS, vs vertical | none verified | | | | lowerBetter | M | S46 | U |
| knee_flexion_at_fs | deg | side | at FS | 17.8 (3D lab A) or 10.2 (3D lab B) | 4.0 / 4.8 | 2.9 / 3.2 | | band; flag very low | M | S45, S47 | V |
| peak_knee_flexion_stance | deg | side | max in stance | 46.3 | 4.5 | 2.9 | positive | band; flag below 40 | M | S45, S48 | V |
| hip_extension_at_to | deg | side | at TO | about 10 | n/a | | positive | descriptor | C | S48 | V (illustrative only) |
| trunk_lean_at_fs | deg | side | at FS | 3.9 | 2.9 | 3.2 | | band | M | S47 | V |
| trunk_lean_peak_stance | deg | side | max in stance | 9.5 | 2.9 | 3.2 | | band | M | S47 | V |
| pelvic_drop | deg | back | peak in stance | 3.7 | 1.9 | 3.2 | | lowerBetter; Ochy flag > 4 | S (3D) / C (2D) | S47, S12 | V |
| hip_adduction_peak | deg | back | peak in stance | 9.7 | 3.5 | 3.2 | | lowerBetter | M | S47 | V |
| knee_fppa | deg | back | mid-stance | none verified | | | | band | C | S49 | U |
| step_width | % leg length | back | successive FS | none verified | | | | flag crossover (≤ 0) | M | S57, S48 | U |
| rearfoot_eversion_peak | deg | back | peak in stance | 2.6 | 3.2 | 3.2 | | band; Ochy neutral ±3 | weak | S47, S6 | V |
| elbow_angle_at_fs | deg | side | at FS | none | | | | descriptor | C | S13 | U |
| head_angle | deg | side | mean | none | | | | descriptor | C | S13 | U |

Suggested banding (my design, not Ochy's): compute `z = (value − (mean + speedSlope·(v − refSpeed))) / sd`; "within" for |z| ≤ 1, "close to" for 1 < |z| ≤ 2, "outside" beyond; for one-sided metrics only penalise the bad side. Widen `sd` by the measurement error of the 2D method (for example add 30 ms in quadrature to GCT at 60 fps [S2]).

---

## 5. Pose models for the browser

### 5.1 MediaPipe Pose Landmarker (BlazePose GHUM 3D)

| Fact | Value | Tag / source |
|---|---|---|
| Variants and sizes | lite 5.78 MB; full 9.4 MB; heavy 30.7 MB (30,664,242 bytes) `.task` bundles, float16 | V [S60] |
| Inputs | detector 224 × 224 × 3; landmark model 256 × 256 × 3 | V [S58][S60] |
| Outputs | 33 normalised landmarks (x, y in 0 to 1, z relative to hip midpoint, visibility, presence); 33 world landmarks in metres, origin at hip midpoint; optional segmentation mask | V [S58][S59] |
| Download URLs now shown in Google's guide | `https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite/resolve/main/pose_landmarker_lite.task`, `.../MediaPipe-PoseLandmarker-Full/resolve/main/pose_landmarker_full.task`, `.../MediaPipe-PoseLandmarker-Heavy/resolve/main/pose_landmarker_heavy.task` | V [S58] |
| Legacy bucket URL | `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task` (listed on the Hugging Face card as upstream, bucket version `/1/`, dated 28 Apr 2023); lite and full follow the same pattern | V for heavy [S60]; pattern for lite/full U |
| Licence | Apache-2.0 for the model bundles (Hugging Face cards and bundled model card) and for the MediaPipe code | V [S60][S63] |
| Training data | about 30 K in-the-wild images plus 85 K fitness images from phone back cameras, plus synthetic GHUM depth supervision | V [S60] |
| Stated out-of-scope conditions | more than one person in frame for the model itself; subject farther than about 4 m (14 ft); head not visible; z is relative, not metric | V [S60] |
| Reported speed (heavy, Pixel 3) | about 4 fps CPU, about 19 fps GPU | V [S60] |
| Options and defaults | `runningMode` IMAGE (web supports IMAGE and VIDEO only), `numPoses` 1, three confidence thresholds 0.5, `outputSegmentationMasks` false | V [S58][S59] |

**Landmark indices [V] [S58]**: 0 nose; 1 to 6 eyes; 7 left ear; 8 right ear; 9, 10 mouth; 11 left shoulder; 12 right shoulder; 13 left elbow; 14 right elbow; 15 left wrist; 16 right wrist; 17 to 22 hand points; 23 left hip; 24 right hip; 25 left knee; 26 right knee; 27 left ankle; 28 right ankle; **29 left heel; 30 right heel; 31 left foot index (toe tip); 32 right foot index**.

**Limitations relevant to running**

- Google documents nothing specific about fast motion or side views [V that it is absent]. The 4 m guidance conflicts with Ochy's 7 m overground protocol, so a MediaPipe build should film closer or crop the runner before inference.
- Empirical: at 60 Hz side view, MediaPipe failed to produce usable spatiotemporal output in 19.4 % of running trials and had ankle ICC 0.09 [S2]; far-leg timing and foot angle degrade from self-occlusion [S39]; occluded-side joint variability is 40 to 108 % higher even with OpenPose [S74].
- [U] In VIDEO mode the landmarker tracks a region of interest from the previous frame and applies its own temporal smoothing; for offline biomechanics consider IMAGE mode per frame (slower, runs the detector every frame) or accept VIDEO mode and budget for the smoothing lag. Test both.

**Web usage [V] [S59]**: package `@mediapipe/tasks-vision`; `FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm")` (pin a version and self-host the wasm in production); `PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath }, runningMode })`; `detect()` for images, `detectForVideo()` for video. Both calls are synchronous and block the thread, and Google recommends a web worker. [U from API knowledge]: `detectForVideo(frame, timestampMs)` needs strictly increasing timestamps; `baseOptions.delegate: "GPU" | "CPU"`; inputs may be `ImageBitmap`, `VideoFrame`, `OffscreenCanvas` and similar.

**Web Worker issues**

- Inside a **module** worker, task creation threw "Module scripts don't support importScripts()" because the loader calls `importScripts` (reported with SDK 0.10.14, Chrome 126; other tasks affected too) [V] [S61]. A maintainer later said it works and pointed to a worker sample in the MediaPipe web samples repo, but no fixed version is named and the issue was treated as a feature request [V] [S61].
- Workaround seen in the wild: a **classic** worker that `importScripts` a locally patched copy of the bundle with the ES `export` removed; fragile across versions [V] [S62]. Frames are sent as `ImageBitmap` from `createImageBitmap(video)` and closed after use [V] [S62].
- Practical plan: pin a tasks-vision version, test module-worker creation in Chrome, Safari and Firefox in CI, keep a classic-worker bundle as fallback, transfer `VideoFrame`/`ImageBitmap` objects (they are transferable [S82]), and fall back to CPU delegate if GPU initialisation fails in the worker [U].

### 5.2 RTMPose (MMPose) body + feet, Halpe-26

**Why**: 26 keypoints including heel, big toe and small toe per foot, a better foot definition than MediaPipe's heel + one toe point, and the model family is what Sports2D/Pose2Sim use for biomechanics [S67].

**Halpe-26 indices [V] [S65]**: 0 nose; 1 left eye; 2 right eye; 3 left ear; 4 right ear; 5 left shoulder; 6 right shoulder; 7 left elbow; 8 right elbow; 9 left wrist; 10 right wrist; 11 left hip; 12 right hip; 13 left knee; 14 right knee; 15 left ankle; 16 right ankle; 17 head; 18 neck; 19 hip (mid); **20 left big toe; 21 right big toe; 22 left small toe; 23 right small toe; 24 left heel; 25 right heel**.

**Models [V] [S64]** (trained on seven datasets, "Body8" evaluation):

| Model | Input (W×H) | PCK@0.1 | AUC | Params (M) | FLOPs (G) | ONNX (zip) |
|---|---|---|---|---|---|---|
| RTMPose-t | 192×256 | 91.89 | 66.35 | 3.51 | 0.37 | `https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-t_simcc-body7_pt-body7-halpe26_700e-256x192-6020f8a6_20230605.zip` |
| RTMPose-s | 192×256 | 93.01 | 68.62 | 5.70 | 0.70 | `.../rtmpose-s_simcc-body7_pt-body7-halpe26_700e-256x192-7f134165_20230605.zip` |
| RTMPose-m | 192×256 | 94.75 | 71.91 | 13.93 | 1.95 | `.../rtmpose-m_simcc-body7_pt-body7-halpe26_700e-256x192-4d3e73dd_20230605.zip` |
| RTMPose-l | 192×256 | 95.37 | 73.19 | 28.11 | 4.19 | `.../rtmpose-l_simcc-body7_pt-body7-halpe26_700e-256x192-2abb7558_20230605.zip` |
| RTMPose-m | 288×384 | 95.15 | 73.56 | 14.06 | 4.37 | `.../rtmpose-m_simcc-body7_pt-body7-halpe26_700e-384x288-89e6428b_20230605.zip` |
| RTMPose-l | 288×384 | 95.56 | 74.38 | 28.24 | 9.40 | `.../rtmpose-l_simcc-body7_pt-body7-halpe26_700e-384x288-734182ce_20230605.zip` |
| RTMPose-x | 288×384 | 95.74 | 74.82 | 50.00 | 17.29 | `.../rtmpose-x_simcc-body7_pt-body7-halpe26_700e-384x288-7fb6e239_20230606.zip` |

- **File sizes**: could not be measured (download host blocked from this environment). Estimate at 4 bytes per parameter (FP32): t ≈ 14 MB, s ≈ 23 MB, m ≈ 56 MB, l ≈ 112 MB [U]. FP16 conversion roughly halves these.
- **Mirrors**: rtmlib says all OpenMMLab checkpoints are mirrored at `huggingface.co/Tau-J/RTMPose` [V] [S66]. Sports2D references already-unzipped `.onnx` files at `https://huggingface.co/datasets/DavidPagnon/rtmlib_models/resolve/main/mmpose/rtmposev1/onnx_sdk/<name>.onnx` [V] [S67], which is more convenient for a browser than a zip. Self-host a copy; do not hot-link.
- **Person detector**: RTMPose is top-down and needs a box. rtmlib pairs it with YOLOX (tiny 416×416 for "lightweight", m 640×640 for "balanced") trained on HumanArt+COCO, e.g. `.../onnx_sdk/yolox_tiny_8xb8-300e_humanart-6f3252f9.zip` [V] [S66]. For a single runner you can avoid a detector: get one box from MediaPipe's pose or from the previous frame's keypoints, and re-detect only on low confidence (Sports2D similarly detects every N frames and tracks between) [S67].
- **rtmlib "BodyWithFeet" presets [V] [S66]**: lightweight = YOLOX-tiny + RTMPose-s Halpe26 256×192; balanced = YOLOX-m + RTMPose-m Halpe26 256×192; performance = YOLOX-x + RTMPose-x Halpe26 384×288.

**Pre/post-processing to port to TypeScript [V from rtmlib source] [S66]**

1. Box (x1, y1, x2, y2) to centre and scale with padding factor **1.25**; expand to the model aspect ratio (192:256).
2. Affine-warp the crop to 192 × 256 (W × H), no rotation.
3. Normalise per channel: mean (123.675, 116.28, 103.53), std (58.395, 57.12, 57.375); HWC to CHW float32; batch dimension 1.
4. Outputs: `simcc_x` [1, K, 384] and `simcc_y` [1, K, 512] for the 192×256 model (split ratio 2.0). Keypoint = (argmax_x, argmax_y) / 2.0; score from the maxima.
5. Map back: `kp = kp / (192, 256) * scale + center − scale / 2`.

Caution [V observation, U consequence]: rtmlib feeds OpenCV images (BGR order) straight into this normalisation without a channel swap, while the mean/std triplet is in the conventional RGB order. Test both channel orders against rtmlib output on the same frame before trusting keypoints.

**Licences**

- MMPose code and rtmlib code: Apache-2.0 [V] [S64][S66]. Sports2D: BSD-3-Clause [V] [S67].
- **Weights are the trap**: rtmlib's README warns that weights trained on non-commercial datasets (it names COCO-WholeBody) need separate clearance and tells commercial users to review every training dataset's terms [V] [S66]. The Halpe-26 body models were trained on AI Challenger, MS COCO, CrowdPose, MPII, sub-JHMDB, Halpe and PoseTrack18 [V] [S64]; the individual dataset licences were not checked in this session [U]. Get legal sign-off before shipping these weights commercially.

**RTMW / DWPose (133 whole-body keypoints, includes 6 foot points)** [V] [S66]: RTMW-m 256×192 (58.2 whole-body AP), RTMW-l 256×192 (66.0), RTMW-l 384×288 (70.1), RTMW-x 384×288 (70.2), e.g. `https://download.openmmlab.com/mmpose/v1/projects/rtmw/onnx_sdk/rtmw-dw-x-l_simcc-cocktail14_270e-256x192_20231122.zip`; DWPose-t/s/m/l similar. Heavier than needed for running and built on COCO-WholeBody-style data, which is the dataset rtmlib flags as non-commercial. Prefer Halpe-26 body models.

### 5.3 Running ONNX models in the browser [V] [S68]

- Import `onnxruntime-web/webgpu` (or `ort.webgpu.min.js`), create with `ort.InferenceSession.create(url, { executionProviders: ['webgpu', 'wasm'] })`.
- WebGPU availability per ORT docs: default in recent Chrome and Edge on Windows, macOS, Android, ChromeOS; Firefox behind a flag; Safari in Technology Preview at the time the doc was written (check current status).
- WASM threads: `ort.env.wasm.numThreads` defaults to 0 = auto (min(half the cores, 4)); multi-threading requires the page to be `crossOriginIsolated` (in practice COOP/COEP headers [U]). `ort.env.wasm.proxy = true` moves inference to a worker but cannot be combined with the WebGPU EP. `ort.env.wasm.wasmPaths` must point at binaries from the same build as the JS.
- Use `freeDimensionOverrides` to fix batch = 1, and try `enableGraphCapture` for static-shape models on WebGPU.
- `preferredOutputLocation: 'gpu-buffer'` keeps outputs on GPU; for SimCC decode it is simpler to read back to CPU.

### 5.4 Published accuracy comparisons for running / gait

No head-to-head MediaPipe vs RTMPose vs OpenPose study on running joint angles against marker-based motion capture was found [U]. What exists:

| Study | Models | Task / reference | Result | Tag |
|---|---|---|---|---|
| Ochy white paper [S2] | MediaPipe BlazePose vs Ochy custom | overground running, 60 Hz, Qualisys | knee ICC 0.63 vs 0.79; ankle 0.09 vs 0.16; MediaPipe 19.4 % event failures | V |
| Gomez et al. 2025 [S71] | six trackers (two point trackers, four joint-based; names not in the abstract) | 40 sprints, 5 runners, 5,870+ hand-labelled frames; trunk, hip, knee | joint-based models RMSE from about 11.41° down to 4.37°; with outlier post-processing 6.99° and 3.88° | V (abstract) |
| VideoRun2D Demo 2026 [S73] | ViTPose-B/L, RTMPose-M/L | sprints, expert manual annotation | mean hip+knee RMSE: RTMPose-M 6.99°, RTMPose-L 7.15°, ViTPose-L 7.21°, ViTPose-B 7.96°; fusion 6.88°; authors say clinical use needs 2 to 5° | V |
| VideoRun2D 2024 [S72] | MoveNet-Thunder vs CoTracker | 40 sprints at 100 fps, manual Kinovea labels | MoveNet MAE 3.2 to 5.5° (trunk, hip, knee); CoTracker unusable (16 to 70°) | V |
| Young et al. 2023 [S39] | BlazePose | treadmill running vs Vicon | knee ICC 0.96 to 0.98; foot angle underestimated; far leg worse | V |
| Wade et al. 2023 [S74] | OpenPose | walking vs Qualisys | visible-side sagittal knee bias 1.5 ± 4.1°; ankle limits up to ±12°; use ankle only in early/mid stance | V |
| Edriss et al. 2025 mini-review [S76] | MediaPipe, OpenPose, AlphaPose | mixed sports | cites Hulleck 2023: MediaPipe lower RMSE than AlphaPose vs Vicon in gait; "no single framework clearly best" | V |
| Gong et al. 2026 scoping review [S75] | 128 smartphone studies | usage counts | OpenPose 20 studies, MediaPipe/BlazePose 19, MMPose/RTMPose 5; running primary task in only 9 studies | V |
| Van Hooren 2023, Lambricht 2025 | OpenPose; OpenPifPaf | running | already held by the requester; not re-read here | U |

Reading: RTMPose-class models are at least as good as alternatives on sprint footage against manual labels, and MediaPipe has a documented robustness problem on side-view running. A reasonable architecture is MediaPipe-full as the zero-friction default and RTMPose-m Halpe-26 (WebGPU) as the accuracy tier, behind a common keypoint interface.

### 5.5 Licence traps

- **OpenPose**: licence text is "academic or non-profit organization noncommercial research use only" [V] [S69]. Do not ship it or weights derived from it.
- **Ultralytics YOLO (v5/v8/11, including YOLO-pose)**: AGPL-3.0 [V] [S70]; commercial closed-source use needs their enterprise licence.
- **COCO-WholeBody-trained weights (RTMW, DWPose, many whole-body models)**: flagged non-commercial by rtmlib [V] [S66].
- **MoveNet**: 17 keypoints, no feet, so it cannot do heel/toe-based strike detection on its own [V for keypoint count] [S72 context]; licence not checked [U].
- **mp4box.js**: BSD-3-Clause [V] [S84].

---

## 6. Signal processing and video handling

### 6.1 Low-pass filtering

Cut-offs actually used in the sources read [V]:

| Data | Filter | Source |
|---|---|---|
| Markerless 2D keypoints, 60 Hz running | median filter then Butterworth low-pass **4 Hz** | Ochy [S2] |
| Markerless 2D (Sports2D default) | Hampel outlier rejection, then **4th-order Butterworth 6 Hz**; alternatives offered: Kalman, One-Euro, GCV spline, LOESS, Gaussian, median | [S67] |
| Markers, running, 240 Hz | 4th-order zero-lag Butterworth 12 Hz | Ochy reference system [S2] |
| Markers, running, 240 Hz | 4th-order Butterworth 10 Hz | [S32][S47] |
| Markers and GRF, running, 150 Hz | 4th-order Butterworth 10 Hz | [S54] |
| Markers for event detection | 15 Hz [S33]; 20 Hz [S34]; 10 Hz (FootNet) [S38] | |
| Markers, lunge | 8 Hz chosen by residual analysis | [S78] |

Recommendation:

- Use a zero-phase (forward-backward) 2nd-order Butterworth, giving 4th-order magnitude response and no time lag. A causal or One-Euro filter adds latency that shifts events; avoid for offline analysis.
- Joint angles from phone video: 6 to 8 Hz. Foot and pelvis coordinates used for events: 10 to 12 Hz when fps ≥ 120; at 60 fps use about 8 to 10 Hz; at 30 fps nothing above about 6 Hz is meaningful.
- Run a Hampel or short median filter first; pose errors are impulsive (left-right swaps, jumps), which Butterworth smears.
- Filter x and y coordinates, then compute angles; do not filter across gaps.
- When applying a filter twice, the effective −3 dB point drops; the usual correction is to divide the design cut-off by about 0.802 for two passes of a 2nd-order filter [U].
- Detect and repair left-right swaps before filtering (Sports2D lists swap correction as still unsolved [S67]): with a side view, enforce continuity of each ankle's trajectory and of knee-angle phase.

### 6.2 Variable frame rate and iPhone slow-motion

- Phone video is frequently variable-frame-rate. Never assume `time = frameIndex / fps`. Take each frame's presentation timestamp from the container (WebCodecs `VideoFrame.timestamp`, in microseconds [S82]; in mp4box.js each sample has `cts` and `timescale` [U]) and resample to a uniform grid before filtering.
- Slow-motion clips: Apple developer-forum reports show a 240 fps slo-mo asset reporting a nominal frame rate of 30 [V that the report exists; thread had no answer] [S85]. General behaviour [U]: the original file keeps high-rate samples plus a playback-rate ramp, while clips exported or shared from Photos may be re-timed so that each captured frame occupies 1/30 s of media time. Sports2D handles this with an explicit `slowmo_factor` (capture fps / playback fps, e.g. 240/30 = 8) [V] [S67].
- Implementation: (1) compute true sample rate from sample timestamps via the demuxer; (2) run a plausibility check after analysis: if cadence comes out below about 120 spm or contact time above about 0.5 s for running, the clip is probably re-timed slow motion; offer factors 2, 4, 8 and pick the one that lands cadence in 150 to 200 spm; (3) let the user confirm.

### 6.3 Frame-accurate decoding in the browser

- **WebCodecs `VideoDecoder`**: decodes `EncodedVideoChunk`s to `VideoFrame`s; secure context only; available in dedicated workers; MDN still marks it "limited availability" [V] [S80].
- **Support [V] [S81]**: Chrome and Edge 94+; Firefox 130+; Safari desktop and iOS **partial from 16.4 to 18.7, full from 26.0**. caniuse does not say what the partial range lacks; commonly it is video-only without audio codecs [U], which is enough for this use. About 92 % of global users have full support, about 96 % including partial.
- **Pipeline**: demux MP4/MOV with mp4box.js (BSD-3 [S84]) to get the codec string, the `avcC`/`hvcC` description and samples; check `VideoDecoder.isConfigSupported`; `configure({ codec, codedWidth, codedHeight, description })` (H.264 in MP4 needs the AVCC description [S82]); feed chunks with `type: 'key' | 'delta'` and timestamps in microseconds; in the output callback hand the frame to inference and **always `frame.close()`** [V] [S82]; apply back-pressure with `decoder.decodeQueueSize` and the `dequeue` event [V that they exist] [S80]; `await decoder.flush()` at the end. `VideoFrame` is transferable and drawable to a canvas, so decoding and inference can live in one worker [V] [S82].
- HEVC (iPhone default) decode support varies by browser and platform; test with `isConfigSupported` and fall back [U].
- Rotation: phone videos carry a rotation matrix in the track header; apply it yourself when using WebCodecs [U].
- **Fallback: `requestVideoFrameCallback`** [V] [S83]: Baseline since October 2024; gives `mediaTime` and `presentedFrames` per presented frame; fires at the lower of video frame rate and display refresh rate, so a 120 fps clip on a 60 Hz display delivers only 60 callbacks per second, and frames can be skipped (detect with `presentedFrames`). For analysis, play at reduced `playbackRate` or step `currentTime`, and verify no frames were missed. Seeking with `currentTime` is not guaranteed frame-accurate [U].

### 6.4 Camera perpendicularity and out-of-plane error

Geometry (derived [U], orthographic approximation): if the plane of motion is rotated by φ about the vertical axis relative to the image plane, a segment at true angle θ from vertical appears at θ′ with `tan θ′ = tan θ · cos φ`.

| True segment angle θ | φ = 5° | 10° | 15° | 20° | 30° |
|---|---|---|---|---|---|
| 20° | −0.07° | −0.28° | −0.63° | −1.12° | −2.50° |
| 45° | −0.11° | −0.44° | −0.99° | −1.78° | −4.11° |
| 60° | −0.09° | −0.38° | −0.87° | −1.57° | −3.69° |

A joint angle is the difference of two segment angles, so errors partly cancel or add depending on the pose. Rules of thumb from this: keep the camera within about 10° of perpendicular to keep pure projection error under 1°; at 20 to 30° it reaches 2 to 4° per segment, comparable with the between-runner SD of most metrics. Perspective (runner off the optical axis) adds a further error that grows toward the frame edges; analyse only steps near the image centre, or film from farther away with more zoom.

Empirical anchors [V]: camera not perfectly perpendicular was named as a source of angle error in single-phone running analysis [S39]; a browser webcam system showed about −11° systematic bias in squat hip and knee angles before a setup-specific linear correction, about 4° RMSE after [S79]; manual 2D video vs 3D in a lunge gave knee differences up to about 4°, ankle up to 21°, hip up to 11° [S78]. Out-of-plane limb motion (hip rotation, foot abduction) cannot be corrected from one view.

### 6.5 Monocular speed estimation

Ochy estimates speed from video since July 2025 and publishes no method [S4].

Approaches for a rebuild (all [INF]/[U] except where cited):

1. **Scale**: metres per pixel from the runner's known height or leg length against their pixel size (Sports2D converts pixels to metres from a stated person height and compensates floor angle and perspective using camera distance, focal length or field of view [V] [S67]).
2. **Overground, fixed camera**: speed = slope of hip-midpoint x (metres) against time over the central part of the frame. Cross-check with step length × step frequency.
3. **Treadmill**: belt speed = mean backward velocity of the stance foot (metres per second) during contact; or ask the user (the display is more accurate than any estimate).
4. Expected error sources: scale error (height input, posture), perspective when the path is not parallel to the sensor, lens distortion at frame edges, rolling shutter. Report speed with a tolerance and let the user override it, because reference ranges depend on it.

---

## 7. Open datasets for tuning and validation

| Dataset | Content | Video? | Force / events? | Licence | URL |
|---|---|---|---|---|---|
| **Fukuchi, Fukuchi, Duarte, Bertollo 2017** [S54] | 28 regular runners, instrumented treadmill at 2.5, 3.5, 4.5 m/s; 48 markers at 150 Hz; forces at 300 Hz; raw C3D + processed, metadata incl. strike pattern | no | yes (GRF; 20 N events) | CC BY 4.0 [V] | Figshare DOI 10.6084/m9.figshare.4543435; paper https://peerj.com/articles/3298 |
| **Running Injury Clinic kinematic dataset** (Ferber et al. 2024) [S86] | 1,798 healthy and injured people, treadmill walking and running at self-selected speed, Vicon marker trajectories (JSON), demographics, computed variables such as step width, stride rate, peak knee flexion | no | no force plates stated | data CC BY 4.0, code MIT [V] | https://figshare.com/articles/dataset/Running_Injury_Clinic_Kinematic_Dataset/24255795 ; paper DOI 10.1038/s41597-024-04011-7 |
| **BioCV: synchronised video, mocap and force plates** (Evans et al. 2024) [S87] | 15 adults; walking, **running**, jumps, hops; 9 colour cameras 1920×1080 at **200 fps**, Qualisys markers, 4 Kistler force plates; touchdown/toe-off event files from force and mocap | **yes** | **yes** | access on request via University of Bath archive; use restricted to motion-capture validation and development; dataset licence not stated in the article [V] | https://researchdata.bath.ac.uk/id/eprint/1258 ; paper DOI 10.1038/s41597-024-04077-3 |
| Dual-system marker-based + markerless dataset (Capital University of Physical Education and Sports, 2026) [S88] | 21 male students; slow/fast walking, **running**, squats, lunges, high knees, jumping jacks; OptiTrack 120 Hz + **two smartphones at 30 Hz** | yes (markerless data; check whether raw video is included) | no force plates | CC BY 4.0 [V] | https://zenodo.org/records/19720803 |
| Treadmill, overground and outdoor running kinetics (Baker et al., Harvard, 2025) [S89] | 15 recreational runners; IMUs on pelvis, thigh, shank, foot; force plates in lab conditions | no | yes | CC BY 4.0 [V] | https://zenodo.org/records/16541185 |
| FootNet data/code [S38] | treadmill marker kinematics with force-based contact labels used to train the LSTM | no | yes | no licence file found in the repo [V] | https://github.com/adrianrivadulla/FootNet |

How to use them:

- **Event detector calibration and frame-rate study**: BioCV is the only set found with real video plus force-plate events; decimate 200 fps to 120/60/30.
- **Synthetic 2D keypoints**: project Fukuchi or RIC 3D markers to a virtual side or rear camera (with a chosen yaw error and noise) to test metric code, perspective sensitivity and reference ranges at known speeds.
- **Reference ranges**: recompute every metric in section 4 with your own definitions on Fukuchi (three speeds) and RIC (large n, self-selected speed) so that the seed table is replaced by distributions measured the same way your app measures.
- Leads not verified in this session [U]: OpenCap's public dataset (mostly non-running tasks), AthletePose3D, the dataset behind Van Hooren 2023.

---

## 8. Could not verify

1. Ochy patents: none found; Google Patents and Espacenet could not be queried directly.
2. Published Suffolk, Rennes 2 and Mohi-ud-Din studies: none found beyond the white paper.
3. Ochy's band names, band thresholds, score formula, personalisation formula, API schema, in-app frame rate and whether pace is asked: not public.
4. Whether the white paper's 98.95 % or the marketing 98.85 % is the intended step-frequency figure (the table supports 98.85).
5. Milner & Paquette full method details and the direction of the 3-frame offset (abstract only). Fellin et al. full five-method list (abstract only). Leitch et al. error values. Alvim et al. 2015 (nothing retrieved).
6. Altman & Davis 2012 original paper (thresholds confirmed only through two citing papers).
7. van Oeveren 2021 full text: normalisation formula and the quadrant assigned to each style.
8. Normative values for shank angle at contact, knee FPPA, step width in cm, hip extension at toe-off; flight-time norms (derived across studies).
9. Wille 2014, Lieberman 2015, Pipkin 2016, Washabaugh 2022, Mundt 2024 full text, Van Hooren 2024 full tables: not retrieved or abstract only.
10. RTMPose ONNX file sizes and the dataset licences behind the Halpe-26 weights; RTMPose input channel order in the ONNX SDK models.
11. MediaPipe legacy bucket URLs for lite and full; VIDEO-mode smoothing behaviour; current status of module-worker support by version; GPU delegate behaviour inside workers.
12. iPhone slow-motion container behaviour (no authoritative Apple source read); Safari's exact WebCodecs gaps between 16.4 and 18.7; HEVC decode coverage.
13. Winter's filter-pass correction factor and anthropometric leg-length ratio (from memory).

---

## 9. Sources

Ochy

1. S1. Ochy, "Our Science" page (accessed 2026-11). https://www.ochy.io/science
2. S2. Ochy, "Precision of a smartphone application to perform running form analysis", white paper, May 2025. https://ai.ochy.io/hubfs/Ochy_AI_Validation.pdf
3. S3. Running Industry Alliance, Ochy product update (speed estimation, accuracy figures). https://www.runningindustryalliance.com/?p=23731
4. S4. Ochy blog, "New update, new standards: Ochy's speed estimation now more precise than ever", 4 Jul 2025. https://www.ochy.io/blog/new-update-new-standards-ochys-speed-estimation-now-more-precise-than-ever
5. S5. Ochy blog, "Foot landing side-view treadmill method comparisons", 12 Apr 2025. https://www.ochy.io/blog/foot-landing-side-view-treadmill-method-comparisons-improving-our-detection-and-precision
6. S6. Ochy blog, "Our back view running form analysis just got more accurate", 5 Sep 2025. https://www.ochy.io/blog/our-back-view-running-form-analysis-just-got-more-accurate
7. S7. Ochy blog, "Lab-level running analysis, now built for integration with Ochy API", 19 Jun 2026. https://www.ochy.io/blog/lab-level-running-analysis-now-built-for-integration-with-ochy-api
8. S8. Ochy Help Center, "Overground Recording Instructions". https://help.ochy.io/en/articles/6979976-overground-recording-instructions
9. S9. Ochy Help Center, "2. Shoe Recommendation: Gait Analysis Recording". https://help.ochy.io/en/articles/13223801-2-shoe-recommendation-gait-analysis-recording
10. S10. Ochy Help Center, "How to Record Your Treadmill Analysis". https://help.ochy.io/en/articles/12150288-how-to-record-your-treadmill-analysis
11. S11. Ochy Help Center, "4. Side-View Analysis". https://help.ochy.io/en/articles/13223847-4-side-view-analysis
12. S12. Ochy Help Center, "3. Shoe Recommendation: Back-View Analysis". https://help.ochy.io/en/articles/13223819-3-shoe-recommendation-back-view-analysis
13. S13. Ochy Help Center, "Retail Interpretation Manual". https://help.ochy.io/en/articles/13223922-retail-interpretation-manual
14. S14. Ochy Help Center, "Running Analysis Details". https://help.ochy.io/en/articles/7002313-running-analysis-details
15. S15. Ochy blog, "Pelvic drop in runners", 7 Feb 2025. https://www.ochy.io/blog/pelvic-drop-in-runners-what-it-is-why-it-matters-and-how-to-prevent-it
16. S16. Ochy blog, "Knee abduction and adduction in running", 19 Mar 2025. https://www.ochy.io/blog/knee-abduction-and-adduction-in-running-understanding-measuring-and-preventing-injuries
17. S17. Ochy blog, "Understanding pronation / supination and why it matters", 2 Dec 2024. https://www.ochy.io/blog/understanding-pronation-supination-and-why-it-matters
18. S18. Ochy blog, "Transform your training with Ochy's joint angle graph", 13 Dec 2024. https://www.ochy.io/blog/transform-your-training-with-ochys-joint-angle-graph
19. S19. Ochy blog, "How to film the perfect video for Ochy", 13 Dec 2024. https://www.ochy.io/blog/how-to-film-the-perfect-video-for-ochy-3-simple-and-creative-options
20. S20. Ochy blog, "How to do your first mobile gait analysis with Ochy", 30 Jun 2025. https://www.ochy.io/blog/your-first-mobile-gait-analysis
21. S21. Ochy blog, "Ochy now available for treadmill analysis", 25 Sep 2024. https://www.ochy.io/blog/ochy-ai-available-treadmill-analysis-biomechanics
22. S22. Ochy blog, "Ochy now offers overground back view gait analysis", 4 Feb 2026. https://www.ochy.io/blog/ochy-now-offers-overground-back-view-gait-analysis
23. S23. Ochy, "About us". https://www.ochy.io/about-us
24. S24. Ochy blog, "Get to know the cofounders of Ochy", 15 May 2023. https://www.ochy.io/blog/ochy-story
25. S25. Apple App Store, "Running & gait analysis - Ochy" (version 19.3.13 at access). https://apps.apple.com/us/app/running-gait-analysis-ochy/id1531481638
26. S26. SportBusiness, "How running app Ochy is democratising elite-level tech", Apr 2025. https://tech.sportbusiness.com/2025/04/how-running-app-ochy-is-democratising-elite-level-tech-and-attracting-big-name-partners/
27. S27. Runlovers, "Ochy: Running Gait Analysis With Your Phone", 2026. https://runlovers.it/en/2026/running-gait-analysis-smartphone-video-ochy/
28. S28. Hatchett A, Scruggs L, Hatchett I, Kersey T, Hooker K, Helms M. "Comparative biomechanical analysis of running gait across motorized, non-motorized treadmills, and overground surfaces." Int J Physiol Nutr Phys Educ 2025;10(2):04-08. https://www.journalofsports.com/pdf/2025/vol10issue2/PartA/10-1-58-420.pdf
29. S29. Ochy blog index. https://www.ochy.io/blog ; Help Center index https://help.ochy.io/en/

Gait events

30. S30. Milner CE, Paquette MR. "A kinematic method to detect foot contact during running for all foot strike patterns." J Biomech 2015;48(12):3502-3505. DOI 10.1016/j.jbiomech.2015.07.036. https://www.sciencedirect.com/science/article/abs/pii/S0021929015004297 ; https://digitalcommons.memphis.edu/facpubs/18399
31. S31. Fellin RE, Rose WC, Royer TD, Davis IS. "Comparison of methods for kinematic identification of footstrike and toe-off during overground and treadmill running." J Sci Med Sport 2010;13(6):646-650. https://pubmed.ncbi.nlm.nih.gov/20478742/ ; abstract record https://www.bisp-surf.de/Record/PU201103001803
32. S32. Smith L, Preece S, Mason D, Bramah C. "A comparison of kinematic algorithms to estimate gait events during overground running." Gait Posture 2015. Accepted manuscript: https://salford-repository.worktribe.com/OutputFile/1496845
33. S33. Handsaker JC, Forrester SE, Folland JP, Black MI, Allen SJ. "A kinematic algorithm to identify gait events during running at different speeds and with different footstrike types." J Biomech 2016. https://core.ac.uk/download/288370742.pdf
34. S34. Patoz A, Lussiana T, Gindre C, Malatesta D. "A novel kinematic detection of foot-strike and toe-off events during noninstrumented treadmill running to estimate contact time." J Biomech 2021;128:110737. DOI 10.1016/j.jbiomech.2021.110737. https://api.unil.ch/iris/server/api/core/bitstreams/22b17ef1-8c69-4fe9-85fb-42ed9092b581/content
35. S35. Leitch J, Stebbins J, Paolini G, Zavatsky AB. "Identifying gait events without a force plate during running: a comparison of methods." Gait Posture 2011. https://read.qxmd.com/read/21084195/identifying-gait-events-without-a-force-plate-during-running-a-comparison-of-methods
36. S36. Alvim F, Cerqueira L, Netto AD, Leite G, Muniz A. "Comparison of five kinematic-based identification methods of foot contact events during treadmill walking and running at different speeds." J Appl Biomech 2015. Not retrieved. https://www.researchgate.net/publication/276063611
37. S37. Okada H et al. "Detection of foot contact and toe-off using kinematic data for treadmill running over a wide range of speeds." ISBS 2016. https://ojs.ub.uni-konstanz.de/cpa/article/view/7116/6407
38. S38. Rivadulla A, Chen X, Weir G, Cazzola D, Trewartha G, Hamill J, Preatoni E. "Development and validation of FootNet; a new kinematic algorithm to improve foot-strike and toe-off detection in treadmill running." PLOS ONE 2021. DOI 10.1371/journal.pone.0248608 (author list from memory). Preprint https://www.biorxiv.org/content/10.1101/2021.03.03.433728.full.pdf ; code https://github.com/adrianrivadulla/FootNet
39. S39. Young F, Mason R, Morris R, Stuart S, Godfrey A. "Internet-of-Things-Enabled Markerless Running Gait Assessment from a Single Smartphone Camera." Sensors 2023;23(2):696. https://www.mdpi.com/1424-8220/23/2/696
40. S40. Mundt M, Colyer S, Wade L, Needham L, Evans M, Millett E, Alderson J. "Automating Video-Based Two-Dimensional Motion Analysis in Sport? Implications for Gait Event Detection, Pose Estimation, and Performance Parameter Analysis." Scand J Med Sci Sports 2024;34(7):e14693. DOI 10.1111/sms.14693. https://researchportal.bath.ac.uk/en/publications/automating-video-based-two-dimensional-motion-analysis-in-sport-i/
41. S41. Mundt M, Colyer S, Alderson J. "Determination of Gait Events from 2D Video Using Long Short-Term Memory Neural Networks." ISBS 2024. https://commons.nmu.edu/isbs/vol42/iss1/151/
42. S42. Zhang L et al. "Detecting Heel Strike and Toe Off Events Using Kinematic Methods and LSTM Models." arXiv:2503.00794. https://arxiv.org/pdf/2503.00794

Metrics and reference values

43. S43. Altman AR, Davis IS. "A kinematic method for footstrike pattern detection in barefoot and shod runners." Gait Posture 2012. Not opened; thresholds via S34 and S44.
44. S44. Goto H, Kamikubo T, Yamamoto R, Tsutsui T, Torii S. "Agreement between 2D Visual- and 3D Motion Capture-based Assessment of Foot Strike Pattern." Int J Sports Phys Ther 2024;19(11):1386-1396. https://ijspt.scholasticahq.com/article/123952
45. S45. Heiderscheit BC, Chumanov ES, Michalski MP, Wille CM, Ryan MB. "Effects of step rate manipulation on joint mechanics during running." Med Sci Sports Exerc 2011;43(2):296-302. PMC3022995.
46. S46. Folland JP, Allen SJ, Black MI, Handsaker JC, Forrester SE. "Running Technique is an Important Component of Running Economy and Performance." Med Sci Sports Exerc 2017;49(7):1412-1423. PMC5473370. https://pubmed.ncbi.nlm.nih.gov/28263283/
47. S47. Bramah C, Preece SJ, Gill N, Herrington L. "Is There a Pathological Gait Associated With Common Soft Tissue Running Injuries?" Am J Sports Med 2018;46(12):3023-3031. DOI 10.1177/0363546518793657. Accepted manuscript https://salford-repository.worktribe.com/OutputFile/1491039
48. S48. Souza RB. "An Evidence-Based Videotaped Running Biomechanics Analysis." Phys Med Rehabil Clin N Am 2016;27(1):217-236 (journal name and pages from memory; volume 27(1) confirmed). PMC4714754, read via https://www.ncbi.nlm.nih.gov/research/bionlp/RESTful/pmcoa.cgi/BioC_json/PMC4714754/unicode (the same NCBI BioC route was used for S45, S46, S52, S53, S54, S55, S57, S87).
49. S49. Dingenen B, Barton C, Janssen T, Benoit A, Malliaras P. "Test-retest reliability of two-dimensional video analysis during running." Phys Ther Sport 2018;33:40-47. DOI 10.1016/j.ptsp.2018.06.009. https://documentserver.uhasselt.be//bitstream/1942/27609/1/Accepted%20Manuscript.pdf
50. S50. Dingenen B, Malliaras P, Janssen T, Ceyssens L, Vanelderen R, Barton CJ. "Two-dimensional video analysis can discriminate differences in running kinematics between recreational runners with and without running-related knee injury." Phys Ther Sport 2019;38:184-191. DOI 10.1016/j.ptsp.2019.05.008 (author list from memory). https://documentserver.uhasselt.be/handle/1942/28267
51. S51. Lussiana T, Patoz A, Gindre C, Mourot L, Hébert-Losier K. "The implications of time on the ground on running economy: less is not always better." J Exp Biol 2019;222(6):jeb192047. https://journals.biologists.com/jeb/article/222/6/jeb192047/20711/The-implications-of-time-on-the-ground-on-running
52. S52. Van Hooren B, Jukic I, Cox M, Frenken KG, Bautista I, Moore IS. "The Relationship Between Running Biomechanics and Running Economy: A Systematic Review and Meta-Analysis of Observational Studies." Sports Med 2024;54(5):1269-1316. DOI 10.1007/s40279-024-01997-3. PMC11127892.
53. S53. Moore IS. "Is There an Economical Running Technique? A Review of Modifiable Biomechanical Factors Affecting Running Economy." Sports Med 2016;46:793-807. https://pmc.ncbi.nlm.nih.gov/articles/PMC4887549/
54. S54. Fukuchi RK, Fukuchi CA, Duarte M (and Bertollo M as listed in the record). "A public dataset of running biomechanics and the effects of running speed on lower extremity kinematics and kinetics." PeerJ 2017;5:e3298. https://peerj.com/articles/3298 ; data DOI 10.6084/m9.figshare.4543435
55. S55. Van der Meulen L, Bonnaerens S, Van Caekenberghe I, De Clercq D, Segers V, Fiers P. "Habitual Running Style Matters: Duty Factor, and Not Stride Frequency, Relates to Loading Magnitude." 2024. PMC11571469.
56. S56. van Oeveren BT, de Ruiter CJ, Beek PJ, van Dieën JH. "The biomechanics of running and running styles: a synthesis." Sports Biomech 2021. DOI 10.1080/14763141.2021.1873411. Abstract via https://scispace.com/papers/the-biomechanics-of-running-and-running-styles-a-synthesis-157oqz3mbm
57. S57. Wang Y, Mei Q, Jiang H, Hollander K, Van den Berghe P, Fernandez J, Gu Y. "The Biomechanical Influence of Step Width on Typical Locomotor Activities: A Systematic Review." Sports Med Open 2024;10. DOI 10.1186/s40798-024-00750-4. PMC11283446.

Pose models and runtimes

58. S58. Google AI Edge, "Pose landmark detection guide". https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker
59. S59. Google AI Edge, "Pose landmark detection guide for Web". https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker/web_js
60. S60. Hugging Face, litert-community MediaPipe Pose Landmarker model cards and file listings. https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite ; https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Full ; https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Heavy
61. S61. google-ai-edge/mediapipe issue 5527, "Facelandmarker failed to load inside a module web worker". https://github.com/google-ai-edge/mediapipe/issues/5527
62. S62. "How to run @mediapipe/tasks-vision in a web worker" (blog). https://ankdev.me/blog/how-to-run-mediapipe-task-vision-in-a-web-worker
63. S63. MediaPipe LICENSE (Apache-2.0). https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE
64. S64. OpenMMLab MMPose, RTMPose project README and LICENSE. https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose
65. S65. MMPose Halpe-26 keypoint definition. https://github.com/open-mmlab/mmpose/blob/main/configs/_base_/datasets/halpe26.py
66. S66. Tau-J/rtmlib README, LICENSE and source (rtmpose.py, base.py, pre_processings.py, body_with_feet.py). https://github.com/Tau-J/rtmlib
67. S67. Pagnon D. Sports2D README and LICENSE. https://github.com/davidpagnon/Sports2D
68. S68. ONNX Runtime Web docs: WebGPU execution provider https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html ; env flags and session options https://onnxruntime.ai/docs/tutorials/web/env-flags-and-session-options.html
69. S69. OpenPose LICENSE. https://github.com/CMU-Perceptual-Computing-Lab/openpose/blob/master/LICENSE
70. S70. Ultralytics LICENSE (AGPL-3.0). https://github.com/ultralytics/ultralytics/blob/main/LICENSE
71. S71. Gomez LF, Garrido-Lopez G, Fierrez J, Morales A, Tolosana R, Rueda J, Navarro E. "Comparison of Visual Trackers for Biomechanical Analysis of Running." arXiv:2505.04713, 2025. https://arxiv.org/abs/2505.04713
72. S72. Garrido-Lopez G et al. "VideoRun2D: Cost-Effective Markerless Motion Capture for Sprint Biomechanics." arXiv:2409.10175, 2024. https://arxiv.org/html/2409.10175v1
73. S73. Gomez LF et al. "VideoRun2D Demo: Markerless Body Tracking for Biomechanical Analysis of Running." arXiv:2608.19480, 2026. https://arxiv.org/pdf/2608.19480
74. S74. Wade L, Needham L, Evans M, McGuigan P, Colyer S, Cosker D, Bilzon J. "Examination of 2D frontal and sagittal markerless motion capture: Implications for markerless applications." PLOS ONE 2023;18(11):e0293917. https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0293917
75. S75. Gong Z, Ma H, Nishimura T, Ijuin K. "Smartphone-Based Markerless Motion Capture for Lower-Limb Biomechanical Assessment in Sport and Rehabilitation: A Scoping Review." Sensors 2026;26(22):7341. https://www.mdpi.com/1424-8220/26/22/7341
76. S76. Edriss S, Romagnoli C, Caprioli L, Bonaiuto V, Padua E, Annino G. "Commercial vision sensors and AI-based pose estimation frameworks for markerless motion analysis in sports and exercises: a mini review." Front Physiol 2025. https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2025.1649330/full
77. S77. Delaplace F, Piche E, Chorin F, Zory R. "Video-Based Markerless Motion Capture for Clinical and Rehabilitation Biomechanics: A PRISMA-ScR Scoping Review." arXiv:2609.18667, 2026. https://arxiv.org/pdf/2609.18667
78. S78. Chida K et al. "Assessing the validity of two-dimensional video analysis for measuring lower limb joint angles during fencing lunge." Front Sports Act Living 2024. https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2024.1335272/full
79. S79. Iizuka R et al. "Geometry-informed correction of projection bias in browser-based monocular squat assessment." Front Sports Act Living 2026. https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2026.1831625/full

Video in the browser

80. S80. MDN, VideoDecoder. https://developer.mozilla.org/en-US/docs/Web/API/VideoDecoder
81. S81. Can I use, WebCodecs API. https://caniuse.com/webcodecs
82. S82. Chrome for Developers, "Video processing with WebCodecs". https://developer.chrome.com/docs/web-platform/best-practices/webcodecs
83. S83. MDN, HTMLVideoElement.requestVideoFrameCallback(). https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback
84. S84. gpac/mp4box.js LICENSE (BSD-3-Clause). https://github.com/gpac/mp4box.js
85. S85. Apple Developer Forums, "nominalFrameRate is 30 for 240 slow motion video" (unanswered thread). https://developer.apple.com/forums/thread/731460

Datasets

86. S86. Ferber R, Brett A, Fukuchi RK, Hettinga B, Osis ST. "A Biomechanical Dataset of 1,798 Healthy and Injured Subjects During Treadmill Walking and Running." Sci Data 2024;11:1232. DOI 10.1038/s41597-024-04011-7. Data: https://figshare.com/articles/dataset/Running_Injury_Clinic_Kinematic_Dataset/24255795
87. S87. Evans M, Needham L, Wade L, Parsons M, Colyer S, McGuigan P, Bilzon J, Cosker D. "Synchronised Video, Motion Capture and Force Plate Dataset for Validating Markerless Human Movement Analysis." Sci Data 2024;11. DOI 10.1038/s41597-024-04077-3. PMC11604968. Data: https://researchdata.bath.ac.uk/id/eprint/1258
88. S88. Capital University of Physical Education and Sports. "A Synchronized Dual-System Marker-based and Markerless Motion Capture Dataset for Gait and Fundamental Fitness Activities." Zenodo, 2026. https://zenodo.org/records/19720803
89. S89. Baker LM, Weigend FC, Swaminathan K, Kim D, et al. "Kinematic and Kinetic Data of Treadmill, Overground and Outdoor Running." Zenodo, 2025. https://zenodo.org/records/16541185
