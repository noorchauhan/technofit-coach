/**
 * Default reference bands, stored at the 10 km/h reference used by pace_slope.
 * Verified rows come from docs/ML_RESEARCH.md §4.16, converted as described in docs/DECISIONS.md
 * (low = mean - sd, high = mean + sd, tolerance = sd, sd widened by 2D measurement error).
 * Convention rows keep the starter defaults from seed/reference-bands.json.
 * These are starting defaults, not clinical cut-offs. Have a physiotherapist or biomechanist review them.
 */
import type { Band } from './types';

const b = (row: Omit<Band, 'explain_within' | 'explain_low' | 'explain_high'> & Partial<Band>): Band => ({
  explain_within: '',
  explain_low: '',
  explain_high: '',
  ...row,
});

export const DEFAULT_BANDS: Band[] = [
  b({
    metric_key: 'cadence', view: 'side', unit: 'spm', low: 154, high: 175, tolerance: 10.5, pace_slope: 2.8, evidence_weight: 2, source: 'verified',
    direction_low: 'slightly low', direction_high: 'slightly high',
    explain_within: 'Step rate suits this pace.',
    explain_low: 'A slow step rate often goes with reaching ahead. Try slightly quicker, shorter steps.',
    explain_high: 'Very quick steps for this pace; fine if it feels relaxed.',
  }),
  b({
    metric_key: 'ground_contact_time', view: 'side', unit: 'ms', low: 237, high: 289, tolerance: 25.6, pace_slope: -12.7, evidence_weight: 2, source: 'verified',
    direction_low: 'very short', direction_high: 'long',
    explain_within: 'Time on the ground is typical for this pace.',
    explain_low: 'Very short contact for this pace.',
    explain_high: 'Feet are staying on the ground a long time. Think light, quick feet.',
  }),
  b({
    metric_key: 'overstride_shank_angle', view: 'side', unit: 'deg', low: 0, high: 10, tolerance: 3, pace_slope: 0, evidence_weight: 3, source: 'convention',
    direction_low: '', direction_high: 'reaching ahead',
    explain_within: 'The foot lands close to under the body.',
    explain_high: 'The foot lands well ahead of the body, which brakes each step.',
  }),
  b({
    metric_key: 'knee_flexion_contact', view: 'side', unit: 'deg', low: 8, high: 20, tolerance: 6, pace_slope: 0, evidence_weight: 1, source: 'verified',
    direction_low: 'straight knee', direction_high: 'deep bend',
    explain_within: 'Knee is softly bent at landing.',
    explain_low: 'Landing on a nearly straight knee.',
    explain_high: 'Knee is very bent at landing.',
  }),
  b({
    metric_key: 'knee_flexion_stance_peak', view: 'side', unit: 'deg', low: 40, high: 52, tolerance: 6, pace_slope: 0.5, evidence_weight: 3, source: 'verified',
    direction_low: 'stiff', direction_high: 'sinking',
    explain_within: 'Knee bend during stance is in a typical range.',
    explain_low: 'Little knee bend while on the ground.',
    explain_high: 'Sinking deeply on each step costs energy.',
  }),
  b({
    metric_key: 'hip_extension_toeoff', view: 'side', unit: 'deg', low: 10, high: 20, tolerance: 4, pace_slope: 0.8, evidence_weight: 1, source: 'convention',
    direction_low: 'short push', direction_high: '',
    explain_within: 'Good reach behind at push-off.',
    explain_low: 'The leg is not extending far behind the body.',
  }),
  b({
    metric_key: 'trunk_lean', view: 'side', unit: 'deg', low: 3, high: 10, tolerance: 2, pace_slope: 0.3, evidence_weight: 3, source: 'convention',
    direction_low: 'very upright', direction_high: 'leaning well forward',
    explain_within: 'A slight forward lean from the ankles.',
    explain_low: 'Running very upright.',
    explain_high: 'Leaning well forward; check it comes from the ankles, not the waist.',
  }),
  b({
    metric_key: 'vertical_oscillation', view: 'side', unit: 'cm', low: 0, high: 10, tolerance: 1.6, pace_slope: 0, evidence_weight: 3, source: 'verified',
    direction_low: '', direction_high: 'bouncing',
    explain_within: 'Up-and-down movement is economical.',
    explain_high: 'A lot of energy is going upward rather than forward.',
  }),
  b({
    metric_key: 'arm_carriage', view: 'side', unit: 'deg', low: 70, high: 110, tolerance: 10, pace_slope: 0, evidence_weight: 1, source: 'convention',
    direction_low: 'tight arms', direction_high: 'open arms',
    explain_within: 'Elbows held at a comfortable angle.',
    explain_low: 'Elbows are bent tightly.',
    explain_high: 'Arms are held quite straight.',
  }),
  b({
    metric_key: 'pelvic_drop', view: 'back', unit: 'deg', low: 0, high: 5.6, tolerance: 2.5, pace_slope: 0, evidence_weight: 3, source: 'verified',
    direction_low: '', direction_high: 'hip dropping',
    explain_within: 'Hips stay level on each step.',
    explain_high: 'The opposite hip drops when this leg is on the ground.',
  }),
  b({
    metric_key: 'knee_alignment', view: 'back', unit: 'deg', low: -5, high: 5, tolerance: 3, pace_slope: 0, evidence_weight: 2, source: 'convention',
    direction_low: 'knee drifting out', direction_high: 'knee drifting in',
    explain_within: 'Knee tracks in line with hip and foot.',
    explain_low: 'The knee moves outward during stance.',
    explain_high: 'The knee moves inward during stance.',
  }),
  b({
    metric_key: 'lateral_trunk_lean', view: 'back', unit: 'deg', low: -5, high: 5, tolerance: 2, pace_slope: 0, evidence_weight: 1, source: 'convention',
    direction_low: 'leaning away', direction_high: 'leaning over',
    explain_within: 'Trunk stays centred.',
    explain_low: 'The trunk leans away from the standing leg.',
    explain_high: 'The trunk leans over the standing leg.',
  }),
  b({
    metric_key: 'step_width', view: 'back', unit: 'ratio', low: 0.05, high: 0.5, tolerance: 0.05, pace_slope: 0, evidence_weight: 1, source: 'convention',
    direction_low: 'crossing over', direction_high: 'wide steps',
    explain_within: 'Feet land either side of the midline.',
    explain_low: 'Feet are crossing the body midline.',
    explain_high: 'Feet land quite wide.',
  }),
];
