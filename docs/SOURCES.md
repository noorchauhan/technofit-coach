# Sources

See `ML_RESEARCH.md` for the deeper, per-claim source list. The links below are the ones the specification was built from.

## Ochy (public material only)
- Ochy home page — https://www.ochy.io/
- Ochy science page — https://www.ochy.io/science
- Ochy speed estimation and accuracy update (Running Industry Alliance) — https://www.runningindustryalliance.com/?p=23731
- Ochy on the App Store — https://apps.apple.com/us/app/-/id1531481638
- England Athletics partner page — https://www.englandathletics.org/about-us/our-partners/ochy/
- SportsShoes.com launch announcement — https://www.sportsshoes.com/advice/running-hub/newsroom/ochy-launch-gait-analysis

- Ochy white paper, "Precision of a smartphone application to perform running form analysis" (May 2025) — https://ai.ochy.io/hubfs/Ochy_AI_Validation.pdf

## Validation of markerless running analysis
- Van Hooren et al. 2023, accuracy of markerless motion capture for running kinematics (OpenPose, DeepLabCut) — https://cris.maastrichtuniversity.nl/en/publications/the-accuracy-of-markerless-motion-capture-combined-with-computer-
- Lambricht et al. 2025, smartphone 2D kinematics during treadmill running with OpenPifPaf — https://www.mdpi.com/1424-8220/25/3/934
- Joint angle calculations using motion capture and pose estimation while running (MediaPipe, OpenPose vs Vicon) — https://digitalcommons.wku.edu/ijesab/vol14/iss2/179
- Determination of gait events from 2D video using LSTM networks — https://research-repository.uwa.edu.au/en/publications/determination-of-gait-events-from-2d-video-using-long-short-term-/
- Smith et al., comparison of kinematic algorithms to estimate gait events during overground running — https://salford-repository.worktribe.com/output/1422977/a-comparison-of-kinematic-algorithms-to-estimate-gait-events-during-overground-running
- Patoz et al., kinematic detection of foot-strike and toe-off during non-instrumented treadmill running — https://serval.unil.ch/resource/serval:BIB_BD614F5237AA.P001/REF

## Biomechanics evidence
- Folland et al. 2017, running technique, economy and performance — https://pubmed.ncbi.nlm.nih.gov/28263283/
- Bramah et al. 2018, kinematics associated with common running injuries — https://pubmed.ncbi.nlm.nih.gov/30193080/
- Moore 2016, modifiable biomechanical factors affecting running economy — https://link.springer.com/doi/10.1007/s40279-016-0474-4

## Pose models and tooling
- MediaPipe Pose Landmarker guide — https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker
- RTMPose paper — https://arxiv.org/pdf/2303.07399
- PocketPose model list with licences — https://pocketpose.github.io/models
- Pose model comparison (Fora Soft, updated October 2026) — https://www.forasoft.com/learn/ai-for-video-engineering/articles-ai/openpose-mediapipe-rtmpose-pose-tracking
- US patent 11,980,790, automated gait evaluation from video (for freedom-to-operate review) — https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11980790

## Not sourced (working assumptions to verify)
- Starter reference bands in `seed/reference-bands.json`.
- Model file sizes and the download URL pattern in `scripts/fetch-models.sh`.
- Time estimates and synthetic-data accuracy gates in `BUILD_PLAN.md`.
