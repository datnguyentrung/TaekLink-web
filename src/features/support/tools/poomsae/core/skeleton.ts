// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. Algorithm unchanged; module layout is TaekLink-owned.
import { STRIDE } from './types';
import type { Vec3 } from './types';
import { butterworthZeroPhase, medianFilter } from './smoothing';
import { clamp01 } from './geometry';

/** Avatar body proportions (metres) observed in the reference site; bone directions come from landmarks, lengths from here. */
export const AVATAR = { pelvisH: 0.98, hipW: 0.1, thigh: 0.45, shin: 0.45, ankleH: 0.08, spine: 0.3, chestToNeck: 0.2, neck: 0.055, headR: 0.115, shoulderW: 0.19, upperArm: 0.28, forearm: 0.26 };
export const JOINT_NAMES = ['pelvis', 'chest', 'neck', 'head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR'] as const;
export type JointName = (typeof JOINT_NAMES)[number];
export type Joints = Record<JointName, Vec3>;
export interface Run { rate: number; t0: number; joints: Joints[]; heading: number[]; root: [number, number][]; /** smoothed world frames (flat [x,y,z,vis]*33, y down) the run was built from */ world?: number[][]; /** smoothed picture landmarks ([x*aspect,y,vis]*33), frame for frame with `world`; [] where unknown */ image?: number[][]; /** Camera shift per frame, [x*aspect,y,part]; null where unknown. Shifts of two parts cannot be compared. */ camera?: (number[] | null)[] }

const LM = { nose: 0, shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16, hpL: 23, hpR: 24, knL: 25, knR: 26, anL: 27, anR: 28 };
const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
const sc = (a: Vec3, k: number): Vec3 => v3(a.x * k, a.y * k, a.z * k);
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(a.x, a.y, a.z) || 1; return sc(a, 1 / l); };
const sb = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
/** Rotate about y: matches site's ua(v, a). */
const rotY = (v: Vec3, a: number): Vec3 => v3(v.x * Math.cos(a) + v.z * Math.sin(a), v.y, -v.x * Math.sin(a) + v.z * Math.cos(a));
/** Neutral guard-stance foot-line offsets (rad) used by the reference heading estimator: atan2(Δx, Δz) of its reference stance. */
const GUARD = { L: Math.atan2(0.16, 0.62), R: Math.atan2(-0.16, 0.62) };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Convert smoothed world-landmark frames (flat [x,y,z,vis]*33, MediaPipe: y down, z toward camera) to avatar-scaled joints in the
 * body frame (z = body forward), with a per-frame trunk heading. Heading includes the reference foot-line blend.
 */
export function retarget(frames: number[][], fs: number, t0 = 0, image?: number[][]): Run {
    const P = (f: number[], i: number): Vec3 => v3(f[i * STRIDE], -f[i * STRIDE + 1], -f[i * STRIDE + 2]); // y-up, z toward camera
  const raw: number[] = [], hipMid: Vec3[] = [];
  for (const f of frames) {
    const hl = P(f, LM.hpL), hr = P(f, LM.hpR);
    hipMid.push(sc(add(hl, hr), 0.5));
    const lat = (a: Vec3, b: Vec3) => unit(v3(a.x - b.x, 0, a.z - b.z));
    const s = add(lat(hl, hr), lat(P(f, LM.shL), P(f, LM.shR)));
    const o = Math.atan2(-s.z, s.x);
    // foot-line blend: when the feet are ≥0.18 m apart, pull the trunk heading toward the direction of the foot line
    const g = v3(P(f, LM.anL).x - P(f, LM.anR).x, 0, P(f, LM.anL).z - P(f, LM.anR).z), p = Math.hypot(g.x, g.z), c = Math.max(0, Math.min(1, (p - 0.18) / 0.2));
    if (c <= 0) { raw.push(o); continue; }
    const fwd = v3(Math.sin(o), 0, Math.cos(o)), d = g.x * fwd.x + g.z * fwd.z >= 0 ? 1 : -1, q = Math.atan2(g.x * d, g.z * d) - (d > 0 ? GUARD.L : GUARD.R);
    raw.push(Math.abs(wrap(q - o)) > 1.25 ? o : Math.atan2(Math.sin(o) * (1 - c) + Math.sin(q) * c, Math.cos(o) * (1 - c) + Math.cos(q) * c));
  }
  const un: number[] = [];
  raw.forEach((a, i) => un.push(i ? un[i - 1] + wrap(a - un[i - 1]) : a));
  const heading = butterworthZeroPhase(medianFilter(un, Math.max(1, Math.round(fs * 0.15))), fs, 2.5);

  const A = AVATAR;
  const rel = frames.map((f, i) => {
    const o: Record<string, Vec3> = {};
    for (const [k, idx] of Object.entries(LM)) o[k] = rotY(sb(P(f, idx), hipMid[i]), -heading[i]);
    return o;
  });
  const legs = rel.map((r) => {
    const out: Record<'L' | 'R', { knee: Vec3; ankle: Vec3 }> = {} as never;
    for (const s of ['L', 'R'] as const) {
      const hip = v3(s === 'L' ? A.hipW : -A.hipW, 0, 0);
      const knee = add(hip, sc(unit(sb(r['kn' + s], r['hp' + s])), A.thigh));
      out[s] = { knee, ankle: add(knee, sc(unit(sb(r['an' + s], r['kn' + s])), A.shin)) };
    }
    return out;
  });
  const lift = butterworthZeroPhase(legs.map((l) => A.ankleH - Math.min(l.L.ankle.y, l.R.ankle.y)), fs, 2);
  const joints: Joints[] = rel.map((r, i) => {
    const py = Math.max(A.pelvisH - 0.35, Math.min(A.pelvisH + 0.08, lift[i] + 0.03));
    const pel = v3(0, py, 0), up = (v: Vec3) => add(pel, v);
    const trunk = unit(sb(sc(add(r.shL, r.shR), 0.5), v3(0, 0, 0)));
    const chest = add(pel, sc(trunk, A.spine)), neck = add(chest, sc(trunk, A.chestToNeck));
    const shl = unit(sb(r.shL, r.shR)); // shoulder line direction in body frame
    const sh = (s: 'L' | 'R') => add(chest, sc(shl, s === 'L' ? A.shoulderW / 2 + 0.0 : -A.shoulderW / 2));
    const j = {} as Joints;
    j.pelvis = pel; j.chest = chest; j.neck = neck; j.head = add(neck, sc(trunk, A.neck + A.headR));
    for (const s of ['L', 'R'] as const) {
      j[('hip' + s) as JointName] = up(v3(s === 'L' ? A.hipW : -A.hipW, 0, 0));
      j[('knee' + s) as JointName] = up(legs[i][s].knee); j[('ankle' + s) as JointName] = up(legs[i][s].ankle);
      const shp = sh(s);
      const el = add(shp, sc(unit(sb(r['el' + s], r['sh' + s])), A.upperArm));
      j[('shoulder' + s) as JointName] = shp; j[('elbow' + s) as JointName] = el;
      j[('wrist' + s) as JointName] = add(el, sc(unit(sb(r['wr' + s], r['el' + s])), A.forearm));
    }
    return j;
  });
  void clamp01;
  return { rate: fs, t0, joints, heading, root: hipMid.map((h) => [h.x, h.z] as [number, number]), world: frames, ...(image ? { image } : {}) };
}
