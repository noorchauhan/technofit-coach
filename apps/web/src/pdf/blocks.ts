/**
 * Report building blocks shared by the templates: band scales, score ring, joint curves, key-moment photos,
 * focus cards, symmetry and drills. Each takes a Theme so the same block reads on light and dark pages.
 * Every chart carries a small key saying what its marks mean, and state is never colour alone.
 */
import type { PDFImage, RGB } from 'pdf-lib';
import { A4, Kit, mix } from './kit';
import { scoreState, scoreWord, type PdfMetric, type ReportModel } from './model';
import type { CycleCurve } from '@stridewise/shared';

export type Theme = {
  id: string;
  name: string;
  dark: boolean;
  bg: RGB;
  panel: RGB; // card fill
  fg: RGB;
  muted: RGB;
  rule: RGB;
  accent: RGB; // volt
  onAccent: RGB; // text on the accent
  zone: RGB; // ideal-range fill
  margin: number;
};

export function stateColor(k: Kit, s: string): RGB {
  return s === 'within' ? k.c.within : s === 'close' ? k.c.close : s === 'outside' ? k.c.outside : k.c.muted;
}

/** A flowing column with page breaks. Templates supply the page decoration. */
export class Flow {
  y = 0;
  constructor(
    public k: Kit,
    public t: Theme,
    private newPage: () => number, // draws a fresh page, returns the content top
    public bottom = A4.h - 56,
  ) {}
  start() {
    this.y = this.newPage();
  }
  ensure(h: number) {
    if (this.y + h > this.bottom) this.y = this.newPage();
  }
  get x() {
    return this.t.margin;
  }
  get w() {
    return A4.w - this.t.margin * 2;
  }
}

// ---------- small pieces ----------

export function stateTag(k: Kit, t: Theme, state: string, word: string, x: number, y: number) {
  k.circle(x + 3.5, y + 5, 3.2, { fill: stateColor(k, state) });
  k.text(word, x + 11, y, { size: 8, font: k.f.bold, color: t.fg });
  return k.width(word, 8, k.f.bold) + 11;
}

/** Track, ideal zone and a marker; returns height. */
export function bandScale(k: Kit, t: Theme, m: PdfMetric, x: number, y: number, w: number) {
  const [lo, hi] = m.domain;
  const px = (v: number) => x + Math.min(1, Math.max(0, (v - lo) / (hi - lo))) * w;
  k.rect(x, y + 6, w, 3, { fill: t.rule, radius: 1.5 });
  if (m.band) {
    const a = px(m.band[0]),
      b = px(m.band[1]);
    k.rect(a, y + 1.5, Math.max(3, b - a), 12, { fill: t.zone, stroke: t.fg, width: 0.6, radius: 3 });
  }
  k.rect(px(m.raw) - 2, y - 1, 4, 17, { fill: stateColor(k, m.state), radius: 1.5 });
  return 16;
}

/** Key for band scales, drawn once per measurements section. */
export function scaleKey(k: Kit, t: Theme, x: number, y: number) {
  k.rect(x, y + 1, 16, 8, { fill: t.zone, stroke: t.fg, width: 0.5, radius: 2 });
  k.text('ideal range', x + 21, y, { size: 7, font: k.f.mono, color: t.muted });
  let cx = x + 21 + k.width('ideal range', 7, k.f.mono) + 14;
  k.rect(cx, y - 1, 3.5, 12, { fill: k.c.within, radius: 1 });
  k.text('this video (colour + word = state)', cx + 8, y, { size: 7, font: k.f.mono, color: t.muted });
  cx += 8 + k.width('this video (colour + word = state)', 7, k.f.mono) + 14;
  k.text('left to right: lower to higher', cx, y, { size: 7, font: k.f.mono, color: t.muted });
  return 14;
}

/** One measurement as a row: name, value, scale, state, range. Returns height. */
export function metricRow(k: Kit, t: Theme, m: PdfMetric, x: number, y: number, w: number) {
  const valW = Math.min(110, w * 0.36);
  k.text(m.name, x, y, { size: 9.5, font: k.f.bold, color: t.fg, maxWidth: w - valW - 8, maxLines: 1 });
  const vw = k.width(m.value, 17, k.f.display);
  const uw = m.unit ? k.width(m.unit, 7.5, k.f.mono) + 4 : 0;
  k.text(m.value, x + w - uw - vw, y - 4, { size: 17, font: k.f.display, color: t.fg });
  if (m.unit) k.text(m.unit, x + w - uw + 4, y + 3, { size: 7.5, font: k.f.mono, color: t.muted });
  let h = 18;
  if (m.band) {
    bandScale(k, t, m, x, y + h, w);
    h += 20;
  }
  stateTag(k, t, m.state, m.stateWord, x, y + h);
  k.text(`${m.bandText} · ${m.confidence} confidence`, x + w, y + h, { size: 7, font: k.f.mono, color: t.muted, align: 'right' });
  return h + 14;
}

/** Score ring with the number inside; returns height used (= size). */
export function scoreRing(k: Kit, t: Theme, score: number, cx: number, cy: number, r: number, numColor?: RGB) {
  const seg = (from: number, to: number, color: RGB, width: number) => {
    const pts = [];
    for (let a = from; a <= to + 1e-6; a += (to - from) / Math.max(8, Math.round((to - from) * 30))) pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    k.polyline(pts, { color, width });
  };
  const start = -Math.PI / 2;
  seg(start, start + Math.PI * 2, t.rule, r * 0.16);
  seg(start, start + (Math.PI * 2 * Math.max(1, Math.min(100, score))) / 100, stateColor(k, scoreState(score)), r * 0.16);
  const s = String(Math.round(score));
  k.text(s, cx, cy - r * 0.5, { size: r * 0.85, font: k.f.display, color: numColor ?? t.fg, align: 'center' });
  k.text('/ 100', cx, cy + r * 0.3, { size: Math.max(6.5, r * 0.18), font: k.f.mono, color: t.muted, align: 'center' });
}

/** Area bars under the score: label, bar, number. Returns height. */
export function areaBars(k: Kit, t: Theme, m: ReportModel, x: number, y: number, w: number) {
  if (!m.score) return 0;
  let h = 0;
  k.text('Each bar is a score out of 100; longer is better.', x, y, { size: 7, font: k.f.mono, color: t.muted });
  h += 14;
  for (const a of m.score.areas) {
    k.text(a.label, x, y + h, { size: 8.5, color: t.fg, maxWidth: w - 70, maxLines: 1 });
    k.text(`${a.score} · ${scoreWord(a.score).toLowerCase()}`, x + w, y + h, { size: 7.5, font: k.f.mono, color: t.muted, align: 'right' });
    k.rect(x, y + h + 13, w, 4, { fill: t.rule, radius: 2 });
    k.rect(x, y + h + 13, Math.max(4, (w * a.score) / 100), 4, { fill: stateColor(k, scoreState(a.score)), radius: 2 });
    h += 25;
  }
  return h;
}

const CURVE = {
  knee: { name: 'Knee bend', limb: 'leg', up: 'more bent', what: 'How bent the knee is. 0° is a straight leg; the big hump is the leg folding to swing through.' },
  hip: { name: 'Hip flexion', limb: 'leg', up: 'thigh forward', what: 'Where the thigh points. Above 0° in front of the body, below 0° behind it, pushing off.' },
  elbow: { name: 'Elbow bend', limb: 'arm', up: 'more bent', what: 'How bent the elbow is. A steady line means an even arm swing.' },
} as const;

/** Joint angle over one stride with its key, axis labels and a one-line explanation. Returns height. */
export function curveChart(k: Kit, t: Theme, c: CycleCurve, x: number, y: number, w: number) {
  const info = CURVE[c.key];
  const left = t.dark ? t.accent : t.fg;
  const right = t.dark ? k.c.chalk : t.muted;
  k.text(info.name, x, y, { size: 10, font: k.f.bold, color: t.fg });
  // key
  let kx = x;
  const ky = y + 16;
  k.line(kx, ky + 5, kx + 16, ky + 5, { color: left, width: 1.6 });
  k.text(`Left ${info.limb}`, kx + 20, ky, { size: 7, font: k.f.mono, color: t.muted });
  kx += 20 + k.width(`Left ${info.limb}`, 7, k.f.mono) + 12;
  k.line(kx, ky + 5, kx + 16, ky + 5, { color: right, width: 1.6, dash: [3, 2.5] });
  k.text(`Right ${info.limb}`, kx + 20, ky, { size: 7, font: k.f.mono, color: t.muted });
  const capH = k.text(info.what, x, y + 30, { size: 7.5, color: t.muted, maxWidth: w, lineHeight: 10 });
  // plot
  const top = y + 34 + capH + 8,
    L = x + 26,
    R = x + w,
    T = top + 10,
    B = top + 92;
  const all = [...c.L, ...c.R].filter(Number.isFinite);
  let lo = Math.min(...all),
    hi = Math.max(...all);
  if (!all.length) return 0;
  if (hi - lo < 5) {
    hi += 2.5;
    lo -= 2.5;
  }
  const Y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - T);
  const pts = (arr: number[]) => arr.map((v, i) => ({ x: L + (i * (R - L)) / (arr.length - 1), y: Y(v) }));
  k.text(`↑ ${info.up}`, L, top - 2, { size: 6.5, font: k.f.mono, color: t.muted });
  k.line(L, B, R, B, { color: t.rule, width: 0.8 });
  if (lo < 0 && hi > 0) {
    k.line(L, Y(0), R, Y(0), { color: t.rule, width: 0.6, dash: [1.5, 2.5] });
    k.text('0°', L - 4, Y(0) - 4, { size: 6.5, font: k.f.mono, color: t.muted, align: 'right' });
  }
  k.text(`${Math.round(hi)}°`, L - 4, T - 4, { size: 6.5, font: k.f.mono, color: t.muted, align: 'right' });
  k.text(`${Math.round(lo)}°`, L - 4, B - 4, { size: 6.5, font: k.f.mono, color: t.muted, align: 'right' });
  if (c.R.length) k.polyline(pts(c.R), { color: right, width: 1.4, dash: [3, 2.5] });
  if (c.L.length) k.polyline(pts(c.L), { color: left, width: 1.6 });
  k.text('strike', L, B + 4, { size: 6.5, font: k.f.mono, color: t.muted });
  k.text('50%', (L + R) / 2, B + 4, { size: 6.5, font: k.f.mono, color: t.muted, align: 'center' });
  k.text('next strike', R, B + 4, { size: 6.5, font: k.f.mono, color: t.muted, align: 'right' });
  return B + 16 - y;
}

/** Embedded key-moment photos (cached per document). */
const imgCache = new WeakMap<Kit, PDFImage[]>();
export async function embedImages(k: Kit, m: ReportModel): Promise<PDFImage[]> {
  const got = imgCache.get(k);
  if (got) return got;
  const imgs = await Promise.all(m.images.map((i) => k.doc.embedJpg(i.jpg)));
  imgCache.set(k, imgs);
  return imgs;
}

/** A row of key-moment photos with captions; returns height. */
export function photoRow(k: Kit, t: Theme, m: ReportModel, imgs: PDFImage[], x: number, y: number, w: number, o: { radius?: number; captionColor?: RGB; gap?: number } = {}) {
  if (!imgs.length) return 0;
  const gap = o.gap ?? 10;
  const n = imgs.length;
  const iw = (w - gap * (n - 1)) / n,
    ih = (iw * 4) / 3;
  imgs.forEach((img, i) => {
    const ix = x + i * (iw + gap);
    k.image(img, ix, y, iw, ih);
    if (o.radius) k.rect(ix, y, iw, ih, { stroke: t.bg, width: 3, radius: o.radius });
    k.label(m.images[i].label, ix, y + ih + 7, o.captionColor ?? t.fg, 7.5);
    k.text(`${m.images[i].foot} foot`, ix, y + ih + 18, { size: 7.5, font: k.f.mono, color: t.muted });
  });
  return ih + 32;
}

export function photoKey(k: Kit, t: Theme, x: number, y: number, w: number) {
  return k.text(
    'Bright limbs are the leg nearest the camera, the pale outline the far leg. The glow under a foot means it is on the ground; the fading line is the foot’s path. Angle tags read from the overlay.',
    x,
    y,
    { size: 7, color: t.muted, maxWidth: w, lineHeight: 9.5 },
  );
}

/** Numbered focus card; returns height. */
export function focusCard(k: Kit, t: Theme, f: ReportModel['focus'][number], i: number, x: number, y: number, w: number, o: { panel?: boolean } = {}) {
  const pad = o.panel ? 12 : 0;
  const inner = w - pad * 2 - 34;
  const body = `${f.finding} ${f.why}`;
  const bodyH = k.measure(body, { size: 8.8, maxWidth: inner, lineHeight: 12.5 });
  const cueH = k.measure(`“${f.cue}”`, { size: 11, font: k.f.bold, maxWidth: inner, lineHeight: 14 });
  const drillsH = f.drills.length ? 13 : 0;
  const h = pad * 2 + 16 + bodyH + 6 + cueH + drillsH + 4;
  if (o.panel) k.rect(x, y, w, h, { fill: t.panel, radius: 8 });
  const nx = x + pad,
    ny = y + pad;
  k.text(String(i + 1).padStart(2, '0'), nx, ny - 3, { size: 20, font: k.f.display, color: t.dark ? t.accent : t.fg });
  const bx = nx + 34;
  k.text(f.name, bx, ny, { size: 10.5, font: k.f.bold, color: t.fg, maxWidth: inner - 70, maxLines: 1 });
  if (f.certainty !== 'high') k.text(`${f.certainty} certainty`, x + w - pad, ny + 1, { size: 7, font: k.f.mono, color: t.muted, align: 'right' });
  let cy = ny + 16;
  cy += k.text(body, bx, cy, { size: 8.8, color: t.fg, maxWidth: inner, lineHeight: 12.5 }) + 6;
  k.rect(bx - 8, cy + 1, 2.5, cueH - 2, { fill: t.accent });
  cy += k.text(`“${f.cue}”`, bx, cy, { size: 11, font: k.f.bold, color: t.fg, maxWidth: inner, lineHeight: 14 });
  if (f.drills.length) k.text(`Drills: ${f.drills.join(', ')}`, bx, cy + 2, { size: 7.5, font: k.f.mono, color: t.muted, maxWidth: inner, maxLines: 1 });
  return h;
}

/** Left/right table; returns height. */
export function symmetryTable(k: Kit, t: Theme, m: ReportModel, x: number, y: number, w: number) {
  if (!m.symmetry.length) return 0;
  const cols = [0, w * 0.42, w * 0.6, w * 0.78];
  const head = ['Measure', 'Left', 'Right', 'Difference'];
  head.forEach((h, i) => k.label(h, x + cols[i], y, t.muted, 6.8));
  let h = 14;
  k.line(x, y + h - 3, x + w, y + h - 3, { color: t.rule, width: 0.6 });
  for (const r of m.symmetry) {
    const flag = r.uneven;
    k.text(r.name, x, y + h + 2, { size: 8.5, color: t.fg, maxWidth: cols[1] - 6, maxLines: 1 });
    k.text(r.left, x + cols[1], y + h + 2, { size: 8.5, font: k.f.mono, color: t.fg });
    k.text(r.right, x + cols[2], y + h + 2, { size: 8.5, font: k.f.mono, color: t.fg });
    stateTag(k, t, flag ? 'close' : 'within', `${r.diff}% · ${flag ? 'uneven' : 'even'}`, x + cols[3], y + h + 2);
    h += 17;
    k.line(x, y + h, x + w, y + h, { color: t.rule, width: 0.4 });
  }
  k.text('Flagged when one side differs by more than 10% and by a meaningful amount. Small differences are normal.', x, y + h + 5, { size: 7, font: k.f.mono, color: t.muted });
  return h + 18;
}

/** Drill list; returns height. */
export function drillList(k: Kit, t: Theme, m: ReportModel, x: number, y: number, w: number, cols = 2) {
  if (!m.drills.length) return 0;
  const gap = 16,
    cw = (w - gap * (cols - 1)) / cols;
  let rowY = y,
    rowH = 0;
  m.drills.forEach((d, i) => {
    const c = i % cols;
    if (c === 0 && i) {
      rowY += rowH + 12;
      rowH = 0;
    }
    const cx = x + c * (cw + gap);
    let h = k.text(d.title, cx, rowY, { size: 9.5, font: k.f.bold, color: t.fg, maxWidth: cw });
    h += k.text(d.description, cx, rowY + h + 2, { size: 8, color: t.fg, maxWidth: cw, lineHeight: 11, maxLines: 5 }) + 2;
    h += k.text(`For: ${d.forWhat}`, cx, rowY + h + 2, { size: 7, font: k.f.mono, color: t.muted, maxWidth: cw, maxLines: 1 });
    rowH = Math.max(rowH, h + 2);
  });
  return rowY + rowH - y;
}

export function drillsHeight(k: Kit, m: ReportModel, w: number, cols = 2) {
  const gap = 16,
    cw = (w - gap * (cols - 1)) / cols;
  let total = 0,
    rowH = 0;
  m.drills.forEach((d, i) => {
    if (i % cols === 0 && i) {
      total += rowH + 12;
      rowH = 0;
    }
    const h =
      k.measure(d.title, { size: 9.5, font: k.f.bold, maxWidth: cw }) + k.measure(d.description, { size: 8, maxWidth: cw, lineHeight: 11, maxLines: 5 }) + 18;
    rowH = Math.max(rowH, h);
  });
  return total + rowH;
}

/** Closing notes: caveats, quality, who wrote the notes, version. Returns height. */
export function closingNotes(k: Kit, t: Theme, m: ReportModel, x: number, y: number, w: number) {
  const lines = [
    ...m.caveats,
    ...m.quality.notes.map((n) => `Video check: ${n}`),
    `${m.notesBy} Measured with engine ${m.engine} from one camera. A coaching aid, not a medical assessment. Re-test in about ${m.retestWeeks} weeks.`,
  ];
  let h = 0;
  for (const l of lines) h += k.text(l, x, y + h, { size: 7.5, color: t.muted, maxWidth: w, lineHeight: 10.5 }) + 3;
  return h;
}

export function notesHeight(k: Kit, m: ReportModel, w: number) {
  const lines = [...m.caveats, ...m.quality.notes.map((n) => `Video check: ${n}`), `${m.notesBy} Measured with engine ${m.engine} from one camera. A coaching aid, not a medical assessment. Re-test in about ${m.retestWeeks} weeks.`];
  return lines.reduce((a, l) => a + k.measure(l, { size: 7.5, maxWidth: w, lineHeight: 10.5 }) + 3, 0);
}

/** Page footer on every page: brand, athlete and date on the left, design name and page number on the right. */
export function footers(k: Kit, t: Theme, m: ReportModel, color?: RGB) {
  const n = k.pages.length;
  k.pages.forEach((p, i) => {
    k.page = p;
    const y = A4.h - 30;
    k.line(t.margin, y - 8, A4.w - t.margin, y - 8, { color: t.rule, width: 0.5 });
    k.text(`Stridewise · ${m.firstName} · ${m.date}`, t.margin, y, { size: 7, font: k.f.mono, color: color ?? t.muted });
    k.text(`${t.name} design · page ${i + 1} of ${n}`, A4.w - t.margin, y, { size: 7, font: k.f.mono, color: color ?? t.muted, align: 'right' });
  });
}

export const tint = mix;
