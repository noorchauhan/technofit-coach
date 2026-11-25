import { KP } from './keypoints';
import type { Confidence, View } from './types';

export type MetricKind = 'timing' | 'angle' | 'spatial';

export type MetricDef = {
  key: string;
  view: View;
  unit: string;
  kind: MetricKind;
  /** keypoints the metric depends on (both sides); used for the visibility part of confidence */
  keypoints: number[];
  /** starting confidence before data-quality drops; weak-in-2D metrics start lower (docs/ML.md) */
  startConfidence: Confidence;
  /** fallback evidence weight when no band row exists */
  evidenceWeight: number;
  footBased?: boolean; // blocked when feet are not visible
  decimals: number;
};

const LEGS = [KP.L_HIP, KP.R_HIP, KP.L_KNEE, KP.R_KNEE, KP.L_ANKLE, KP.R_ANKLE];
const FEET = [KP.L_HEEL, KP.R_HEEL, KP.L_TOE, KP.R_TOE];
const TRUNK = [KP.L_SHOULDER, KP.R_SHOULDER, KP.L_HIP, KP.R_HIP];
const ARMS = [KP.L_SHOULDER, KP.R_SHOULDER, KP.L_ELBOW, KP.R_ELBOW, KP.L_WRIST, KP.R_WRIST];

export const METRICS: MetricDef[] = [
  { key: 'cadence', view: 'side', unit: 'spm', kind: 'timing', keypoints: [...LEGS, ...FEET], startConfidence: 'high', evidenceWeight: 2, decimals: 0 },
  { key: 'ground_contact_time', view: 'side', unit: 'ms', kind: 'timing', keypoints: [...LEGS, ...FEET], startConfidence: 'high', evidenceWeight: 2, footBased: true, decimals: 0 },
  { key: 'flight_time', view: 'side', unit: 'ms', kind: 'timing', keypoints: [...LEGS, ...FEET], startConfidence: 'high', evidenceWeight: 1, footBased: true, decimals: 0 },
  { key: 'duty_factor', view: 'side', unit: '%', kind: 'timing', keypoints: [...LEGS, ...FEET], startConfidence: 'high', evidenceWeight: 2, footBased: true, decimals: 1 },
  { key: 'foot_strike_angle', view: 'side', unit: 'deg', kind: 'angle', keypoints: [...FEET], startConfidence: 'medium', evidenceWeight: 1, footBased: true, decimals: 1 },
  { key: 'foot_strike_pattern', view: 'side', unit: 'class', kind: 'angle', keypoints: [...FEET], startConfidence: 'medium', evidenceWeight: 1, footBased: true, decimals: 0 },
  { key: 'overstride_shank_angle', view: 'side', unit: 'deg', kind: 'angle', keypoints: [...LEGS], startConfidence: 'high', evidenceWeight: 3, decimals: 0 },
  { key: 'overstride_distance', view: 'side', unit: 'ratio', kind: 'spatial', keypoints: [...LEGS], startConfidence: 'high', evidenceWeight: 1, decimals: 2 },
  { key: 'knee_flexion_contact', view: 'side', unit: 'deg', kind: 'angle', keypoints: [...LEGS], startConfidence: 'high', evidenceWeight: 1, decimals: 0 },
  { key: 'knee_flexion_stance_peak', view: 'side', unit: 'deg', kind: 'angle', keypoints: [...LEGS], startConfidence: 'high', evidenceWeight: 3, decimals: 0 },
  { key: 'hip_extension_toeoff', view: 'side', unit: 'deg', kind: 'angle', keypoints: [...TRUNK, KP.L_KNEE, KP.R_KNEE], startConfidence: 'medium', evidenceWeight: 1, decimals: 0 },
  { key: 'trunk_lean', view: 'side', unit: 'deg', kind: 'angle', keypoints: [...TRUNK], startConfidence: 'high', evidenceWeight: 3, decimals: 1 },
  { key: 'vertical_oscillation', view: 'side', unit: 'cm', kind: 'spatial', keypoints: [KP.L_HIP, KP.R_HIP], startConfidence: 'high', evidenceWeight: 3, decimals: 1 },
  { key: 'heel_kick', view: 'side', unit: 'deg', kind: 'angle', keypoints: [...LEGS], startConfidence: 'high', evidenceWeight: 1, decimals: 0 },
  { key: 'arm_carriage', view: 'side', unit: 'deg', kind: 'angle', keypoints: [...ARMS], startConfidence: 'medium', evidenceWeight: 1, decimals: 0 },
  { key: 'swing_time', view: 'side', unit: 'ms', kind: 'timing', keypoints: [...LEGS, ...FEET], startConfidence: 'high', evidenceWeight: 1, footBased: true, decimals: 0 },
  { key: 'rear_knee_flexion_strike', view: 'side', unit: 'deg', kind: 'angle', keypoints: [...LEGS], startConfidence: 'medium', evidenceWeight: 1, decimals: 0 },
  { key: 'head_angle', view: 'side', unit: 'deg', kind: 'angle', keypoints: [KP.NOSE, 7, 8], startConfidence: 'medium', evidenceWeight: 1, decimals: 1 },
  { key: 'running_style', view: 'side', unit: 'class', kind: 'timing', keypoints: [...LEGS, ...FEET], startConfidence: 'medium', evidenceWeight: 1, decimals: 0 },
  { key: 'speed', view: 'side', unit: 'km/h', kind: 'spatial', keypoints: [KP.L_HIP, KP.R_HIP], startConfidence: 'medium', evidenceWeight: 1, decimals: 1 },
  { key: 'step_length', view: 'side', unit: 'm', kind: 'spatial', keypoints: [KP.L_HIP, KP.R_HIP, ...FEET], startConfidence: 'medium', evidenceWeight: 1, decimals: 2 },
  // back view
  { key: 'cadence', view: 'back', unit: 'spm', kind: 'timing', keypoints: [...LEGS, ...FEET], startConfidence: 'medium', evidenceWeight: 2, decimals: 0 },
  { key: 'pelvic_drop', view: 'back', unit: 'deg', kind: 'angle', keypoints: [KP.L_HIP, KP.R_HIP], startConfidence: 'low', evidenceWeight: 3, decimals: 1 },
  { key: 'knee_alignment', view: 'back', unit: 'deg', kind: 'angle', keypoints: [...LEGS], startConfidence: 'medium', evidenceWeight: 2, decimals: 1 },
  { key: 'step_width', view: 'back', unit: 'ratio', kind: 'spatial', keypoints: [KP.L_HIP, KP.R_HIP, KP.L_ANKLE, KP.R_ANKLE], startConfidence: 'medium', evidenceWeight: 1, decimals: 2 },
  { key: 'lateral_trunk_lean', view: 'back', unit: 'deg', kind: 'angle', keypoints: [...TRUNK], startConfidence: 'medium', evidenceWeight: 1, decimals: 1 },
];

export const metricDef = (key: string, view: View) => METRICS.find((m) => m.key === key && m.view === view);

/** Evidence weights from docs/ML.md "Priority ranking". */
export const EVIDENCE_WEIGHT: Record<string, number> = {
  vertical_oscillation: 3,
  knee_flexion_stance_peak: 3,
  overstride_shank_angle: 3,
  trunk_lean: 3,
  pelvic_drop: 3,
  cadence: 2,
  ground_contact_time: 2,
  duty_factor: 2,
};

/** Foot strike classes (Altman & Davis cut-offs, ML_RESEARCH §4.7). Descriptive, not good or bad. */
export function footStrikeClass(angleDeg: number): 'rearfoot' | 'midfoot' | 'forefoot' {
  if (angleDeg < -1.6) return 'forefoot';
  if (angleDeg > 8.0) return 'rearfoot';
  return 'midfoot';
}
