/**
 * Long jump and triple jump from one still, side-on camera (docs/JUMPS.md).
 * Order: normalise, find contacts (or take the coach's), scale and slow motion, measure, then judge.
 */
import { finite, median } from '../filters';
import { KP, type Frame } from '../keypoints';
import { normalise } from '../normalise';
import { cameraAngleCheck, frameRateCheck, multiPersonCheck } from '../quality';
import { judge, priorityScore } from '../bands';
import type { AnalysisResult, AthleteInput, Band, Confidence, GaitEvent, Keyframe, MetricResult, QualityCheck } from '../types';
import { ENGINE_VERSION } from '../version';
import { JUMP_BANDS } from './bands';
import { findPlants, fitFlight, jumpSignals, nameContacts } from './contacts';
import { jumpMetrics, type JumpMetricKind } from './metrics';
import type { JumpContact, JumpDetail, JumpOptions } from './types';

export type JumpResult = AnalysisResult & { jump?: JumpDetail };

const SLOW = [1, 2, 4, 8];

/** Contacts the coach sent must be in order, inside the clip and complete. Null = usable. */
export function contactsProblem(contacts: JumpContact[], event: JumpOptions['event']): string | null {
  const need = event === 'long_jump' ? ['jump', 'landing'] : ['hop', 'step', 'jump', 'landing'];
  const roles = contacts.map((c) => c.role);
  const first = roles.findIndex((r) => r !== 'approach');
  if (first < 0 || roles.slice(first).join() !== need.join()) return 'Every take-off and the landing need a mark.';
  for (let i = 0; i < contacts.length; i++) {
    const c = contacts[i];
    if (c.role !== 'landing' && c.toMs <= c.tdMs) return 'Take-off has to come after touch-down.';
    if (i && c.tdMs <= contacts[i - 1].toMs) return 'Each touch-down has to come after the take-off before it.';
  }
  return null;
}

export function analyseJump(
  frames: Frame[],
  athlete: AthleteInput,
  opts: JumpOptions & { multiPersonFrames?: number; cameraMoved?: boolean },
  bands: Band[] = JUMP_BANDS,
): JumpResult {
  const d = finite((frames ?? []).slice(1).map((f, i) => f.tMs - frames[i].tMs)).filter((x) => x > 0);
  const fps = d.length ? 1000 / median(d) : NaN;
  const fr = frameRateCheck(fps);
  const checks: QualityCheck[] = [fr];
  const stop = (message: string): JumpResult => ({
    engineVersion: ENGINE_VERSION, view: 'side', fps: Number.isFinite(fps) ? Math.round(fps) : 0, strideCount: 0,
    events: [], metrics: [], priorities: [], quality: { overall: 'poor', checks }, keyframes: [], blocked: message,
  });
  if (!frames || frames.length < 8) return stop('No usable video frames.');
  if (fr.status === 'fail') return stop(fr.message);
  const sig = normalise(frames, { heightCm: athlete.heightCm, view: 'side' });
  if (!sig) return stop('The jumper was not found in the video.');
  const pct = Math.round(sig.presentRatio * 100);
  checks.push({
    key: 'person_found', value: pct, status: sig.presentRatio < 0.4 ? 'fail' : sig.presentRatio < 0.75 ? 'warn' : 'pass',
    message: `Jumper found in ${pct}% of frames.${sig.presentRatio < 0.75 ? ' Trim the clip to the last steps, the jump and the landing.' : ''}`,
  });
  if (sig.presentRatio < 0.4) return stop(checks[1].message);

  const js = jumpSignals(sig);
  const reviewed = !!opts.contacts?.length;
  if (reviewed) {
    const p = contactsProblem(opts.contacts!, opts.event);
    if (p) return stop(p);
  }
  const contacts = reviewed ? opts.contacts! : nameContacts(js, findPlants(js), opts.event);
  if (!contacts)
    return stop(
      opts.event === 'long_jump'
        ? 'No take-off and landing were found. Keep the board and the pit in view, and film from the side.'
        : 'The hop, step, jump and landing were not all found. Keep the board and the pit in view, and film from the side.',
    );

  // a jumper crosses the picture; someone standing by the pit, or an athlete held in the middle by a panned phone, does not
  const hipAt = (ms: number) => {
    const i = Math.round(((ms - sig.t[0]) * sig.fs) / 1000);
    for (let d = 0; d < sig.fs * 0.15; d++) for (const k of [i - d, i + d]) if (Number.isFinite(js.hip.x[k])) return js.hip.x[k];
    return NaN;
  };
  const board = contacts.find((k) => k.role !== 'approach')!;
  const travel = (Math.abs(hipAt(contacts[contacts.length - 1].tdMs) - hipAt(board.tdMs)) * sig.mPerPx) / (athlete.heightCm / 100);
  if (!(travel >= 1)) {
    const message = 'The person followed hardly moves between the board and the landing. Film with the phone still, and keep other people away from the runway side of the picture.';
    checks.push({ key: 'contacts', status: 'fail', message });
    return stop(message);
  }

  // ---- time and distance scale
  const at = (ms: number) => ((ms - sig.t[0]) * sig.fs) / 1000;
  const lastTo = contacts[contacts.length - 2],
    land = contacts[contacts.length - 1];
  const fall = fitFlight(js, at(lastTo.toMs), at(land.tdMs));
  const cal = opts.calibration ?? null;
  const marks = cal ? cal.metres / Math.hypot(cal.x2 - cal.x1, cal.y2 - cal.y1) : NaN;
  const g = fall && fall.g > 0 ? fall.g : NaN;
  let slow = 1;
  if (Number.isFinite(g)) {
    // free fall is the clock: the body's own size says how slow the clip plays
    const est = Math.sqrt(9.81 / (g * sig.mPerPx));
    slow = SLOW.reduce((a, s) => (Math.abs(Math.log(est / s)) < Math.abs(Math.log(est / a)) ? s : a), 1);
  }
  const gravity = Number.isFinite(g) ? 9.81 / (g * slow ** 2) : NaN;
  const hasMarks = Number.isFinite(marks) && marks > 0;
  const mPerPx = hasMarks ? marks : Number.isFinite(gravity) ? gravity : sig.mPerPx;
  // the longest flight is still short: compare only when there was enough of it to fit
  const realFlight = (land.tdMs - lastTo.toMs) / 1000 / slow;
  const ratio = hasMarks && Number.isFinite(gravity) && realFlight >= 0.35 ? marks / gravity : null;
  const scaleOff = ratio !== null && Math.abs(Math.log(ratio)) > Math.log(1.2);
  const cam = cameraAngleCheck(sig, 'side');
  checks.push(
    cam.status === 'pass' ? cam : { ...cam, message: 'The camera looks angled to the runway. Stand square-on, level with the take-off.' },
    multiPersonCheck(opts.multiPersonFrames ?? 0, frames.length),
    ...(opts.cameraMoved ? [{ key: 'camera_still', status: 'warn' as const, message: 'The phone moved while filming, so distances and speeds are not reliable. Use a tripod and do not follow the athlete.' }] : []),
    hasMarks
      ? scaleOff
        ? { key: 'scale', status: 'warn', message: 'The marks do not fit the way the body falls in flight. Check the two marks and the distance between them.' }
        : { key: 'scale', status: 'pass', message: 'Distances come from your two marks.' }
      : { key: 'scale', status: 'warn', message: 'No marks were set, so distances and speeds are rough. Shares, times and angles do not need them.' },
    reviewed
      ? { key: 'contacts', status: 'pass', message: 'Touch-downs and take-offs checked by the coach.' }
      : { key: 'contacts', status: 'warn', message: 'Touch-downs and take-offs were found automatically and not checked.' },
  );

  // frame coordinates to the forward axis, for the board line
  const th = (sig.groundSlopeDeg * Math.PI) / 180;
  const c = Math.cos(-th),
    s = Math.sin(-th);
  const gy: number[] = [];
  for (let i = 0; i < sig.n; i++) {
    const p = frames[sig.frameIndex[i]].pts?.[KP.L_SHOULDER];
    if (p && Number.isFinite(sig.raw[KP.L_SHOULDER].y[i])) gy.push(p.x * s + p.y * c + sig.raw[KP.L_SHOULDER].y[i]);
  }
  const groundY = median(gy);
  const forward = (x: number) => sig.dir * (x * c - ((groundY - x * s) / c) * s);
  const boardX = opts.boardX ?? null;

  const raw = jumpMetrics({ js, event: opts.event, contacts, mPerPx, slow, boardX: boardX === null ? null : forward(boardX) });

  // ---- confidence, then judgement
  const realFps = fps * slow;
  const conf = (kind: JumpMetricKind): Confidence => {
    const rank: Confidence[] = ['low', 'medium', 'high'];
    let r = 2;
    const cap = (n: number) => (r = Math.min(r, n));
    if (!reviewed) cap(1);
    if (sig.presentRatio < 0.75) cap(1);
    if (kind === 'time') cap(realFps < 50 ? 0 : realFps < 100 ? 1 : 2);
    if (kind === 'angle') cap(realFps < 50 || cam.status !== 'pass' ? 0 : 1);
    if (kind === 'speed_ratio' || kind === 'share') cap(realFps < 25 || opts.cameraMoved ? 0 : cam.status !== 'pass' || realFps < 50 ? 1 : 2);
    if (kind === 'distance' || kind === 'speed') cap(!hasMarks || scaleOff || opts.cameraMoved ? 0 : cam.status !== 'pass' ? 1 : 2);
    return rank[r];
  };
  const scored: { key: string; score: number }[] = [];
  const metrics: MetricResult[] = raw.map(({ kind, ...m }) => {
    const res: MetricResult = { ...m, perStride: [], state: 'info', confidence: conf(kind) };
    const band = bands.find((x) => x.metric_key === m.key && x.view === 'side');
    if (!band) return res;
    const j = judge(m.value, band);
    res.state = j.state;
    res.band = j.band;
    if (j.direction) res.direction = j.direction;
    if (j.distance > 0 && res.confidence !== 'low') scored.push({ key: m.key, score: priorityScore(j.distance, band.evidence_weight || 1, res.confidence) });
    return res;
  });

  const frameAt = (ms: number) => sig.frameIndex[Math.max(0, Math.min(sig.n - 1, Math.round(at(ms))))];
  const events: GaitEvent[] = contacts.flatMap((k) => {
    const e = (type: GaitEvent['type'], tMs: number): GaitEvent => ({ foot: k.foot, type, tMs: Math.round(tMs * 10) / 10, frame: frameAt(tMs), quality: reviewed ? 1 : 0.7 });
    return k.role === 'landing' ? [e('strike', k.tdMs)] : [e('strike', k.tdMs), e('toeoff', k.toMs)];
  });
  const still = (label: Keyframe['label'], k: JumpContact, ms: number): Keyframe => ({ label, frame: frameAt(ms), tMs: frames[frameAt(ms)].tMs, foot: k.foot });
  const phases = contacts.filter((k) => k.role !== 'approach' && k.role !== 'landing');
  const keyframes: Keyframe[] = [
    still('board_touchdown', phases[0], phases[0].tdMs),
    ...phases.map((k) => still(`${k.role}_takeoff` as Keyframe['label'], k, k.toMs)),
    still('landing', land, land.tdMs),
  ];

  const share = (k: string) => raw.find((m) => m.key === `tj_${k}_pct`)?.value ?? NaN;
  const bad = checks.filter((k) => k.status !== 'pass' && k.key !== 'contacts').length;
  return {
    engineVersion: ENGINE_VERSION,
    view: 'side',
    fps: Math.round(fps),
    strideCount: contacts.length,
    events,
    metrics,
    priorities: scored.sort((a, b2) => b2.score - a.score).slice(0, 3).map((x) => x.key),
    quality: { overall: checks.some((k) => k.status === 'fail') || bad > 2 ? 'poor' : bad ? 'fair' : 'good', checks },
    keyframes,
    scale: { mPerPx, legPx: sig.legPx, groundSlopeDeg: sig.groundSlopeDeg, direction: sig.dir },
    jump: {
      event: opts.event,
      contacts: contacts.map((k) => ({ ...k, tdMs: Math.round(k.tdMs * 10) / 10, toMs: Math.round(k.toMs * 10) / 10 })),
      reviewed,
      direction: sig.dir,
      mPerPx,
      scaleFrom: hasMarks ? 'marks' : 'gravity',
      gravityRatio: ratio === null ? null : Number(ratio.toFixed(3)),
      slowMotion: slow,
      calibration: cal,
      boardX,
      ...(opts.event === 'triple_jump' ? { technique: jumpTechnique(share('hop'), share('step'), share('jump')) } : {}),
    },
  };
}

/** Hay's rule: a phase dominates when it is at least 2 percentage points longer than the next longest. */
export function jumpTechnique(hop: number, step: number, jump: number): JumpDetail['technique'] {
  const s = ([['hop', hop], ['step', step], ['jump', jump]] as const).slice().sort((a, b) => b[1] - a[1]);
  return s[0][1] - s[1][1] >= 2 ? `${s[0][0]}-dominant` : 'balanced';
}
