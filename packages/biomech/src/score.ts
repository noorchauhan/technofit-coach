/**
 * Overall form score and per-area scores, like the percentage scores in Ochy's report (ML_RESEARCH §1.5).
 * Ochy publishes no formula, so this one is ours and is documented in docs/DECISIONS.md:
 *   per metric  within = 100; close = 100 down to 50 across one tolerance; outside = 50 down to 0 across two more
 *   weight      evidence_weight x confidence factor (high 1, medium 0.7, low 0.4)
 *   overall     weighted mean of every banded metric; areas group metrics by body part
 * Judging layer only: it reads states and distances, never raw keypoints.
 */
import type { Confidence } from './types';
import { CONFIDENCE_FACTOR } from './bands';

export type ScoreArea = 'landing' | 'legs' | 'posture' | 'rhythm' | 'arms' | 'hips' | 'distance' | 'runup' | 'takeoff' | 'hop' | 'step' | 'jump';
export const AREA_LABEL: Record<ScoreArea, string> = {
  landing: 'Landing',
  legs: 'Legs',
  posture: 'Posture',
  rhythm: 'Rhythm and bounce',
  arms: 'Arms',
  hips: 'Hips and knees',
  distance: 'Distance and landing',
  runup: 'Run-up',
  takeoff: 'Take-off',
  hop: 'Hop',
  step: 'Step',
  jump: 'Jump',
};
export const METRIC_AREA: Record<string, ScoreArea> = {
  overstride_shank_angle: 'landing',
  knee_flexion_contact: 'landing',
  knee_flexion_stance_peak: 'legs',
  hip_extension_toeoff: 'legs',
  trunk_lean: 'posture',
  lateral_trunk_lean: 'posture',
  cadence: 'rhythm',
  ground_contact_time: 'rhythm',
  vertical_oscillation: 'rhythm',
  arm_carriage: 'arms',
  pelvic_drop: 'hips',
  knee_alignment: 'hips',
  step_width: 'hips',
  // jumps: groups for the report only; a jump has no form score
  approach_speed: 'runup',
  last_step_length: 'runup',
  last_step_ratio: 'runup',
  takeoff_speed: 'takeoff',
  takeoff_angle: 'takeoff',
  takeoff_vertical_speed: 'takeoff',
  lj_contact_time: 'takeoff',
  lj_speed_kept: 'takeoff',
  lj_knee_bend_touchdown: 'takeoff',
  lj_knee_bend_max: 'takeoff',
  lj_plant_ahead: 'takeoff',
  lj_trunk_lean: 'takeoff',
  board_gap: 'takeoff',
  jump_distance: 'distance',
  jump_from_board: 'distance',
  lj_flight_time: 'distance',
  landing_reach: 'distance',
  tj_hop_pct: 'hop',
  tj_hop_distance: 'hop',
  tj_hop_contact_time: 'hop',
  tj_hop_flight_time: 'hop',
  tj_hop_speed: 'hop',
  tj_hop_speed_kept: 'hop',
  tj_hop_angle: 'hop',
  tj_hop_knee_bend_max: 'hop',
  tj_hop_trunk_lean: 'hop',
  tj_step_pct: 'step',
  tj_step_distance: 'step',
  tj_step_contact_time: 'step',
  tj_step_flight_time: 'step',
  tj_step_speed: 'step',
  tj_step_speed_kept: 'step',
  tj_step_angle: 'step',
  tj_step_knee_bend_max: 'step',
  tj_step_trunk_lean: 'step',
  tj_jump_pct: 'jump',
  tj_jump_distance: 'jump',
  tj_jump_contact_time: 'jump',
  tj_jump_flight_time: 'jump',
  tj_jump_speed: 'jump',
  tj_jump_speed_kept: 'jump',
  tj_jump_angle: 'jump',
  tj_jump_knee_bend_max: 'jump',
  tj_jump_trunk_lean: 'jump',
};

export type FormScore = { overall: number; areas: { key: ScoreArea; label: string; score: number }[] };

export function metricScore(distance: number): number {
  if (distance <= 0) return 100;
  if (distance <= 1) return 100 - 50 * distance;
  return Math.max(0, 50 - 25 * (distance - 1));
}

export function formScore(items: { key: string; distance: number; weight: number; confidence: Confidence }[]): FormScore | undefined {
  const scored = items.filter((i) => METRIC_AREA[i.key]);
  if (!scored.length) return undefined;
  const wmean = (xs: typeof scored) => {
    let sw = 0,
      s = 0;
    for (const x of xs) {
      const w = Math.max(0.1, x.weight) * CONFIDENCE_FACTOR[x.confidence];
      sw += w;
      s += w * metricScore(x.distance);
    }
    return sw ? Math.round(s / sw) : NaN;
  };
  const areas = (Object.keys(AREA_LABEL) as ScoreArea[])
    .map((key) => ({ key, label: AREA_LABEL[key], score: wmean(scored.filter((x) => METRIC_AREA[x.key] === key)) }))
    .filter((a) => Number.isFinite(a.score));
  return { overall: wmean(scored), areas };
}
