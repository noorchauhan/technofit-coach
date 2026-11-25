#!/usr/bin/env bash
# Downloads the MediaPipe Pose Landmarker models (Apache-2.0) into apps/web/public/models.
# Expected sizes: lite about 5.8 MB, full about 9.4 MB, heavy about 30.7 MB.
# If a URL 404s, get the current link from
# https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker and update this file.
set -euo pipefail
DEST="${1:-apps/web/public/models}"
HF="https://huggingface.co/litert-community"
BASE="https://storage.googleapis.com/mediapipe-models/pose_landmarker"
mkdir -p "$DEST"
for v in lite full heavy; do
  f="pose_landmarker_${v}.task"
  if [ ! -f "$DEST/$f" ]; then
    echo "Fetching $f"
    V="$(echo "${v:0:1}" | tr a-z A-Z)${v:1}"
    # Primary: the Hugging Face location shown in Google's guide. Fallback: the legacy storage bucket.
    curl -fL "$HF/MediaPipe-PoseLandmarker-${V}/resolve/main/$f" -o "$DEST/$f" \
      || curl -fL "$BASE/pose_landmarker_${v}/float16/latest/$f" -o "$DEST/$f"
  fi
done
ls -lh "$DEST"
