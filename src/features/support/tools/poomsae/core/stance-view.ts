// Lower-body view used only for stance recognition. The avatar retarget (skeleton.ts) pulls the heading toward the foot
// line, which shortens and rotates real stances, so stances are measured from the smoothed world landmarks instead.
import { STRIDE } from './types';
import type { Vec3 } from './types';
import { AVATAR } from './skeleton';
import type { Run } from './skeleton';
import { FOOT } from './stance';
import type { PoseJoints } from './stance';
import { estimateGroundPlane, resolveFootUnit } from './stance-measurement';
import type { AthleteCalibration, FootUnitEstimate, GroundPlane } from './stance-measurement';
import { butterworthZeroPhase, medianFilter } from './smoothing';
import { median } from './geometry';

export interface StanceView {
  /** Body frame (x lateral, y up from the lower ankle, z forward), leg length normalised to the avatar's. */
  joints: PoseJoints[];
  /** Facing yaw per frame (rad), from the trunk and, when they agree with it, the direction the feet point. */
  heading: number[];
  /** Athlete foot length (L) in the same avatar-metre scale as `joints`. */
  footUnit: number;
  /** Full Adaptive Foot Unit estimate with source, confidence, and diagnostics. */
  footUnitInfo: FootUnitEstimate;
  /** Hip-invariant ground plane estimate derived from within-frame floor contacts. */
  groundPlane: GroundPlane;
}

const IDX = { shL: 11, shR: 12, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28, heelL: 29, heelR: 30, toeL: 31, toeR: 32 } as const;

const P = (f: number[], i: number): Vec3 => ({ x: f[i * STRIDE], y: -f[i * STRIDE + 1], z: -f[i * STRIDE + 2] });
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Factor from the athlete's metres to the avatar's, by leg length: one per athlete, so measures do not depend on body size. */
export function legScale(world: number[][]): number {
  const leg = median(world.map((f) =>
    (dist(P(f, IDX.hipL), P(f, IDX.kneeL)) + dist(P(f, IDX.kneeL), P(f, IDX.ankleL)) + dist(P(f, IDX.hipR), P(f, IDX.kneeR)) + dist(P(f, IDX.kneeR), P(f, IDX.ankleR))) / 2));
  return leg > 0.3 ? (AVATAR.thigh + AVATAR.shin) / leg : 1;
}

export function stanceView(r: Run, calibration?: AthleteCalibration, liftedMask?: boolean[]): StanceView {
  const defaultFootInfo = resolveFootUnit({ world: undefined, scale: 1, calibration });
  const defaultGround = estimateGroundPlane(undefined);
  if (!r.world) return { joints: r.joints, heading: r.heading, footUnit: defaultFootInfo.footUnit ?? FOOT, footUnitInfo: defaultFootInfo, groundPlane: defaultGround };
  const unit2 = (x: number, z: number): [number, number] => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  const scale = legScale(r.world);
  const footUnitInfo = resolveFootUnit({ world: r.world, image: r.image, scale, liftedMask, calibration });
  const groundPlane = estimateGroundPlane(r.world, liftedMask);
  const footUnit = footUnitInfo.footUnit;

  const raw: number[] = [];
  for (const f of r.world) {
    const hl = P(f, IDX.hipL), hr = P(f, IDX.hipR);
    // trunk facing from hips and shoulders together: either line alone swings badly when seen from the side or behind
    const sl = P(f, IDX.shL), sr = P(f, IDX.shR);
    const h = unit2(hl.x - hr.x, hl.z - hr.z), w = unit2(sl.x - sr.x, sl.z - sr.z);
    const trunk = unit2(-(h[1] + w[1]), h[0] + w[0]);
    const toeL = P(f, IDX.toeL), heelL = P(f, IDX.heelL), toeR = P(f, IDX.toeR), heelR = P(f, IDX.heelR);
    const feet = unit2(toeL.x - heelL.x + toeR.x - heelR.x, toeL.z - heelL.z + toeR.z - heelR.z);
    const agree = trunk[0] * feet[0] + trunk[1] * feet[1] > 0.5; // within 60 degrees
    const yaw = Math.atan2(trunk[0] + (agree ? feet[0] : 0), trunk[1] + (agree ? feet[1] : 0));
    const prev = raw.length ? raw[raw.length - 1] : yaw;
    raw.push(prev + Math.atan2(Math.sin(yaw - prev), Math.cos(yaw - prev)));
  }
  const heading = butterworthZeroPhase(medianFilter(raw, Math.max(1, Math.round(r.rate * 0.15))), r.rate, 2.5);

  const joints = r.world.map((f, i): PoseJoints => {
    const c = Math.cos(heading[i]), s = Math.sin(heading[i]);
    const hl = P(f, IDX.hipL), hr = P(f, IDX.hipR);
    const origin = { x: (hl.x + hr.x) / 2, y: (hl.y + hr.y) / 2, z: (hl.z + hr.z) / 2 };
    const height = (origin.y - Math.min(P(f, IDX.ankleL).y, P(f, IDX.ankleR).y)) * scale + AVATAR.ankleH;
    const body = (p: Vec3): Vec3 => {
      const x = (p.x - origin.x) * scale, z = (p.z - origin.z) * scale;
      return { x: x * c - z * s, y: (p.y - origin.y) * scale + height, z: x * s + z * c };
    };
    const img = r.image?.[i];
    const span2D = (h: number, t: number) => (img ? Math.abs(img[t * 3] - img[h * 3]) : undefined);
    const shl = P(f, IDX.shL), shr = P(f, IDX.shR);
    return {
      pelvis: body(origin), neck: body({ x: (shl.x + shr.x) / 2, y: (shl.y + shr.y) / 2, z: (shl.z + shr.z) / 2 }),
      hipL: body(hl), hipR: body(hr), kneeL: body(P(f, IDX.kneeL)), kneeR: body(P(f, IDX.kneeR)), ankleL: body(P(f, IDX.ankleL)), ankleR: body(P(f, IDX.ankleR)),
      heelL: body(P(f, IDX.heelL)), heelR: body(P(f, IDX.heelR)),
      toeL: body(P(f, IDX.toeL)), toeR: body(P(f, IDX.toeR)),
      footVisL: Math.min(f[IDX.heelL * STRIDE + 3], f[IDX.toeL * STRIDE + 3]),
      footVisR: Math.min(f[IDX.heelR * STRIDE + 3], f[IDX.toeR * STRIDE + 3]),
      footSpan2DL: span2D(IDX.heelL, IDX.toeL),
      footSpan2DR: span2D(IDX.heelR, IDX.toeR),
    };
  });
  return { joints, heading, footUnit, footUnitInfo, groundPlane };
}
