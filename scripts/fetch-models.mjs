// Cross-platform version of scripts/fetch-models.sh.
// Downloads the MediaPipe Pose Landmarker models (Apache-2.0) into apps/web/public/models.
// Usage: pnpm fetch:models [lite full heavy]   (default: lite full)
import { createWriteStream, existsSync, mkdirSync, statSync, renameSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dest = resolve(root, 'apps/web/public/models');
mkdirSync(dest, { recursive: true });
const variants = process.argv.slice(2).length ? process.argv.slice(2) : ['lite', 'full'];

const urls = (v) => {
  const V = v[0].toUpperCase() + v.slice(1);
  const f = `pose_landmarker_${v}.task`;
  return [
    `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${v}/float16/latest/${f}`,
    `https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-${V}/resolve/main/${f}`,
  ];
};

for (const v of variants) {
  const file = resolve(dest, `pose_landmarker_${v}.task`);
  if (existsSync(file) && statSync(file).size > 1_000_000) {
    console.log(`have ${file}`);
    continue;
  }
  let ok = false;
  for (const url of urls(v)) {
    try {
      console.log(`fetching ${url}`);
      const res = await fetch(url, { redirect: 'follow' });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      await pipeline(Readable.fromWeb(res.body), createWriteStream(file + '.part'));
      renameSync(file + '.part', file);
      console.log(`saved ${file} (${(statSync(file).size / 1e6).toFixed(1)} MB)`);
      ok = true;
      break;
    } catch (e) {
      console.warn(`  failed: ${e.message}`);
    }
  }
  if (!ok) {
    console.error(`Could not download pose_landmarker_${v}.task. Get the current link from https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker`);
    process.exitCode = 1;
  }
}
