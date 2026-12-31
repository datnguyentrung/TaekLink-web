import type { Run, Joints } from './skeleton';
import { classifyStance } from './stance';
import type { StanceName } from './stance';
import type { StanceView } from './stance-view';
import { median, tipSpeedRelPelvis } from './geometry';
import { shownAngle } from './limbs';
import type { ScoringRules } from './rules';

/** Per-frame measurements and the current stance (own addition: the reference only labels stances at holds). */
export interface LiveFrame {
  stance: StanceName; /** A leg is up (kick or its chamber): there is no stance to name. */ kicking: boolean; /** A foot is travelling or kicking: the stance is carried over from the last planted frame. */ moving: boolean; sure: boolean; lead: 'L' | 'R' | null;
  length: number; width: number; frontKnee: number; backKnee: number; weight: number; drop: number; lean: number;
  kneeL: number; kneeR: number; elbowL: number; elbowR: number;
  /** wrist height relative to the shoulder, cm (+ above) */ wristL: number; wristR: number;
  /** ankle height above the lower ankle, cm */ ankleL: number; ankleR: number;
}
const r1 = (x: number) => Math.round(x * 10) / 10;
/** Both feet planted (not a kick/step in flight): ankle height gap < 0.2 m and both ankle speeds under `maxSpeed` m/s. */
export function plantedMask(r: Run, maxSpeed: number): boolean[] {
  const col = (n: keyof Joints) => r.joints.map((j) => j[n]), pel = col('pelvis');
  const sm = (a: number[]) => { const rad = Math.max(1, Math.round(r.rate * 0.1)); return a.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - rad); k <= Math.min(a.length - 1, i + rad); k++) { s += a[k]; n++; } return s / n; }); };
  const sl = sm(tipSpeedRelPelvis(col('ankleL'), pel, r.rate)), sr = sm(tipSpeedRelPelvis(col('ankleR'), pel, r.rate));
  return r.joints.map((j, i) => Math.abs(j.ankleL.y - j.ankleR.y) < 0.2 && sl[i] < maxSpeed && sr[i] < maxSpeed);
}
const LIFT_M = 0.25, LIFT_PAD_S = 0.15;
/** Frames with one foot clearly off the floor, padded to take in the take-off and the landing. */
export function liftedMask(r: Run): boolean[] {
  const up = r.joints.map((j) => Math.abs(j.ankleL.y - j.ankleR.y) > LIFT_M), pad = Math.round(r.rate * LIFT_PAD_S);
  return up.map((_, i) => up.slice(Math.max(0, i - pad), i + pad + 1).some(Boolean));
}
/** Shortest time a stance name stays on screen; shorter changes are treated as flicker. */
const MIN_STANCE_SEC = 0.2;
export interface HeldStance { k0: number; k1: number; stance: StanceName }

/**
 * Give every frame a stance name. Frames with both feet planted are read directly; while a foot is travelling or kicking
 * the last planted stance is kept (the first one is back-filled), and scored holds override both.
 */
function stanceTimeline(read: (StanceName | null)[], rate: number, holds: readonly HeldStance[], fallback: (i: number) => StanceName): StanceName[] {
  const seq = [...read], min = Math.max(1, Math.round(rate * MIN_STANCE_SEC));
  // drop flicker: a run shorter than the minimum does not count as a reading
  for (let a = 0, b = 1; a < seq.length; a = b, b = a + 1) {
    while (b < seq.length && seq[b] === seq[a]) b++;
    if (seq[a] !== null && b - a < min) seq.fill(null, a, b);
  }
  for (const h of holds) seq.fill(h.stance, Math.max(0, h.k0), Math.min(seq.length, h.k1 + 1));
  let last = seq.find((n) => n !== null) ?? null;
  return seq.map((n, i) => (last = n ?? last) ?? fallback(i));
}

export function liveFrames(r: Run, view: StanceView, standing: number, holds: readonly HeldStance[] = [], rules?: ScoringRules, /** Stance names come from the holds alone, never read frame by frame. */ namedByHolds = false): LiveFrame[] {
  const planted = plantedMask(r, 1.1), half = Math.max(2, Math.round(r.rate * 0.1)), S = r.joints.length;
  const read = r.joints.map((_, i) => {
    const a = Math.max(0, i - half), b = Math.min(S - 1, i + half);
    return classifyStance(view.joints.slice(a, b + 1), median(view.heading.slice(a, b + 1)), standing, undefined, rules, undefined, true, view.footUnit, undefined, undefined, r.image?.slice(a, b + 1), view.groundPlane, view.footUnitInfo);
  });
  const names = stanceTimeline(read.map((st, i) => (planted[i] && !namedByHolds ? st.name : null)), r.rate, holds, (i) => (namedByHolds ? 'naranhi' : read[i].name));
  const lifted = liftedMask(r);
  // the one-legged hakdari is a stance, not a kick
  for (const h of holds) if (h.stance === 'hakdari') lifted.fill(false, Math.max(0, h.k0), Math.min(S, h.k1 + 1));
  return r.joints.map((j, i) => {
    const floor = Math.min(j.ankleL.y, j.ankleR.y), st = read[i];
    const kneeL = shownAngle(r, i, 'kneeL'), kneeR = shownAngle(r, i, 'kneeR');
    return {
      stance: names[i], kicking: lifted[i], moving: !planted[i], sure: planted[i] && (namedByHolds || (st.sure && st.name === names[i])), lead: st.lead,
      length: r1(st.length), width: r1(st.width), frontKnee: st.lead === 'R' ? kneeR : st.lead === 'L' ? kneeL : Math.round(st.frontKnee), backKnee: st.lead === 'R' ? kneeL : st.lead === 'L' ? kneeR : Math.round(st.backKnee), weight: Math.round(st.weight * 100), drop: Math.round(st.drop), lean: Math.round(st.lean),
      kneeL, kneeR, elbowL: shownAngle(r, i, 'elbowL'), elbowR: shownAngle(r, i, 'elbowR'),
      wristL: r1((j.wristL.y - j.shoulderL.y) * 100), wristR: r1((j.wristR.y - j.shoulderR.y) * 100), ankleL: r1((j.ankleL.y - floor) * 100), ankleR: r1((j.ankleR.y - floor) * 100),
    };
  });
}
