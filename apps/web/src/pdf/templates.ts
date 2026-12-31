/**
 * Five report designs. Each has its own cover, page treatment, section headings and layout rhythm;
 * all share the chart blocks so measurements always read the same way.
 *
 *  trackside  Light chalk pages, ink cover band with a volt edge, score ring in the band.
 *  night      Dark session pages like the video stage; big name, hero photo, volt accents.
 *  editorial  White magazine layout: masthead rules, giant score numeral, pull-quote cue.
 *  card       Dense coach dashboard: tiles for score, summary and focus, two-column measurements.
 *  lanes      Athletics track motif: lane lines across the cover, sections numbered as lanes.
 */
import type { PDFImage } from 'pdf-lib';
import { A4, Kit, mix } from './kit';
import {
  Flow,
  areaBars,
  closingNotes,
  curveChart,
  drillList,
  drillsHeight,
  embedImages,
  focusCard,
  footers,
  metricRow,
  notesHeight,
  photoKey,
  photoRow,
  scaleKey,
  scoreRing,
  stateTag,
  symmetryTable,
  type Theme,
} from './blocks';
import { scoreState, scoreWord, type ReportModel } from './model';

import type { PDF_TEMPLATES } from '@stridewise/shared';
export type TemplateId = (typeof PDF_TEMPLATES)[number];
export const TEMPLATES: { id: TemplateId; name: string }[] = [
  { id: 'trackside', name: 'Trackside' },
  { id: 'night', name: 'Night session' },
  { id: 'editorial', name: 'Editorial' },
  { id: 'card', name: 'Coach card' },
  { id: 'lanes', name: 'Lanes' },
];

type Heading = (f: Flow, n: number, title: string, note?: string) => void;
type BodyOpts = { heading: Heading; metricCols: 1 | 2; panels: boolean; skip?: ('plain' | 'photos' | 'focus' | 'score' | 'strengths')[] };

/** The shared body: sections flow down the page with breaks; templates change headings and rhythm. */
async function body(f: Flow, m: ReportModel, imgs: PDFImage[], o: BodyOpts) {
  const { k, t } = f;
  let n = 0;
  const skip = new Set(o.skip ?? []);
  const sec = (title: string, need: number, note?: string) => {
    f.ensure(need + 40);
    o.heading(f, ++n, title, note);
  };

  if (!skip.has('plain') && m.plain) {
    const h = k.measure(m.plain, { size: 11.5, maxWidth: f.w - 24, lineHeight: 17 });
    sec('In plain words', h + 30);
    if (o.panels) k.rect(f.x, f.y, f.w, h + 44, { fill: t.panel, radius: 8 });
    k.rect(f.x + (o.panels ? 12 : 0), f.y + 12, 3, h + 20, { fill: t.accent });
    const ix = f.x + (o.panels ? 26 : 14);
    k.text(m.headline, ix, f.y + 12, { size: 10, font: k.f.bold, color: t.fg, maxWidth: f.w - 40, maxLines: 2 });
    k.text(m.plain, ix, f.y + 28, { size: 11.5, color: t.fg, maxWidth: f.w - 40, lineHeight: 17 });
    f.y += h + 56;
  }

  if (!skip.has('photos') && imgs.length) {
    const ih = ((f.w - 20) / 3) * (4 / 3);
    sec('Key moments', ih + 60);
    f.y += photoRow(k, t, m, imgs, f.x, f.y, f.w, { radius: o.panels ? 6 : 0 });
    f.y += photoKey(k, t, f.x, f.y, f.w) + 18;
  }

  if (!skip.has('focus') && m.focus.length) {
    sec(`Focus for the next ${m.retestWeeks} weeks`, 120);
    for (let i = 0; i < m.focus.length; i++) {
      const fc = m.focus[i];
      const est = 90 + k.measure(`${fc.finding} ${fc.why}`, { size: 8.8, maxWidth: f.w - 60, lineHeight: 12.5 });
      f.ensure(est);
      f.y += focusCard(k, t, fc, i, f.x, f.y, f.w, { panel: o.panels }) + 10;
    }
    if (m.strengths.length && !skip.has('strengths')) {
      f.ensure(30 + m.strengths.length * 14);
      k.label('Going well', f.x, f.y, t.muted);
      f.y += 14;
      for (const s of m.strengths) {
        k.circle(f.x + 3, f.y + 6, 2.2, { fill: k.c.within });
        f.y += k.text(s, f.x + 12, f.y, { size: 8.8, color: t.fg, maxWidth: f.w - 12, lineHeight: 12.5 }) + 3;
      }
      f.y += 8;
    }
    if (m.visualNotes.length) {
      f.ensure(30 + m.visualNotes.length * 16);
      k.label('AI observations from the key-moment photos', f.x, f.y, t.muted);
      f.y += 14;
      for (const s of m.visualNotes) {
        k.circle(f.x + 3, f.y + 6, 2.2, { fill: t.accent });
        f.y += k.text(s, f.x + 12, f.y, { size: 8.8, color: t.fg, maxWidth: f.w - 12, lineHeight: 12.5 }) + 3;
      }
      f.y += 8;
    }
    if (m.progress) {
      f.ensure(40);
      f.y += k.text(`Since last time: ${m.progress}`, f.x, f.y, { size: 8.8, color: t.fg, maxWidth: f.w, lineHeight: 12.5 }) + 12;
    }
  }

  if (!skip.has('score') && m.score) {
    sec('Form score', 40 + m.score.areas.length * 25);
    const r = 40;
    scoreRing(k, t, m.score.overall, f.x + r + 4, f.y + r + 4, r);
    stateTag(k, t, scoreState(m.score.overall), scoreWord(m.score.overall), f.x, f.y + r * 2 + 16);
    const h = areaBars(k, t, m, f.x + r * 2 + 40, f.y, f.w - r * 2 - 40);
    f.y += Math.max(h, r * 2 + 34) + 14;
  }

  // measurements
  const rows = m.metrics;
  if (rows.length) {
    sec('Measurements', 90, m.what === 'running form' ? 'Median of every valid stride. The box is the ideal range for this pace.' : 'From one jump on video, not an official distance. The box is the starting range.');
    f.y += scaleKey(k, t, f.x, f.y) + 8;
    const cols = o.metricCols,
      gap = 22,
      cw = (f.w - gap * (cols - 1)) / cols;
    for (let i = 0; i < rows.length; i += cols) {
      f.ensure(64);
      let rowH = 0;
      for (let c = 0; c < cols && i + c < rows.length; c++) {
        const mm = rows[i + c];
        const x = f.x + c * (cw + gap);
        if (mm.priority) k.rect(x - 6, f.y - 5, 2, 44, { fill: t.accent });
        rowH = Math.max(rowH, metricRow(k, t, mm, x, f.y, cw));
      }
      f.y += rowH + 8;
      k.line(f.x, f.y - 4, f.x + f.w, f.y - 4, { color: t.rule, width: 0.4 });
    }
    k.text('A bar on the left marks this block’s focus measures.', f.x, f.y + 2, { size: 7, font: k.f.mono, color: t.muted });
    f.y += 18;
  }

  // joint curves, two side by side
  const curves = m.curves.filter((c) => c.L.length || c.R.length).slice(0, 2);
  if (curves.length) {
    sec('Joint angles through the stride', 190, 'Averaged over every full stride, from a foot strike to the same foot’s next strike.');
    const gap = 26,
      cw = curves.length > 1 ? (f.w - gap) / 2 : f.w;
    let h = 0;
    curves.forEach((c, i) => (h = Math.max(h, curveChart(k, t, c, f.x + i * (cw + gap), f.y, cw))));
    f.y += h + 14;
  }

  if (m.symmetry.length) {
    sec('Left and right', 40 + m.symmetry.length * 17);
    f.y += symmetryTable(k, t, m, f.x, f.y, f.w) + 10;
  }

  if (m.drills.length) {
    const dh = drillsHeight(k, m, f.w);
    sec('Drills', Math.min(dh, 260));
    f.ensure(dh);
    f.y += drillList(k, t, m, f.x, f.y, f.w) + 14;
  }

  const nh = notesHeight(k, m, f.w);
  f.ensure(nh + 20);
  k.line(f.x, f.y, f.x + f.w, f.y, { color: t.rule, width: 0.5 });
  f.y += 8 + closingNotes(k, t, m, f.x, f.y + 8, f.w);
}

/** "Going well" list; returns height. */
function strengthsList(k: Kit, t: Theme, m: ReportModel, x: number, y: number, w: number, color = t.fg) {
  if (!m.strengths.length) return 0;
  k.label('Going well', x, y, t.muted, 7);
  let h = 14;
  for (const s of m.strengths) {
    k.circle(x + 3, y + h + 6, 2.2, { fill: k.c.within });
    h += k.text(s, x + 12, y + h, { size: 8.5, color, maxWidth: w - 12, lineHeight: 12 }) + 3;
  }
  return h;
}

// ---------------------------------------------------------------- themes
function lightTheme(k: Kit, id: string, name: string, bg = k.c.chalk, panel = k.c.paper): Theme {
  return { id, name, dark: false, bg, panel, fg: k.c.ink, muted: k.c.muted, rule: k.c.line, accent: k.c.volt, onAccent: k.c.ink, zone: k.c.voltTint, margin: 44 };
}

// ---------------------------------------------------------------- 1. trackside
async function trackside(k: Kit, m: ReportModel) {
  const t = lightTheme(k, 'trackside', 'Trackside');
  const imgs = await embedImages(k, m);
  const page = () => {
    k.addPage(t.bg);
    k.rect(0, 0, A4.w, 6, { fill: k.c.ink });
    k.rect(0, 0, 90, 6, { fill: k.c.volt });
    return 40;
  };
  // cover band
  k.addPage(t.bg);
  const bandH = 214;
  k.rect(0, 0, A4.w, bandH, { fill: k.c.ink });
  k.rect(0, 0, 10, bandH, { fill: k.c.volt });
  k.label(`Stridewise · ${m.what} report`, t.margin, 40, k.c.volt, 8);
  k.text(m.title, t.margin, 60, { size: 40, font: k.f.display, color: k.c.chalk, maxWidth: 330, lineHeight: 40 });
  k.text(m.meta.join('   ·   '), t.margin, bandH - 46, { size: 8, font: k.f.mono, color: mix(k.c.chalk, k.c.ink, 0.35) });
  const q = m.quality.overall;
  k.text(`Video quality: ${q}`, t.margin, bandH - 30, { size: 8, font: k.f.mono, color: q === 'good' ? k.c.volt : mix(k.c.chalk, k.c.ink, 0.35) });
  if (m.score) {
    const nt = { ...t, fg: k.c.chalk, muted: mix(k.c.chalk, k.c.ink, 0.4), rule: mix(k.c.ink, k.c.chalk, 0.2) };
    scoreRing(k, nt, m.score.overall, A4.w - t.margin - 58, 96, 54, k.c.chalk);
    k.text(`Form score · ${scoreWord(m.score.overall).toLowerCase()}`, A4.w - t.margin - 58, 162, { size: 8, font: k.f.mono, color: nt.muted, align: 'center' });
  }
  const f = new Flow(k, t, page);
  f.y = bandH + 26;
  const heading: Heading = (fl, n, title, note) => {
    k.rect(fl.x, fl.y + 3, 7, 7, { fill: k.c.volt, stroke: k.c.ink, width: 0.6 });
    k.label(title, fl.x + 14, fl.y + 1, k.c.ink, 8.5);
    k.line(fl.x + 20 + k.width(title.toUpperCase(), 8.5, k.f.bold, 1.02), fl.y + 7, fl.x + fl.w, fl.y + 7, { color: k.c.line, width: 0.8 });
    fl.y += 18;
    if (note) fl.y += k.text(note, fl.x, fl.y, { size: 7.5, color: k.c.muted, maxWidth: fl.w }) + 6;
  };
  await body(f, m, imgs, { heading, metricCols: 2, panels: true });
  footers(k, t, m);
}

// ---------------------------------------------------------------- 2. night session
async function night(k: Kit, m: ReportModel) {
  const ink = k.c.ink,
    chalk = k.c.chalk;
  const t: Theme = {
    id: 'night',
    name: 'Night session',
    dark: true,
    bg: ink,
    panel: mix(ink, chalk, 0.07),
    fg: chalk,
    muted: mix(chalk, ink, 0.42),
    rule: mix(ink, chalk, 0.18),
    accent: k.c.volt,
    onAccent: ink,
    zone: mix(ink, k.c.volt, 0.3),
    margin: 42,
  };
  const imgs = await embedImages(k, m);
  const page = () => {
    k.addPage(t.bg);
    k.rect(t.margin, 30, 26, 3, { fill: k.c.volt });
    return 46;
  };
  k.addPage(t.bg);
  k.label(m.what[0].toUpperCase() + m.what.slice(1) + ' · ' + m.meta[0], t.margin, 40, k.c.volt, 8);
  k.text(m.firstName, t.margin, 56, { size: 66, font: k.f.display, color: chalk, maxWidth: 300, maxLines: 1 });
  k.text(m.meta.slice(1).join('  ·  '), t.margin, 128, { size: 8, font: k.f.mono, color: t.muted });
  // hero photo on the right, score over its corner
  let heroBottom = 150;
  if (imgs.length) {
    const w = 214,
      h = (w * 4) / 3,
      x = A4.w - t.margin - w,
      y = 40;
    k.image(imgs[0], x, y, w, h);
    k.rect(x, y, w, h, { stroke: k.c.volt, width: 1.2, radius: 2 });
    k.label(`${m.images[0].label} · ${m.images[0].foot} foot`, x, y + h + 8, k.c.volt, 7);
    heroBottom = y + h + 24;
    // the other key moments, smaller, under the hero
    const rest = imgs.slice(1, 3);
    if (rest.length) {
      const sw = (w - 10) / 2,
        sh = (sw * 4) / 3;
      rest.forEach((img, i) => {
        const sx = x + i * (sw + 10);
        k.image(img, sx, heroBottom, sw, sh);
        k.rect(sx, heroBottom, sw, sh, { stroke: mix(ink, chalk, 0.3), width: 0.8 });
        k.label(m.images[i + 1].label, sx, heroBottom + sh + 6, chalk, 6.5);
      });
      heroBottom += sh + 22;
      k.text('Bright limbs: leg nearest the camera. Glow: foot on the ground. Line: the foot’s path.', x, heroBottom, { size: 6.8, color: t.muted, maxWidth: w, lineHeight: 9 });
      heroBottom += 26;
    }
  }
  if (m.score) {
    const r = 46;
    k.circle(t.margin + r + 6, 200, r + 12, { fill: t.panel });
    scoreRing(k, t, m.score.overall, t.margin + r + 6, 200, r, chalk);
    stateTag(k, t, scoreState(m.score.overall), scoreWord(m.score.overall), t.margin, 268);
  }
  // headline + plain words beside / below the hero
  const colW = imgs.length ? A4.w - t.margin * 2 - 214 - 24 : A4.w - t.margin * 2;
  let y = 300;
  y += k.text(m.headline, t.margin, y, { size: 13, font: k.f.bold, color: chalk, maxWidth: colW, lineHeight: 17 }) + 10;
  if (m.plain) y += k.text(m.plain, t.margin, y, { size: 10.5, color: mix(chalk, ink, 0.12), maxWidth: colW, lineHeight: 15.5 }) + 14;
  if (m.score && y + 150 < A4.h - 60) y += areaBars(k, t, m, t.margin, y, colW) + 10;
  if (y + 70 < A4.h - 60) y += strengthsList(k, t, m, t.margin, y, colW) + 8;
  const f = new Flow(k, t, page);
  f.y = Math.max(y, heroBottom) + 18;
  const heading: Heading = (fl, n, title, note) => {
    k.text(String(n).padStart(2, '0'), fl.x, fl.y - 4, { size: 18, font: k.f.display, color: k.c.volt });
    k.label(title, fl.x + 30, fl.y + 1, chalk, 8.5);
    fl.y += 22;
    if (note) fl.y += k.text(note, fl.x, fl.y, { size: 7.5, color: t.muted, maxWidth: fl.w }) + 6;
  };
  await body(f, m, imgs, { heading, metricCols: 2, panels: true, skip: imgs.length ? ['plain', 'score', 'photos', 'strengths'] : ['plain', 'score', 'strengths'] });
  footers(k, t, m);
}

// ---------------------------------------------------------------- 3. editorial
async function editorial(k: Kit, m: ReportModel) {
  const t = lightTheme(k, 'editorial', 'Editorial', k.c.paper, k.c.chalk);
  t.margin = 50;
  const imgs = await embedImages(k, m);
  const page = () => {
    k.addPage(t.bg);
    k.line(t.margin, 34, A4.w - t.margin, 34, { color: k.c.ink, width: 0.8 });
    k.label(`${m.title} · ${m.date}`, t.margin, 22, k.c.muted, 6.5);
    return 50;
  };
  k.addPage(t.bg);
  const X = t.margin,
    W = A4.w - t.margin * 2;
  k.line(X, 40, X + W, 40, { color: k.c.ink, width: 2.2 });
  k.label(`The ${m.what} report`, X, 48, k.c.ink, 7.5);
  k.label(m.meta.join('  ·  '), X + W, 48, k.c.muted, 6.5, 'right');
  k.line(X, 62, X + W, 62, { color: k.c.ink, width: 0.6 });
  k.text(m.title, X, 78, { size: 46, font: k.f.display, color: k.c.ink, maxWidth: W, lineHeight: 46 });
  let y = 142;
  // big score numeral and areas
  if (m.score) {
    const s = String(m.score.overall);
    k.text(s, X - 4, y, { size: 120, font: k.f.display, color: k.c.ink, lineHeight: 120 });
    const sw = k.width(s, 120, k.f.display);
    k.text('/100', X + sw + 2, y + 70, { size: 14, font: k.f.mono, color: k.c.muted });
    stateTag(k, t, scoreState(m.score.overall), `Form score · ${scoreWord(m.score.overall)}`, X, y + 124);
    areaBars(k, t, m, X + 230, y + 8, W - 230);
    y += 150;
  }
  // pull quote: the first cue
  if (m.focus[0]) {
    k.line(X, y, X + W, y, { color: k.c.ink, width: 0.6 });
    const qh = k.text(`“${m.focus[0].cue}”`, X + W / 2, y + 14, { size: 24, font: k.f.display, color: k.c.ink, maxWidth: W - 60, align: 'center', lineHeight: 27 });
    k.label(`The one change · ${m.focus[0].name}`, X + W / 2, y + 22 + qh, k.c.muted, 7, 'center');
    y += qh + 44;
    k.line(X, y - 8, X + W, y - 8, { color: k.c.ink, width: 0.6 });
  }
  // two columns: plain words | photos
  const colW = (W - 24) / 2;
  let ly = y + 8;
  k.label('In plain words', X, ly, k.c.ink, 7.5);
  ly += 14;
  ly += k.text(m.plain || m.headline, X, ly, { size: 10.5, color: k.c.ink, maxWidth: colW, lineHeight: 15.5 });
  let ry = y + 8;
  if (imgs.length) {
    const two = imgs.slice(0, 2);
    const iw = (colW - 10) / two.length,
      ih = (iw * 4) / 3;
    two.forEach((img, i) => {
      k.image(img, X + colW + 24 + i * (iw + 10), ry, iw, ih);
      k.label(m.images[i].label, X + colW + 24 + i * (iw + 10), ry + ih + 5, k.c.ink, 6.5);
    });
    ry += ih + 20;
  }
  ry += strengthsList(k, t, m, X + colW + 24, ry + 4, colW) + 4;
  const f = new Flow(k, t, page);
  f.y = Math.max(ly, ry) + 22;
  const heading: Heading = (fl, n, title, note) => {
    k.text(title, fl.x, fl.y, { size: 20, font: k.f.display, color: k.c.ink });
    k.line(fl.x, fl.y + 26, fl.x + fl.w, fl.y + 26, { color: k.c.ink, width: 0.6 });
    fl.y += 34;
    if (note) fl.y += k.text(note, fl.x, fl.y, { size: 7.5, color: k.c.muted, maxWidth: fl.w }) + 6;
  };
  // the cover already shows the summary, the score and two key moments
  await body(f, m, imgs, { heading, metricCols: 2, panels: false, skip: imgs.length ? ['plain', 'score', 'photos', 'strengths'] : ['plain', 'score', 'strengths'] });
  footers(k, t, m);
}

// ---------------------------------------------------------------- 4. coach card
async function card(k: Kit, m: ReportModel) {
  const t = lightTheme(k, 'card', 'Coach card', k.c.paper, k.c.chalk);
  t.margin = 36;
  const imgs = await embedImages(k, m);
  const page = () => {
    k.addPage(t.bg);
    return 36;
  };
  k.addPage(t.bg);
  const X = t.margin,
    W = A4.w - t.margin * 2;
  // title strip
  k.rect(X, 32, W, 44, { fill: k.c.ink, radius: 10 });
  k.text(m.title, X + 14, 42, { size: 20, font: k.f.display, color: k.c.chalk, maxWidth: W * 0.55, maxLines: 1 });
  k.text(m.meta.slice(0, 3).join(' · '), X + W - 14, 47, { size: 7.5, font: k.f.mono, color: k.c.volt, align: 'right' });
  // tiles row: score | plain words
  const top = 88,
    tileH = 196,
    leftW = 186;
  k.rect(X, top, leftW, tileH, { fill: k.c.chalk, radius: 10 });
  k.label('Form score', X + 14, top + 12, k.c.muted, 7);
  if (m.score) {
    scoreRing(k, t, m.score.overall, X + leftW / 2, top + 72, 40);
    stateTag(k, t, scoreState(m.score.overall), scoreWord(m.score.overall), X + 14, top + 124);
    k.text(`Video quality: ${m.quality.overall}`, X + 14, top + 142, { size: 7.5, font: k.f.mono, color: k.c.muted });
    k.text(`Re-test in about ${m.retestWeeks} weeks`, X + 14, top + 156, { size: 7.5, font: k.f.mono, color: k.c.muted });
    k.text(`${m.meta[3]} · ${m.meta[4]}`, X + 14, top + 170, { size: 7.5, font: k.f.mono, color: k.c.muted });
  }
  const rx = X + leftW + 12,
    rw = W - leftW - 12;
  k.rect(rx, top, rw, tileH, { fill: k.c.volt, radius: 10 });
  k.label('In plain words', rx + 14, top + 12, k.c.ink, 7);
  k.text(m.plain || m.headline, rx + 14, top + 28, { size: 10, color: k.c.ink, maxWidth: rw - 28, lineHeight: 14.2, maxLines: 11 });
  // focus tile
  let y = top + tileH + 12;
  if (m.focus[0]) {
    const fh = 70;
    k.rect(X, y, W, fh, { fill: k.c.ink, radius: 10 });
    k.label(`First focus · ${m.focus[0].name}`, X + 14, y + 12, k.c.volt, 7);
    k.text(`“${m.focus[0].cue}”`, X + 14, y + 28, { size: 16, font: k.f.display, color: k.c.chalk, maxWidth: W - 28, maxLines: 2, lineHeight: 18 });
    y += fh + 12;
  }
  // photos tile
  if (imgs.length) {
    const ph = (((W - 28 - 20) / 3) * 4) / 3 + 50;
    k.rect(X, y, W, ph, { fill: k.c.chalk, radius: 10 });
    photoRow(k, { ...t, bg: k.c.chalk }, m, imgs, X + 14, y + 12, W - 28, { gap: 10 });
    y += ph + 12;
  }
  let strengthsShown = false;
  if (m.strengths.length) {
    const sh = 20 + m.strengths.reduce((a, s) => a + k.measure(s, { size: 8.5, maxWidth: W - 40, lineHeight: 12 }) + 3, 0);
    if (y + sh < A4.h - 60) {
      strengthsShown = true;
      k.rect(X, y, W, sh + 8, { stroke: k.c.line, width: 0.8, radius: 10 });
      strengthsList(k, t, m, X + 14, y + 10, W - 28);
      y += sh + 20;
    }
  }
  const f = new Flow(k, t, page);
  f.y = y + 6;
  const heading: Heading = (fl, n, title, note) => {
    const w = k.width(title.toUpperCase(), 7.5, k.f.bold, 0.9) + 20;
    k.rect(fl.x, fl.y, w, 17, { fill: k.c.volt, radius: 8.5 });
    k.label(title, fl.x + 10, fl.y + 4.5, k.c.ink, 7.5);
    fl.y += 26;
    if (note) fl.y += k.text(note, fl.x, fl.y, { size: 7.5, color: k.c.muted, maxWidth: fl.w }) + 6;
  };
  await body(f, m, imgs, { heading, metricCols: 2, panels: true, skip: strengthsShown ? ['plain', 'photos', 'score', 'strengths'] : ['plain', 'photos', 'score'] });
  footers(k, t, m);
}

// ---------------------------------------------------------------- 5. lanes
async function lanes(k: Kit, m: ReportModel) {
  const t = lightTheme(k, 'lanes', 'Lanes', k.c.chalk, k.c.paper);
  const imgs = await embedImages(k, m);
  const laneBand = (y0: number, h: number, n: number) => {
    k.rect(0, y0, A4.w, h, { fill: k.c.voltTint });
    for (let i = 0; i <= n; i++) k.line(0, y0 + (i * h) / n, A4.w, y0 + (i * h) / n, { color: k.c.paper, width: 1.6 });
  };
  const page = () => {
    k.addPage(t.bg);
    laneBand(0, 18, 3);
    return 44;
  };
  k.addPage(t.bg);
  const bandH = 190;
  laneBand(0, bandH, 6);
  for (let i = 0; i < 6; i++) k.text(String(i + 1), A4.w - 30, (i * bandH) / 6 + 6, { size: 18, font: k.f.display, color: k.c.paper });
  k.rect(t.margin - 14, 34, 360, 124, { fill: k.c.chalk, radius: 4 });
  k.label('Stridewise · lane report', t.margin, 46, k.c.muted, 7.5);
  k.text(m.title, t.margin, 62, { size: 34, font: k.f.display, color: k.c.ink, maxWidth: 330, lineHeight: 34 });
  k.text(m.meta.join(' · '), t.margin, 136, { size: 7.5, font: k.f.mono, color: k.c.muted, maxWidth: 330, maxLines: 1 });
  if (m.score) {
    const cx = A4.w - t.margin - 96;
    k.circle(cx, 96, 58, { fill: k.c.chalk });
    scoreRing(k, t, m.score.overall, cx, 96, 46);
  }
  const f = new Flow(k, t, page);
  f.y = bandH + 26;
  const heading: Heading = (fl, n, title, note) => {
    k.circle(fl.x + 9, fl.y + 8, 9, { fill: k.c.ink });
    k.text(String(n), fl.x + 9, fl.y + 1.5, { size: 10, font: k.f.display, color: k.c.volt, align: 'center' });
    k.label(`Lane ${n}`, fl.x + 26, fl.y - 1, k.c.muted, 6.5);
    k.text(title, fl.x + 26, fl.y + 7, { size: 12, font: k.f.bold, color: k.c.ink });
    fl.y += 28;
    if (note) fl.y += k.text(note, fl.x, fl.y, { size: 7.5, color: k.c.muted, maxWidth: fl.w }) + 6;
  };
  await body(f, m, imgs, { heading, metricCols: 1, panels: true });
  footers(k, t, m);
}

const BUILD: Record<TemplateId, (k: Kit, m: ReportModel) => Promise<void>> = { trackside, night, editorial, card, lanes };

export async function renderTemplate(id: TemplateId, m: ReportModel): Promise<Uint8Array> {
  const k = await Kit.create();
  k.doc.setTitle(`${m.title} · ${m.date}`);
  k.doc.setAuthor('Stridewise');
  k.doc.setSubject(`${m.what[0].toUpperCase()}${m.what.slice(1)} report`);
  k.doc.setCreator('Stridewise');
  await BUILD[id](k, m);
  return k.save();
}
