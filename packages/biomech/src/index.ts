/**
 * @stridewise/biomech — pure TypeScript running-form engine. No DOM, no Node APIs.
 *
 * analyse(frames, athlete, bands, options):
 *   clean + normalise -> gait events -> metrics (measure) -> bands (judge) -> confidence -> quality -> priorities
 */
import type { Frame } from './keypoints';
import { normalise, type Signals } from './normalise';
import { detectBackEvents, detectSideEvents, detectSideEventsOchy, type Step } from './events';
import { sideMetrics, midstanceIdx } from './metrics/side';
import { backMetrics } from './metrics/back';
import { symmetryPct, type RawMetric } from './metrics/common';
import { judge, priorityScore } from './bands';
import { metricConfidence } from './confidence';
import { EVIDENCE_WEIGHT, metricDef } from './catalog';
import { classifyStyle } from './style';
import { formScore } from './score';
import { cycleCurves } from './metrics/curves';
import {
  runningCheck,
  cameraAngleCheck,
  feetCheck,
  frameRateCheck,
  multiPersonCheck,
  overall,
  personCheck,
  shakeCheck,
  strideCheck,
} from './quality';
import { ENGINE_VERSION } from './version';
import { median, finite } from './filters';
import type {
  AnalyseOptions,
  AnalysisResult,
  AthleteInput,
  Band,
  GaitEvent,
  Keyframe,
  MetricResult,
  QualityCheck,
} from './types';

export * from './types';
export * from './keypoints';
export * from './catalog';
export * from './bands';
export { ENGINE_VERSION } from './version';
export { normalise } from './normalise';
export type { Signals, Track } from './normalise';
export { detectSideEvents, detectSideEventsOchy, detectBackEvents, DEFAULT_EVENT_CONFIG, OCHY_CONFIG } from './events';
export type { Step, EventConfig } from './events';
export { synthGait, synthBackGait } from './synth/gait';
export type { SynthOptions, SynthResult, SynthTruth } from './synth/gait';
export * as filters from './filters';
export * as angles from './angles';

/** Overground speed from the hips' horizontal travel (treadmill clips barely travel and return undefined). */
function estimateSpeedKmh(sig: Signals): number | undefined {
  const x = sig.evt[23].x.map((v, i) => (v + sig.evt[24].x[i]) / 2);
  const v: number[] = [];
  for (let i = 1; i < x.length; i++) if (Number.isFinite(x[i]) && Number.isFinite(x[i - 1])) v.push((x[i] - x[i - 1]) * sig.fs * sig.mPerPx);
  if (v.length < 10) return undefined;
  const s = v.sort((a, b) => a - b)[v.length >> 1] * 3.6;
  return s > 3 ? s : undefined;
}

/**
 * Measures that depend on the exact moment of foot strike or toe-off, and how far the two independent event
 * methods (pelvis/knee and foot height) may disagree on real runners before the value is treated as uncertain.
 * Tolerances were set on 16 force-plate trials (Fukuchi 2017), where the methods normally agree within them;
 * a bigger gap means the landing moment itself is uncertain on this clip (docs/DECISIONS.md).
 */
export const EVENT_AGREEMENT_TOLERANCE: Record<string, number> = {
  // Set so that on the 32 force-plate clips (Fukuchi 2017) no more than about one clip in ten is flagged:
  // on real runners the foot-height method is the noisier one, so only a gross gap means real doubt.
  knee_flexion_contact: 10, // degrees
  overstride_shank_angle: 8,
  foot_strike_angle: 8,
  rear_knee_flexion_strike: 26,
  overstride_distance: 0.12, // fraction of leg length
  ground_contact_time: 60, // ms
  flight_time: 60,
  swing_time: 70,
  duty_factor: 7.5, // percentage points
};

/** Measures read at the instant of foot strike: their timing error turns straight into an angle error. */
const AT_STRIKE = new Set(['knee_flexion_contact', 'overstride_shank_angle', 'foot_strike_angle', 'rear_knee_flexion_strike', 'overstride_distance']);

function safeOchySteps(sig: Signals, speed?: number): Step[] | undefined {
  try {
    return detectSideEventsOchy(sig, undefined, speed).steps;
  } catch {
    return undefined;
  }
}

function emptyResult(view: AnalyseOptions['view'], fps: number, checks: QualityCheck[], blocked: string): AnalysisResult {
  return {
    engineVersion: ENGINE_VERSION,
    view,
    fps: Number.isFinite(fps) ? Math.round(fps) : 0,
    strideCount: 0,
    events: [],
    metrics: [],
    priorities: [],
    quality: { overall: 'poor', checks },
    keyframes: [],
    blocked,
  };
}

function nativeFps(frames: Frame[]): number {
  const d = finite(frames.slice(1).map((f, i) => f.tMs - frames[i].tMs)).filter((x) => x > 0);
  const m = median(d);
  return m > 0 ? 1000 / m : NaN;
}

export function analyse(frames: Frame[], athlete: AthleteInput, bands: Band[], options: AnalyseOptions): AnalysisResult {
  const { view, surface } = options;
  const fps = nativeFps(frames ?? []);
  const fr = frameRateCheck(fps);
  if (!frames || frames.length < 4) return emptyResult(view, fps, [fr, personCheck(0)], 'No usable video frames.');
  if (fr.status === 'fail') return emptyResult(view, fps, [fr], fr.message);

  const sig: Signals | null = normalise(frames, {
    heightCm: athlete.heightCm,
    view,
    cutoffAngleHz: options.cutoffAngleHz,
    cutoffEventHz: options.cutoffEventHz,
  });
  if (!sig) return emptyResult(view, fps, [fr, personCheck(0)], 'The runner was not found in the video.');
  const pc = personCheck(sig.presentRatio);
  if (pc.status === 'fail') return emptyResult(view, fps, [fr, pc], pc.message);

  const feet = feetCheck(frames);
  const cam = cameraAngleCheck(sig, view);
  const shake = shakeCheck(sig);
  const multi = multiPersonCheck(options.multiPersonFrames ?? 0, frames.length);

  // Default: Ochy's published method (Milner & Paquette strike, Fellin toe-off), speed-calibrated on force plates.
  // It timed events better than the foot-based detector on real runners (docs/DECISIONS.md).
  const method = options.eventMethod ?? 'ochy';
  const speedForCalibration = athlete.speedKmh ?? estimateSpeedKmh(sig);
  let steps: Step[];
  try {
    steps = (
      view === 'back'
        ? detectBackEvents(sig)
        : method === 'ochy'
          ? detectSideEventsOchy(sig, undefined, speedForCalibration)
          : detectSideEvents(sig)
    ).steps;
  } catch {
    steps = [];
  }
  const strideCount = Math.floor(steps.length / 2);
  const sc = strideCheck(strideCount);
  const run = view === 'side' ? runningCheck(sig) : null;
  const checks = [fr, pc, feet, cam, shake, sc, multi, ...(run ? [run] : [])];
  if (run?.status === 'fail') return { ...emptyResult(view, fps, checks, run.message), strideCount };
  if (sc.status === 'fail') return { ...emptyResult(view, fps, checks, sc.message), strideCount };

  const raw: RawMetric[] =
    view === 'side'
      ? sideMetrics({
          sig,
          steps,
          surface,
          heightCm: athlete.heightCm,
          speedKmh: athlete.speedKmh,
          feetVisible: feet.status !== 'fail',
          // cadence from Ochy's pelvis-based steps: on real phone keypoints it matched marker cadence
          // with MAE 0.37 spm vs 0.79 for foot-based steps (docs/DECISIONS.md)
          cadenceSteps: method === 'ochy' ? steps : safeOchySteps(sig, speedForCalibration),
        })
      : backMetrics(sig, steps);

  // Event-certainty check (side view): measure the event-dependent values again with the other method.
  // Where the two disagree beyond what real runners show, the landing moment is uncertain on this clip,
  // so the value is reported with low confidence and does not drive priorities.
  const uncertain = new Map<string, number>();
  if (view === 'side') {
    let alt: Step[] | undefined;
    try {
      alt = method === 'ochy' ? detectSideEvents(sig).steps : safeOchySteps(sig, speedForCalibration);
    } catch {
      alt = undefined;
    }
    if (alt && Math.floor(alt.length / 2) >= 3) {
      const altRaw = sideMetrics({ sig, steps: alt, surface, heightCm: athlete.heightCm, speedKmh: athlete.speedKmh, feetVisible: feet.status !== 'fail' });
      for (const m of raw) {
        const tol = EVENT_AGREEMENT_TOLERANCE[m.key];
        const other = altRaw.find((x) => x.key === m.key);
        if (tol === undefined || !other || !Number.isFinite(other.value) || !Number.isFinite(m.value)) continue;
        const gap = Math.abs(m.value - other.value);
        if (gap > tol) uncertain.set(m.key, gap);
      }
    }
  }

  const speedKmh = raw.find((m) => m.key === 'speed')?.value ?? athlete.speedKmh;
  // running style (Ochy's five classes): a classification of finished measurements
  const cad = raw.find((m) => m.key === 'cadence'),
    duty = raw.find((m) => m.key === 'duty_factor');
  if (view === 'side' && cad && duty) {
    const st = classifyStyle(cad.value, duty.value, speedKmh, bands.find((b) => b.metric_key === 'cadence' && b.view === 'side'));
    if (st)
      raw.push({
        key: 'running_style',
        unit: 'class',
        value: ['hop', 'sit', 'push', 'bounce', 'stick'].indexOf(st.style),
        label: st.style,
        perStride: [],
        extra: { z_cadence: st.zCadence, z_duty_factor: st.zDuty },
      });
  }
  const meanEventQuality = steps.reduce((a, s) => a + s.quality, 0) / Math.max(1, steps.length);
  const confInputs = {
    fps,
    cameraAngleWarning: cam.status !== 'pass',
    meanVisibility: sig.meanVis,
    strideCount,
    meanEventQuality,
  };

  const scored: { key: string; score: number }[] = [];
  const scoreItems: { key: string; distance: number; weight: number; confidence: MetricResult['confidence'] }[] = [];
  const metrics: MetricResult[] = raw.map((m) => {
    const def = metricDef(m.key, view);
    const gap = uncertain.get(m.key);
    let confidence: MetricResult['confidence'] = gap !== undefined ? 'low' : def ? metricConfidence(def, confInputs) : 'medium';
    // at-strike angles depend on finding the exact landing frame: one frame at 25-30 fps is 33-40 ms
    if (AT_STRIKE.has(m.key)) {
      if (fps < 50) confidence = 'low';
      else if (fps < 100 && confidence === 'high') confidence = 'medium';
    }
    const band = bands.find((b) => b.metric_key === m.key && b.view === view);
    const res: MetricResult = { ...m, state: 'info', confidence };
    if (gap !== undefined) res.extra = { ...(m.extra ?? {}), event_method_gap: Math.round(gap * 10) / 10 };
    const sym = symmetryPct(m.left, m.right);
    if (sym !== undefined && m.key !== 'cadence') res.symmetryPct = sym;
    if (band && m.unit !== 'class') {
      const j = judge(m.value, band, speedKmh);
      res.state = j.state;
      res.band = j.band;
      if (j.direction) res.direction = j.direction;
      const w = band.evidence_weight || EVIDENCE_WEIGHT[m.key] || def?.evidenceWeight || 1;
      scoreItems.push({ key: m.key, distance: j.distance, weight: w, confidence });
      // a low-confidence measure (uncertain landing moment, low frame rate, poor visibility) never becomes a
      // priority, so the headline advice and the AI notes are never built on it
      if (j.distance > 0 && confidence !== 'low') {
        scored.push({ key: m.key, score: priorityScore(j.distance, w, confidence) });
      }
    }
    return res;
  });
  const priorities = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((s) => s.key);

  const events: GaitEvent[] = [];
  const frameOf = (idx: number) => sig.frameIndex[Math.max(0, Math.min(sig.n - 1, Math.round(idx)))];
  for (const s of steps) {
    events.push({ foot: s.foot, type: 'strike', tMs: Math.round(s.fsMs * 10) / 10, frame: frameOf(s.fsIdx), quality: s.quality });
    events.push({ foot: s.foot, type: 'toeoff', tMs: Math.round(s.toMs * 10) / 10, frame: frameOf(s.toIdx), quality: s.quality });
  }
  events.sort((a, b) => a.tMs - b.tMs);

  const keyframes = pickKeyframes(sig, steps, frames);

  // feet not visible blocks foot metrics only; it lowers the overall rating to fair rather than poor
  const overallChecks = checks.map((c) => (c.key === 'feet_visible' && c.status === 'fail' ? { ...c, status: 'warn' as const } : c));
  return {
    engineVersion: ENGINE_VERSION,
    view,
    fps: Math.round(fps),
    strideCount,
    events,
    metrics,
    priorities,
    quality: { overall: overall(overallChecks), checks },
    keyframes,
    score: formScore(scoreItems),
    curves: view === 'side' ? cycleCurves(sig, steps) : undefined,
    eventMethod: view === 'side' ? method : undefined,
    scale: { mPerPx: sig.mPerPx, legPx: sig.legPx, groundSlopeDeg: sig.groundSlopeDeg, direction: sig.dir },
  };
}

/** Foot strike, midstance and toe-off of the most typical high-quality step. */
function pickKeyframes(sig: Signals, steps: Step[], frames: Frame[]): Keyframe[] {
  if (!steps.length) return [];
  const gct = median(steps.map((s) => s.toMs - s.fsMs));
  const best = steps
    .slice()
    .sort((a, b) => b.quality - a.quality || Math.abs(a.toMs - a.fsMs - gct) - Math.abs(b.toMs - b.fsMs - gct))[0];
  const toFrame = (idx: number) => sig.frameIndex[Math.max(0, Math.min(sig.n - 1, Math.round(idx)))];
  const ms = midstanceIdx(sig, best.fsIdx, best.toIdx);
  const mk = (label: Keyframe['label'], idx: number): Keyframe => {
    const frame = toFrame(idx);
    return { label, frame, tMs: frames[frame]?.tMs ?? 0, foot: best.foot };
  };
  return [mk('foot_strike', best.fsIdx), mk('midstance', ms), mk('toe_off', best.toIdx)];
}
export { DEFAULT_BANDS } from './defaultBands';
export { encodeKeypoints, decodeKeypoints } from './keypointsFile';
export type { KeypointsFile } from './keypointsFile';
export * from './validation';
export { classifyStyle, STYLE_TEXT, dutyFactorReference } from './style';
export type { RunningStyle } from './style';
export { formScore, metricScore, AREA_LABEL, METRIC_AREA } from './score';
export type { FormScore } from './score';
export { cycleCurves, CURVE_POINTS } from './metrics/curves';
export type { Curve } from './metrics/curves';
export { analyseJump, contactsProblem, jumpTechnique } from './jumps';
export type { JumpResult } from './jumps';
export { JUMP_BANDS, withJumpBands } from './jumps/bands';
export type { ContactRole, JumpCalibration, JumpContact, JumpDetail, JumpEvent, JumpOptions } from './jumps/types';
export { synthJump } from './synth/jump';
export type { SynthJumpOptions, SynthJumpTruth } from './synth/jump';
