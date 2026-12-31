import type { Side } from '../keypoints';

export type JumpEvent = 'long_jump' | 'triple_jump';
/**
 * What a ground contact does. `approach` = a run-up step; `hop`, `step` and `jump` = the contact that launches
 * that phase (a long jump has only `jump`, on the board); `landing` = the first mark in the pit.
 */
export type ContactRole = 'approach' | 'hop' | 'step' | 'jump' | 'landing';

/** Times are video time in ms, so they match the clip even when it is slow motion. `toMs` equals `tdMs` for the landing. */
export type JumpContact = { role: ContactRole; foot: Side; tdMs: number; toMs: number };

/** Two marks on the runway at the athlete's line, a known distance apart, in frame pixels. */
export type JumpCalibration = { x1: number; y1: number; x2: number; y2: number; metres: number };

export type JumpDetail = {
  event: JumpEvent;
  contacts: JumpContact[];
  /** contacts were checked or corrected by the coach */
  reviewed: boolean;
  direction: 1 | -1;
  mPerPx: number;
  scaleFrom: 'marks' | 'gravity';
  /** distance scale from marks against the one from free fall, as a ratio (1 = they agree); null when flight is too short */
  gravityRatio: number | null;
  /** 1 = real time; 4 = the clip plays four times slower than life */
  slowMotion: number;
  calibration: JumpCalibration | null;
  /** take-off line (pit side of the board), frame pixels */
  boardX: number | null;
  /** triple jump: Hay's 2-point rule */
  technique?: 'hop-dominant' | 'jump-dominant' | 'balanced' | 'step-dominant';
};

export type JumpOptions = {
  event: JumpEvent;
  calibration?: JumpCalibration | null;
  boardX?: number | null;
  /** the coach's checked contacts: used as they are instead of detection */
  contacts?: JumpContact[];
};
