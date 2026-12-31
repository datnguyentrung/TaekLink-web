// Elbow and knee angles read two ways. MediaPipe depth is noisy and bends straight limbs in 3D, while a limb that is straight
// in reality is always straight on the picture: it is bent only when both readings say so.
import type { Run } from './skeleton';
import { jointAngle, median } from './geometry';
import type { Vec3 } from './types';

export type LimbJoint = 'elbowL' | 'elbowR' | 'kneeL' | 'kneeR';
export interface LimbAngles { a3: number; /** Picture angle; null without 2D landmarks. */ a2: number | null; straight: number; bent: number; /** Lowest visibility of the three joints. */ vis: number }

const INDEX: Record<LimbJoint, [number, number, number]> = { elbowL: [11, 13, 15], elbowR: [12, 14, 16], kneeL: [23, 25, 27], kneeR: [24, 26, 28] };
const AVATAR_JOINTS = { elbowL: ['shoulderL', 'elbowL', 'wristL'], elbowR: ['shoulderR', 'elbowR', 'wristR'], kneeL: ['hipL', 'kneeL', 'ankleL'], kneeR: ['hipR', 'kneeR', 'ankleR'] } as const;

/** Below this a joint is guessed by the model, not seen. */
export const MIN_VIS = 0.5;

export function limbAngles(r: Run, k: number, limb: LimbJoint): LimbAngles {
  const [a, b, c] = INDEX[limb], w = r.world?.[k], i = r.image?.[k];
  const P = (n: number): Vec3 => ({ x: w![n * 4], y: w![n * 4 + 1], z: w![n * 4 + 2] });
  const I = (n: number): Vec3 => ({ x: i![n * 3], y: i![n * 3 + 1], z: 0 });
  const [ja, jb, jc] = AVATAR_JOINTS[limb], j = r.joints[k];
  const a3 = w ? jointAngle(P(a), P(b), P(c)) : jointAngle(j[ja], j[jb], j[jc]);
  const a2 = i?.length ? jointAngle(I(a), I(b), I(c)) : null;
  return { a3, a2, straight: Math.max(a3, a2 ?? a3), bent: Math.min(a3, a2 ?? a3), vis: w ? Math.min(w[a * 4 + 3], w[b * 4 + 3], w[c * 4 + 3]) : 1 };
}

/** Number to print on the picture: a nearly straight limb takes the straighter reading, a clearly bent one stays 3D. */
export function shownAngle(r: Run, k: number, limb: LimbJoint): number {
  const x = limbAngles(r, k, limb);
  return Math.round(x.a3 > 135 ? x.straight : x.a3);
}

/** Visibility of one landmark at frame k (1 when the run carries no world landmarks). */
export const seenAt = (r: Run, k: number, landmark: number) => r.world?.[k]?.[landmark * 4 + 3] ?? 1;

/** Shoulder width over torso length on the picture above which the athlete is not side-on (front or back view ≈ 0.65). */
const SIDE_ON_MAX = 0.5;

/**
 * Whether the picture agrees that frames k0..k1 show the athlete from the side, so that lengths in depth can be read. The
 * world yaw alone is off by tens of degrees when the back is turned. True when there are no picture landmarks.
 */
export function sideOn(r: Run, k0: number, k1: number): boolean {
  const widths: number[] = [];
  for (let k = k0; k <= k1; k++) {
    const p = r.image?.[k];
    if (p?.length) widths.push(Math.hypot(p[33] - p[36], p[34] - p[37]) / Math.max(1e-6, Math.hypot(p[33] + p[36] - p[69] - p[72], p[34] + p[37] - p[70] - p[73]) / 2));
  }
  return !widths.length || median(widths) <= SIDE_ON_MAX;
}

/**
 * How far the rear foot is turned away from the front one (deg), read from the picture over frames k0..k1: seen from the
 * side, a foot turned towards the camera looks shorter. null unless the front foot is seen side-on and the feet apart.
 * Rough (pose points drift on the feet), so only fit for a suggestion.
 */
export function rearToeTurn(r: Run, k0: number, k1: number): number | null {
  const frames = (r.image?.slice(k0, k1 + 1) ?? []).filter((p) => p?.length);
  if (frames.length < 3) return null;
  const mid = (f: (p: number[]) => number) => median(frames.map(f));
  const [a, b] = ([[29, 31, 27], [30, 32, 28]] as const).map(([heel, toe, ankle]) => ({
    dx: mid((p) => p[toe * 3] - p[heel * 3]), dy: mid((p) => p[toe * 3 + 1] - p[heel * 3 + 1]),
    x: mid((p) => p[ankle * 3]), vis: mid((p) => Math.min(p[heel * 3 + 2], p[toe * 3 + 2])),
  }));
  const [front, rear] = Math.abs(a.dx) >= Math.abs(b.dx) ? [a, b] : [b, a];
  const sideways = Math.abs(front.dx) >= 0.012 && Math.abs(front.dy) < 0.3 * Math.abs(front.dx);
  const apart = Math.abs(front.x - rear.x) >= 0.017 && Math.sign(front.x - rear.x) === Math.sign(front.dx);
  if (!sideways || !apart || front.vis < 0.7 || rear.vis < 0.7) return null;
  return (Math.acos(Math.min(1, Math.abs(rear.dx / front.dx))) * 180) / Math.PI;
}
