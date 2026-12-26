import { AVATAR } from './skeleton';
import { clamp01, len, median, sub } from './geometry';
import { STRIDE } from './types';
import type { Vec3 } from './types';

export const AVATAR_LEG_M = AVATAR.thigh + AVATAR.shin; // 0.90 m
export const FALLBACK_FOOT_M = 0.25;
/** Standard anthropometric fallback ratio (foot length / total thigh+shin length). */
export const ANATOMICAL_FOOT_TO_LEG = 0.28;

export type FootUnitSource = 'calibrated' | 'measured_2d' | 'measured_3d' | 'anatomical' | 'fallback';

export interface AthleteCalibration {
  /** Athlete's real foot length in metres (heel to longest toe). */
  footLengthM?: number;
  /** Athlete's real leg length (hip->knee + knee->ankle) in metres. */
  legLengthM?: number;
}

export interface FootPercentiles {
  p50: number;
  p80: number;
  p85: number;
  p90: number;
}

export interface FootUnitEstimate {
  /** Immutable foot unit (L) in avatar metres used across the entire run. */
  footUnit: number;
  /** Raw median measured foot length in source metres (before avatar scaling), or null if unavailable. */
  rawFootLength: number | null;
  /** Scaled foot unit from explicit athlete calibration, or null if not provided. */
  calibratedFootUnit: number | null;
  /** Scaled foot unit estimated from video observations or anatomical ratio, or null if fallback. */
  estimatedFootUnit: number | null;
  source: FootUnitSource;
  confidence: number;
  validSampleCount: number;
  fallbackReason: string | null;
  percentiles?: FootPercentiles;
}

export interface FootUnitInput {
  world?: number[][];
  image?: (number[] | undefined)[];
  scale: number;
  liftedMask?: boolean[];
  calibration?: AthleteCalibration;
  /** Optional override for percentile selection during empirical evaluation (default `'p85'`). */
  percentile?: keyof FootPercentiles;
}

const MIN_SAMPLES = 5;
const MAX_DISPERSION = 0.25;
const MIN_FOOT_VIS = 0.75;
const MIN_LEG_VIS = 0.65;
const SIDE_ON_RATIO_MAX = 0.50;
const MAX_FOOT_SLOPE_2D = 0.35;

/** Linear-interpolated quantile for a sorted non-empty ascending array. */
export function quantileSorted(sorted: readonly number[], q: number): number {
  if (!sorted.length) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = clamp01(q) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function computePercentiles(sorted: readonly number[]): FootPercentiles {
  return {
    p50: quantileSorted(sorted, 0.5),
    p80: quantileSorted(sorted, 0.8),
    p85: quantileSorted(sorted, 0.85),
    p90: quantileSorted(sorted, 0.9),
  };
}

function dist3W(w: number[], a: number, b: number): number {
  return Math.hypot(
    w[a * STRIDE] - w[b * STRIDE],
    w[a * STRIDE + 1] - w[b * STRIDE + 1],
    w[a * STRIDE + 2] - w[b * STRIDE + 2],
  );
}

function dist2I(im: number[], a: number, b: number): number {
  return Math.hypot(im[a * 3] - im[b * 3], im[a * 3 + 1] - im[b * 3 + 1]);
}

function legLen3W(w: number[]): number {
  return (dist3W(w, 23, 25) + dist3W(w, 25, 27) + dist3W(w, 24, 26) + dist3W(w, 26, 28)) / 2;
}

function legLen2I(im: number[]): number {
  return (dist2I(im, 23, 25) + dist2I(im, 25, 27) + dist2I(im, 24, 26) + dist2I(im, 26, 28)) / 2;
}

/**
 * Tiered Adaptive Foot Unit estimator.
 * Produces one immutable `L` (in avatar metres, `AVATAR_LEG_M = 0.90 m`) per run:
 *   1. `calibrated` — explicit athlete foot length calibration
 *   2. `measured_2d` — upper-percentile (default `p85`) side-on 2D `foot/leg` across high-vis planted frames
 *   3. `measured_3d` — plausible 3D `heel->toe` (rejects collapsed BlazePose 3D feet)
 *   4. `anatomical` — anthropometric `foot/leg` fallback (honestly capped confidence <= 0.55)
 *   5. `fallback` — fixed `0.25 m` when leg landmarks are missing
 */
export function resolveFootUnit(input: FootUnitInput): FootUnitEstimate {
  const safeScale = Number.isFinite(input.scale) && input.scale > 0 ? input.scale : 1;
  const pickQ = input.percentile ?? 'p85';

  // Compute raw 3D leg median once so we can detect missing leg landmarks & reject collapsed feet.
  const legSamples: number[] = [];
  if (input.world) {
    for (const w of input.world) {
      if (!w || w.length < 33 * STRIDE) continue;
      if ([23, 24, 25, 26, 27, 28].some((i) => w[i * STRIDE + 3] < MIN_LEG_VIS)) continue;
      const l = legLen3W(w);
      if (l > 0.3 && l < 1.6) legSamples.push(l);
    }
  }
  const hasValidLegs = legSamples.length >= 1;
  const rawLegMedian = hasValidLegs ? median(legSamples) : null;

  // Tier 1: Explicit athlete calibration.
  const cal = input.calibration;
  if (cal?.footLengthM && Number.isFinite(cal.footLengthM) && cal.footLengthM > 0.1 && cal.footLengthM < 0.45) {
    const calScale = cal.legLengthM && Number.isFinite(cal.legLengthM) && cal.legLengthM > 0.3
      ? AVATAR_LEG_M / cal.legLengthM
      : safeScale;
    const calibratedFootUnit = cal.footLengthM * calScale;
    return {
      footUnit: calibratedFootUnit,
      rawFootLength: cal.footLengthM,
      calibratedFootUnit,
      estimatedFootUnit: calibratedFootUnit,
      source: 'calibrated',
      confidence: 0.98,
      validSampleCount: 1,
      fallbackReason: null,
    };
  }

  if (!input.world || input.world.length === 0 || !hasValidLegs) {
    return {
      footUnit: FALLBACK_FOOT_M,
      rawFootLength: null,
      calibratedFootUnit: null,
      estimatedFootUnit: null,
      source: 'fallback',
      confidence: 0.2,
      validSampleCount: 0,
      fallbackReason: 'missing_landmarks',
    };
  }

  // Tier 2: High-confidence side-on 2D `foot/leg` observations (immune to 3D foot collapse).
  const samples2dAvatar: number[] = [];
  const raw3dAll: number[] = [];
  const samples3dAvatar: number[] = [];
  const reasons: string[] = [];

  for (let k = 0; k < input.world.length; k++) {
    if (input.liftedMask?.[k]) continue;
    const w = input.world[k];
    if (!w || w.length < 33 * STRIDE) continue;
    if ([23, 24, 25, 26, 27, 28].some((i) => w[i * STRIDE + 3] < MIN_LEG_VIS)) continue;
    const leg3 = legLen3W(w);
    if (leg3 <= 0.3) continue;

    // Collect 3D candidates independently.
    for (const [hIdx, tIdx] of [[29, 31], [30, 32]] as const) {
      if (w[hIdx * STRIDE + 3] < MIN_FOOT_VIS || w[tIdx * STRIDE + 3] < MIN_FOOT_VIS) continue;
      const d3 = dist3W(w, hIdx, tIdx);
      raw3dAll.push(d3);
      const ratio3 = d3 / leg3;
      if (ratio3 >= 0.22 && ratio3 <= 0.36) {
        samples3dAvatar.push(d3 * safeScale);
      }
    }

    // Collect 2D side-on candidates if isotropic image landmarks are present.
    const im = input.image?.[k];
    if (!im || im.length < 33 * 3) continue;
    const leg2 = legLen2I(im);
    if (leg2 <= 0.08) continue;

    // Check side-on framing using shoulder width / torso length.
    const shW = dist2I(im, 11, 12);
    const torsoH = Math.hypot(
      (im[11 * 3] + im[12 * 3] - im[23 * 3] - im[24 * 3]) / 2,
      (im[11 * 3 + 1] + im[12 * 3 + 1] - im[23 * 3 + 1] - im[24 * 3 + 1]) / 2,
    );
    if (torsoH <= 0.04 || shW / torsoH > SIDE_ON_RATIO_MAX) continue;

    for (const [hIdx, tIdx] of [[29, 31], [30, 32]] as const) {
      if (w[hIdx * STRIDE + 3] < MIN_FOOT_VIS || w[tIdx * STRIDE + 3] < MIN_FOOT_VIS) continue;
      const dx2 = Math.abs(im[tIdx * 3] - im[hIdx * 3]);
      const dy2 = Math.abs(im[tIdx * 3 + 1] - im[hIdx * 3 + 1]);
      if (dx2 < 1e-4 || dy2 / dx2 >= MAX_FOOT_SLOPE_2D) continue;
      const d2 = Math.hypot(dx2, dy2);
      const ratio2 = d2 / leg2;
      if (ratio2 >= 0.20 && ratio2 <= 0.38) {
        samples2dAvatar.push(ratio2 * AVATAR_LEG_M);
      }
    }
  }

  const rawFootMedian = raw3dAll.length ? median(raw3dAll) : null;

  if (samples2dAvatar.length >= MIN_SAMPLES) {
    const sorted = [...samples2dAvatar].sort((a, b) => a - b);
    const p25 = quantileSorted(sorted, 0.25);
    const p75 = quantileSorted(sorted, 0.75);
    const pct = computePercentiles(sorted);
    const disp = (p75 - p25) / Math.max(1e-6, pct.p50);
    if (disp <= MAX_DISPERSION) {
      const est = pct[pickQ];
      const countScore = clamp01(sorted.length / 30);
      const dispScore = clamp01(1 - disp / (MAX_DISPERSION * 1.6));
      const confidence = Math.round((0.55 + 0.25 * countScore + 0.15 * dispScore) * 100) / 100;
      return {
        footUnit: est,
        rawFootLength: rawFootMedian ?? est / safeScale,
        calibratedFootUnit: null,
        estimatedFootUnit: est,
        source: 'measured_2d',
        confidence,
        validSampleCount: sorted.length,
        fallbackReason: null,
        percentiles: pct,
      };
    }
    reasons.push('2d_high_dispersion');
  } else {
    reasons.push(input.image?.some(Boolean) ? 'insufficient_2d_side_on_samples' : 'no_2d_landmarks');
  }

  // Tier 3: Plausible 3D `heel->toe` (rejects collapsed BlazePose 3D feet).
  if (samples3dAvatar.length >= MIN_SAMPLES) {
    const sorted = [...samples3dAvatar].sort((a, b) => a - b);
    const p25 = quantileSorted(sorted, 0.25);
    const p75 = quantileSorted(sorted, 0.75);
    const pct = computePercentiles(sorted);
    const disp = (p75 - p25) / Math.max(1e-6, pct.p50);
    if (disp <= MAX_DISPERSION) {
      const est = pct[pickQ];
      const countScore = clamp01(sorted.length / 30);
      const dispScore = clamp01(1 - disp / (MAX_DISPERSION * 1.6));
      const confidence = Math.round((0.50 + 0.20 * countScore + 0.15 * dispScore) * 100) / 100;
      return {
        footUnit: est,
        rawFootLength: rawFootMedian ?? est / safeScale,
        calibratedFootUnit: null,
        estimatedFootUnit: est,
        source: 'measured_3d',
        confidence,
        validSampleCount: sorted.length,
        fallbackReason: null,
        percentiles: pct,
      };
    }
    reasons.push('3d_high_dispersion');
  } else {
    reasons.push(raw3dAll.length > 0 ? '3d_foot_collapsed_or_out_of_range' : 'insufficient_3d_foot_vis');
  }

  // Tier 4: Anthropometric fallback (`foot/leg`), honestly capped confidence (<= 0.55).
  const estAnat = ANATOMICAL_FOOT_TO_LEG * AVATAR_LEG_M;
  return {
    footUnit: estAnat,
    rawFootLength: rawFootMedian ?? (rawLegMedian ? rawLegMedian * ANATOMICAL_FOOT_TO_LEG : null),
    calibratedFootUnit: null,
    estimatedFootUnit: estAnat,
    source: 'anatomical',
    confidence: 0.5,
    validSampleCount: Math.max(samples2dAvatar.length, samples3dAvatar.length),
    fallbackReason: reasons.join('; '),
  };
}

// -------------------------------------------------------------------------------------------------
// Phase 2 — Hip-Invariant Ground Plane Estimation & Stance Frame Projection
// -------------------------------------------------------------------------------------------------

export type GroundPlaneSource = 'floor_contacts' | 'default_vertical';

export interface GroundPlane {
  /** Unit normal pointing upward from the floor (in the body/world Y-up, Z-forward convention). */
  normal: Vec3;
  source: GroundPlaneSource;
  confidence: number;
  /** Estimated floor pitch (forward tilt, deg). */
  pitchDeg: number;
  /** Estimated floor roll (lateral tilt, deg). */
  rollDeg: number;
  validSampleCount: number;
  fallbackReason: string | null;
}

export interface StanceProjection {
  /** Raw 3D Euclidean distance between the two ankles (for diagnostics only, never ST03 directly). */
  raw3DAnkleDistance: number;
  /** Ankle-to-ankle height difference along the ground normal. */
  verticalDifference: number;
  /** Overall ankle-to-ankle distance projected onto the ground plane. */
  ankleDistance: number;
  /** Longitudinal (front-back) stance length along ground-projected forward axis. */
  projectedStanceLength: number;
  /** Lateral (side-to-side) stance width along ground-projected lateral axis. */
  projectedStanceWidth: number;
  /** Orthonormal stance axes on the ground plane. */
  uForward: Vec3;
  uLateral: Vec3;
}

const DEFAULT_UP: Vec3 = { x: 0, y: 1, z: 0 };
const GROUND_MIN_SAMPLES = 5;
const GROUND_MAX_TILT_DEG = 25;
const GROUND_MAX_MAD_DEG = 12;
const GROUND_MIN_SIN = 0.30; // minimum sin(angle) between paired vectors to avoid collinear noise

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const normalize = (v: Vec3): Vec3 => {
  const l = len(v);
  return l > 1e-8 ? { x: v.x / l, y: v.y / l, z: v.z / l } : DEFAULT_UP;
};
const worldUp = (w: number[], idx: number): Vec3 => ({
  x: w[idx * STRIDE],
  y: -w[idx * STRIDE + 1],
  z: -w[idx * STRIDE + 2],
});

/**
 * Estimate the floor normal from **within-frame** translation-invariant floor contact vectors
 * (`heelL/R`, `toeL/R` — never ankles, and never pooling raw hip-centered points across frames).
 * Falls back honestly to `(0, 1, 0)` with lower confidence when insufficient non-collinear
 * floor contact pairs exist or angular dispersion is too high.
 */
export function estimateGroundPlane(world?: number[][], liftedMask?: boolean[], minVis = 0.7): GroundPlane {
  if (!world || world.length === 0) {
    return {
      normal: DEFAULT_UP,
      source: 'default_vertical',
      confidence: 0.4,
      pitchDeg: 0,
      rollDeg: 0,
      validSampleCount: 0,
      fallbackReason: 'missing_world_landmarks',
    };
  }

  const maxTiltCos = Math.cos((GROUND_MAX_TILT_DEG * Math.PI) / 180);
  const normals: Vec3[] = [];

  for (let k = 0; k < world.length; k++) {
    if (liftedMask?.[k]) continue;
    const w = world[k];
    if (!w || w.length < 33 * STRIDE) continue;
    if ([29, 30, 31, 32].some((i) => w[i * STRIDE + 3] < minVis)) continue;

    const heelL = worldUp(w, 29);
    const heelR = worldUp(w, 30);
    const toeL = worldUp(w, 31);
    const toeR = worldUp(w, 32);

    // Translation-invariant floor-contact vectors within this single frame.
    const fL = sub(toeL, heelL);
    const fR = sub(toeR, heelR);
    const acrossH = sub(heelL, heelR);
    const acrossT = sub(toeL, toeR);
    const pairs: [Vec3, Vec3][] = [
      [fL, acrossH],
      [fR, acrossH],
      [fL, acrossT],
      [fR, acrossT],
    ];

    let sumX = 0, sumY = 0, sumZ = 0, count = 0;
    for (const [u, v] of pairs) {
      const lu = len(u), lv = len(v);
      if (lu < 0.06 || lv < 0.06) continue;
      const c = cross(u, v);
      const lc = len(c);
      if (lc / (lu * lv) < GROUND_MIN_SIN) continue;
      let n = { x: c.x / lc, y: c.y / lc, z: c.z / lc };
      if (n.y < 0) n = { x: -n.x, y: -n.y, z: -n.z };
      if (n.y < maxTiltCos) continue;
      sumX += n.x; sumY += n.y; sumZ += n.z; count += 1;
    }

    if (count > 0) {
      normals.push(normalize({ x: sumX / count, y: sumY / count, z: sumZ / count }));
    }
  }

  if (normals.length < GROUND_MIN_SAMPLES) {
    return {
      normal: DEFAULT_UP,
      source: 'default_vertical',
      confidence: 0.45,
      pitchDeg: 0,
      rollDeg: 0,
      validSampleCount: normals.length,
      fallbackReason: 'insufficient_floor_contacts',
    };
  }

  const medN = normalize({
    x: median(normals.map((n) => n.x)),
    y: median(normals.map((n) => n.y)),
    z: median(normals.map((n) => n.z)),
  });

  const angles = normals.map((n) => (Math.acos(Math.max(-1, Math.min(1, dot(n, medN)))) * 180) / Math.PI);
  const madDeg = median(angles);

  if (madDeg > GROUND_MAX_MAD_DEG) {
    return {
      normal: DEFAULT_UP,
      source: 'default_vertical',
      confidence: 0.45,
      pitchDeg: 0,
      rollDeg: 0,
      validSampleCount: normals.length,
      fallbackReason: 'high_normal_dispersion',
    };
  }

  const pitchDeg = Math.round(((Math.atan2(medN.z, medN.y) * 180) / Math.PI) * 10) / 10;
  const rollDeg = Math.round(((Math.atan2(medN.x, medN.y) * 180) / Math.PI) * 10) / 10;
  const countScore = clamp01(normals.length / 25);
  const dispScore = clamp01(1 - madDeg / GROUND_MAX_MAD_DEG);
  const confidence = Math.round((0.55 + 0.25 * countScore + 0.20 * dispScore) * 100) / 100;

  return {
    normal: medN,
    source: 'floor_contacts',
    confidence,
    pitchDeg,
    rollDeg,
    validSampleCount: normals.length,
    fallbackReason: null,
  };
}

/**
 * Project the ankle-to-ankle vector onto the estimated ground plane and separate it into
 * orthonormal longitudinal (`projectedStanceLength`), lateral (`projectedStanceWidth`),
 * vertical (`verticalDifference`), and planar (`ankleDistance`) components.
 */
export function projectStanceToGround(
  frontAnkle: Vec3,
  rearAnkle: Vec3,
  forwardHint: { x: number; z: number },
  groundPlane: GroundPlane,
): StanceProjection {
  const n = groundPlane.normal;
  const d = sub(frontAnkle, rearAnkle);
  const raw3DAnkleDistance = len(d);
  const vert = dot(d, n);
  const verticalDifference = Math.abs(vert);
  const dGround: Vec3 = {
    x: d.x - vert * n.x,
    y: d.y - vert * n.y,
    z: d.z - vert * n.z,
  };
  const ankleDistance = len(dGround);

  // Project the stance forward hint onto the ground plane (independent of camera view).
  const fRaw: Vec3 = { x: forwardHint.x, y: 0, z: forwardHint.z };
  const fDotN = dot(fRaw, n);
  let fProj: Vec3 = { x: fRaw.x - fDotN * n.x, y: fRaw.y - fDotN * n.y, z: fRaw.z - fDotN * n.z };
  if (len(fProj) < 1e-4) {
    fProj = { x: 0, y: 0, z: 1 };
    const fn = dot(fProj, n);
    fProj = { x: fProj.x - fn * n.x, y: fProj.y - fn * n.y, z: fProj.z - fn * n.z };
  }
  const uForward = normalize(fProj);
  const uLateral = normalize(cross(n, uForward));

  return {
    raw3DAnkleDistance,
    verticalDifference,
    ankleDistance,
    projectedStanceLength: Math.abs(dot(dGround, uForward)),
    projectedStanceWidth: Math.abs(dot(dGround, uLateral)),
    uForward,
    uLateral,
  };
}
