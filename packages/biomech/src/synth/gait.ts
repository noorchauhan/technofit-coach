/**
 * Synthetic side-view (and simple back-view) gait generator for tests.
 *
 * Each leg is a two-segment chain (thigh, shank) plus a rigid foot (heel, ankle, toe).
 * The foot trajectory is designed first; the knee is solved by two-link inverse kinematics.
 * During stance the contact point (heel, then whole foot, then toe) is pinned to the ground and moves
 * backward relative to the hip at running speed, which is exactly what a treadmill belt or a fixed
 * camera overground produces. Ground-truth events are therefore exact by construction:
 * foot strike = first instant any foot point touches the ground, toe-off = the instant the toe leaves it.
 *
 * Ground-truth metric values are measured from the noise-free skeleton at the true event times,
 * using the same definitions as docs/ML.md, so the tests compare like with like.
 */
import type { Frame, Pt } from '../keypoints';
import { KP } from '../keypoints';

export type SynthOptions = {
  fps?: number;
  durationS?: number;
  cadence?: number; // steps/min
  contactMs?: number;
  footStrikeAngleDeg?: number; // positive = heel lower (rearfoot)
  trunkLeanDeg?: number;
  kneeFlexContactDeg?: number;
  verticalOscCm?: number;
  noisePx?: number;
  dropout?: number; // probability per keypoint per frame of being reported missing (v = 0)
  heightCm?: number;
  speedMs?: number; // default: 0.6 m of ground contact length / contact time
  overstrideM?: number; // ankle ahead of hip at foot strike
  elbowDeg?: number; // interior elbow angle
  surface?: 'treadmill' | 'overground';
  direction?: 1 | -1; // +1 runner faces +x in the image
  imageWidth?: number;
  imageHeight?: number;
  pxPerM?: number;
  seed?: number;
  startPhase?: number; // 0..1 fraction of a stride to offset the first strike
  swapFrames?: number[]; // frame indices where left/right leg labels are swapped (pose-model error)
  timestampJitterMs?: number;
};

export type SynthEvent = { foot: 'L' | 'R'; type: 'strike' | 'toeoff'; tMs: number };

export type SynthTruth = {
  events: SynthEvent[];
  cadence: number;
  contactMs: number;
  flightMs: number;
  stepMs: number;
  strideMs: number;
  speedMs: number;
  footStrikeAngle: number; // measured from geometry: angle at strike minus flat (0)
  footStrikeClass: 'rearfoot' | 'midfoot' | 'forefoot';
  kneeFlexContact: number;
  kneeFlexStancePeak: number;
  shankAngle: number;
  trunkLean: number;
  verticalOscCm: number;
  armCarriage: number;
  pxPerM: number;
};

export type SynthResult = { frames: Frame[]; truth: SynthTruth; width: number; height: number };

const DEG = Math.PI / 180;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number) {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

type V2 = { x: number; y: number }; // metres, x forward relative to hip, y up from ground

const rot = (p: V2, th: number): V2 => ({
  x: p.x * Math.cos(th) - p.y * Math.sin(th),
  y: p.x * Math.sin(th) + p.y * Math.cos(th),
});

/** Cubic Hermite through knots (t, value, slope). */
function hermite(ts: number[], vs: number[], ms: number[], t: number): number {
  let k = 0;
  while (k < ts.length - 2 && t > ts[k + 1]) k++;
  const h = ts[k + 1] - ts[k];
  const s = Math.min(1, Math.max(0, (t - ts[k]) / h));
  const s2 = s * s,
    s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * vs[k] + (s3 - 2 * s2 + s) * h * ms[k] + (-2 * s3 + 3 * s2) * vs[k + 1] + (s3 - s2) * h * ms[k + 1]
  );
}

/** Interior slopes by finite differences; end slopes given. */
function slopes(ts: number[], vs: number[], m0: number, mN: number): number[] {
  const ms = vs.map((_, i) => {
    if (i === 0 || i === vs.length - 1) return 0;
    return (vs[i + 1] - vs[i - 1]) / (ts[i + 1] - ts[i - 1]);
  });
  ms[0] = m0;
  ms[ms.length - 1] = mN;
  return ms;
}

const smoothstep = (s: number) => {
  const c = Math.min(1, Math.max(0, s));
  return c * c * (3 - 2 * c);
};

export function synthGait(opts: SynthOptions = {}): SynthResult {
  const fps = opts.fps ?? 120;
  const durationS = opts.durationS ?? 10;
  const cadence = opts.cadence ?? 170;
  const tc = (opts.contactMs ?? 250) / 1000;
  const fsa = (opts.footStrikeAngleDeg ?? 12) * DEG;
  const lean = (opts.trunkLeanDeg ?? 6) * DEG;
  const kneeFlexC = (opts.kneeFlexContactDeg ?? 15) * DEG;
  const vo = (opts.verticalOscCm ?? 8) / 100;
  const noise = opts.noisePx ?? 0;
  const dropout = opts.dropout ?? 0;
  const H = (opts.heightCm ?? 175) / 100;
  const v = opts.speedMs ?? 0.6 / tc;
  const overstride = opts.overstrideM ?? 0.14;
  const elbow = (opts.elbowDeg ?? 85) * DEG;
  const surface = opts.surface ?? 'treadmill';
  const dir = opts.direction ?? 1;
  const W = opts.imageWidth ?? 1280;
  const IH = opts.imageHeight ?? 720;
  const pxPerM = opts.pxPerM ?? (0.78 * IH) / H;
  const rand = mulberry32(opts.seed ?? 1);
  const swap = new Set(opts.swapFrames ?? []);

  // Winter anthropometrics (fractions of height).
  const Lt = 0.245 * H,
    Ls = 0.246 * H,
    Lf = 0.152 * H,
    ha = 0.039 * H;
  const trunk = 0.288 * H,
    upperArm = 0.186 * H,
    forearm = 0.146 * H;
  const heelLocal: V2 = { x: -0.25 * Lf, y: -ha };
  const toeLocal: V2 = { x: 0.75 * Lf, y: -ha };
  const pushOff = 35 * DEG; // heel lift at toe-off

  const stepT = 60 / cadence;
  const strideT = 2 * stepT;
  const swingT = strideT - tc;

  // Ankle height when the lowest foot point touches the ground at foot angle th.
  const ankleH = (th: number) => -Math.min(rot(heelLocal, th).y, rot(toeLocal, th).y);

  // Hip height: chosen so that knee flexion at strike is the target.
  const dStrike = Math.sqrt(Lt * Lt + Ls * Ls + 2 * Lt * Ls * Math.cos(kneeFlexC));
  const hipStrike = ankleH(fsa) + Math.sqrt(Math.max(0, dStrike * dStrike - overstride * overstride));
  // Hip height follows running physics, not a sine wave: a ballistic arc in flight (still falling fastest at
  // touchdown) and a dip in stance whose speed matches the flight at touchdown and toe-off. A sine wave put
  // the fastest fall a few hundredths of a second after touchdown, which no real runner does, and biased the
  // pelvis-based foot-strike detection on synthetic clips only (force-plate data showed no such bias).
  // The shape is scaled so the peak-to-peak height equals `verticalOscCm`.
  const tf = stepT - tc; // flight time per step
  const hipHeight = (() => {
    if (tf <= 0.005) {
      // no flight (contact longer than a step): smooth dip, lowest at midstance
      const hc = hipStrike + (vo / 2) * Math.cos((Math.PI * tc) / stepT);
      return (t: number, firstStrike: number) => hc - (vo / 2) * Math.cos((2 * Math.PI * (t - firstStrike - tc / 2)) / stepT);
    }
    const g = vo / ((tf * tc) / (2 * Math.PI) + (tf * tf) / 8); // effective gravity giving the requested oscillation
    const dip = (g * tf * tc) / (2 * Math.PI); // stance depth, so the speeds match at touchdown and toe-off
    const vUp = (g * tf) / 2; // take-off speed = landing speed
    return (t: number, firstStrike: number) => {
      const ph = (((t - firstStrike) % stepT) + stepT) % stepT;
      if (ph < tc) return hipStrike - dip * Math.sin((Math.PI * ph) / tc);
      const tau = ph - tc;
      return hipStrike + vUp * tau - (g * tau * tau) / 2;
    };
  })();

  // ---- stance geometry, s in [0, tc], relative to hip x (hip at x = 0) ----
  const pinStart = fsa >= 0 ? 'heel' : 'toe';
  const s1 = 0.2 * tc,
    s2 = 0.55 * tc;
  const contactStartX = (() => {
    // contact point x so that the ankle is `overstride` ahead of the hip at strike
    const local = pinStart === 'heel' ? heelLocal : toeLocal;
    const r = rot(local, fsa);
    return overstride + r.x; // pinned point = ankle + r
  })();
  type FootPose = { ankle: V2; th: number };
  const stancePose = (s: number): FootPose => {
    let th: number;
    if (s <= s1) th = fsa * (1 - smoothstep(s / s1));
    else if (s <= s2) th = 0;
    else th = -pushOff * smoothstep((s - s2) / (tc - s2));
    // pinned point x, continuous through the phases
    if (s <= s2) {
      const local = pinStart === 'heel' ? heelLocal : toeLocal;
      const px = contactStartX - v * s;
      const r = rot(local, th);
      return { ankle: { x: px - r.x, y: -r.y }, th };
    }
    // toe pinned from s2: toe x at s2 from the flat-foot pose
    const flatLocal = pinStart === 'heel' ? heelLocal : toeLocal;
    const pinX2 = contactStartX - v * s2;
    const ankleX2 = pinX2 - flatLocal.x;
    const toeX2 = ankleX2 + toeLocal.x;
    const toeX = toeX2 - v * (s - s2);
    const r = rot(toeLocal, th);
    return { ankle: { x: toeX - r.x, y: -r.y }, th };
  };

  // ---- swing: Hermite through way-points, u in [0, swingT] ----
  const toPose = stancePose(tc);
  const dtNum = 1e-4;
  const toPose2 = stancePose(tc - dtNum);
  const toVel = { x: (toPose.ankle.x - toPose2.ankle.x) / dtNum, y: (toPose.ankle.y - toPose2.ankle.y) / dtNum };
  const strikePose = stancePose(0);
  const swingTs = [0, 0.3 * swingT, 0.72 * swingT, swingT];
  const ankleXs = [toPose.ankle.x, toPose.ankle.x - 0.04, overstride + 0.15, strikePose.ankle.x];
  const ankleYs = [toPose.ankle.y, 0.42 * Lt + ha, 0.12 + ha + 0.06, strikePose.ankle.y];
  const ths = [-pushOff, -45 * DEG, fsa + 8 * DEG, fsa];
  // foot retraction: at touchdown the foot moves back toward ground speed, so the knee is near its most extended
  const mx = slopes(swingTs, ankleXs, toVel.x, -0.8 * v);
  const my = slopes(swingTs, ankleYs, Math.max(1.0, toVel.y), -0.6);
  const mth = slopes(swingTs, ths, 0, 0);
  const swingPose = (u: number): FootPose => ({
    ankle: { x: hermite(swingTs, ankleXs, mx, u), y: hermite(swingTs, ankleYs, my, u) },
    th: hermite(swingTs, ths, mth, u),
  });

  const phaseOffset = (opts.startPhase ?? 0.15) * strideT;
  // Right foot strikes at phaseOffset + k*strideT, left at phaseOffset + stepT + k*strideT
  const firstStrikeR = phaseOffset;
  const footPose = (t: number, side: 'L' | 'R'): FootPose => {
    const first = side === 'R' ? firstStrikeR : firstStrikeR + stepT;
    let ph = (t - first) % strideT;
    if (ph < 0) ph += strideT;
    return ph < tc ? stancePose(ph) : swingPose(ph - tc);
  };

  const kneeFrom = (hip: V2, ankle: V2): V2 => {
    const dx = ankle.x - hip.x,
      dy = ankle.y - hip.y;
    const d = Math.hypot(dx, dy);
    if (d >= Lt + Ls - 1e-9) return { x: hip.x + (dx * Lt) / d, y: hip.y + (dy * Lt) / d };
    const a = (Lt * Lt - Ls * Ls + d * d) / (2 * d);
    const hgt = Math.sqrt(Math.max(0, Lt * Lt - a * a));
    const ux = dx / d,
      uy = dy / d;
    // knee bends forward (+x): choose the perpendicular pointing forward
    const px = -uy,
      py = ux;
    const sign = px >= 0 ? 1 : -1;
    return { x: hip.x + a * ux + sign * hgt * px, y: hip.y + a * uy + sign * hgt * py };
  };

  type Skeleton = Record<number, V2>;
  const skeletonAt = (t: number): Skeleton => {
    const hipY = hipHeight(t, firstStrikeR);
    const hipX = surface === 'overground' ? v * t : 0;
    const sk: Skeleton = {};
    const hip: V2 = { x: 0, y: hipY };
    for (const side of ['L', 'R'] as const) {
      const fp = footPose(t, side);
      const ankle = fp.ankle;
      const knee = kneeFrom(hip, ankle);
      const heel = { x: ankle.x + rot(heelLocal, fp.th).x, y: ankle.y + rot(heelLocal, fp.th).y };
      const toe = { x: ankle.x + rot(toeLocal, fp.th).x, y: ankle.y + rot(toeLocal, fp.th).y };
      const k = side === 'L' ? 0 : 1;
      sk[KP.L_HIP + k] = { ...hip };
      sk[KP.L_KNEE + k] = knee;
      sk[KP.L_ANKLE + k] = ankle;
      sk[KP.L_HEEL + k] = heel;
      sk[KP.L_TOE + k] = toe;
    }
    // trunk: small oscillation around the mean lean, zero mean over a step
    const leanT = lean + 1.0 * DEG * Math.sin((2 * Math.PI * (t - firstStrikeR)) / stepT);
    const sh: V2 = { x: Math.sin(leanT) * trunk, y: hipY + Math.cos(leanT) * trunk };
    sk[KP.L_SHOULDER] = { ...sh };
    sk[KP.R_SHOULDER] = { ...sh };
    // head
    const nose = { x: sh.x + 0.06 * H, y: sh.y + 0.11 * H };
    sk[KP.NOSE] = nose;
    for (const i of [1, 2, 3, 4, 5, 6]) sk[i] = { x: nose.x - 0.015 * H, y: nose.y + 0.02 * H };
    sk[7] = { x: nose.x - 0.07 * H, y: nose.y + 0.01 * H };
    sk[8] = { x: nose.x - 0.07 * H, y: nose.y + 0.01 * H };
    sk[9] = { x: nose.x - 0.005 * H, y: nose.y - 0.03 * H };
    sk[10] = { x: nose.x - 0.005 * H, y: nose.y - 0.03 * H };
    // arms swing opposite to the legs
    for (const side of ['L', 'R'] as const) {
      const k = side === 'L' ? 0 : 1;
      const ph = side === 'L' ? 0 : Math.PI;
      const swingA = 30 * DEG * Math.sin((2 * Math.PI * (t - firstStrikeR)) / strideT + ph);
      const elbowP = { x: sh.x + Math.sin(swingA) * upperArm, y: sh.y - Math.cos(swingA) * upperArm };
      const fa = swingA + (Math.PI - elbow); // forearm rotated forward from the upper arm
      const wrist = { x: elbowP.x + Math.sin(fa) * forearm, y: elbowP.y - Math.cos(fa) * forearm };
      sk[KP.L_ELBOW + k] = elbowP;
      sk[KP.L_WRIST + k] = wrist;
      for (const j of [17, 19, 21]) sk[j + k] = { x: wrist.x + 0.02 * H * Math.sin(fa), y: wrist.y - 0.02 * H * Math.cos(fa) };
    }
    for (const key of Object.keys(sk)) {
      const p = sk[Number(key)];
      sk[Number(key)] = { x: p.x + hipX, y: p.y };
    }
    return sk;
  };

  // image placement
  const groundPx = IH * 0.9;
  const x0 = surface === 'overground' ? W * 0.1 : W * 0.5;
  const toImage = (p: V2): { x: number; y: number } => {
    const x = x0 + p.x * pxPerM;
    return { x: dir === 1 ? x : W - x, y: groundPx - p.y * pxPerM };
  };

  const n = Math.round(durationS * fps);
  const frames: Frame[] = [];
  for (let i = 0; i < n; i++) {
    const tMs = (i * 1000) / fps + (opts.timestampJitterMs ? (rand() - 0.5) * opts.timestampJitterMs : 0);
    const sk = skeletonAt(tMs / 1000);
    const pts: Pt[] = [];
    for (let j = 0; j < 33; j++) {
      const p = toImage(sk[j]);
      const nearSide = j % 2 === 1 || j === 0; // camera sees the runner's left side
      let vis = j >= 11 ? (nearSide ? 0.97 : 0.85) : 0.95;
      if (rand() < dropout) vis = 0.1;
      pts.push({ x: p.x + noise * gaussian(rand), y: p.y + noise * gaussian(rand), v: vis });
    }
    if (swap.has(i)) {
      for (const [l, r] of [
        [KP.L_KNEE, KP.R_KNEE],
        [KP.L_ANKLE, KP.R_ANKLE],
        [KP.L_HEEL, KP.R_HEEL],
        [KP.L_TOE, KP.R_TOE],
      ]) {
        const tmp = pts[l];
        pts[l] = pts[r];
        pts[r] = tmp;
      }
    }
    frames.push({ tMs, pts });
  }

  // ---- ground truth ----
  const events: SynthEvent[] = [];
  for (let k = -2; k * stepT < durationS + stepT; k++) {
    const t = firstStrikeR + k * stepT;
    const foot: 'L' | 'R' = ((k % 2) + 2) % 2 === 0 ? 'R' : 'L';
    if (t >= 0 && t <= durationS) events.push({ foot, type: 'strike', tMs: t * 1000 });
    if (t + tc >= 0 && t + tc <= durationS) events.push({ foot, type: 'toeoff', tMs: (t + tc) * 1000 });
  }
  events.sort((a, b) => a.tMs - b.tMs);

  const geomAt = (t: number) => {
    const sk = skeletonAt(t);
    return sk;
  };
  const sR = geomAt(firstStrikeR + strideT); // right foot strike, one stride in
  const hipR = sR[KP.R_HIP],
    kneeR = sR[KP.R_KNEE],
    ankleR = sR[KP.R_ANKLE];
  const kneeAngle = (h: V2, k: V2, a: V2) => {
    const a1 = Math.atan2(h.y - k.y, h.x - k.x),
      a2 = Math.atan2(a.y - k.y, a.x - k.x);
    let d = Math.abs(a1 - a2) / DEG;
    if (d > 180) d = 360 - d;
    return 180 - d;
  };
  let peak = 0;
  for (let s = 0; s <= tc; s += 0.001) {
    const g = geomAt(firstStrikeR + strideT + s);
    peak = Math.max(peak, kneeAngle(g[KP.R_HIP], g[KP.R_KNEE], g[KP.R_ANKLE]));
  }
  const fsaDeg = fsa / DEG;
  const truth: SynthTruth = {
    events,
    cadence,
    contactMs: tc * 1000,
    flightMs: (stepT - tc) * 1000,
    stepMs: stepT * 1000,
    strideMs: strideT * 1000,
    speedMs: v,
    footStrikeAngle: fsaDeg,
    footStrikeClass: fsaDeg < -1.6 ? 'forefoot' : fsaDeg > 8 ? 'rearfoot' : 'midfoot',
    kneeFlexContact: kneeAngle(hipR, kneeR, ankleR),
    kneeFlexStancePeak: peak,
    shankAngle: Math.atan2(ankleR.x - kneeR.x, kneeR.y - ankleR.y) / DEG,
    trunkLean: lean / DEG,
    verticalOscCm: vo * 100,
    armCarriage: elbow / DEG,
    pxPerM,
  };
  return { frames, truth, width: W, height: IH };
}

/**
 * Minimal back-view generator: the runner seen from behind, for back-view metric tests.
 * pelvicDropDeg: the swing-side hip drops this much at midstance. kneeInDeg: knee drifts toward the midline.
 */
export function synthBackGait(
  opts: {
    fps?: number;
    durationS?: number;
    cadence?: number;
    contactMs?: number;
    pelvicDropDeg?: number;
    kneeInDeg?: number;
    stepWidthRatio?: number;
    lateralLeanDeg?: number;
    noisePx?: number;
    heightCm?: number;
    seed?: number;
  } = {},
): SynthResult {
  const fps = opts.fps ?? 60;
  const durationS = opts.durationS ?? 10;
  const cadence = opts.cadence ?? 170;
  const tc = (opts.contactMs ?? 250) / 1000;
  const drop = (opts.pelvicDropDeg ?? 4) * DEG;
  const kneeIn = (opts.kneeInDeg ?? 3) * DEG;
  const swr = opts.stepWidthRatio ?? 0.25;
  const latLean = (opts.lateralLeanDeg ?? 0) * DEG;
  const noise = opts.noisePx ?? 0;
  const H = (opts.heightCm ?? 175) / 100;
  const rand = mulberry32(opts.seed ?? 7);
  const W = 720,
    IH = 1280;
  const pxPerM = (0.75 * IH) / H;
  const stepT = 60 / cadence,
    strideT = 2 * stepT;
  const pelvisW = 0.19 * H; // hip joint centres
  const Lt = 0.245 * H,
    Ls = 0.246 * H,
    ha = 0.039 * H;
  const hipH = Lt + Ls + ha - 0.02;
  const first = 0.15 * strideT;
  const groundPx = IH * 0.9;
  // From behind: runner's left is image left. Image x increases to the right.
  const toImg = (x: number, y: number) => ({ x: W / 2 + x * pxPerM, y: groundPx - y * pxPerM });

  const frames: Frame[] = [];
  const n = Math.round(durationS * fps);
  for (let i = 0; i < n; i++) {
    const t = i / fps;
    const pts: Pt[] = new Array(33);
    const stance = (side: 'L' | 'R') => {
      const f = side === 'R' ? first : first + stepT;
      let ph = (t - f) % strideT;
      if (ph < 0) ph += strideT;
      return ph;
    };
    const phR = stance('R'),
      phL = stance('L');
    const inStanceR = phR < tc,
      inStanceL = phL < tc;
    // pelvic obliquity: swing side drops, peaking at midstance (sin bump over stance)
    let tiltSwingDown = 0; // positive = left hip lower (image y bigger) when R stance
    if (inStanceR) tiltSwingDown = drop * Math.sin((Math.PI * phR) / tc); // left (swing) hip lower
    if (inStanceL) tiltSwingDown = -drop * Math.sin((Math.PI * phL) / tc); // right (swing) hip lower
    const hipL = { x: -pelvisW / 2, y: hipH - (pelvisW / 2) * Math.sin(tiltSwingDown) };
    const hipR = { x: pelvisW / 2, y: hipH + (pelvisW / 2) * Math.sin(tiltSwingDown) };
    const legs: Record<'L' | 'R', { hip: { x: number; y: number }; ph: number; s: number }> = {
      L: { hip: hipL, ph: phL, s: -1 },
      R: { hip: hipR, ph: phR, s: 1 },
    };
    const out: Record<string, { x: number; y: number }> = {};
    for (const side of ['L', 'R'] as const) {
      const { hip, ph, s } = legs[side];
      const lift = ph < tc ? 0 : 0.18 * Math.sin((Math.PI * (ph - tc)) / (strideT - tc));
      const footX = s * (swr * pelvisW + pelvisW / 2) * 0.5;
      const ankle = { x: footX, y: ha + lift };
      const kneeMid = { x: (hip.x + ankle.x) / 2, y: (hip.y + ankle.y) / 2 };
      const inward = ph < tc ? Math.sin((Math.PI * ph) / tc) : 0;
      const knee = { x: kneeMid.x - s * Math.tan(kneeIn * inward) * (Lt / 2), y: kneeMid.y };
      out[`hip${side}`] = hip;
      out[`knee${side}`] = knee;
      out[`ankle${side}`] = ankle;
      out[`heel${side}`] = { x: ankle.x, y: ankle.y - ha };
      out[`toe${side}`] = { x: ankle.x + s * 0.01, y: ankle.y - ha + 0.01 };
    }
    const midHip = { x: (hipL.x + hipR.x) / 2, y: (hipL.y + hipR.y) / 2 };
    const sideLean = inStanceR ? latLean : inStanceL ? -latLean : 0; // lean over the stance leg
    const shC = { x: midHip.x + Math.sin(sideLean) * 0.288 * H, y: midHip.y + Math.cos(sideLean) * 0.288 * H };
    const shW = 0.23 * H;
    const set = (j: number, p: { x: number; y: number }, vis = 0.95) => {
      const q = toImg(p.x, p.y);
      pts[j] = { x: q.x + noise * gaussian(rand), y: q.y + noise * gaussian(rand), v: vis };
    };
    set(KP.L_SHOULDER, { x: shC.x - shW / 2, y: shC.y });
    set(KP.R_SHOULDER, { x: shC.x + shW / 2, y: shC.y });
    set(KP.L_ELBOW, { x: shC.x - shW / 2 - 0.03, y: shC.y - 0.25 });
    set(KP.R_ELBOW, { x: shC.x + shW / 2 + 0.03, y: shC.y - 0.25 });
    set(KP.L_WRIST, { x: shC.x - shW / 2, y: shC.y - 0.4 });
    set(KP.R_WRIST, { x: shC.x + shW / 2, y: shC.y - 0.4 });
    for (const j of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) set(j, { x: shC.x, y: shC.y + 0.2 }, 0.6);
    for (const j of [17, 18, 19, 20, 21, 22]) set(j, { x: shC.x + (j % 2 ? -1 : 1) * shW * 0.5, y: shC.y - 0.45 });
    set(KP.L_HIP, out.hipL);
    set(KP.R_HIP, out.hipR);
    set(KP.L_KNEE, out.kneeL);
    set(KP.R_KNEE, out.kneeR);
    set(KP.L_ANKLE, out.ankleL);
    set(KP.R_ANKLE, out.ankleR);
    set(KP.L_HEEL, out.heelL);
    set(KP.R_HEEL, out.heelR);
    set(KP.L_TOE, out.toeL);
    set(KP.R_TOE, out.toeR);
    frames.push({ tMs: (i * 1000) / fps, pts });
  }
  const events: SynthEvent[] = [];
  for (let k = 0; first + k * stepT <= durationS; k++) {
    const t = first + k * stepT;
    const foot: 'L' | 'R' = k % 2 === 0 ? 'R' : 'L';
    events.push({ foot, type: 'strike', tMs: t * 1000 });
    if (t + tc <= durationS) events.push({ foot, type: 'toeoff', tMs: (t + tc) * 1000 });
  }
  return {
    frames,
    width: W,
    height: IH,
    truth: {
      events,
      cadence,
      contactMs: tc * 1000,
      flightMs: (stepT - tc) * 1000,
      stepMs: stepT * 1000,
      strideMs: strideT * 1000,
      speedMs: 0,
      footStrikeAngle: 0,
      footStrikeClass: 'midfoot',
      kneeFlexContact: 0,
      kneeFlexStancePeak: 0,
      shankAngle: 0,
      trunkLean: 0,
      verticalOscCm: 0,
      armCarriage: 0,
      pxPerM,
    },
  };
}
