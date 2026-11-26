/**
 * A small layout kit over pdf-lib for the report PDF. Real vector pages: embedded fonts, crisp shapes
 * and charts, nothing rasterised except the keyframe photos.
 *
 * Coordinates are top-left based in points (A4 = 595.28 × 841.89), converted to PDF's bottom-left
 * origin at draw time. Colours come from the design tokens (design/tokens.css), read at runtime.
 */
import { LineCapStyle, PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import plexRegular from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff?url';
import plexBold from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff?url';
import barlow from '@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff?url';
import plexMono from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff?url';
import { token } from '../lib/draw';
import { woffToSfnt } from './woff';

export const A4 = { w: 595.28, h: 841.89 };

export type Fonts = { sans: PDFFont; bold: PDFFont; display: PDFFont; mono: PDFFont };

/** Token colours as pdf-lib RGB. */
export type Palette = {
  chalk: RGB;
  paper: RGB;
  ink: RGB;
  muted: RGB;
  line: RGB;
  volt: RGB;
  voltTint: RGB;
  within: RGB;
  close: RGB;
  outside: RGB;
};

function hex(h: string, fallback: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim()) ?? /^#?([0-9a-f]{6})$/i.exec(fallback)!;
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export function readPalette(): Palette {
  // the fallbacks only apply outside a browser (tests); in the app every value comes from tokens.css
  const t = (name: string, fb: string) => hex(token(name, fb), fb);
  return {
    chalk: t('--chalk', '#F5F3EC'),
    paper: t('--paper', '#FFFFFF'),
    ink: t('--ink', '#121815'),
    muted: t('--ink-muted', '#55605A'),
    line: t('--line', '#D9D5C8'),
    volt: t('--volt', '#C8F03C'),
    voltTint: t('--volt-tint', '#E7EFC9'),
    within: t('--within', '#1A8F7A'),
    close: t('--close', '#B97A00'),
    outside: t('--outside', '#A8201A'),
  };
}

/** Mix two colours: t = 0 gives a, 1 gives b. Used for tints on dark and light pages. */
export function mix(a: RGB, b: RGB, t: number): RGB {
  return rgb(a.red + (b.red - a.red) * t, a.green + (b.green - a.green) * t, a.blue + (b.blue - a.blue) * t);
}

/**
 * The embedded fonts carry the Latin subset only. Map the few characters outside it and drop anything else,
 * so a stray symbol in AI text can never break the export.
 */
export function clean(s: string): string {
  return (
    s
      .replace(/\u2192/g, ' to ')
      .replace(/\u2190/g, ' from ')
      .replace(/[\u00A0\u2009\u202F]/g, ' ')
      // keep only what the Latin subset covers (Basic Latin, Latin-1, general punctuation, a few symbols)
      // eslint-disable-next-line no-control-regex
      .replace(/[^\u0000-\u00FF\u0131\u0152\u0153\u02C6\u02DA\u02DC\u2000-\u206F\u20AC\u2122\u2191\u2193\u2212\u2215]/g, '')
      .replace(/ {2,}/g, ' ')
  );
}

type TextOpts = { size: number; font?: PDFFont; color?: RGB; lineHeight?: number; maxWidth?: number; align?: 'left' | 'center' | 'right'; tracking?: number; maxLines?: number; opacity?: number };

export class Kit {
  page!: PDFPage;
  pages: PDFPage[] = [];
  constructor(
    public doc: PDFDocument,
    public f: Fonts,
    public c: Palette,
  ) {}

  static async create(): Promise<Kit> {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const load = async (url: string) => woffToSfnt(new Uint8Array(await (await fetch(url)).arrayBuffer()));
    const [a, b, d, m] = await Promise.all([load(plexRegular), load(plexBold), load(barlow), load(plexMono)]);
    const f: Fonts = {
      sans: await doc.embedFont(a, { subset: true }),
      bold: await doc.embedFont(b, { subset: true }),
      display: await doc.embedFont(d, { subset: true }),
      mono: await doc.embedFont(m, { subset: true }),
    };
    return new Kit(doc, f, readPalette());
  }

  addPage(bg?: RGB) {
    this.page = this.doc.addPage([A4.w, A4.h]);
    this.pages.push(this.page);
    if (bg) this.rect(0, 0, A4.w, A4.h, { fill: bg });
    return this.page;
  }

  private Y(y: number) {
    return A4.h - y;
  }

  // ---------- shapes ----------
  rect(x: number, y: number, w: number, h: number, o: { fill?: RGB; stroke?: RGB; width?: number; opacity?: number; radius?: number; dash?: number[] }) {
    if (o.radius) return this.rrect(x, y, w, h, o.radius, o);
    this.page.drawRectangle({
      x,
      y: this.Y(y + h),
      width: w,
      height: h,
      color: o.fill,
      borderColor: o.stroke,
      borderWidth: o.stroke ? (o.width ?? 1) : 0,
      opacity: o.opacity,
      borderOpacity: o.opacity,
      borderDashArray: o.dash,
    });
  }

  rrect(x: number, y: number, w: number, h: number, r: number, o: { fill?: RGB; stroke?: RGB; width?: number; opacity?: number }) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    const k = 0.5523 * r; // cubic approximation of a quarter circle
    const p = [
      `M ${r} 0`,
      `L ${w - r} 0`,
      `C ${w - r + k} 0 ${w} ${r - k} ${w} ${r}`,
      `L ${w} ${h - r}`,
      `C ${w} ${h - r + k} ${w - r + k} ${h} ${w - r} ${h}`,
      `L ${r} ${h}`,
      `C ${r - k} ${h} 0 ${h - r + k} 0 ${h - r}`,
      `L 0 ${r}`,
      `C 0 ${r - k} ${r - k} 0 ${r} 0`,
      'Z',
    ].join(' ');
    this.page.drawSvgPath(p, {
      x,
      y: this.Y(y),
      color: o.fill,
      borderColor: o.stroke,
      borderWidth: o.stroke ? (o.width ?? 1) : 0,
      opacity: o.opacity,
      borderOpacity: o.opacity,
    });
  }

  line(x1: number, y1: number, x2: number, y2: number, o: { color: RGB; width?: number; dash?: number[]; opacity?: number }) {
    this.page.drawLine({ start: { x: x1, y: this.Y(y1) }, end: { x: x2, y: this.Y(y2) }, color: o.color, thickness: o.width ?? 1, dashArray: o.dash, opacity: o.opacity, lineCap: LineCapStyle.Round });
  }

  circle(x: number, y: number, r: number, o: { fill?: RGB; stroke?: RGB; width?: number; opacity?: number }) {
    this.page.drawCircle({ x, y: this.Y(y), size: r, color: o.fill, borderColor: o.stroke, borderWidth: o.stroke ? (o.width ?? 1) : 0, opacity: o.opacity, borderOpacity: o.opacity });
  }

  /** Open polyline (stroke only). */
  polyline(pts: { x: number; y: number }[], o: { color: RGB; width?: number; dash?: number[]; opacity?: number }) {
    if (pts.length < 2) return;
    const x0 = pts[0].x,
      y0 = pts[0].y;
    const d = pts.map((p, i) => `${i ? 'L' : 'M'} ${(p.x - x0).toFixed(2)} ${(p.y - y0).toFixed(2)}`).join(' ');
    this.page.drawSvgPath(d, { x: x0, y: this.Y(y0), borderColor: o.color, borderWidth: o.width ?? 1, borderDashArray: o.dash, borderOpacity: o.opacity, borderLineCap: LineCapStyle.Round });
  }

  image(img: PDFImage, x: number, y: number, w: number, h: number, opacity?: number) {
    this.page.drawImage(img, { x, y: this.Y(y + h), width: w, height: h, opacity });
  }

  // ---------- text ----------
  width(s: string, size: number, font = this.f.sans, tracking = 0) {
    const t = clean(s);
    return font.widthOfTextAtSize(t, size) + tracking * Math.max(0, t.length - 1);
  }

  wrap(s: string, size: number, maxWidth: number, font = this.f.sans): string[] {
    const out: string[] = [];
    for (const para of clean(s).split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) <= maxWidth || !line) line = next;
        else {
          out.push(line);
          line = word;
        }
      }
      out.push(line);
    }
    return out;
  }

  /** Draws text with its top at y. Returns the height used. */
  text(s: string, x: number, y: number, o: TextOpts): number {
    const font = o.font ?? this.f.sans;
    const lh = o.lineHeight ?? o.size * 1.4;
    let lines = o.maxWidth ? this.wrap(s, o.size, o.maxWidth, font) : [clean(s)];
    if (o.maxLines && lines.length > o.maxLines) {
      lines = lines.slice(0, o.maxLines);
      lines[lines.length - 1] = lines[lines.length - 1].replace(/\s*\S*$/, '') + '…';
    }
    lines.forEach((ln, i) => {
      const w = this.width(ln, o.size, font, o.tracking);
      const dx = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0;
      const baseline = y + i * lh + o.size * 0.8 + (lh - o.size * 1.2) / 2;
      if (o.tracking) {
        let cx = x + dx;
        for (const ch of ln) {
          this.page.drawText(ch, { x: cx, y: this.Y(baseline), size: o.size, font, color: o.color ?? this.c.ink, opacity: o.opacity });
          cx += font.widthOfTextAtSize(ch, o.size) + o.tracking;
        }
      } else this.page.drawText(ln, { x: x + dx, y: this.Y(baseline), size: o.size, font, color: o.color ?? this.c.ink, opacity: o.opacity });
    });
    return lines.length * lh;
  }

  /** Height a block of text would take, without drawing it. */
  measure(s: string, o: TextOpts): number {
    const lines = o.maxWidth ? this.wrap(s, o.size, o.maxWidth, o.font ?? this.f.sans) : [s];
    return Math.min(lines.length, o.maxLines ?? Infinity) * (o.lineHeight ?? o.size * 1.4);
  }

  /** Small caps label: uppercase, tracked. */
  label(s: string, x: number, y: number, color: RGB, size = 7.5, align: 'left' | 'right' | 'center' = 'left') {
    return this.text(s.toUpperCase(), x, y, { size, font: this.f.bold, color, tracking: size * 0.12, align });
  }

  async save(): Promise<Uint8Array> {
    return this.doc.save();
  }
}
