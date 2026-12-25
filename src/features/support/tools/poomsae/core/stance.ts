// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. module layout is TaekLink-owned.
// The classification rules differ from the reference: they always name a stance and measure the real ankle-to-ankle distance
// on the floor, which does not depend on the camera angle.
import type { Vec3 } from './types';
import { clamp01, jointAngle, median, sub, trunkLean } from './geometry';
import { DEFAULT_RULES, activeParam, noiseCm, noiseDeg } from './rules';
import type { ScoringRules } from './rules';

export interface PoseJoints { pelvis: Vec3; neck: Vec3; hipL: Vec3; hipR: Vec3; kneeL: Vec3; kneeR: Vec3; ankleL: Vec3; ankleR: Vec3 }
export type StanceName = 'moa' | 'naranhi' | 'juchum' | 'beom' | 'dwitKubi' | 'apKubi' | 'apSeogi' | 'hakdari';
export interface StanceIssue { key: string; value: number; ideal: [number, number]; unit: 'foot' | 'deg' | 'pct' | 'cm' }
export interface StanceResult { name: StanceName; sure: boolean; length: number; width: number; frontKnee: number; backKnee: number; weight: number; drop: number; lean: number; lead: 'L' | 'R' | null; issues: StanceIssue[]; unseen: string[] }

/** One knee over the settled part of a stance: how straight and how bent it got, and the angle to print. null = never seen. */
export interface KneeRead { straight: number; bent: number; shown: number }
export type KneeReads = Record<'L' | 'R', KneeRead | null>;

export const FOOT = 0.25; // fallback metres per "foot" unit when heel/toe landmarks are unavailable

/**
 * Estimate the athlete's real foot length (metres in the MediaPipe world frame)
 * using the median distance from heel (29/30) to foot_index (31/32) across
 * high-visibility frames. Falls back to `FOOT` (0.25 m) when insufficient
 * reliable samples exist.
 */
export function estimateFootLength(world?: number[][], minVis = 0.7): number {
  if (!world || world.length === 0) return FOOT;
  const samples: number[] = [];
  for (const w of world) {
    if (!w || w.length < 33 * 4) continue;
    for (const [heel, toe] of [
      [29, 31],
      [30, 32],
    ] as const) {
      if (w[heel * 4 + 3] < minVis || w[toe * 4 + 3] < minVis) continue;
      const d = Math.hypot(
        w[heel * 4] - w[toe * 4],
        w[heel * 4 + 1] - w[toe * 4 + 1],
        w[heel * 4 + 2] - w[toe * 4 + 2],
      );
      if (d >= 0.16 && d <= 0.36) samples.push(d);
    }
  }
  return samples.length >= 3 ? median(samples) : FOOT;
}
const mean = (f: PoseJoints[], pick: (j: PoseJoints) => Vec3): Vec3 => {
  const o = { x: 0, y: 0, z: 0 };
  for (const j of f) { const p = pick(j); o.x += p.x; o.y += p.y; o.z += p.z; }
  return { x: o.x / f.length, y: o.y / f.length, z: o.z / f.length };
};

interface Shape { dist: number; along: number; across: number; wide: boolean; front: number; back: number; weight: number; depthOK: boolean; widthOK: boolean }

/** Every posture gets the closest stance; `sure` is false when it only loosely matches, and then nothing is deducted. */
function pickStance({ dist, along, across, wide, front, back, weight, depthOK, widthOK }: Shape): { name: StanceName; sure: boolean } {
  if (dist < 0.17) return { name: 'moa', sure: true };
  const rearSitting = back < 150 && weight < 0.45;
  if (dist >= 0.5) {
    const uneven = Math.abs(front - back) >= 25;
    // horse stance: sideways, both knees bent about equally, hips in the middle
    const horse = wide && !uneven && Math.min(front, back) < 155 && Math.max(front, back) < 165 && weight >= 0.3 && weight <= 0.7;
    // feet side by side, wider apart than a walking stance is long, are a horse stance even with straight legs: that is its fault
    if (wide && widthOK && !uneven && across >= 0.7 && weight >= 0.3 && weight <= 0.7) return { name: 'juchum', sure: true };
    if (horse && (widthOK || !rearSitting)) return { name: 'juchum', sure: widthOK };
    if (rearSitting) return { name: 'dwitKubi', sure: depthOK };
    if (dist >= 0.75 || (dist >= 0.65 && front < 150)) return { name: 'apKubi', sure: depthOK };
    return { name: 'apSeogi', sure: depthOK };
  }
  if (front < 145 && back < 145 && weight < 0.35 && !(widthOK && across > along)) return { name: 'beom', sure: depthOK };
  if (dist >= 0.35 && back < 145 && weight < 0.42 && !(widthOK && across > along)) return { name: 'dwitKubi', sure: depthOK && dist >= 0.45 };
  // feet one behind the other is a walking stance even when it is short; too short is reported as a fault, not renamed
  if (dist >= 0.2 && along >= across) return { name: 'apSeogi', sure: depthOK };
  return { name: 'naranhi', sure: widthOK && across >= along };
}

/**
 * Classify a stance hold. frames: joints (metres, y up, depth axis = z) for the hold; heading: trunk yaw (rad, median over hold);
 * standingPelvisY: standing pelvis height (e.g. 95th percentile over the clip); crane: explicit crane flag ('L'|'R') for hakdari.
 */
export function classifyStance(frames: PoseJoints[], heading: number, standingPelvisY: number, crane?: 'L' | 'R', rules: ScoringRules = DEFAULT_RULES, knees?: KneeReads, depthSeen = true, footUnit = FOOT): StanceResult {
  const mid = frames.slice(Math.floor(frames.length / 4), Math.max(Math.floor(frames.length / 4) + 1, Math.ceil((frames.length * 3) / 4)));
  const p = { pelvis: mean(mid, (j) => j.pelvis), neck: mean(mid, (j) => j.neck), hipL: mean(mid, (j) => j.hipL), hipR: mean(mid, (j) => j.hipR),
    kneeL: mean(mid, (j) => j.kneeL), kneeR: mean(mid, (j) => j.kneeR), ankleL: mean(mid, (j) => j.ankleL), ankleR: mean(mid, (j) => j.ankleR) };
  const lead: 'L' | 'R' = p.ankleL.z >= p.ankleR.z ? 'L' : 'R', rear = lead === 'L' ? 'R' : 'L';
  const fa = p[`ankle${lead}` as 'ankleL'], ra = p[`ankle${rear}` as 'ankleL'];
  const along = Math.abs(fa.z - ra.z), across = Math.abs(p.ankleL.x - p.ankleR.x);
  const dist = Math.hypot(fa.x - ra.x, fa.z - ra.z);
  const front = jointAngle(p[`hip${lead}` as 'hipL'], p[`knee${lead}` as 'kneeL'], fa), back = jointAngle(p[`hip${rear}` as 'hipL'], p[`knee${rear}` as 'kneeL'], ra);
  // share of the way from the rear ankle to the front ankle at which the hips sit
  const weight = clamp01(((p.pelvis.x - ra.x) * (fa.x - ra.x) + (p.pelvis.z - ra.z) * (fa.z - ra.z)) / Math.max(0.0025, dist * dist));
  const drop = Math.max(0, (standingPelvisY - p.pelvis.y) * 100);
  const lean = trunkLean(p.neck, p.pelvis);
  const depthOK = depthSeen && Math.abs(Math.sin(heading)) >= 0.75, widthOK = Math.abs(Math.cos(heading)) >= 0.75;
  const wide = across > along * 1.2;
  const { name, sure } = crane ? { name: 'hakdari' as const, sure: true } : pickStance({ dist, along, across, wide, front, back, weight, depthOK, widthOK });

  const safeFoot = Number.isFinite(footUnit) && footUnit > 0.1 ? footUnit : FOOT;
  const S = dist / safeFoot, T = S, issues: StanceIssue[] = [], unseen = new Set<string>();
  const add = (key: string, value: number, ideal: readonly [number, number], unit: StanceIssue['unit'], when: boolean) => {
    if (when) issues.push({ key, value: unit === 'pct' || unit === 'deg' ? Math.round(value) : Math.round(value * 10) / 10, ideal: [ideal[0], ideal[1]], unit });
  };
  const depth = (k: string) => { if (!depthOK) unseen.add(k); return depthOK; };
  const width = (k: string) => { if (!widthOK) unseen.add(k); return widthOK; };
  const rule = (param: string) => activeParam(rules, `${name}.${param}`);
  // what the camera cannot tell from the limit itself is not a fault
  const slackOf = (unit: StanceIssue['unit']) => (!knees ? 0 : unit === 'foot' ? noiseCm(rules) / (safeFoot * 100) : unit === 'cm' ? noiseCm(rules) : unit === 'deg' ? noiseDeg(rules) : 0);
  /** Both ends of a range, each with its own fault. */
  const range = (param: string, value: number, unit: StanceIssue['unit'], below: string, above: string) => {
    const x = rule(param);
    if (!x) return;
    add(below, value, [x.min, x.max], unit, value < x.min - slackOf(unit));
    add(above, value, [x.min, x.max], unit, value > x.max + slackOf(unit));
  };
  const atMost = (param: string, key: string, value: number, unit: StanceIssue['unit']) => {
    const x = rule(param);
    if (x) add(key, value, [Math.min(x.min, x.max), x.max], unit, value > x.max + slackOf(unit));
  };
  // Without measured reads (live view, choreography) a knee is its 3D angle. With them it is judged by its best frame.
  const read = (side: 'L' | 'R', angle: number): KneeRead | null => (knees ? knees[side] : { straight: angle, bent: angle, shown: angle });
  const frontRead = read(lead, front), backRead = read(rear, back);
  // `seen`: whether the camera shows this knee well enough for the exact limit; a clearly wrong knee counts anyway
  const knee = (param: string, k: KneeRead | null, below: string, above: string, seen = depthOK) => {
    const x = rule(param);
    if (!x || !k) return;
    const margin = seen ? 0 : (activeParam(rules, 'camera.clearDeg')?.max ?? 0);
    if (!seen) unseen.add('knees');
    const slack = margin + (knees ? noiseDeg(rules) : 0);
    add(below, k.straight, [x.min, x.max], 'deg', k.straight < x.min - slack);
    add(above, k.bent, [x.min, x.max], 'deg', k.bent > x.max + slack);
  };
  /** Both knees must be straight: report the one that stayed most bent. */
  const bothKnees = () => knee('knee', [frontRead, backRead].filter((k) => k !== null).sort((a, b) => a.straight - b.straight)[0] ?? null, 'kneesBent', 'kneesStraight');
  const share = weight * 100;
  if (name === 'moa') {
    if (width('width')) atMost('width', 'apart', T, 'foot');
    bothKnees();
  } else if (name === 'naranhi') {
    if (width('width')) range('width', T, 'foot', 'narrow', 'wide');
    bothKnees();
  } else if (name === 'apSeogi') {
    if (depth('length')) range('length', S, 'foot', 'short', 'long');
    bothKnees();
  } else if (name === 'apKubi') {
    if (depth('length')) range('length', S, 'foot', 'short', 'long');
    knee('frontKnee', frontRead, 'frontKneeDeep', 'frontKneeStraight');
    knee('backKnee', backRead, 'backKneeBent', 'backKneeStraight');
    if (depth('weight')) range('weight', share, 'pct', 'weightBack', 'weightForward');
  } else if (name === 'dwitKubi') {
    if (depth('length')) range('length', S, 'foot', 'short', 'long');
    knee('frontKnee', frontRead, 'frontKneeDeep', 'frontKneeStraight');
    knee('backKnee', backRead, 'backKneeDeep', 'backKneeStraight');
    if (depth('weight')) atMost('weight', 'weightForward', share, 'pct');
  } else if (name === 'juchum') {
    if (width('width')) range('width', T, 'foot', 'narrow', 'wide');
    // the horse stance is judged from the front, where its outward knee bend is visible
    knee('knee', frontRead, 'kneesDeep', 'kneesStraight', widthOK);
    if (!issues.some((i) => i.key === 'kneesStraight' || i.key === 'kneesDeep')) knee('knee', backRead, 'kneesDeep', 'kneesStraight', widthOK);
    const low = rule('drop');
    if (low) add('high', drop, [low.min, Math.max(low.min, low.max)], 'cm', drop < low.min - slackOf('cm'));
    const w = rule('weight');
    if (width('weight') && w && (share < w.min || share > w.max)) add('weightUneven', share, [w.min, w.max], 'pct', true);
  } else if (name === 'beom') {
    if (depth('length')) range('length', S, 'foot', 'short', 'long');
    knee('frontKnee', frontRead, 'frontKneeDeep', 'frontKneeStraight');
    knee('backKnee', backRead, 'backKneeDeep', 'backKneeStraight');
    if (depth('weight')) atMost('weight', 'weightForward', share, 'pct');
  }
  if (name !== 'hakdari') {
    const r = sub(p.neck, p.pelvis);
    const lf = (Math.abs(Math.atan2(r.z, r.y)) * 180) / Math.PI, ls = (Math.abs(Math.atan2(r.x, r.y)) * 180) / Math.PI;
    atMost('lean', 'lean', Math.max(depthOK ? lf : 0, widthOK ? ls : 0), 'deg');
  }
  const isLong = name === 'apSeogi' || name === 'apKubi' || name === 'dwitKubi' || name === 'beom';
  return { name, sure, length: S, width: T, frontKnee: frontRead?.shown ?? front, backKnee: backRead?.shown ?? back, weight, drop, lean, lead: isLong && Math.abs(Math.sin(heading)) >= 0.5 ? lead : crane ?? null, issues, unseen: [...unseen] };
}

/** Standing pelvis height = 95th percentile of pelvis y over the clip (fallback 0.98 m). */
export function standingPelvisY(ys: number[]): number { if (!ys.length) return 0.98; const s = [...ys].sort((a, b) => a - b); return s[Math.floor(s.length * 0.95)]; }
export { median };
