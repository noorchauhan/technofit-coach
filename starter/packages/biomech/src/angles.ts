import type { Pt } from './keypoints';

const DEG = 180 / Math.PI;

/** Interior angle at b, in degrees, 0..180. */
export function jointAngle(a: Pt, b: Pt, c: Pt): number {
  const d = Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)) * DEG;
  return d > 180 ? 360 - d : d;
}

/** 0 = straight leg. */
export const kneeFlexion = (hip: Pt, knee: Pt, ankle: Pt) => 180 - jointAngle(hip, knee, ankle);

/** Degrees forward of vertical. Runner must already face +x. */
export const trunkLean = (midHip: Pt, midShoulder: Pt) =>
  Math.atan2(midShoulder.x - midHip.x, midHip.y - midShoulder.y) * DEG;

/** Shank (knee->ankle) forward of vertical; positive = foot ahead of knee. Runner faces +x. */
export const shankAngle = (knee: Pt, ankle: Pt) => Math.atan2(ankle.x - knee.x, ankle.y - knee.y) * DEG;

/** Positive = heel lower than toe (rearfoot strike). groundSlopeDeg corrects for camera tilt. */
export const footStrikeAngle = (heel: Pt, toe: Pt, groundSlopeDeg = 0) =>
  Math.atan2(heel.y - toe.y, Math.abs(toe.x - heel.x)) * DEG - groundSlopeDeg;

/** Tilt of a segment against horizontal, degrees; positive = b lower than a (y down). */
export const tilt = (a: Pt, b: Pt) => Math.atan2(b.y - a.y, Math.abs(b.x - a.x)) * DEG;
