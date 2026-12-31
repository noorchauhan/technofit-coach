/** Display copy for long jump and triple jump measures. Same voice and shape as METRIC_INFO. */
import type { MetricInfo } from './metricInfo';

type Row = Omit<MetricInfo, 'key'>;
const row = (name: string, short: string, unitLabel: string, decimals: number, definition: string, why: string, how: string, scaleLow: string, scaleHigh: string): Row => ({
  name, short, unitLabel, decimals, definition, why, how, scaleLow, scaleHigh,
});

const CONTACT_HOW = 'Touch-down to take-off of this foot, from the contacts you checked. One frame at 60 fps is about 17 ms, so film at 120 fps or more.';
const SPEED_HOW = 'How far the body moves forward while in the air, with the distance scale from your two marks.';

const phase = (k: 'hop' | 'step' | 'jump', launches: string): Record<string, Row> => {
  const N = k[0].toUpperCase() + k.slice(1);
  return {
    [`tj_${k}_pct`]: row(`${N} share`, `${N} share`, '%', 1, `The ${k}’s part of the whole jump, as a percentage.`,
      'How the distance is split between the three phases shows where there is more to find. Good jumpers use different splits.',
      `The ${k}’s distance divided by the distance from the board foot to the landing mark. It does not depend on the distance scale.`, 'shorter', 'longer'),
    [`tj_${k}_distance`]: row(`${N} distance`, `${N}`, 'm', 2, `How far the ${k} travels.`, 'Shows which phase grows as training moves on.',
      k === 'jump' ? 'From the toe of the last take-off foot to the nearest mark in the sand.' : 'From toe to toe between the two contacts.', 'shorter', 'longer'),
    [`tj_${k}_contact_time`]: row(`${N} contact time`, `${N} contact`, 'ms', 0, `Time on the ground ${launches}.`,
      'Short, active contacts keep forward speed.', CONTACT_HOW, 'quicker', 'longer'),
    [`tj_${k}_flight_time`]: row(`${N} flight time`, `${N} flight`, 'ms', 0, `Time in the air during the ${k}.`, 'Longer flight comes from more lift. In the step it often shows how well the phase is held.',
      'Take-off to the next touch-down.', 'shorter', 'longer'),
    [`tj_${k}_speed`]: row(`${N} forward speed`, `${N} speed`, 'm/s', 2, `Forward speed during the ${k}.`, 'Speed carried from phase to phase is what makes distance.', SPEED_HOW, 'slower', 'faster'),
    [`tj_${k}_speed_kept`]: row(`${N} speed kept`, `${N} speed kept`, '%', 0, `Forward speed after this contact compared with before it.`,
      'Every contact costs some speed. A large drop usually means the foot lands too far in front.', 'Forward speed after the contact divided by the speed before it.', 'braking', 'carrying speed'),
    [`tj_${k}_angle`]: row(`${N} take-off angle`, `${N} angle`, '°', 1, `How steeply the body leaves the ground for the ${k}.`, 'A low hop is easier to hold speed from than a high one.',
      'Forward and upward speed at take-off, from the path of the body in the air.', 'flatter', 'steeper'),
    [`tj_${k}_knee_bend_max`]: row(`${N} knee bend`, `${N} knee`, '°', 0, `The deepest bend of the standing knee during this contact.`, 'A deep bend can mean the leg is giving under the load.',
      'Angle between thigh and shin, 0° when straight.', 'straighter', 'deeper'),
    [`tj_${k}_trunk_lean`]: row(`${N} trunk lean`, `${N} trunk`, '°', 0, `Forward lean of the trunk at take-off for the ${k}.`, 'A tall trunk makes the next phase easier to hold.',
      'Hips-to-shoulders line against vertical. Positive is forward.', 'back', 'forward'),
  };
};

const ROWS: Record<string, Row> = {
  jump_distance: row('Jump distance, toe to mark', 'Jump', 'm', 2, 'From the toe of the take-off foot to the nearest mark in the sand.', 'What the athlete really jumped, wherever the foot was on the board.',
    'Measured on the video with the scale from your two marks. The tape measure is still the official distance.', 'shorter', 'longer'),
  jump_from_board: row('Distance from the board', 'From board', 'm', 2, 'From the take-off line to the nearest mark in the sand.', 'The closest match to the distance measured in competition.',
    'Uses the take-off line you marked. The tape measure is still the official distance.', 'shorter', 'longer'),
  board_gap: row('Toe to take-off line', 'Board gap', 'cm', 0, 'Space between the toe and the take-off line. Below zero means the toe is over the line.', 'Every centimetre behind the line is distance jumped but not counted.',
    'Toe position during the take-off contact against the line you marked. Too rough to judge a close foul.', 'over the line', 'behind the line'),
  approach_speed: row('Run-up speed', 'Run-up', 'm/s', 2, 'Forward speed over the last steps in view.', 'Run-up speed is the biggest single part of jump distance.', 'Forward travel of the body over the last steps before the board.', 'slower', 'faster'),
  last_step_length: row('Last step length', 'Last step', 'm', 2, 'Length of the last run-up step, toe to toe.', 'A steady last step helps accuracy on the board.', 'Toe to toe between the last step and the board contact.', 'shorter', 'longer'),
  last_step_ratio: row('Last step against the one before', 'Last step', '%', 0, 'Length of the last step as a percentage of the step before it.', 'Many good jumpers lengthen the second-last step, then shorten the last one to lift off the board.',
    'Toe to toe lengths of the last two steps. It does not depend on the distance scale.', 'shorter last step', 'longer last step'),
  takeoff_speed: row('Take-off speed', 'Take-off', 'm/s', 2, 'Forward speed as the athlete leaves the board.', 'With take-off angle, this sets how far the jump can go.', SPEED_HOW, 'slower', 'faster'),
  takeoff_vertical_speed: row('Upward speed', 'Lift', 'm/s', 2, 'Upward speed as the athlete leaves the board.', 'Lift gives time in the air.', 'From the path of the body in the air, falling at the known rate of gravity.', 'less lift', 'more lift'),
  takeoff_angle: row('Take-off angle', 'Take-off angle', '°', 1, 'How steeply the body leaves the board.', 'Long jumps leave the board fairly low, because forward speed matters more than height.',
    'Forward and upward speed at take-off, from the path of the body in the air.', 'flatter', 'steeper'),
  lj_contact_time: row('Time on the board', 'Board time', 'ms', 0, 'How long the take-off foot stays on the ground.', 'Fast jumpers are on and off the board quickly.', CONTACT_HOW, 'quicker', 'longer'),
  lj_flight_time: row('Flight time', 'Flight', 'ms', 0, 'Time in the air, from the board to the sand.', 'More time in the air gives more distance at the same speed.', 'Take-off to the first touch of the sand.', 'shorter', 'longer'),
  lj_speed_kept: row('Speed kept on the board', 'Speed kept', '%', 0, 'Forward speed after take-off compared with the run-up.', 'Some speed is always traded for lift. A large loss means braking.', 'Take-off speed divided by run-up speed.', 'braking', 'carrying speed'),
  lj_knee_bend_touchdown: row('Knee bend at the board', 'Board knee', '°', 0, 'Bend of the take-off knee as the foot meets the board.', 'A firm, nearly straight leg turns run-up speed into lift.', 'Angle between thigh and shin at touch-down, 0° when straight.', 'straighter', 'more bent'),
  lj_knee_bend_max: row('Deepest knee bend', 'Deepest knee', '°', 0, 'The deepest bend of the take-off knee on the board.', 'If the knee gives a lot, lift is lost.', 'Largest angle between thigh and shin during the contact.', 'straighter', 'deeper'),
  lj_plant_ahead: row('Foot ahead of the hips', 'Plant', 'cm', 0, 'How far the toe is in front of the hips at touch-down.', 'The foot has to land ahead to gain lift, but too far ahead brakes the run.', 'Toe to hip centre at touch-down on the board.', 'closer', 'further ahead'),
  lj_trunk_lean: row('Trunk lean at take-off', 'Trunk', '°', 0, 'Forward lean of the trunk as the foot leaves the board.', 'A tall trunk helps balance in the air.', 'Hips-to-shoulders line against vertical. Positive is forward.', 'back', 'forward'),
  landing_reach: row('Landing reach', 'Landing', 'cm', 0, 'How far the heels are in front of the hips as they touch the sand.', 'More reach adds distance, as long as the hips still pass over the feet.', 'Rear heel to hip centre at the first touch of the sand. Sand hides the feet, so check this frame.', 'less reach', 'more reach'),
  ...phase('hop', 'on the board'),
  ...phase('step', 'between the hop and the step'),
  ...phase('jump', 'between the step and the jump'),
};

export const JUMP_METRIC_INFO: Record<string, MetricInfo> = Object.fromEntries(Object.entries(ROWS).map(([key, r]) => [key, { key, ...r }]));
export const isJumpMetric = (key: string) => key in JUMP_METRIC_INFO;

export const JUMP_CUES: Record<string, string> = {
  lj_contact_time: 'Fast foot on the board.',
  takeoff_angle: 'Drive the free knee up and hold it.',
  lj_speed_kept: 'Run off the board, not into it.',
  lj_knee_bend_touchdown: 'Firm leg on the board.',
  last_step_ratio: 'Long, then quick into the board.',
  tj_hop_pct: 'Keep the hop low and long.',
  tj_step_pct: 'Hold the step, wait for the ground.',
  tj_jump_pct: 'Tall and fast into the last one.',
  tj_hop_contact_time: 'Fast foot on the board.',
  tj_step_contact_time: 'Sweep the foot down and back.',
  tj_jump_contact_time: 'Sweep the foot down and back.',
  tj_step_speed_kept: 'Land under you and keep moving.',
  tj_jump_speed_kept: 'Land under you and keep moving.',
};
