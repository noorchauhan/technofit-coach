// Regenerates the synthetic keypoint fixtures. Run from the repo root: pnpm exec tsx packages/biomech/scripts/make-fixture.ts
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { synthGait, encodeKeypoints } from '../src/index';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../test/fixtures');
mkdirSync(out, { recursive: true });

// Side view with a reaching landing, for tests and the end-to-end flow.
const r = synthGait({ fps: 120, durationS: 6, noisePx: 2, seed: 42, footStrikeAngleDeg: 12, overstrideM: 0.2 });
writeFileSync(
  resolve(out, 'synthetic-side-120fps.json'),
  JSON.stringify(encodeKeypoints(r.frames, r.width, r.height, { source: 'synthGait', seed: 42, fps: 120 })),
);
console.log('wrote', resolve(out, 'synthetic-side-120fps.json'));
