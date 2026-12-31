// Port of the Poomsae analysis spec (see docs: analysis/algorithms/poomsae-analysis.md) into TaekLink. module layout is TaekLink-owned.
// The classification rules differ from the reference: they always name a stance and measure the real ankle-to-ankle distance
// on the floor, which does not depend on the camera angle.
import type { Vec3 } from './types';
import { clamp01, jointAngle, median, sub, trunkLean } from './geometry';
import { DEFAULT_RULES, activeParam, isDetectEnabled, stanceTolerancePct } from './rules';
import type { ScoringRules, FaultId } from './rules';
import { STANCE_SPECS, computeStanceTolerance } from './stance-spec';
import type { ScoringViewMode } from './stance-spec';
import { AVATAR_LEG_M, estimateGroundPlane, evaluateFootOrientationReliability, measureSignedKneeDeviation, measureStanceAdaptive, projectStanceToGround } from './stance-measurement';
import type { FootUnitEstimate, FootUnitSource, GroundPlane, GroundPlaneSource, MeasurementSource, SignedKneeDeviationResult } from './stance-measurement';

export type CriterionStatus = 'PASS' | 'FAIL' | 'UNOBSERVABLE' | 'NOT_APPLICABLE';

export interface CriterionResult {
  key: FaultId;
  status: CriterionStatus;
  value?: number;
  ideal?: [number, number];
  unit?: 'foot' | 'deg' | 'pct' | 'cm';
  confidence?: number;
  reason?: string;
  /** Leg side for leg-specific criteria such as `d01_07`. */
  side?: 'L' | 'R';
  /** Raw signed metric in metres when available (e.g. `d01_07` signed deviation). */
  rawM?: number;
}

export interface StanceMeasurementDebug {
  rawFootLength: number | null;
  calibratedFootUnit: number | null;
  estimatedFootUnit: number | null;
  footUnitSource: FootUnitSource;
  footUnitConfidence: number;
  validSampleCount: number;
  fallbackReason: string | null;
  groundPlaneConfidence: number;
  groundPlaneSource: GroundPlaneSource;
  raw2DAnkleDistance: number | null;
  raw3DAnkleDistance: number;
  projectedStanceLength: number;
  projectedStanceWidth: number;
  verticalDifference: number;
  ankleDistance: number;
  cameraViewAngle: number;
  lengthConfidence: number;
  widthConfidence: number;
  measurementConfidence: number;
  fusionWeight2D: number;
  disagreement2D3D: number | null;
  measurementSource: MeasurementSource;
  measurementCoverage: number;
  finalNormalizedValue: { lengthL: number; widthL: number };
}

export interface PoseJoints {
  pelvis: Vec3; neck: Vec3; hipL: Vec3; hipR: Vec3; kneeL: Vec3; kneeR: Vec3; ankleL: Vec3; ankleR: Vec3;
  heelL?: Vec3; heelR?: Vec3; toeL?: Vec3; toeR?: Vec3; footVisL?: number; footVisR?: number;
  /** Optional 2D horizontal foot spans (|toe.x - heel.x| in aspect-corrected image space) to detect camera-facing toe splay. */
  footSpan2DL?: number; footSpan2DR?: number;
}
export type StanceName = 'moa' | 'naranhi' | 'juchum' | 'beom' | 'dwitKubi' | 'apKubi' | 'apSeogi' | 'hakdari';
export interface StanceIssue { key: string; value: number; ideal: [number, number]; unit: 'foot' | 'deg' | 'pct' | 'cm'; symmetric?: boolean; side?: 'L' | 'R'; rawM?: number; /** Not checked well enough to charge. */ suggest?: boolean }
export interface StanceResult {
  /** The name comes from the model, not from the skeleton. */
  byModel?: boolean;
  name: StanceName;
  sure: boolean;
  length: number;
  width: number;
  frontKnee: number;
  backKnee: number;
  weight: number;
  drop: number;
  lean: number;
  lead: 'L' | 'R' | null;
  issues: StanceIssue[];
  unseen: string[];
  criteria?: CriterionResult[];
  coverage?: number;
  debug?: StanceMeasurementDebug;
}

/** One knee over the settled part of a stance: how straight and how bent it got, and the angle to print. null = never seen. */
export interface KneeRead { straight: number; bent: number; shown: number }
export type KneeReads = Record<'L' | 'R', KneeRead | null>;

export const FOOT = 0.25; // fallback metres per "foot" unit when heel/toe landmarks are unavailable

/**
 * Estimate the athlete's real foot length (metres) using the median distance from
 * heel (29/30) to foot_index (31/32) across high-visibility frames.
 * Pass `scale` (e.g. `legScale(world)`) so the returned unit matches `stanceView`
 * coordinates. Falls back to `FOOT` (0.25 m) when insufficient reliable samples exist.
 */
export function estimateFootLength(world?: number[][], minVis = 0.7, scale = 1): number {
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
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return samples.length >= 3 ? median(samples) * safeScale : FOOT;
}

/** Typical MediaPipe vertical offset between heel (29/30) and foot_index (31/32) when the foot is flat. */
const HEEL_FLAT_BIAS_L = 0.04;

/**
 * Measure heel lift relative to the toe along the estimated ground-plane normal (in units of `L`).
 * Returns `null` when the foot segment is too short/foreshortened for reliable vertical comparison.
 */
function measureHeelLiftL(heel: Vec3, toe: Vec3, safeFoot: number, baseline?: number, normal: Vec3 = { x: 0, y: 1, z: 0 }): { raw: number; adjusted: number } | null {
  const dx = toe.x - heel.x, dy = toe.y - heel.y, dz = toe.z - heel.z;
  const len3d = Math.hypot(dx, dy, dz);
  const horiz = Math.hypot(dx, dz);
  if (len3d < 0.08 || horiz < 0.06) return null;
  const raw = ((heel.x - toe.x) * normal.x + (heel.y - toe.y) * normal.y + (heel.z - toe.z) * normal.z) / safeFoot;
  return { raw, adjusted: Math.max(0, raw - (baseline ?? HEEL_FLAT_BIAS_L)) };
}
export interface HeelBaseline { L: number; R: number }

/**
 * Estimate each foot's resting `heel.y - toe.y` offset (in units of `L`) from frames
 * where both feet are planted flat on the floor. MediaPipe often places the heel landmark
 * above the toe landmark even on a flat foot; subtracting this baseline prevents false
 * ST07/ST08 heel-lift deductions while still catching genuine heel raises.
 */
export function estimateHeelBaseline(
  joints: PoseJoints[],
  footUnit = FOOT,
  minVis = 0.7,
  skipMask?: boolean[],
): HeelBaseline {
  const safeFoot = Number.isFinite(footUnit) && footUnit > 0.1 ? footUnit : FOOT;
  const samplesL: number[] = [];
  const samplesR: number[] = [];
  for (let i = 0; i < joints.length; i++) {
    if (skipMask && skipMask[i]) continue;
    const j = joints[i];
    if ((j.footVisL ?? 0) >= minVis && j.heelL && j.toeL) {
      samplesL.push((j.heelL.y - j.toeL.y) / safeFoot);
    }
    if ((j.footVisR ?? 0) >= minVis && j.heelR && j.toeR) {
      samplesR.push((j.heelR.y - j.toeR.y) / safeFoot);
    }
  }
  return {
    L: samplesL.length >= 5 ? median(samplesL) : 0,
    R: samplesR.length >= 5 ? median(samplesR) : 0,
  };
}

const medianVec3 = (f: PoseJoints[], pick: (j: PoseJoints) => Vec3): Vec3 => {
  if (f.length === 1) return pick(f[0]);
  const xs: number[] = [], ys: number[] = [], zs: number[] = [];
  for (const j of f) { const p = pick(j); xs.push(p.x); ys.push(p.y); zs.push(p.z); }
  return { x: median(xs), y: median(ys), z: median(zs) };
};

interface Shape { distL: number; lengthL: number; widthL: number; bodyLengthL: number; feetParallel: boolean; wide: boolean; front: number; back: number; weight: number; depthOK: boolean; widthOK: boolean }

/** Every posture gets the closest enabled stance using foot-length (L) thresholds aligned with `STANCE_SPECS`. */
function pickStance(
  { distL, lengthL, widthL, bodyLengthL, feetParallel, wide, front, back, weight, depthOK, widthOK }: Shape,
  canDetect: (name: StanceName) => boolean = () => true,
): { name: StanceName; sure: boolean } {
  const choose = (name: StanceName, sure: boolean, fallbacks: StanceName[]): { name: StanceName; sure: boolean } => {
    if (canDetect(name)) return { name, sure };
    for (const alt of fallbacks) {
      if (canDetect(alt)) return { name: alt, sure: false };
    }
    const any: StanceName[] = ['apSeogi', 'moa', 'naranhi', 'apKubi', 'dwitKubi', 'juchum', 'beom', 'hakdari'];
    const fallback = any.find((s) => canDetect(s)) ?? name;
    return { name: fallback, sure: false };
  };
  if (distL < 0.68) return choose('moa', true, ['naranhi', 'apSeogi', 'beom']);
  const rearSitting = back < 150 && weight < 0.45;
  if (distL >= 2.0) {
    const uneven = Math.abs(front - back) >= 25;
    const bentHorse = Math.min(front, back) < 160 && Math.max(front, back) < 168;
    const straightSquareHorse = feetParallel && lengthL <= 0.25 && bodyLengthL <= 0.25 && widthL >= 2.1 && weight >= 0.45 && weight <= 0.55;
    const horse = wide && !uneven && Math.min(front, back) < 155 && Math.max(front, back) < 165 && weight >= 0.3 && weight <= 0.7;
    if (wide && widthOK && !uneven && widthL >= 1.8 && weight >= 0.3 && weight <= 0.7 && bentHorse) {
      return choose('juchum', true, ['naranhi', 'apSeogi', 'dwitKubi']);
    }
    if (wide && widthOK && !uneven && widthL >= 2.1 && weight >= 0.3 && weight <= 0.7 && (bentHorse || straightSquareHorse)) {
      return choose('juchum', true, ['apSeogi', 'naranhi', 'apKubi']);
    }
    if (horse && (widthOK || !rearSitting)) return choose('juchum', widthOK, ['apSeogi', 'naranhi', 'apKubi']);
    if (rearSitting) return choose('dwitKubi', depthOK, ['apSeogi', 'beom', 'apKubi']);
    if (distL >= 3.0 || (distL >= 2.6 && front < 150)) return choose('apKubi', depthOK, ['apSeogi', 'dwitKubi', 'juchum']);
    return choose('apSeogi', depthOK, ['apKubi', 'dwitKubi', 'naranhi', 'moa']);
  }
  if (front < 145 && back < 145 && weight < 0.35 && !(widthOK && widthL > lengthL)) return choose('beom', depthOK, ['dwitKubi', 'apSeogi', 'moa']);
  if (distL >= 1.4 && back < 145 && weight < 0.42 && !(widthOK && widthL > lengthL)) return choose('dwitKubi', depthOK && distL >= 1.8, ['apSeogi', 'beom', 'apKubi']);
  if (distL >= 0.8 && lengthL >= widthL) return choose('apSeogi', depthOK, ['moa', 'naranhi', 'apKubi', 'dwitKubi']);
  return choose('naranhi', widthOK && widthL >= lengthL, distL >= 1.2 ? ['apSeogi', 'juchum', 'moa'] : ['moa', 'apSeogi', 'juchum']);
}

function footHorizontalLen(heel?: Vec3, toe?: Vec3): number {
  if (!heel || !toe) return 0;
  return Math.hypot(toe.x - heel.x, toe.z - heel.z);
}

function computeFootDirection(
  heelL?: Vec3,
  toeL?: Vec3,
  visL = 0,
  heelR?: Vec3,
  toeR?: Vec3,
  visR = 0,
  ankleL?: Vec3,
  ankleR?: Vec3,
): { x: number; z: number; hasFeet: boolean } {
  const unitFoot = (heel?: Vec3, toe?: Vec3, vis = 0): { x: number; z: number } | null => {
    if (vis < 0.65 || !heel || !toe) return null;
    const dx = toe.x - heel.x;
    const dz = toe.z - heel.z;
    const l = Math.hypot(dx, dz);
    return l >= 0.06 ? { x: dx / l, z: dz / l } : null;
  };
  const uL = unitFoot(heelL, toeL, visL);
  const uR = unitFoot(heelR, toeR, visR);

  if (uL && uR) {
    // When both feet diverge by > 45° (e.g. Dwit kubi 90° or a splayed back foot in Ap seogi),
    // do NOT average them; pick the foot most aligned with the ankle-to-ankle step line (the front foot).
    const agree = uL.x * uR.x + uL.z * uR.z;
    if (agree < 0.7 && ankleL && ankleR) {
      const adx = ankleL.x - ankleR.x;
      const adz = ankleL.z - ankleR.z;
      const alen = Math.hypot(adx, adz);
      if (alen >= 0.1) {
        const ax = adx / alen;
        const az = adz / alen;
        const alignL = Math.abs(uL.x * ax + uL.z * az);
        const alignR = Math.abs(uR.x * ax + uR.z * az);
        const picked = alignL >= alignR ? uL : uR;
        return { x: picked.x, z: picked.z, hasFeet: true };
      }
    }
    const sx = uL.x + uR.x;
    const sz = uL.z + uR.z;
    const sumLen = Math.hypot(sx, sz);
    if (sumLen > 0.1) {
      return { x: sx / sumLen, z: sz / sumLen, hasFeet: true };
    }
  }
  const single = uL ?? uR;
  if (single) return { x: single.x, z: single.z, hasFeet: true };
  return { x: 0, z: 1, hasFeet: false };
}

function projectAnkles(
  fa: Vec3,
  ra: Vec3,
  dir: { x: number; z: number },
): { along: number; across: number } {
  const dx = fa.x - ra.x;
  const dz = fa.z - ra.z;
  return {
    along: Math.abs(dx * dir.x + dz * dir.z),
    across: Math.abs(dx * -dir.z + dz * dir.x),
  };
}

function toeYawDeg(heel?: Vec3, toe?: Vec3, fwdX = 0, fwdZ = 1, minLen = 0.04): number | null {
  if (!heel || !toe) return null;
  const dx = toe.x - heel.x, dz = toe.z - heel.z;
  const len = Math.hypot(dx, dz);
  if (len < minLen) return null;
  const cos = Math.max(-1, Math.min(1, (dx * fwdX + dz * fwdZ) / len));
  return (Math.acos(cos) * 180) / Math.PI;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Classify and score a stance hold using the 11 criteria (`ST01–ST11`) from `tan.xlsx`.
 * All distances are expressed in units of `L` (estimated foot length).
 */
export function classifyStance(
  frames: PoseJoints[],
  heading: number,
  standingPelvisY: number,
  crane?: 'L' | 'R',
  rules: ScoringRules = DEFAULT_RULES,
  knees?: KneeReads,
  depthSeen = true,
  footUnit = FOOT,
  viewMode?: ScoringViewMode,
  heelBaseline?: HeelBaseline,
  imageFrames?: (number[] | undefined)[],
  groundPlane?: GroundPlane,
  footUnitInfo?: FootUnitEstimate,
): StanceResult {
  const mid = frames.slice(Math.floor(frames.length / 4), Math.max(Math.floor(frames.length / 4) + 1, Math.ceil((frames.length * 3) / 4)));
  const p = {
    pelvis: medianVec3(mid, (j) => j.pelvis), neck: medianVec3(mid, (j) => j.neck),
    hipL: medianVec3(mid, (j) => j.hipL), hipR: medianVec3(mid, (j) => j.hipR),
    kneeL: medianVec3(mid, (j) => j.kneeL), kneeR: medianVec3(mid, (j) => j.kneeR),
    ankleL: medianVec3(mid, (j) => j.ankleL), ankleR: medianVec3(mid, (j) => j.ankleR),
  };
  // Foot landmarks (optional — only used when actually provided and visible)
  const midWithFeet = mid.filter((j) => j.heelL && j.heelR && j.toeL && j.toeR);
  const avgVis = (side: 'L' | 'R') => {
    const key = side === 'L' ? 'footVisL' : 'footVisR';
    const src = midWithFeet.length ? midWithFeet : mid.filter((j) => j[key] !== undefined);
    const vals = src.map((j) => j[key] ?? 0);
    return vals.length ? median(vals) : 0;
  };
  const meanOpt = (side: 'L' | 'R', part: 'heel' | 'toe'): Vec3 | undefined => {
    if (!midWithFeet.length) return undefined;
    const key = `${part}${side}` as 'heelL';
    return medianVec3(midWithFeet, (j) => j[key]!);
  };
  const heelL = meanOpt('L', 'heel'), toeL = meanOpt('L', 'toe'), visL = avgVis('L');
  const heelR = meanOpt('R', 'heel'), toeR = meanOpt('R', 'toe'), visR = avgVis('R');
  const medianSpan2D = (side: 'L' | 'R'): number | undefined => {
    const key = side === 'L' ? 'footSpan2DL' : 'footSpan2DR';
    const vals = mid.map((j) => j[key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return vals.length ? median(vals) : undefined;
  };
  const span2DL = medianSpan2D('L');
  const span2DR = medianSpan2D('R');

  // PA1: derive stance forward direction from feet (preferring the foot aligned with the step line
  // when feet diverge > 45° such as Dwit kubi 90° or a splayed back foot).
  const footDir = computeFootDirection(heelL, toeL, visL, heelR, toeR, visR, p.ankleL, p.ankleR);
  const projL = p.ankleL.x * footDir.x + p.ankleL.z * footDir.z;
  const projR = p.ankleR.x * footDir.x + p.ankleR.z * footDir.z;
  const lead: 'L' | 'R' = projL >= projR ? 'L' : 'R', rear = lead === 'L' ? 'R' : 'L';
  const fa = p[`ankle${lead}` as 'ankleL'], ra = p[`ankle${rear}` as 'ankleL'];
  const { along: effAlong, across: effAcross } = projectAnkles(fa, ra, footDir);
  const dist = Math.hypot(fa.x - ra.x, fa.z - ra.z);
  const front = jointAngle(p[`hip${lead}` as 'hipL'], p[`knee${lead}` as 'kneeL'], fa), back = jointAngle(p[`hip${rear}` as 'hipL'], p[`knee${rear}` as 'kneeL'], ra);
  const weight = clamp01(((p.pelvis.x - ra.x) * (fa.x - ra.x) + (p.pelvis.z - ra.z) * (fa.z - ra.z)) / Math.max(0.0025, dist * dist));
  const drop = Math.max(0, (standingPelvisY - p.pelvis.y) * 100);
  const lean = trunkLean(p.neck, p.pelvis);

  const frontSpan2D = lead === 'L' ? span2DL : span2DR;
  const backSpan2D = rear === 'L' ? span2DL : span2DR;
  // Only treat 2D horizontal shortening as severe camera-facing toe splay when the rear foot
  // is strongly foreshortened (< 0.38 of front foot, i.e. >= ~68°). Moderate shortening
  // (0.40–0.70) happens routinely on textbook 30° back feet in Ap kubi / Ap seogi.
  const clearSideOn2D =
    frontSpan2D !== undefined &&
    backSpan2D !== undefined &&
    frontSpan2D >= 0.03 &&
    backSpan2D / frontSpan2D < 0.38;

  // Real stance orientation relative to the camera plane:
  // 'front' = camera positioned in front of the mat (athlete still turns left/right during forms).
  const stanceYaw = heading + Math.atan2(footDir.x, footDir.z);
  const camYaw = viewMode === 'left' || viewMode === 'right' ? stanceYaw + Math.PI / 2 : stanceYaw;
  const depthOK = depthSeen && (Math.abs(Math.sin(camYaw)) >= 0.70 || clearSideOn2D);
  const widthOK = Math.abs(Math.cos(camYaw)) >= 0.70;

  const gp = groundPlane ?? estimateGroundPlane(undefined);
  const footInfo: FootUnitEstimate = footUnitInfo ?? {
    footUnit: Number.isFinite(footUnit) && footUnit > 0.1 ? footUnit : FOOT,
    rawFootLength: null,
    calibratedFootUnit: null,
    estimatedFootUnit: Number.isFinite(footUnit) && footUnit > 0.1 ? footUnit : null,
    source: 'fallback',
    confidence: 0.5,
    validSampleCount: 0,
    fallbackReason: null,
  };
  const safeFoot = Number.isFinite(footInfo.footUnit) && footInfo.footUnit > 0.1 ? footInfo.footUnit : FOOT;
  const frontHeel = lead === 'L' ? heelL : heelR;
  const frontToe = lead === 'L' ? toeL : toeR;
  const backHeel = rear === 'L' ? heelL : heelR;
  const backToe = rear === 'L' ? toeL : toeR;
  const frontVis = lead === 'L' ? visL : visR;
  const backVis = rear === 'L' ? visL : visR;
  const frontFootOK = frontVis >= 0.7 && !!frontHeel && !!frontToe;
  const backFootOK = backVis >= 0.7 && !!backHeel && !!backToe;
  const feetParallel = !frontFootOK || !backFootOK || (() => {
    const f1x = frontToe!.x - frontHeel!.x, f1z = frontToe!.z - frontHeel!.z;
    const f2x = backToe!.x - backHeel!.x, f2z = backToe!.z - backHeel!.z;
    const l1 = Math.hypot(f1x, f1z), l2 = Math.hypot(f2x, f2z);
    // Do NOT treat a foreshortened/collapsed 3D foot as parallel to the other foot.
    if (l1 < 0.04 || l2 < 0.04) return false;
    return (f1x * f2x + f1z * f2z) / (l1 * l2) >= 0.85;
  })();
  // Distinguish lateral/symmetrical stances (e.g. juchum, naranhi, moa) from longitudinal stances
  // with twisted monocular Z-depth BEFORE checking whether footDir agrees with the ankle line.
  const anklesBodyLateral = Math.abs(fa.x - ra.x) > Math.abs(fa.z - ra.z) * 1.35;
  const isLateralGeometry =
    !crane &&
    anklesBodyLateral &&
    effAcross > effAlong * 1.2 &&
    Math.abs(front - back) < 25 &&
    (feetParallel || Math.max(front, back) < 165);
  const earlyStepLen = Math.hypot(fa.x - ra.x, fa.z - ra.z);
  const earlyStepInconsistent =
    !isLateralGeometry &&
    earlyStepLen >= safeFoot * 1.15 &&
    footDir.hasFeet &&
    Math.abs((footDir.x * (fa.x - ra.x) + footDir.z * (fa.z - ra.z)) / earlyStepLen) < 0.7;
  const forwardHint =
    earlyStepInconsistent && earlyStepLen >= 0.1
      ? { x: (fa.x - ra.x) / earlyStepLen, z: (fa.z - ra.z) / earlyStepLen }
      : footDir;
  const projection = projectStanceToGround(fa, ra, forwardHint, gp);
  const adaptive = measureStanceAdaptive({
    projection,
    camYawRad: camYaw,
    imageFrames,
    groundPlane: gp,
    footUnitConfidence: footInfo.confidence,
    depthSeen,
    footStepInconsistent: earlyStepInconsistent,
  });

  const distL = adaptive.ankleDistanceM / safeFoot;
  const lengthL = adaptive.lengthM / safeFoot;
  const widthL = adaptive.widthM / safeFoot;
  const bodyLengthL = Math.abs(fa.z - ra.z) / safeFoot;
  const wide = effAcross > effAlong * 1.2;

  const canDetect = (s: StanceName) => isDetectEnabled(rules, s);
  const { name, sure } =
    crane && canDetect('hakdari')
      ? { name: 'hakdari' as const, sure: true }
      : pickStance({ distL, lengthL, widthL, bodyLengthL, feetParallel, wide, front, back, weight, depthOK, widthOK }, canDetect);

  const spec = STANCE_SPECS[name];
  const tol = computeStanceTolerance(stanceTolerancePct(rules));
  const issues: StanceIssue[] = [];
  const unseen = new Set<string>();
  const groupOn = rules.groups[name] !== false;
  const paramOn = (param: string) => {
    const r = rules.params[`${name}.${param}`];
    return r ? r.on : true;
  };
  /** The limits of the rule set in use; a set saved without one gets the default. */
  const limit = (param: string, nominal: number): [number, number] => {
    const r = rules.params[`${name}.${param}`] ?? DEFAULT_RULES.params[`${name}.${param}`];
    return r ? [r.min, r.max] : [nominal, nominal];
  };
  const push = (key: FaultId, value: number, ideal: [number, number], unit: StanceIssue['unit'], symmetric = false, extra?: { side?: 'L' | 'R'; rawM?: number }) => {
    if (!groupOn) return;
    issues.push({
      key,
      value: unit === 'pct' || unit === 'deg' ? Math.round(value) : round1(value),
      ideal,
      unit,
      ...(symmetric ? { symmetric: true } : {}),
      ...(extra?.side ? { side: extra.side } : {}),
      ...(extra?.rawM !== undefined ? { rawM: extra.rawM } : {}),
    });
  };
  const criteria: CriterionResult[] = [];
  const record = (key: FaultId, status: CriterionStatus, extra?: Omit<CriterionResult, 'key' | 'status'>) => {
    criteria.push({ key, status, ...extra });
  };

  const depth = (k: string) => { if (!depthOK) unseen.add(k); return depthOK; };
  const width = (k: string) => { if (!widthOK) unseen.add(k); return widthOK; };

  // For directional stances (Ap seogi, Ap kubi, Dwit kubi, Beom seogi), measure toe angles
  // against the stance forward vector (rear ankle -> front ankle) and require clear horizontal
  // foot length + depthOK. When MediaPipe's monocular Z-depth twists both feet away from the
  // ankle step line (|dot(footDir, stepUnit)| < 0.7), measure ST02 relative to the front foot
  // so ST01 does not produce false 50-70° errors on a straight front foot.
  const isLong = name === 'apSeogi' || name === 'apKubi' || name === 'dwitKubi' || name === 'beom';
  let fwdX = 0, fwdZ = 1;
  let footStepInconsistent = false;
  if (isLong && dist >= 0.1) {
    fwdX = (fa.x - ra.x) / dist;
    fwdZ = (fa.z - ra.z) / dist;
    if (footDir.hasFeet) {
      const alignStep = Math.abs(footDir.x * fwdX + footDir.z * fwdZ);
      footStepInconsistent = alignStep < 0.7;
    }
  }
  const isSymmetric = name === 'moa' || name === 'naranhi' || name === 'juchum';
  const canJudgeToeYaw = !isLong || depthOK;
  const minToeLen = isLong ? 0.08 : 0.04;
  const frontRel = evaluateFootOrientationReliability({
    heel: frontHeel,
    toe: frontToe,
    vis: frontVis,
    footUnit: safeFoot,
    camYawRad: camYaw,
    samples: midWithFeet.map((j) => ({ heel: j[`heel${lead}` as 'heelL'], toe: j[`toe${lead}` as 'toeL'] })),
  });
  const backRel = evaluateFootOrientationReliability({
    heel: backHeel,
    toe: backToe,
    vis: backVis,
    footUnit: safeFoot,
    camYawRad: camYaw,
    samples: midWithFeet.map((j) => ({ heel: j[`heel${rear}` as 'heelL'], toe: j[`toe${rear}` as 'toeL'] })),
  });

  // d01_03: front/left toe yaw, compensating diagonal angle between rear->front ankle line and travel axis.
  const diagAlong = Math.max(effAlong, Math.abs(fa.z - ra.z));
  const diagAcross = Math.max(effAcross, Math.abs(fa.x - ra.x));
  const diagOffsetDeg = isLong && diagAlong >= 0.05 ? Math.min(25, (Math.atan2(diagAcross, diagAlong) * 180) / Math.PI) : 0;
  if (paramOn('frontToe')) {
    if (!canJudgeToeYaw || footStepInconsistent || !frontRel.observable) {
      record('d01_03', 'UNOBSERVABLE', {
        confidence: frontRel.confidence,
        reason: !canJudgeToeYaw ? 'depth_unseen' : footStepInconsistent ? 'step_axis_mismatch' : frontRel.reason ?? 'front_foot_unreliable',
      });
    } else {
      const refX = isSymmetric ? 0 : fwdX;
      const refZ = isSymmetric ? 1 : fwdZ;
      const rawYaw = toeYawDeg(frontHeel, frontToe, refX, refZ, minToeLen);
      const yaw = rawYaw !== null ? Math.max(0, rawYaw - diagOffsetDeg) : null;
      const [minToe, maxToe] = limit('frontToe', spec.frontToeDeg);
      const ideal: [number, number] = [Math.max(0, minToe - Math.round(tol.marginDeg)), maxToe + Math.round(tol.marginDeg)];
      if (yaw === null) {
        record('d01_03', 'UNOBSERVABLE', { confidence: frontRel.confidence, reason: 'foot_foreshortened' });
      } else if (yaw < minToe - tol.marginDeg || yaw > maxToe + tol.marginDeg) {
        push('d01_03', yaw, ideal, 'deg', isSymmetric);
        record('d01_03', 'FAIL', { value: Math.round(yaw), ideal, unit: 'deg', confidence: frontRel.confidence });
      } else {
        record('d01_03', 'PASS', { value: Math.round(yaw), ideal, unit: 'deg', confidence: frontRel.confidence });
      }
    }
  }
  // d01_04: back/right toe yaw (3D world angle + 2D image foreshortening)
  if (paramOn('backToe')) {
    if (!canJudgeToeYaw || (!backRel.observable && !(clearSideOn2D && backFootOK))) {
      record('d01_04', 'UNOBSERVABLE', {
        confidence: backRel.confidence,
        reason: !canJudgeToeYaw ? 'depth_unseen' : backRel.reason ?? 'back_foot_unreliable',
      });
    } else {
      let refX = isSymmetric ? 0 : fwdX;
      let refZ = isSymmetric ? 1 : fwdZ;
      if (isLong && frontFootOK && frontHeel && frontToe) {
        const fdx = frontToe.x - frontHeel.x;
        const fdz = frontToe.z - frontHeel.z;
        const fl = Math.hypot(fdx, fdz);
        if (fl >= 0.04) {
          refX = fdx / fl;
          refZ = fdz / fl;
        }
      }
      const yaw3D =
        backRel.observable && footHorizontalLen(backHeel, backToe) >= minToeLen
          ? toeYawDeg(backHeel, backToe, refX, refZ, minToeLen)
          : null;
      const yaw2D =
        clearSideOn2D && frontSpan2D !== undefined && backSpan2D !== undefined && frontSpan2D > 0
          ? (Math.acos(Math.max(0, Math.min(1, backSpan2D / frontSpan2D))) * 180) / Math.PI
          : null;
      const yaw = yaw3D !== null || yaw2D !== null ? Math.max(yaw3D ?? 0, yaw2D ?? 0) : null;
      const [minToe, maxToe] = limit('backToe', spec.backToeDeg);
      const ideal: [number, number] = [Math.max(0, minToe - Math.round(tol.marginDeg)), maxToe + Math.round(tol.marginDeg)];
      if (yaw === null) {
        record('d01_04', 'UNOBSERVABLE', { confidence: backRel.confidence, reason: 'foot_foreshortened' });
      } else if (yaw < minToe - tol.marginDeg || yaw > maxToe + tol.marginDeg) {
        push('d01_04', yaw, ideal, 'deg', isSymmetric);
        record('d01_04', 'FAIL', { value: Math.round(yaw), ideal, unit: 'deg', confidence: backRel.confidence });
      } else {
        record('d01_04', 'PASS', { value: Math.round(yaw), ideal, unit: 'deg', confidence: backRel.confidence });
      }
    }
  }

  const evalLengthL = lengthL;
  const evalWidthL = widthL;
  const lenObservable = depthOK && adaptive.lengthConfidence >= 0.35;
  const widObservable = widthOK && adaptive.widthConfidence >= 0.35;

  // d01_01: longitudinal ankle-to-ankle length (in L)
  if (spec.lengthL === null) {
    record('d01_01', 'NOT_APPLICABLE');
  } else if (paramOn('length')) {
    if (!depth('length') || !lenObservable) {
      unseen.add('length');
      record('d01_01', 'UNOBSERVABLE', { confidence: adaptive.lengthConfidence, reason: depthOK ? 'low_length_confidence' : 'depth_unseen' });
    } else {
      const [minL, maxL] = limit('length', spec.lengthL[0]);
      const m = tol.marginL(maxL);
      const lo = round1(Math.max(0, minL - m)), hi = round1(maxL + m);
      const v = round1(evalLengthL);
      if (v < lo || v > hi) {
        push('d01_01', v, [lo, hi], 'foot');
        record('d01_01', 'FAIL', { value: v, ideal: [lo, hi], unit: 'foot', confidence: adaptive.lengthConfidence });
      } else {
        record('d01_01', 'PASS', { value: v, ideal: [lo, hi], unit: 'foot', confidence: adaptive.lengthConfidence });
      }
    }
  }

  // d01_02: lateral ankle-to-ankle width (in L)
  if (spec.widthL === null) {
    record('d01_02', 'NOT_APPLICABLE');
  } else if (paramOn('width')) {
    if (!width('width') || !widObservable) {
      unseen.add('width');
      record('d01_02', 'UNOBSERVABLE', { confidence: adaptive.widthConfidence, reason: widthOK ? 'low_width_confidence' : 'width_unseen' });
    } else {
      const [minW, maxW] = limit('width', spec.widthL[0]);
      const m = tol.marginL(maxW);
      const lo = round1(Math.max(0, minW - m)), hi = round1(maxW + m);
      const v = round1(evalWidthL);
      if (v < lo || v > hi) {
        push('d01_02', v, [lo, hi], 'foot');
        record('d01_02', 'FAIL', { value: v, ideal: [lo, hi], unit: 'foot', confidence: adaptive.widthConfidence });
      } else {
        record('d01_02', 'PASS', { value: v, ideal: [lo, hi], unit: 'foot', confidence: adaptive.widthConfidence });
      }
    }
  }

  // d01_08: estimated weight distribution from hip projection (proxy, not force-plate mass)
  const share = weight * 100;
  if (name === 'hakdari') {
    record('d01_08', 'NOT_APPLICABLE');
  } else if (paramOn('weight')) {
    if (!depth('weight')) {
      record('d01_08', 'UNOBSERVABLE', { reason: 'depth_unseen' });
    } else {
      const [minShare, maxShare] = limit('weight', spec.weightFrontPct);
      const lo = Math.max(0, minShare - tol.marginPct);
      const hi = Math.min(100, maxShare + tol.marginPct);
      if (share < lo || share > hi) {
        push('d01_08', share, [Math.round(lo), Math.round(hi)], 'pct');
        record('d01_08', 'FAIL', { value: Math.round(share), ideal: [Math.round(lo), Math.round(hi)], unit: 'pct', confidence: adaptive.lengthConfidence });
      } else {
        record('d01_08', 'PASS', { value: Math.round(share), ideal: [Math.round(lo), Math.round(hi)], unit: 'pct', confidence: adaptive.lengthConfidence });
      }
    }
  }

  // d01_07: Signed Knee Deviation relative to each bent leg's local hip -> ankle axis
  // (pose-derived geometric proxy normalized by athlete leg length; NOT clinical valgus/varus).
  if (spec.kneeDevPct === null) {
    record('d01_07', 'NOT_APPLICABLE');
  } else {
    const [minSpec, maxSpec] = spec.kneeDevPct;
    const lo = Math.round(minSpec - tol.marginKneePct);
    const hi = Math.round(maxSpec + tol.marginKneePct);
    const ideal: [number, number] = [lo, hi];
    const legChecks: { side: 'L' | 'R'; vis: number; req: 'straight' | 'bent'; heel?: Vec3; toe?: Vec3; rel: typeof frontRel }[] = [
      { side: lead, vis: frontVis, req: spec.frontKnee, heel: frontHeel, toe: frontToe, rel: frontRel },
      { side: rear, vis: backVis, req: spec.backKnee, heel: backHeel, toe: backToe, rel: backRel },
    ];
    const results: SignedKneeDeviationResult[] = [];
    for (const ch of legChecks) {
      if (ch.req !== 'bent') continue;
      const samples = mid.map((j) => ({
        hip: j[`hip${ch.side}` as 'hipL'],
        knee: j[`knee${ch.side}` as 'kneeL'],
        ankle: j[`ankle${ch.side}` as 'ankleL'],
        hipL: j.hipL,
        hipR: j.hipR,
      }));
      const footDirVec = ch.rel.observable && ch.heel && ch.toe
        ? { x: ch.toe.x - ch.heel.x, z: ch.toe.z - ch.heel.z }
        : undefined;
      results.push(measureSignedKneeDeviation({
        side: ch.side,
        samples,
        groundPlane: gp,
        vis: ch.vis,
        camYawRad: camYaw,
        viewObservable: widthOK || Math.abs(Math.cos(camYaw)) >= 0.55,
        footReliability: ch.rel,
        footDir: footDirVec,
      }));
    }
    const observable = results.filter((r) => r.observable && r.signedDevPct !== null);
    if (!observable.length) {
      const reason = results.find((r) => r.reason)?.reason ?? (!widthOK ? 'view_not_frontal' : 'leg_occluded');
      record('d01_07', 'UNOBSERVABLE', { reason });
    } else {
      // Pick the leg with the largest violation outside [lo, hi]; if all pass, pick the largest |signedDevPct|.
      const overshoot = (v: number) => (v < lo ? lo - v : v > hi ? v - hi : 0);
      const worst = observable.reduce((a, b) => {
        const oa = overshoot(a.signedDevPct!), ob = overshoot(b.signedDevPct!);
        if (ob !== oa) return ob > oa ? b : a;
        return Math.abs(b.signedDevPct!) > Math.abs(a.signedDevPct!) ? b : a;
      });
      const devPct = worst.signedDevPct!;
      const failed = devPct < lo || devPct > hi;
      if (failed) {
        const reason = devPct > hi ? 'inward_knee_collapse' : 'excessive_outward_knee';
        push('d01_07', devPct, ideal, 'pct', isSymmetric, { side: worst.side, rawM: worst.signedDevM ?? undefined });
        record('d01_07', 'FAIL', {
          value: Math.round(devPct),
          ideal,
          unit: 'pct',
          confidence: worst.confidence,
          side: worst.side,
          rawM: worst.signedDevM ?? undefined,
          reason,
        });
      } else {
        record('d01_07', 'PASS', {
          value: Math.round(devPct),
          ideal,
          unit: 'pct',
          confidence: worst.confidence,
          side: worst.side,
          rawM: worst.signedDevM ?? undefined,
        });
      }
    }
  }

  // d01_09: pelvis drop ratio relative to athlete leg length (proxy for CoM height, NOT force-plate CoM)
  if (!Number.isFinite(standingPelvisY) || standingPelvisY <= 0.5 || gp.confidence < 0.45 || Math.abs(gp.pitchDeg) > 20) {
    record('d01_09', 'UNOBSERVABLE', { value: Math.round(drop), unit: 'cm', reason: Math.abs(gp.pitchDeg) > 20 ? 'camera_pitch_too_high' : 'low_ground_confidence' });
  } else {
    const dropRatio = Math.max(0, (standingPelvisY - p.pelvis.y) / AVATAR_LEG_M);
    const dropPct = Math.round(dropRatio * 100);
    const [minR, maxR] = spec.pelvisDropRatio;
    const loPct = Math.round(Math.max(0, minR - tol.marginDropRatio) * 100);
    const hiPct = Math.round((maxR + tol.marginDropRatio) * 100);
    if (dropPct < loPct || dropPct > hiPct) {
      push('d01_09', dropPct, [loPct, hiPct], 'pct');
      record('d01_09', 'FAIL', { value: dropPct, ideal: [loPct, hiPct], unit: 'pct', confidence: gp.confidence });
    } else {
      record('d01_09', 'PASS', { value: dropPct, ideal: [loPct, hiPct], unit: 'pct', confidence: gp.confidence });
    }
  }

  // d01_11: heel position (single fault per stance using ground-plane normal; worst offending heel wins)
  const frontBase = heelBaseline ? (lead === 'L' ? heelBaseline.L : heelBaseline.R) : undefined;
  const backBase = heelBaseline ? (rear === 'L' ? heelBaseline.L : heelBaseline.R) : undefined;
  const flatMax = round1(tol.heelFlatL);
  const heelCandidates: { status: CriterionStatus; value?: number; ideal?: [number, number]; confidence?: number; reason?: string }[] = [];
  if (frontFootOK && frontHeel && frontToe) {
    const lift = measureHeelLiftL(frontHeel, frontToe, safeFoot, frontBase, gp.normal);
    if (lift) {
      const raisedLift = round1(Math.max(0, frontBase !== undefined ? lift.raw - frontBase : lift.raw));
      if (spec.frontHeel === 'flat' && lift.adjusted > flatMax) {
        heelCandidates.push({ status: 'FAIL', value: round1(lift.adjusted), ideal: [0, flatMax], confidence: Math.min(frontVis, gp.confidence) });
      } else if (spec.frontHeel === 'raised' && raisedLift < 0.03) {
        heelCandidates.push({ status: 'FAIL', value: raisedLift, ideal: [0.03, 0.4], confidence: Math.min(frontVis, gp.confidence) });
      } else {
        heelCandidates.push({ status: 'PASS', value: round1(spec.frontHeel === 'raised' ? raisedLift : lift.adjusted), confidence: Math.min(frontVis, gp.confidence) });
      }
    } else {
      heelCandidates.push({ status: 'UNOBSERVABLE', reason: 'foot_foreshortened' });
    }
  } else {
    heelCandidates.push({ status: 'UNOBSERVABLE', reason: 'front_foot_occluded' });
  }
  if (backFootOK && backHeel && backToe) {
    const lift = measureHeelLiftL(backHeel, backToe, safeFoot, backBase, gp.normal);
    if (lift) {
      if (spec.backHeel === 'flat' && lift.adjusted > flatMax) {
        heelCandidates.push({ status: 'FAIL', value: round1(lift.adjusted), ideal: [0, flatMax], confidence: Math.min(backVis, gp.confidence) });
      } else {
        heelCandidates.push({ status: 'PASS', value: round1(lift.adjusted), confidence: Math.min(backVis, gp.confidence) });
      }
    } else {
      heelCandidates.push({ status: 'UNOBSERVABLE', reason: 'foot_foreshortened' });
    }
  } else {
    heelCandidates.push({ status: 'UNOBSERVABLE', reason: 'back_foot_occluded' });
  }
  const heelFails = heelCandidates.filter((c) => c.status === 'FAIL');
  const heelPasses = heelCandidates.filter((c) => c.status === 'PASS');
  if (heelFails.length > 0) {
    const worst = heelFails.sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
    push('d01_11', worst.value ?? 0, worst.ideal ?? [0, flatMax], 'foot');
    record('d01_11', 'FAIL', { value: worst.value, ideal: worst.ideal, unit: 'foot', confidence: worst.confidence });
  } else if (heelPasses.length > 0) {
    const best = heelPasses.sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
    record('d01_11', 'PASS', { value: best.value, unit: 'foot', confidence: best.confidence });
  } else {
    record('d01_11', 'UNOBSERVABLE', { reason: heelCandidates[0]?.reason ?? 'feet_occluded' });
  }

  // d01_05 / d01_06: front & back knee bend angles
  const read = (side: 'L' | 'R', angle: number): KneeRead | null => (knees ? knees[side] : { straight: angle, bent: angle, shown: angle });
  const frontRead = read(lead, front), backRead = read(rear, back);
  const clearMargin = activeParam(rules, 'camera.clearDeg')?.max ?? 0;
  const checkKnee = (code: 'd01_05' | 'd01_06', param: 'knee' | 'backKnee', req: 'straight' | 'bent', k: KneeRead | null, seen: boolean) => {
    if (!k) {
      record(code, 'UNOBSERVABLE', { reason: 'knee_occluded' });
      return;
    }
    if (!seen) unseen.add('knees');
    const slack = tol.marginDeg + (seen ? 0 : clearMargin);
    if (req === 'straight') {
      const minDeg = Math.max(0, limit(param, 180)[0] - slack);
      if (k.straight < minDeg) {
        push(code, k.straight, [Math.round(minDeg), 180], 'deg');
        record(code, 'FAIL', { value: Math.round(k.straight), ideal: [Math.round(minDeg), 180], unit: 'deg', confidence: seen ? 0.85 : 0.55 });
      } else {
        record(code, 'PASS', { value: Math.round(k.straight), ideal: [Math.round(minDeg), 180], unit: 'deg', confidence: seen ? 0.85 : 0.55 });
      }
    } else {
      const maxDeg = Math.min(180, 180 - tol.marginDeg);
      if (k.bent >= maxDeg + (seen ? 0 : clearMargin)) {
        push(code, k.bent, [0, Math.round(maxDeg)], 'deg');
        record(code, 'FAIL', { value: Math.round(k.bent), ideal: [0, Math.round(maxDeg)], unit: 'deg', confidence: seen ? 0.85 : 0.55 });
      } else {
        record(code, 'PASS', { value: Math.round(k.bent), ideal: [0, Math.round(maxDeg)], unit: 'deg', confidence: seen ? 0.85 : 0.55 });
      }
    }
  };
  const kneeSeen = name === 'juchum' ? widthOK : depthOK;
  const backKneeParam = name === 'apKubi' ? 'backKnee' : 'knee';
  if (paramOn('knee')) checkKnee('d01_05', 'knee', spec.frontKnee, frontRead, kneeSeen);
  if (paramOn(backKneeParam)) checkKnee('d01_06', backKneeParam, spec.backKnee, backRead, kneeSeen);

  // d01_10: trunk lean (all directions)
  if (name === 'hakdari') {
    record('d01_10', 'NOT_APPLICABLE');
  } else if (paramOn('lean')) {
    const r = sub(p.neck, p.pelvis);
    const lf = (Math.abs(Math.atan2(r.z, r.y)) * 180) / Math.PI, ls = (Math.abs(Math.atan2(r.x, r.y)) * 180) / Math.PI;
    if (!depthOK && !widthOK) {
      record('d01_10', 'UNOBSERVABLE', { reason: 'view_unseen' });
    } else {
      const measuredLean = Math.max(depthOK ? lf : 0, widthOK ? ls : 0);
      const maxLean = limit('lean', spec.leanDeg)[1] + tol.marginDeg;
      if (measuredLean > maxLean) {
        push('d01_10', measuredLean, [0, Math.round(maxLean)], 'deg');
        record('d01_10', 'FAIL', { value: Math.round(measuredLean), ideal: [0, Math.round(maxLean)], unit: 'deg', confidence: Math.max(depthOK ? 0.8 : 0, widthOK ? 0.8 : 0) });
      } else {
        record('d01_10', 'PASS', { value: Math.round(measuredLean), ideal: [0, Math.round(maxLean)], unit: 'deg', confidence: Math.max(depthOK ? 0.8 : 0, widthOK ? 0.8 : 0) });
      }
    }
  }

  const applicable = criteria.filter((c) => c.status !== 'NOT_APPLICABLE');
  const observableCount = applicable.filter((c) => c.status !== 'UNOBSERVABLE').length;
  const coverage = applicable.length ? Math.round((observableCount / applicable.length) * 100) / 100 : 1;
  const debug: StanceMeasurementDebug = {
    rawFootLength: footInfo.rawFootLength,
    calibratedFootUnit: footInfo.calibratedFootUnit,
    estimatedFootUnit: footInfo.estimatedFootUnit,
    footUnitSource: footInfo.source,
    footUnitConfidence: footInfo.confidence,
    validSampleCount: footInfo.validSampleCount,
    fallbackReason: footInfo.fallbackReason,
    groundPlaneConfidence: gp.confidence,
    groundPlaneSource: gp.source,
    raw2DAnkleDistance: adaptive.raw2DAnkleDistance,
    raw3DAnkleDistance: adaptive.raw3DAnkleDistance,
    projectedStanceLength: Math.round(projection.projectedStanceLength * 1000) / 1000,
    projectedStanceWidth: Math.round(projection.projectedStanceWidth * 1000) / 1000,
    verticalDifference: Math.round(adaptive.verticalDifferenceM * 1000) / 1000,
    ankleDistance: Math.round(adaptive.ankleDistanceM * 1000) / 1000,
    cameraViewAngle: adaptive.cameraViewAngle,
    lengthConfidence: adaptive.lengthConfidence,
    widthConfidence: adaptive.widthConfidence,
    measurementConfidence: adaptive.measurementConfidence,
    fusionWeight2D: adaptive.fusionWeight2D,
    disagreement2D3D: adaptive.disagreement2D3D,
    measurementSource: adaptive.measurementSource,
    measurementCoverage: coverage,
    finalNormalizedValue: { lengthL: round1(evalLengthL), widthL: round1(evalWidthL) },
  };

  return { name, sure, length: evalLengthL, width: evalWidthL, frontKnee: frontRead?.shown ?? front, backKnee: backRead?.shown ?? back, weight, drop, lean, lead: isLong && (viewMode === 'left' || viewMode === 'right' || Math.abs(Math.sin(heading)) >= 0.5) ? lead : crane ?? null, issues, unseen: [...unseen], criteria, coverage, debug };
}

/** Standing pelvis height = 95th percentile of pelvis y over the clip (fallback 0.98 m). */
export function standingPelvisY(ys: number[]): number { if (!ys.length) return 0.98; const s = [...ys].sort((a, b) => a - b); return s[Math.floor(s.length * 0.95)]; }
export { median };
