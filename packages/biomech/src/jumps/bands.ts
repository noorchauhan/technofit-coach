/**
 * Starting ranges for jump measures (docs/JUMPS.md lists the source of each). They blend published club and
 * championship values, so they are guides, not targets. One-sided ranges leave the free side without a word.
 */
import type { Band } from '../types';

const b = (row: Pick<Band, 'metric_key' | 'unit' | 'low' | 'high' | 'tolerance' | 'evidence_weight' | 'direction_low' | 'direction_high' | 'explain_within'> & Partial<Band>): Band => ({
  view: 'side',
  pace_slope: 0,
  source: 'convention',
  explain_low: '',
  explain_high: '',
  ...row,
});

/** The given ranges, plus the starting jump ranges for any that are missing (a server seeded before jumps). */
export const withJumpBands = (bands: Band[]): Band[] => [...bands, ...JUMP_BANDS.filter((j) => !bands.some((x) => x.metric_key === j.metric_key && x.view === j.view))];

export const JUMP_BANDS: Band[] = [
  b({
    metric_key: 'lj_contact_time', unit: 'ms', low: 0, high: 150, tolerance: 20, evidence_weight: 2, direction_low: '', direction_high: 'long',
    explain_within: 'Quick off the board.',
    explain_high: 'A long time on the board costs speed. Think of a fast, flat plant and straight up.',
  }),
  b({
    metric_key: 'takeoff_angle', unit: 'deg', low: 17, high: 26, tolerance: 3, evidence_weight: 3, direction_low: 'flat', direction_high: 'steep',
    explain_within: 'The take-off angle suits a long jump.',
    explain_low: 'The jump leaves the board flat, so there is less time in the air to travel.',
    explain_high: 'The jump goes high at the cost of forward speed.',
  }),
  b({
    metric_key: 'lj_speed_kept', unit: '%', low: 78, high: 100, tolerance: 6, evidence_weight: 2, direction_low: 'braking', direction_high: '',
    explain_within: 'Run-up speed carries through the board well.',
    explain_low: 'A lot of run-up speed is lost on the board, often from planting too far in front.',
  }),
  b({
    metric_key: 'lj_knee_bend_touchdown', unit: 'deg', low: 0, high: 22, tolerance: 8, evidence_weight: 2, direction_low: '', direction_high: 'soft knee',
    explain_within: 'The take-off leg meets the board firm and nearly straight.',
    explain_high: 'The take-off knee is bent as it meets the board, so the leg gives instead of lifting.',
  }),
  b({
    metric_key: 'last_step_ratio', unit: '%', low: 78, high: 100, tolerance: 6, evidence_weight: 2, direction_low: 'very short', direction_high: 'long last step',
    explain_within: 'The last step is a little shorter than the one before, which sets up the take-off.',
    explain_low: 'The last step is chopped short, which often comes from reaching the board too early.',
    explain_high: 'The last step is longer than the one before, so the body is behind the foot at the board.',
  }),
  b({
    metric_key: 'tj_hop_pct', unit: '%', low: 34, high: 39, tolerance: 2, evidence_weight: 2, direction_low: 'short hop', direction_high: 'long hop',
    explain_within: 'The hop takes a balanced share of the jump.',
    explain_low: 'The hop is a small share of the jump. Check speed into the board.',
    explain_high: 'The hop takes a big share, which often leaves too little for the step.',
  }),
  b({
    metric_key: 'tj_step_pct', unit: '%', low: 28, high: 32, tolerance: 2, evidence_weight: 3, direction_low: 'short step', direction_high: 'long step',
    explain_within: 'The step holds its share between the hop and the jump.',
    explain_low: 'The step is short, the most common place to lose distance. A lower hop makes it easier to hold.',
    explain_high: 'The step takes a big share, which can leave less for the jump.',
  }),
  b({
    metric_key: 'tj_jump_pct', unit: '%', low: 31, high: 37, tolerance: 2, evidence_weight: 1, direction_low: 'short jump', direction_high: 'long jump phase',
    explain_within: 'The last phase takes a balanced share.',
    explain_low: 'Little is left for the last phase. Keep speed through the hop and step.',
    explain_high: 'The last phase takes a big share, so the hop or step may have more to give.',
  }),
  ...(
    [
      ['hop', 165, 1, 'off the board'],
      ['step', 200, 2, 'out of the hop'],
      ['jump', 210, 2, 'out of the step'],
    ] as const
  ).map(([k, high, w, where]) =>
    b({
      metric_key: `tj_${k}_contact_time`, unit: 'ms', low: 0, high, tolerance: 20, evidence_weight: w, direction_low: '', direction_high: 'long',
      explain_within: `Quick ${where}.`,
      explain_high: `A long time on the ground ${where} costs speed. Think active foot, down and back.`,
    }),
  ),
  ...(['step', 'jump'] as const).map((k) =>
    b({
      metric_key: `tj_${k}_speed_kept`, unit: '%', low: 81, high: 100, tolerance: 5, evidence_weight: 3, direction_low: 'braking', direction_high: '',
      explain_within: `Forward speed carries into the ${k} well.`,
      explain_low: `Forward speed drops going into the ${k}, often because the foot lands too far in front.`,
    }),
  ),
];
