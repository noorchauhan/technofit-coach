import { describe, expect, it } from 'vitest';
import { ZoomTracker, motionBox, type Box, type Grey } from '../src/engine/zoom';

const W = 1920,
  H = 1080,
  k = 6;
/** A grainy still background with moving people painted on it as bright blocks (frame pixels). */
function scene(people: Box[], shiftPx = 0): Grey {
  const w = W / k,
    h = H / k;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = 60 + (((x + shiftPx) * 7919 + y * 104729) % 97);
  for (const p of people) for (let y = p.y / k; y < (p.y + p.h) / k; y++) for (let x = p.x / k; x < (p.x + p.w) / k; x++) if (x >= 0 && x < w) data[Math.floor(y) * w + Math.floor(x)] = 235;
  return { data, w, h };
}
const runner = (i: number): Box => ({ x: 20 + i * 18, y: 600, w: 60, h: 170 });
const inside = (b: Box, r: Box) => b.x >= r.x && b.x + b.w <= r.x + r.w && b.y >= r.y && b.y + b.h <= r.y + r.h;

describe('motionBox', () => {
  it('finds what moved and ignores the still background', () => {
    const m = motionBox(scene([runner(10)]), scene([runner(15)]));
    expect(m.box!.x * k).toBeGreaterThan(150);
    expect(m.box!.x * k).toBeLessThan(330);
    expect(m.changed).toBeLessThan(0.05);
    expect(motionBox(scene([]), scene([])).box).toBeNull();
  });
});

describe('ZoomTracker', () => {
  it('locks on to a small runner and keeps the whole body in a small square', () => {
    const z = new ZoomTracker(W, H);
    for (let i = 0; i < 90; i++) {
      const r = z.look(i * 16.7, scene([runner(i)]));
      if (i > 12) {
        expect(r.w).toBeLessThan(0.55 * H);
        expect(inside(runner(i), r), `frame ${i}`).toBe(true);
      }
      z.found(i * 16.7, r.w < W ? runner(i) : null, r);
    }
    expect(z.cameraMoved).toBe(false);
  });
  it('leaves an official standing by the pit for the athlete who runs in', () => {
    const z = new ZoomTracker(W, H);
    const official: Box = { x: 1500, y: 560, w: 70, h: 200 };
    let r: Box = { x: 0, y: 0, w: W, h: H };
    for (let i = 0; i < 120; i++) {
      const j = i - 40;
      const people = j >= 0 ? [official, runner(j)] : [official];
      r = z.look(i * 16.7, scene(people));
      const target = j >= 0 && inside(runner(j), r) && r.w < W ? runner(j) : inside(official, r) ? official : null;
      z.found(i * 16.7, target, r);
    }
    expect(inside(runner(79), r)).toBe(true);
  });
  it('comes back to the athlete after watching a bystander they ran past', () => {
    const z = new ZoomTracker(W, H);
    const official: Box = { x: 760, y: 560, w: 70, h: 200 };
    let missedAfter = 0;
    for (let i = 0; i < 95; i++) {
      const r = z.look(i * 16.7, scene([official, runner(i)]));
      // the pose model picks the official for as long as they are in the square, from the moment the two overlap
      const target = i >= 41 && inside(official, r) ? official : inside(runner(i), r) && r.w < W ? runner(i) : null;
      z.found(i * 16.7, target, r);
      if (i > 75 && !inside(runner(i), r)) missedAfter++;
    }
    expect(missedAfter).toBe(0);
  });
  it('keeps the athlete through a few missed frames', () => {
    const z = new ZoomTracker(W, H);
    for (let i = 0; i < 90; i++) {
      const r = z.look(i * 16.7, scene([runner(i)]));
      if (i > 60) expect(inside(runner(i), r)).toBe(true);
      z.found(i * 16.7, r.w < W && !(i > 50 && i < 58) ? runner(i) : null, r);
    }
  });
  it('notices a phone that was panned', () => {
    const z = new ZoomTracker(W, H);
    for (let i = 0; i < 40; i++) z.look(i * 16.7, scene([], i * 3));
    expect(z.cameraMoved).toBe(true);
  });
});
