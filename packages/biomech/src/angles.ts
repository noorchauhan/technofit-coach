/**
 * Angles in the normalised frame produced by normalise.ts: x forward (runner faces +x), y up (height above ground).
 * Inputs are { x, y } points; visibility is ignored here.
 */
type P = { x: number; y: number };

const DEG = 180 / Math.PI;

/** Interior angle at b, in degrees, 0..180. Convention-independent. */
export function jointAngle(a: P, b: P, c: P): number {
  const d = Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)) * DEG;
  return d > 180 ? 360 - d : d;
}

/** 0 = straight leg. */
export const kneeFlexion = (hip: P, knee: P, ankle: P) => 180 - jointAngle(hip, knee, ankle);

/** Trunk (midHip -> midShoulder) forward of vertical, degrees. Positive = leaning forward. */
export const trunkLean = (midHip: P, midShoulder: P) => Math.atan2(midShoulder.x - midHip.x, midShoulder.y - midHip.y) * DEG;

/** Shank (knee -> ankle) forward of vertical, degrees. Positive = ankle ahead of knee (reaching). */
export const shankAngle = (knee: P, ankle: P) => Math.atan2(ankle.x - knee.x, knee.y - ankle.y) * DEG;

/** Heel -> toe line against the (levelled) ground. Positive = heel lower than toe. */
export const footAngle = (heel: P, toe: P) => Math.atan2(toe.y - heel.y, Math.abs(toe.x - heel.x)) * DEG;

/**
 * Thigh (hip -> knee) behind the trunk line (midShoulder -> midHip, extended downward), degrees.
 * Positive = knee behind the trunk line (hip extension).
 */
export function hipExtension(midShoulder: P, midHip: P, knee: P): number {
  const down = Math.atan2(midHip.x - midShoulder.x, midShoulder.y - midHip.y); // trunk line angle from vertical (forward +)
  const thigh = Math.atan2(knee.x - midHip.x, midHip.y - knee.y); // thigh angle from vertical (forward +)
  return (down - thigh) * DEG;
}

/** Tilt of the line a -> b against horizontal, degrees. Positive = b lower than a. */
export const tilt = (a: P, b: P) => Math.atan2(a.y - b.y, Math.abs(b.x - a.x)) * DEG;
