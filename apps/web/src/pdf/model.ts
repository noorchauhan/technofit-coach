/**
 * Everything the PDF shows, gathered once from the report data. Templates only lay this out.
 * Privacy: first name only, no goals or notes (same rules as share links).
 */
import { decodeKeypoints, type Frame } from '@stridewise/biomech';
import { EVENT_LABEL, KEYFRAME_NAME, METRIC_INFO, STATE_WORD, formatValue, metricName, rangeText, sidesUneven, type AnalysisDetail, type CycleCurve, type Drill, type InsightRecord, type KeypointsFileT } from '@stridewise/shared';
import { scaleDomain } from '../components/metrics';
import { chooseDrills, sortMetrics } from '../components/report';
import { drawSkeleton, nearSideOf, smoothAt, footPoint } from '../lib/draw';

type Detailish = Omit<AnalysisDetail, 'athlete' | 'athleteId'> & { athleteId?: string };
type State = 'within' | 'close' | 'outside' | 'info';

export type PdfMetric = {
  key: string;
  name: string;
  value: string;
  raw: number;
  unit: string;
  state: State;
  stateWord: string;
  band?: [number, number];
  bandText: string;
  domain: [number, number];
  confidence: string;
  direction?: string;
  priority: boolean;
};

export type PdfImage = { label: string; foot: string; jpg: Uint8Array; w: number; h: number };

export type ReportModel = {
  firstName: string;
  title: string;
  /** "running form", "long jump" or "triple jump", for headings */
  what: string;
  view: 'side' | 'back';
  meta: string[]; // "Side view", "Treadmill", "26 Nov 2026", "25 fps", "12 strides"
  date: string;
  quality: { overall: 'good' | 'fair' | 'poor'; notes: string[] };
  headline: string;
  plain: string;
  focus: { name: string; finding: string; why: string; cue: string; certainty: string; drills: string[] }[];
  strengths: string[];
  visualNotes: string[];
  caveats: string[];
  progress: string;
  retestWeeks: number;
  notesBy: string;
  score: { overall: number; areas: { label: string; score: number }[] } | null;
  curves: CycleCurve[];
  metrics: PdfMetric[];
  symmetry: { name: string; left: string; right: string; diff: number; uneven: boolean }[];
  drills: { title: string; description: string; forWhat: string }[];
  images: PdfImage[];
  engine: string;
};

const KF_LABEL = KEYFRAME_NAME;
const FOOT = { L: 'left', R: 'right' } as const;

export const scoreWord = (s: number) => (s >= 85 ? 'Strong' : s >= 60 ? 'Room to improve' : 'Main focus');
export const scoreState = (s: number): State => (s >= 85 ? 'within' : s >= 60 ? 'close' : 'outside');

export async function buildModel(d: Detailish, firstName: string, insight: InsightRecord | null, kp: KeypointsFileT | null): Promise<ReportModel> {
  const o = insight?.output;
  const date = new Date(d.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const drills: Drill[] = chooseDrills(d, insight);
  const drillTitle = new Map(d.drills.map((x) => [x.id, x.title]));
  const metrics: PdfMetric[] = sortMetrics(d)
    .filter((m) => m.key !== 'running_style' || m.label)
    .map((m) => {
      const info = METRIC_INFO[m.key];
      return {
        key: m.key,
        name: info?.name ?? metricName(m.key),
        value: formatValue(m.key, m.value, m.label),
        raw: m.value,
        unit: m.key === 'foot_strike_pattern' || m.key === 'running_style' ? '' : (info?.unitLabel ?? ''),
        state: m.state,
        stateWord: m.state === 'info' ? 'For context' : STATE_WORD[m.state],
        band: m.band,
        bandText: m.band ? `ideal ${rangeText(m.key, m.band)}` : 'not scored',
        domain: scaleDomain(m.value, m.band),
        confidence: m.confidence,
        direction: m.direction,
        priority: d.priorities.includes(m.key),
      };
    });
  const jump = d.event !== 'running';
  const what = jump ? EVENT_LABEL[d.event].toLowerCase() : 'running form';
  return {
    firstName,
    title: `${firstName}’s ${what}`,
    what,
    view: d.view,
    meta: [d.view === 'side' ? 'Side view' : 'Back view', jump ? EVENT_LABEL[d.event] : d.surface === 'treadmill' ? 'Treadmill' : 'Overground', date, `${Math.round(d.fps)} fps`, jump ? `${d.strideCount} contacts` : `${d.strideCount} strides`],
    date,
    quality: { overall: d.quality.overall, notes: d.quality.checks.filter((c) => c.status !== 'pass').map((c) => c.message) },
    headline: o?.headline ?? `Your ${what}, measured from video.`,
    plain: o?.simple_explanation || o?.headline || '',
    focus: (o?.focus_areas ?? []).map((f) => ({
      name: METRIC_INFO[f.metric]?.name ?? metricName(f.metric),
      finding: f.finding,
      why: f.why_it_matters,
      cue: f.cue.replace(/^["“]|["”]$/g, ''),
      certainty: f.certainty,
      drills: f.drill_ids.map((id) => drillTitle.get(id)).filter((x): x is string => !!x),
    })),
    strengths: o?.strengths ?? [],
    visualNotes: o?.visual_notes ?? [],
    caveats: o?.caveats ?? [],
    progress: o?.progress_note ?? '',
    retestWeeks: o?.retest_in_weeks ?? 4,
    notesBy: insight?.source === 'llm' ? 'Notes written by AI from the measurements.' : 'Notes written from the reference ranges.',
    score: d.score ? { overall: d.score.overall, areas: d.score.areas.map((a) => ({ label: a.label, score: a.score })) } : null,
    curves: d.curves.filter((c) => c.key !== 'elbow' || d.view === 'side'),
    metrics,
    symmetry: d.metrics
      .filter((m) => m.left !== undefined && m.right !== undefined && m.symmetryPct !== undefined && m.key !== 'cadence')
      .map((m) => ({ name: METRIC_INFO[m.key]?.short ?? metricName(m.key), left: formatValue(m.key, m.left!), right: formatValue(m.key, m.right!), diff: m.symmetryPct!, uneven: sidesUneven(m.key, m.left!, m.right!, m.symmetryPct!) })),
    drills: drills.map((x) => ({ title: x.title, description: x.description, forWhat: x.targets.map((t) => METRIC_INFO[t]?.short ?? metricName(t)).join(', ') })),
    images: await keyframeImages(d, kp),
    engine: d.engineVersion,
  };
}

/** Each key moment: the stored still with the body overlay drawn on it, cropped around the runner (3:4). */
async function keyframeImages(d: Detailish, kp: KeypointsFileT | null): Promise<PdfImage[]> {
  const decoded = kp ? decodeKeypoints(kp) : null;
  const frames: Frame[] = decoded?.frames ?? [];
  const near = d.view === 'side' ? (nearSideOf(frames.map((f) => f.pts)) ?? 'L') : undefined;
  const out: PdfImage[] = [];
  // a triple jump has five: its three take-offs say the most
  const chosen = d.keyframes.length > 3 ? d.keyframes.filter((k) => k.label.endsWith('_takeoff')) : d.keyframes;
  for (const k of chosen.slice(0, 3)) {
    try {
      const W = decoded?.width ?? 1280,
        H = decoded?.height ?? 720;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || 'black';
      ctx.fillRect(0, 0, W, H);
      if (k.url) {
        const blob = await (await fetch(k.url, { credentials: 'same-origin' })).blob();
        const bmp = await createImageBitmap(blob);
        ctx.drawImage(bmp, 0, 0, W, H);
        bmp.close();
      }
      const pts = frames.length ? smoothAt(frames, k.frame) : undefined;
      const trail: { x: number; y: number }[] = [];
      if (frames[k.frame]) {
        for (let i = k.frame; i >= 0 && frames[k.frame].tMs - frames[i].tMs <= 400; i--) {
          const p = footPoint(smoothAt(frames, i), k.foot);
          if (p) trail.unshift(p);
        }
      }
      drawSkeleton(ctx, pts, {
        nearSide: near,
        highlightLeg: k.foot,
        contactFoot: k.foot,
        trail,
        annotateKnee: d.view === 'side' ? k.foot : undefined,
        annotateShank: d.view === 'side' && k.label === 'foot_strike' ? k.foot : undefined,
      });
      // crop 3:4 around the runner
      let x0 = W,
        x1 = 0,
        y0 = H,
        y1 = 0;
      for (const p of pts ?? []) {
        if (!p || p.v < 0.3) continue;
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y);
        y1 = Math.max(y1, p.y);
      }
      if (x1 <= x0) {
        x0 = 0;
        x1 = W;
        y0 = 0;
        y1 = H;
      }
      const bodyH = (y1 - y0) * 1.25,
        bodyW = (x1 - x0) * 1.4;
      let ch = Math.min(H, Math.max(bodyH, (bodyW * 4) / 3)),
        cw = (ch * 3) / 4;
      if (cw > W) {
        cw = W;
        ch = (cw * 4) / 3;
      }
      const cx = Math.min(Math.max((x0 + x1) / 2 - cw / 2, 0), W - cw);
      const cy = Math.min(Math.max((y0 + y1) / 2 - ch / 2, 0), H - ch);
      const outW = Math.round(Math.min(720, cw)),
        outH = Math.round((outW * 4) / 3);
      const o = document.createElement('canvas');
      o.width = outW;
      o.height = outH;
      o.getContext('2d')!.drawImage(c, cx, cy, cw, ch, 0, 0, outW, outH);
      const jpg = new Uint8Array(await (await new Promise<Blob>((res, rej) => o.toBlob((b) => (b ? res(b) : rej(new Error('jpeg'))), 'image/jpeg', 0.86))).arrayBuffer());
      out.push({ label: KF_LABEL[k.label], foot: FOOT[k.foot], jpg, w: outW, h: outH });
    } catch {
      // a still that cannot be loaded is left out; the rest of the report still renders
    }
  }
  return out;
}
