/**
 * Display copy for each metric: names, plain definitions, why it matters and how it is measured.
 * Voice: short, specific, calm. No diagnosis. No accuracy claims beyond docs/.
 */
export type MetricInfo = {
  key: string;
  name: string;
  short: string;
  unitLabel: string;
  definition: string;
  why: string;
  how: string;
  decimals: number;
  /** what "higher" means on the scale, for screen readers and the detail page */
  scaleLow: string;
  scaleHigh: string;
};

import { JUMP_METRIC_INFO } from './jumpInfo';

const I = (m: MetricInfo) => m;

export const METRIC_INFO: Record<string, MetricInfo> = {
  ...JUMP_METRIC_INFO,
  cadence: I({
    key: 'cadence', name: 'Cadence', short: 'Cadence', unitLabel: 'steps/min', decimals: 0,
    definition: 'Steps per minute, counting both feet.',
    why: 'A slightly quicker step rate usually means a shorter step that lands closer under the body and less up-and-down movement.',
    how: 'Time between consecutive foot strikes, averaged over every valid step in the clip.',
    scaleLow: 'slower', scaleHigh: 'quicker',
  }),
  ground_contact_time: I({
    key: 'ground_contact_time', name: 'Ground contact time', short: 'Contact time', unitLabel: 'ms', decimals: 0,
    definition: 'How long each foot stays on the ground, from foot strike to toe-off.',
    why: 'Contact shortens as pace rises. It describes running style more than it scores it.',
    how: 'Foot strike is when the lowest point of the foot stops descending; toe-off is when the toe lifts clear. Median over strides. Needs 60 fps or more to be reliable.',
    scaleLow: 'shorter', scaleHigh: 'longer',
  }),
  flight_time: I({
    key: 'flight_time', name: 'Flight time', short: 'Flight', unitLabel: 'ms', decimals: 0,
    definition: 'Time with both feet off the ground, from toe-off to the other foot landing.',
    why: 'Longer flight goes with a bouncier, more elastic style. Shown for context, not scored.',
    how: 'Next foot strike of the other foot minus toe-off. Median over steps.',
    scaleLow: 'shorter', scaleHigh: 'longer',
  }),
  duty_factor: I({
    key: 'duty_factor', name: 'Duty factor', short: 'Duty factor', unitLabel: '%', decimals: 1,
    definition: 'Share of each stride that one foot spends on the ground.',
    why: 'A style marker: high values mean a grounded style, low values a bouncy one. Both can be economical.',
    how: 'Contact time divided by stride time (same-foot strike to strike).',
    scaleLow: 'bouncier', scaleHigh: 'more grounded',
  }),
  foot_strike_angle: I({
    key: 'foot_strike_angle', name: 'Foot strike angle', short: 'Strike angle', unitLabel: '°', decimals: 1,
    definition: 'Angle of the foot against the ground at landing. Positive means the heel lands first.',
    why: 'Describes how the foot meets the ground. No single pattern is right for everyone.',
    how: 'Heel-to-toe line against the ground line at foot strike, minus the same foot when flat at midstance.',
    scaleLow: 'toe first', scaleHigh: 'heel first',
  }),
  foot_strike_pattern: I({
    key: 'foot_strike_pattern', name: 'Foot strike pattern', short: 'Strike pattern', unitLabel: '', decimals: 0,
    definition: 'Rearfoot, midfoot or forefoot landing, from the foot strike angle.',
    why: 'Descriptive only. Changing it is a big change and is rarely the first thing to work on.',
    how: 'Foot strike angle above 8° is rearfoot, −1.6° to 8° midfoot, below −1.6° forefoot.',
    scaleLow: 'forefoot', scaleHigh: 'rearfoot',
  }),
  overstride_shank_angle: I({
    key: 'overstride_shank_angle', name: 'Overstride, shank angle', short: 'Shank angle', unitLabel: '°', decimals: 0,
    definition: 'How far the shin points forward of vertical when the foot lands.',
    why: 'A shin angled well forward at landing means the foot is reaching ahead of the body, which brakes each step.',
    how: 'Knee-to-ankle line against vertical at foot strike, median over strides.',
    scaleLow: 'under the body', scaleHigh: 'reaching ahead',
  }),
  overstride_distance: I({
    key: 'overstride_distance', name: 'Landing distance', short: 'Landing distance', unitLabel: '× leg', decimals: 2,
    definition: 'How far ahead of the hips the ankle lands, as a fraction of leg length.',
    why: 'Landing further ahead goes with more braking. Shown for context alongside the shank angle.',
    how: 'Horizontal ankle-to-hip distance at foot strike divided by leg length.',
    scaleLow: 'closer', scaleHigh: 'further ahead',
  }),
  knee_flexion_contact: I({
    key: 'knee_flexion_contact', name: 'Knee bend at landing', short: 'Knee at landing', unitLabel: '°', decimals: 0,
    definition: 'How bent the knee is when the foot lands. 0° is a straight leg.',
    why: 'A softly bent knee at landing helps absorb each step.',
    how: 'Hip-knee-ankle angle at foot strike on each leg, median over strides.',
    scaleLow: 'straighter', scaleHigh: 'more bent',
  }),
  knee_flexion_stance_peak: I({
    key: 'knee_flexion_stance_peak', name: 'Knee bend in stance', short: 'Knee in stance', unitLabel: '°', decimals: 0,
    definition: 'The most the knee bends while the foot is on the ground.',
    why: 'Too little bend is stiff; sinking deeply costs energy. The middle of the range is usually most economical.',
    how: 'Largest hip-knee-ankle angle between foot strike and toe-off, median over strides.',
    scaleLow: 'stiffer', scaleHigh: 'sinking',
  }),
  hip_extension_toeoff: I({
    key: 'hip_extension_toeoff', name: 'Hip extension at push-off', short: 'Hip extension', unitLabel: '°', decimals: 0,
    definition: 'How far the thigh reaches behind the trunk line as the toe leaves the ground.',
    why: 'Shows how much the leg extends behind at push-off. Hip angles from one camera are rough.',
    how: 'Thigh line against the extended trunk line at toe-off.',
    scaleLow: 'less reach', scaleHigh: 'more reach',
  }),
  trunk_lean: I({
    key: 'trunk_lean', name: 'Trunk lean', short: 'Trunk lean', unitLabel: '°', decimals: 1,
    definition: 'Forward lean of the trunk from vertical, averaged over the stride.',
    why: 'A slight lean from the ankles is common. Leaning from the waist or running very upright changes how the legs load.',
    how: 'Hip-midpoint to shoulder-midpoint line against vertical, averaged over each stride. Sensitive to a tilted camera.',
    scaleLow: 'upright', scaleHigh: 'leaning forward',
  }),
  vertical_oscillation: I({
    key: 'vertical_oscillation', name: 'Vertical oscillation', short: 'Bounce', unitLabel: 'cm', decimals: 1,
    definition: 'How far the hips rise and fall on each step.',
    why: 'More up-and-down movement usually costs more energy for the same pace.',
    how: 'Highest minus lowest hip height on each step, scaled using the athlete’s height. Hip height reads a little higher than centre of mass.',
    scaleLow: 'flatter', scaleHigh: 'bouncier',
  }),
  heel_kick: I({
    key: 'heel_kick', name: 'Heel recovery', short: 'Heel recovery', unitLabel: '°', decimals: 0,
    definition: 'The most the knee bends while the leg swings through.',
    why: 'Tighter heel recovery comes naturally with pace. Shown for context.',
    how: 'Largest knee bend between toe-off and the next foot strike.',
    scaleLow: 'lower', scaleHigh: 'higher',
  }),
  arm_carriage: I({
    key: 'arm_carriage', name: 'Arm carriage', short: 'Elbow angle', unitLabel: '°', decimals: 0,
    definition: 'Average angle at the elbow while running.',
    why: 'Relaxed arms near 90° help rhythm. Elbow angles from one camera are rough.',
    how: 'Shoulder-elbow-wrist angle averaged over each stride.',
    scaleLow: 'tighter', scaleHigh: 'straighter',
  }),
  swing_time: I({
    key: 'swing_time', name: 'Swing time', short: 'Swing', unitLabel: 'ms', decimals: 0,
    definition: 'Time each foot spends in the air, from toe-off to its next landing.',
    why: 'Swing time and contact time together make the stride. Shown for context.',
    how: 'Next foot strike of the same foot minus toe-off. Median over strides.',
    scaleLow: 'shorter', scaleHigh: 'longer',
  }),
  rear_knee_flexion_strike: I({
    key: 'rear_knee_flexion_strike', name: 'Back knee at landing', short: 'Back knee', unitLabel: '°', decimals: 0,
    definition: 'How bent the trailing leg’s knee is at the moment the other foot lands.',
    why: 'Shows how quickly the back leg folds and recovers. It rises naturally with pace. Shown for context.',
    how: 'Hip-knee-ankle angle of the opposite leg at each foot strike, median over strides.',
    scaleLow: 'straighter', scaleHigh: 'more folded',
  }),
  head_angle: I({
    key: 'head_angle', name: 'Head position', short: 'Head', unitLabel: '°', decimals: 1,
    definition: 'Tilt of the line from ear to nose against level, averaged over the stride. Positive means chin down.',
    why: 'Looking well down or up tends to pull the trunk with it. Shown for context.',
    how: 'Ear-to-nose line against horizontal on the camera side, averaged over each stride.',
    scaleLow: 'chin up', scaleHigh: 'chin down',
  }),
  running_style: I({
    key: 'running_style', name: 'Running style', short: 'Style', unitLabel: '', decimals: 0,
    definition: 'Where the runner sits on two axes at this pace: step rate and share of each stride on the ground.',
    why: 'Describes how the runner moves, not how well. Push is balanced; Stick and Bounce take quick steps; Hop and Sit take fewer, longer steps.',
    how: 'Cadence and duty factor are compared with typical values for this speed; the combination gives one of five styles (after van Oeveren et al. 2021).',
    scaleLow: 'fewer steps', scaleHigh: 'quicker steps',
  }),
  speed: I({
    key: 'speed', name: 'Speed', short: 'Speed', unitLabel: 'km/h', decimals: 1,
    definition: 'Running speed for this clip.',
    why: 'Most ranges shift with pace, so speed sets the comparison.',
    how: 'Treadmill: as entered. Overground: estimated from hip movement and the athlete’s height.',
    scaleLow: 'slower', scaleHigh: 'faster',
  }),
  step_length: I({
    key: 'step_length', name: 'Step length', short: 'Step length', unitLabel: 'm', decimals: 2,
    definition: 'Distance covered per step.',
    why: 'Step length and cadence together make speed.',
    how: 'Speed multiplied by average step time.',
    scaleLow: 'shorter', scaleHigh: 'longer',
  }),
  pelvic_drop: I({
    key: 'pelvic_drop', name: 'Pelvic drop', short: 'Pelvic drop', unitLabel: '°', decimals: 1,
    definition: 'How far the hip on the swinging side drops while the other foot is on the ground.',
    why: 'Larger drop often points to hip strength worth working on. Worth a look with a physio if there is pain.',
    how: 'Tilt of the hip-to-hip line at its peak during stance, from behind. Rough from one camera; averaged over many steps.',
    scaleLow: 'level', scaleHigh: 'dropping',
  }),
  knee_alignment: I({
    key: 'knee_alignment', name: 'Knee alignment', short: 'Knee alignment', unitLabel: '°', decimals: 1,
    definition: 'How far the knee moves in or out of the hip-to-ankle line at midstance, seen from behind.',
    why: 'A knee that drifts inward during stance is worth strengthening and watching.',
    how: 'Deviation from a straight hip-knee-ankle line at midstance. Positive means toward the midline.',
    scaleLow: 'drifting out', scaleHigh: 'drifting in',
  }),
  step_width: I({
    key: 'step_width', name: 'Step width', short: 'Step width', unitLabel: '× pelvis', decimals: 2,
    definition: 'How far from the body’s midline each foot lands, as a fraction of pelvis width.',
    why: 'Feet crossing the midline narrows the base and changes how the hips and knees load.',
    how: 'Ankle offset from the hip midpoint at foot strike divided by pelvis width. Below zero means crossing over.',
    scaleLow: 'crossing over', scaleHigh: 'wider',
  }),
  lateral_trunk_lean: I({
    key: 'lateral_trunk_lean', name: 'Side lean', short: 'Side lean', unitLabel: '°', decimals: 1,
    definition: 'Sideways lean of the trunk at midstance, seen from behind.',
    why: 'Leaning over the standing leg can mask hip weakness.',
    how: 'Hip-midpoint to shoulder-midpoint line against vertical at midstance. Positive means leaning over the standing leg.',
    scaleLow: 'leaning away', scaleHigh: 'leaning over',
  }),
};

export const metricName = (key: string) => METRIC_INFO[key]?.name ?? key.replace(/_/g, ' ');

export function formatValue(key: string, value: number, label?: string): string {
  if (key === 'foot_strike_pattern' || key === 'running_style') return label ? label[0].toUpperCase() + label.slice(1) : '—';
  const d = METRIC_INFO[key]?.decimals ?? 1;
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(d).replace('-', '−');
}

export const STATE_WORD: Record<'within' | 'close' | 'outside' | 'info', string> = {
  within: 'Within range',
  close: 'Close',
  outside: 'Outside range',
  info: 'For context',
};

export const QUALITY_WORD: Record<'good' | 'fair' | 'poor', string> = { good: 'good', fair: 'fair', poor: 'poor' };

/** "ideal 154 to 175", or "ideal up to 10.0" when the range starts at zero (one-sided). */
export function rangeText(key: string, band: [number, number]): string {
  return band[0] === 0 ? `up to ${formatValue(key, band[1])}` : `${formatValue(key, band[0])} to ${formatValue(key, band[1])}`;
}

/** Smallest left/right gap that matters, per unit: small angles make big percentages out of nothing. */
const MIN_SIDE_GAP: Record<string, number> = { '°': 2, ms: 10, cm: 0.5, '%': 1.5, 'steps/min': 2 };
/** Uneven only when the gap is over 10% AND bigger than the smallest gap that matters for that unit. */
export function sidesUneven(key: string, left: number, right: number, symmetryPct: number): boolean {
  const min = MIN_SIDE_GAP[METRIC_INFO[key]?.unitLabel ?? ''] ?? 0;
  return symmetryPct > 10 && Math.abs(left - right) > min;
}
