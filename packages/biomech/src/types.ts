export type View = 'side' | 'back';
export type Surface = 'treadmill' | 'overground';
export type Confidence = 'high' | 'medium' | 'low';
export type BandState = 'within' | 'close' | 'outside' | 'info';

export type MetricResult = {
  key: string;
  value: number;
  unit: string;
  label?: string; // for enum metrics, e.g. foot_strike_pattern
  left?: number;
  right?: number;
  perStride: number[];
  state: BandState;
  direction?: string;
  band?: [number, number];
  confidence: Confidence;
  symmetryPct?: number;
  extra?: Record<string, number>;
};

export type GaitEvent = { foot: 'L' | 'R'; type: 'strike' | 'toeoff'; tMs: number; frame: number; quality: number };

export type QualityCheck = { key: string; status: 'pass' | 'warn' | 'fail'; message: string; value?: number };
export type QualityReport = { overall: 'good' | 'fair' | 'poor'; checks: QualityCheck[] };

export type KeyframeLabel =
  | 'foot_strike' | 'midstance' | 'toe_off'
  | 'board_touchdown' | 'hop_takeoff' | 'step_takeoff' | 'jump_takeoff' | 'landing';
export type Keyframe = { label: KeyframeLabel; frame: number; tMs: number; foot: 'L' | 'R' };

export type AnalysisResult = {
  engineVersion: string;
  view: View;
  fps: number;
  strideCount: number;
  events: GaitEvent[];
  metrics: MetricResult[];
  priorities: string[];
  quality: QualityReport;
  keyframes: Keyframe[];
  blocked?: string; // set when a blocking quality gate failed; metrics are then empty
  score?: { overall: number; areas: { key: string; label: string; score: number }[] };
  curves?: { key: 'knee' | 'hip' | 'elbow'; L: number[]; R: number[] }[];
  eventMethod?: 'stridewise' | 'ochy';
  scale?: { mPerPx: number; legPx: number; groundSlopeDeg: number; direction: 1 | -1 };
};

/** Reference band row (mirrors the reference_bands table). */
export type Band = {
  metric_key: string;
  view: View;
  low: number;
  high: number;
  tolerance: number;
  pace_slope: number; // shift of low/high per km/h away from 10 km/h
  evidence_weight: number;
  direction_low: string;
  direction_high: string;
  explain_within: string;
  explain_low: string;
  explain_high: string;
  unit?: string;
  source?: 'verified' | 'convention';
};

export type AthleteInput = { heightCm: number; speedKmh?: number };

export type AnalyseOptions = {
  view: View;
  surface: Surface;
  cutoffAngleHz?: number;
  cutoffEventHz?: number;
  multiPersonFrames?: number; // number of frames where the pose model saw more than one person
  /** side-view event method: 'stridewise' (default, ML_RESEARCH §2.4) or 'ochy' (Ochy white paper: Milner & Paquette + Fellin) */
  eventMethod?: 'stridewise' | 'ochy';
};
