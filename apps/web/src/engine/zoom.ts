/**
 * Follows one small, far-away athlete. For a jump the phone stands still and well back, so the athlete fills only
 * a tenth of the picture and the pose model, which shrinks every picture, would miss them. What moves against the
 * still background shows where they are; from then on the last pose says where to look next. The caller crops
 * that square out of the frame at full detail. Pure logic, no DOM: tested in test/zoom.test.ts.
 */
export type Box = { x: number; y: number; w: number; h: number };
/** A small greyscale copy of a frame. */
export type Grey = { data: Uint8Array; w: number; h: number };

const CELL = 6;

/** The biggest patch that changed between two frames, in pixels of the small copy, and how much changed at all. */
export function motionBox(a: Grey, b: Grey): { box: Box | null; changed: number } {
  const cw = Math.floor(b.w / CELL),
    ch = Math.floor(b.h / CELL);
  const on = new Uint8Array(cw * ch);
  let count = 0;
  for (let cy = 0; cy < ch; cy++)
    for (let cx = 0; cx < cw; cx++) {
      let n = 0;
      for (let y = cy * CELL; y < (cy + 1) * CELL; y++) for (let x = cx * CELL; x < (cx + 1) * CELL; x++) if (Math.abs(a.data[y * b.w + x] - b.data[y * b.w + x]) > 20) n++;
      if (n >= CELL * CELL * 0.15) {
        on[cy * cw + cx] = 1;
        count++;
      }
    }
  const changed = count / Math.max(1, cw * ch);
  let best: Box | null = null,
    bestN = 1; // a single cell is noise
  const stack: number[] = [];
  for (let i = 0; i < on.length; i++) {
    if (on[i] !== 1) continue;
    let n = 0,
      x0 = cw,
      x1 = 0,
      y0 = ch,
      y1 = 0;
    stack.push(i);
    on[i] = 2;
    while (stack.length) {
      const k = stack.pop()!;
      const x = k % cw,
        y = (k - x) / cw;
      n++;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      // two cells of reach joins a head, trunk and foot that moved with a gap between them
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx,
            ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
          const j = ny * cw + nx;
          if (on[j] === 1) {
            on[j] = 2;
            stack.push(j);
          }
        }
    }
    if (n > bestN) {
      bestN = n;
      best = { x: x0 * CELL, y: y0 * CELL, w: (x1 - x0 + 1) * CELL, h: (y1 - y0 + 1) * CELL };
    }
  }
  return { box: best, changed };
}

type Seen = { tMs: number; cx: number; cy: number };
const LOOK_BACK_MS = 80;

export class ZoomTracker {
  private box: { cx: number; cy: number; size: number } | null = null;
  private trail: Seen[] = [];
  private from: Seen | null = null;
  /** has run far enough to be the jumper, not an official standing by the pit */
  private sure = false;
  /** 1 running to the right, -1 to the left */
  private way = 0;
  private missed = 0;
  private greys: { tMs: number; g: Grey }[] = [];
  private shaken = 0;
  private looked = 0;

  constructor(
    private W: number,
    private H: number,
  ) {}

  /** True when most of the background kept changing: the phone was moved or panned. */
  get cameraMoved() {
    return this.looked >= 8 && this.shaken / this.looked > 0.4;
  }

  /** The square to search in this frame, in frame pixels; the whole frame when nothing is known. */
  look(tMs: number, g: Grey): Box {
    let old: Grey | null = null;
    for (const p of this.greys) if (tMs - p.tMs >= LOOK_BACK_MS * 0.6) old = p.g;
    this.greys.push({ tMs, g });
    while (this.greys.length > 1 && tMs - this.greys[0].tMs > LOOK_BACK_MS * 1.6) this.greys.shift();
    let motion: Box | null = null;
    if (old) {
      const m = motionBox(old, g);
      this.looked++;
      if (m.changed > 0.35) this.shaken++;
      else if (m.box) {
        const k = this.W / g.w;
        motion = { x: m.box.x * k, y: m.box.y * k, w: m.box.w * k, h: m.box.h * k };
      }
    }
    if (this.box && motion && this.stuck(tMs)) {
      // locked on someone standing while something else moves: follow the movement. Once the athlete was seen
      // running, only movement further along their way counts: they have run past the person now being watched.
      const ahead = motion.x + motion.w / 2 - this.box.cx;
      if (Math.abs(ahead) > 0.6 * this.box.size && motion.h > 0.3 * this.box.size && (!this.sure || ahead * this.way > 0)) this.lose();
    }
    if (this.box && this.missed > 12) this.lose();
    if (this.box) {
      const v = this.speed();
      const last = this.trail[this.trail.length - 1];
      const dt = last ? Math.min(120, tMs - last.tMs) : 0;
      return this.square(this.box.cx + v.x * dt, this.box.cy + v.y * dt, 2.3 * this.box.size * (1 + 0.06 * this.missed));
    }
    if (motion && motion.h > 0.03 * this.H) return this.square(motion.x + motion.w / 2, motion.y + motion.h / 2, 2.2 * Math.max(motion.h, motion.w));
    return { x: 0, y: 0, w: this.W, h: this.H };
  }

  /** What the pose model found in that square (body box in frame pixels), or null. Returns false when it is not our athlete. */
  found(tMs: number, body: Box | null, region: Box): boolean {
    const zoomed = region.w < this.W * 0.98 || region.h < this.H * 0.98;
    const cx = body ? body.x + body.w / 2 : 0,
      cy = body ? body.y + body.h / 2 : 0;
    const off = body && this.box ? Math.hypot(cx - (region.x + region.w / 2), cy - (region.y + region.h / 2)) > (this.sure ? (0.45 + 0.05 * this.missed) * this.box.size : 0.36 * region.w) : false;
    if (!body || (zoomed && body.h < 0.12 * region.h) || off) {
      this.missed++;
      return false;
    }
    this.missed = 0;
    const size = Math.max(body.h, body.w);
    // the body folds in the air and at landing: shrink the search square slowly
    this.box = { cx, cy, size: this.box ? Math.max(size, this.box.size * 0.985) : size };
    const seen = { tMs, cx, cy };
    this.from ??= seen;
    if (!this.sure && Math.abs(cx - this.from.cx) > 2.2 * this.box.size) {
      this.sure = true;
      this.way = Math.sign(cx - this.from.cx);
    }
    this.trail.push(seen);
    while (this.trail.length > 2 && tMs - this.trail[0].tMs > 400) this.trail.shift();
    return true;
  }

  private stuck(tMs: number) {
    const a = this.trail[0],
      b = this.trail[this.trail.length - 1];
    return !!a && !!b && tMs - a.tMs >= 250 && Math.abs(b.cx - a.cx) < 0.15 * this.box!.size;
  }

  private speed() {
    const b = this.trail[this.trail.length - 1];
    const a = [...this.trail].reverse().find((p) => b && b.tMs - p.tMs >= 60);
    return a && b ? { x: (b.cx - a.cx) / (b.tMs - a.tMs), y: (b.cy - a.cy) / (b.tMs - a.tMs) } : { x: 0, y: 0 };
  }

  private lose() {
    this.box = null;
    this.trail = [];
    this.from = null;
    this.missed = 0;
  }

  private square(cx: number, cy: number, side: number): Box {
    const s = Math.round(Math.min(this.W, this.H, Math.max(side, 0.14 * this.H, 96)));
    return { x: Math.round(Math.min(Math.max(cx - s / 2, 0), this.W - s)), y: Math.round(Math.min(Math.max(cy - s / 2, 0), this.H - s)), w: s, h: s };
  }
}
