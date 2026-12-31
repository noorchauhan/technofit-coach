/** A close view of a small athlete: which part of the frame to show, and how to move points into it. */
import type { Pt } from '@stridewise/biomech';
import type { Box } from '../engine/zoom';

/** The part of the frame around the body, `aspect` wide to high, kept inside the frame. Null when there is no body. */
export function closeUp(pts: Pt[] | null | undefined, W: number, H: number, aspect = 16 / 9, room = 1.9): Box | null {
  const ok = (pts ?? []).filter((p) => p && p.v >= 0.3 && Number.isFinite(p.x + p.y));
  if (ok.length < 6) return null;
  const x0 = Math.min(...ok.map((p) => p.x)),
    x1 = Math.max(...ok.map((p) => p.x)),
    y0 = Math.min(...ok.map((p) => p.y)),
    y1 = Math.max(...ok.map((p) => p.y));
  let h = Math.max((y1 - y0) * room, ((x1 - x0) * 1.5) / aspect, H * 0.12);
  h = Math.min(h, H, W / aspect);
  const w = h * aspect;
  return { x: Math.min(Math.max((x0 + x1) / 2 - w / 2, 0), W - w), y: Math.min(Math.max((y0 + y1) / 2 - h / 2, 0), H - h), w, h };
}

export const intoView = (pts: Pt[] | null | undefined, r: Box, k: number) => pts?.map((p) => (p ? { ...p, x: (p.x - r.x) * k, y: (p.y - r.y) * k } : p));
