/**
 * Confidence per metric (docs/ML.md "Confidence"). Start from the metric's starting level
 * (weak-in-2D metrics start at medium or low) and drop one level for each problem.
 */
import type { MetricDef } from './catalog';
import type { Confidence } from './types';

const LEVELS: Confidence[] = ['high', 'medium', 'low'];
const drop = (c: Confidence, n = 1): Confidence => LEVELS[Math.min(2, LEVELS.indexOf(c) + n)];

export type ConfidenceInputs = {
  fps: number;
  cameraAngleWarning: boolean;
  meanVisibility: number[]; // per keypoint 0..1
  strideCount: number;
  meanEventQuality: number; // 0..1
};

export function metricConfidence(def: MetricDef, inp: ConfidenceInputs): Confidence {
  let c = def.startConfidence;
  if (def.kind === 'timing') {
    if (inp.fps < 50) c = 'low';
    else if (inp.fps < 100) c = drop(c);
    if (inp.meanEventQuality < 0.65) c = drop(c);
  }
  if (def.kind !== 'timing' && inp.cameraAngleWarning) c = drop(c);
  const vis = def.keypoints.length ? def.keypoints.reduce((a, k) => a + (inp.meanVisibility[k] ?? 0), 0) / def.keypoints.length : 1;
  if (vis < 0.7) c = drop(c);
  if (inp.strideCount < 6) c = drop(c);
  return c;
}
