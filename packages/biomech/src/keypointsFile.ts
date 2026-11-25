/**
 * Compact keypoints file: what /lab downloads as a fixture and what the analyse flow can import
 * instead of a video. Also the format stored (gzipped) on the server.
 */
import type { Frame } from './keypoints';

export type KeypointsFile = {
  format: 'stridewise-keypoints';
  version: 1;
  width: number;
  height: number;
  /** per frame: [tMs, x0, y0, v0, x1, y1, v1, ...] (33 points), or [tMs] when no pose */
  frames: number[][];
  meta?: Record<string, string | number>;
};

const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function encodeKeypoints(frames: Frame[], width: number, height: number, meta?: KeypointsFile['meta']): KeypointsFile {
  return {
    format: 'stridewise-keypoints',
    version: 1,
    width,
    height,
    frames: frames.map((f) => {
      const row = [r1(f.tMs)];
      if (f.pts && f.pts.length === 33) for (const p of f.pts) row.push(r1(p.x), r1(p.y), r2(p.v));
      return row;
    }),
    ...(meta ? { meta } : {}),
  };
}

export function decodeKeypoints(file: unknown): { frames: Frame[]; width: number; height: number; meta?: KeypointsFile['meta'] } {
  const f = file as KeypointsFile;
  if (!f || f.format !== 'stridewise-keypoints' || !Array.isArray(f.frames)) throw new Error('Not a Stridewise keypoints file');
  const frames: Frame[] = f.frames.map((row) => {
    const pts = [];
    if (row.length >= 1 + 33 * 3) for (let j = 0; j < 33; j++) pts.push({ x: row[1 + 3 * j], y: row[2 + 3 * j], v: row[3 + 3 * j] });
    return { tMs: row[0], pts };
  });
  return { frames, width: f.width, height: f.height, meta: f.meta };
}
