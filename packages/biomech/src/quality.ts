/**
 * Video quality gates (docs/SPEC.md §8). Plain-language messages for the coach.
 */
import { KP } from './keypoints';
import type { Frame } from './keypoints';
import type { QualityCheck, QualityReport, View } from './types';
import { median } from './filters';
import type { Signals } from './normalise';

export function frameRateCheck(fps: number): QualityCheck {
  const v = Math.round(fps);
  if (!Number.isFinite(fps) || fps < 25)
    return { key: 'frame_rate', status: 'fail', value: v, message: `The video is ${Number.isFinite(v) ? v : 'under 25'} fps. Film at 60 fps or more.` };
  if (fps < 50)
    return { key: 'frame_rate', status: 'warn', value: v, message: `The video is ${v} fps. Timing measures are rough below 50 fps; film at 60 fps or more.` };
  return { key: 'frame_rate', status: 'pass', value: v, message: `${v} fps.` };
}

export function personCheck(presentRatio: number): QualityCheck {
  const pct = Math.round(presentRatio * 100);
  if (presentRatio < 0.9)
    return { key: 'person_found', status: 'fail', value: pct, message: `The runner was found in ${pct}% of frames. Keep the whole body in view for the whole clip.` };
  return { key: 'person_found', status: 'pass', value: pct, message: `Runner found in ${pct}% of frames.` };
}

/** Feet visible: heel and toe visibility >= threshold in >= 80% of frames. Blocks foot metrics only. */
export function feetCheck(frames: Frame[], threshold = 0.5): QualityCheck {
  if (!frames.length) return { key: 'feet_visible', status: 'fail', value: 0, message: 'No frames to check.' };
  let ok = 0;
  for (const f of frames) {
    const p = f.pts ?? [];
    const near = [KP.L_HEEL, KP.L_TOE].every((k) => (p[k]?.v ?? 0) >= threshold);
    const far = [KP.R_HEEL, KP.R_TOE].every((k) => (p[k]?.v ?? 0) >= threshold);
    if (near || far) ok++;
  }
  const r = ok / frames.length;
  const pct = Math.round(r * 100);
  if (r < 0.8)
    return { key: 'feet_visible', status: 'fail', value: pct, message: `Feet were clear in ${pct}% of frames, so foot measures are left out. Keep both feet in frame.` };
  return { key: 'feet_visible', status: 'pass', value: pct, message: `Feet clear in ${pct}% of frames.` };
}

/** Side view: projected shoulder and hip widths should be small against torso length. Back view: large. */
export function cameraAngleCheck(sig: Signals, view: View): QualityCheck {
  const ratios: number[] = [];
  const A = sig.ang;
  for (let i = 0; i < sig.n; i++) {
    const sw = Math.abs(A[KP.L_SHOULDER].x[i] - A[KP.R_SHOULDER].x[i]);
    const hw = Math.abs(A[KP.L_HIP].x[i] - A[KP.R_HIP].x[i]);
    const sy = (A[KP.L_SHOULDER].y[i] + A[KP.R_SHOULDER].y[i]) / 2;
    const hy = (A[KP.L_HIP].y[i] + A[KP.R_HIP].y[i]) / 2;
    const torso = Math.abs(sy - hy);
    if (torso > 0 && Number.isFinite(sw + hw)) ratios.push((sw + hw) / 2 / torso);
  }
  const r = median(ratios);
  const v = Number.isFinite(r) ? Number(r.toFixed(2)) : undefined;
  if (view === 'side') {
    if (!(r <= 0.35))
      return { key: 'camera_angle', status: 'warn', value: v, message: 'The camera looks angled to the running line. Stand square-on so angles are measured fairly.' };
    return { key: 'camera_angle', status: 'pass', value: v, message: 'Camera square-on to the runner.' };
  }
  if (!(r >= 0.35))
    return { key: 'camera_angle', status: 'warn', value: v, message: 'The camera looks off to one side. Film from directly behind.' };
  return { key: 'camera_angle', status: 'pass', value: v, message: 'Camera directly behind the runner.' };
}

export function shakeCheck(sig: Signals): QualityCheck {
  const pct = Number((sig.groundDriftRatio * 100).toFixed(1));
  if (sig.groundDriftRatio > 0.03)
    return { key: 'camera_shake', status: 'warn', value: pct, message: 'The camera seems to move during the clip. Rest the phone on something solid.' };
  return { key: 'camera_shake', status: 'pass', value: pct, message: 'Camera steady.' };
}

export function strideCheck(strides: number): QualityCheck {
  if (strides < 2) return { key: 'stride_count', status: 'fail', value: strides, message: `Only ${strides} full strides found. Film 8 to 15 seconds of steady running.` };
  if (strides < 4) return { key: 'stride_count', status: 'warn', value: strides, message: `Only ${strides} full strides found. Results are rough; film at least 6 strides.` };
  return { key: 'stride_count', status: 'pass', value: strides, message: `${strides} full strides.` };
}

export function multiPersonCheck(multiFrames: number, total: number): QualityCheck {
  const r = total ? multiFrames / total : 0;
  if (r > 0.1)
    return { key: 'multiple_people', status: 'warn', value: Math.round(r * 100), message: 'Someone else is in the frame. Film with only the runner in view.' };
  return { key: 'multiple_people', status: 'pass', value: Math.round(r * 100), message: 'One person in frame.' };
}

export function overall(checks: QualityCheck[]): QualityReport['overall'] {
  if (checks.some((c) => c.status === 'fail')) return 'poor';
  if (checks.some((c) => c.status === 'warn')) return 'fair';
  return 'good';
}

/**
 * Running, not walking. In running the pelvis is lowest at midstance, when the swinging foot passes the planted
 * one (feet closest together), so pelvis height and the horizontal gap between the ankles rise and fall together.
 * In walking the pelvis is highest at midstance (inverted pendulum), so they move in opposite phase.
 * Needs only hips and ankles, which phone pose tracks reliably. Tuned on real phone keypoints (Zenodo 19720803,
 * CC BY 4.0): 6 runners at 8 km/h scored +0.32 to +0.88, the same 6 walking at 2 and 5 km/h scored -0.11 to -0.82.
 * A foot-height double-support test was tried first and failed on real video in both directions (docs/DECISIONS.md).
 */
export const WALKING_PHASE_THRESHOLD = 0.1;

export function gaitPhaseCorrelation(sig: Signals): number {
  const E = sig.evt;
  const hipY = E[KP.L_HIP].y.map((v, i) => (v + E[KP.R_HIP].y[i]) / 2);
  const gap = E[KP.L_ANKLE].x.map((v, i) => Math.abs(v - E[KP.R_ANKLE].x[i]));
  const w = Math.max(2, Math.round(sig.fs * 0.6));
  const detrend = (x: number[]) =>
    x.map((v, i) => {
      let s = 0,
        n = 0;
      for (let j = Math.max(0, i - w); j <= Math.min(x.length - 1, i + w); j++)
        if (Number.isFinite(x[j])) {
          s += x[j];
          n++;
        }
      return n ? v - s / n : NaN;
    });
  const a = detrend(hipY),
    b = detrend(gap);
  let sab = 0,
    saa = 0,
    sbb = 0,
    n = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) continue;
    sab += a[i] * b[i];
    saa += a[i] * a[i];
    sbb += b[i] * b[i];
    n++;
  }
  return n > 20 && saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : NaN;
}

export function runningCheck(sig: Signals): QualityCheck {
  const r = gaitPhaseCorrelation(sig);
  const v = Number.isFinite(r) ? Number(r.toFixed(2)) : undefined;
  if (Number.isFinite(r) && r < WALKING_PHASE_THRESHOLD)
    return { key: 'running', status: 'fail', value: v, message: 'This looks like walking: the hips rise as each foot passes under the body. Film the athlete running.' };
  return { key: 'running', status: 'pass', value: v, message: 'Running gait.' };
}
