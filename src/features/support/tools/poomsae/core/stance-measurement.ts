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

// -------------------------------------------------------------------------------------------------
// Phase 3 — View-Adaptive 2D / 3D Measurement Fusion
// -------------------------------------------------------------------------------------------------

export type MeasurementSource = '2d' | '3d' | 'fused_2d_3d' | 'low_confidence';

export interface AdaptiveMeasurementInput {
  projection: StanceProjection;
  /** Stance yaw relative to the camera plane in radians (`0` = front/back, `±π/2` = pure side). */
  camYawRad: number;
  /** Optional isotropic 2D image frames (`[x,y,vis]*33`, x already multiplied by aspect). */
  imageFrames?: (number[] | undefined)[];
  /** Ground plane estimate for confidence propagation. */
  groundPlane: GroundPlane;
  /** Foot unit confidence (`0..1`). */
  footUnitConfidence: number;
  /** Mean ankle landmark visibility (`0..1`). */
  ankleVisibility?: number;
  /** Whether camera depth axis is reliable from frame context. */
  depthSeen?: boolean;
  /** Whether stance forward axis disagreed with step line (lowers confidence, never inflates ST03). */
  footStepInconsistent?: boolean;
}

export interface AdaptiveStanceMeasurement {
  /** Fused longitudinal stance length (avatar metres). */
  lengthM: number;
  /** Fused lateral stance width (avatar metres). */
  widthM: number;
  /** Ankle vertical difference along ground normal (avatar metres). */
  verticalDifferenceM: number;
  /** Overall planar ankle distance on ground plane (avatar metres). */
  ankleDistanceM: number;
  /** Raw 2D horizontal ankle separation scaled to avatar metres, or null if no 2D frames. */
  raw2DAnkleDistance: number | null;
  /** Raw 3D Euclidean ankle distance in avatar metres. */
  raw3DAnkleDistance: number;
  /** Continuous camera view angle in degrees (`0°` = front/back, `90°` = pure side). */
  cameraViewAngle: number;
  /** Separate confidence scores (`0..1`). */
  lengthConfidence: number;
  widthConfidence: number;
  verticalConfidence: number;
  measurementConfidence: number;
  /** Effective 2D fusion weight used for the dominant axis (`0..1`). */
  fusionWeight2D: number;
  /** Disagreement between observed 2D ankle separation and 3D-predicted 2D projection (metres). */
  disagreement2D3D: number | null;
  measurementSource: MeasurementSource;
}

/** C1-continuous Hermite smoothstep mapping `x` from `[edge0, edge1]` to `[0, 1]`. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Estimate roll-corrected 2D ankle horizontal separation scaled to `AVATAR_LEG_M`. */
function measure2DAnkleSeparation(imageFrames?: (number[] | undefined)[]): { distM: number; vis: number } | null {
  if (!imageFrames || imageFrames.length === 0) return null;
  const samples: number[] = [];
  const visList: number[] = [];
  for (const im of imageFrames) {
    if (!im || im.length < 33 * 3) continue;
    const vis = Math.min(im[27 * 3 + 2] ?? 1, im[28 * 3 + 2] ?? 1);
    if (vis < 0.35) continue;
    const leg2 = legLen2I(im);
    if (leg2 <= 0.08) continue;
    // Correct camera roll using the horizontal shoulder-to-hip image axis if reliable.
    const shMidX = (im[11 * 3] + im[12 * 3]) / 2;
    const shMidY = (im[11 * 3 + 1] + im[12 * 3 + 1]) / 2;
    const hpMidX = (im[23 * 3] + im[24 * 3]) / 2;
    const hpMidY = (im[23 * 3 + 1] + im[24 * 3 + 1]) / 2;
    const upX = hpMidX - shMidX;
    const upY = hpMidY - shMidY;
    const upL = Math.hypot(upX, upY);
    const dx = im[27 * 3] - im[28 * 3];
    const dy = im[27 * 3 + 1] - im[28 * 3 + 1];
    // Horizontal axis perpendicular to trunk vertical (limits roll bias; ignores large trunk leans).
    let horizPx = Math.abs(dx);
    if (upL > 0.05) {
      const tilt = Math.abs(Math.atan2(upX, upY));
      if (tilt < 0.35) {
        const hx = upY / upL;
        const hy = -upX / upL;
        horizPx = Math.abs(dx * hx + dy * hy);
      }
    }
    samples.push((horizPx / leg2) * AVATAR_LEG_M);
    visList.push(vis);
  }
  if (!samples.length) return null;
  return { distM: median(samples), vis: median(visList) };
}

/**
 * View-adaptive 2D/3D fusion for ground-projected stance dimensions.
 * - Uses smoothstep blending near pure side-on (`theta >= 45°..75°` for Length) and pure front-on
 *   (`theta <= 45°..15°` for Width) so turning athletes produce continuous, jump-free readings.
 * - In oblique views (`25° < theta < 65°`), never treats raw 2D horizontal distance directly as
 *   Length or Width; validates the 3D ground projection against the coupled 2D prediction instead.
 */
export function measureStanceAdaptive(input: AdaptiveMeasurementInput): AdaptiveStanceMeasurement {
  const { projection, camYawRad, groundPlane, footUnitConfidence } = input;
  const sinT = Math.abs(Math.sin(camYawRad));
  const cosT = Math.abs(Math.cos(camYawRad));
  const cameraViewAngle = Math.round(((Math.asin(clamp01(sinT)) * 180) / Math.PI) * 10) / 10;

  const l3d = projection.projectedStanceLength;
  const w3d = projection.projectedStanceWidth;
  const sep2d = measure2DAnkleSeparation(input.imageFrames);
  const raw2D = sep2d ? sep2d.distM : null;
  const visFactor = clamp01(input.ankleVisibility ?? (sep2d ? sep2d.vis : 0.85));
  const depthFactor = input.depthSeen === false ? 0.25 : 1;
  const stepFactor = input.footStepInconsistent ? 0.72 : 1;

  let disagreement2D3D: number | null = null;
  let agreeFactor = 1;
  if (raw2D !== null) {
    // Coupled 2D horizontal projection prediction from 3D ground-projected (L, W).
    const predicted2D = Math.hypot(l3d * sinT, w3d * cosT);
    disagreement2D3D = Math.round(Math.abs(raw2D - predicted2D) * 1000) / 1000;
    agreeFactor = clamp01(1 - Math.max(0, disagreement2D3D - 0.12) / 0.45);
  }

  // Smooth weights: zero in oblique zone when cross-term dominates, rising smoothly near orthogonal views.
  const lenViewGate = smoothstep(45, 75, cameraViewAngle);
  const widViewGate = 1 - smoothstep(15, 45, cameraViewAngle);
  const w2dLen = raw2D !== null && sinT >= 0.7 ? lenViewGate * 0.80 * visFactor * Math.max(0.35, agreeFactor) : 0;
  const w2dWid = raw2D !== null && cosT >= 0.7 ? widViewGate * 0.80 * visFactor * Math.max(0.35, agreeFactor) : 0;

  // Compute view-deprojected 2D candidates (accounting for cross-axis coupling before dividing).
  let lengthM = l3d;
  if (raw2D !== null && w2dLen > 0) {
    const l2d = raw2D / Math.max(0.7, sinT);
    lengthM = w2dLen * l2d + (1 - w2dLen) * l3d;
  }

  let widthM = w3d;
  if (raw2D !== null && w2dWid > 0) {
    const w2d = raw2D / Math.max(0.7, cosT);
    widthM = w2dWid * w2d + (1 - w2dWid) * w3d;
  }

  // Separate per-axis confidence scores.
  const lenAlign = 0.25 + 0.75 * sinT;
  const widAlign = 0.25 + 0.75 * cosT;
  const baseGeo = 0.55 * groundPlane.confidence + 0.45 * footUnitConfidence;
  const lengthConfidence = Math.round(clamp01(baseGeo * lenAlign * visFactor * depthFactor * stepFactor * (0.65 + 0.35 * agreeFactor)) * 100) / 100;
  const widthConfidence = Math.round(clamp01(baseGeo * widAlign * visFactor * (0.65 + 0.35 * agreeFactor)) * 100) / 100;
  const verticalConfidence = Math.round(clamp01(groundPlane.confidence * visFactor * (0.7 + 0.3 * sinT)) * 100) / 100;
  const measurementConfidence = Math.round(Math.max(lengthConfidence, widthConfidence) * 100) / 100;

  const fusionWeight2D = Math.round(Math.max(w2dLen, w2dWid) * 100) / 100;
  let measurementSource: MeasurementSource = '3d';
  if (measurementConfidence < 0.4) {
    measurementSource = 'low_confidence';
  } else if (fusionWeight2D >= 0.75) {
    measurementSource = '2d';
  } else if (fusionWeight2D > 0.05) {
    measurementSource = 'fused_2d_3d';
  }

  return {
    lengthM,
    widthM,
    verticalDifferenceM: projection.verticalDifference,
    ankleDistanceM: projection.ankleDistance,
    raw2DAnkleDistance: raw2D !== null ? Math.round(raw2D * 1000) / 1000 : null,
    raw3DAnkleDistance: Math.round(projection.raw3DAnkleDistance * 1000) / 1000,
    cameraViewAngle,
    lengthConfidence,
    widthConfidence,
    verticalConfidence,
    measurementConfidence,
    fusionWeight2D,
    disagreement2D3D,
    measurementSource,
  };
}

// -------------------------------------------------------------------------------------------------
// Reliable Foot Orientation Estimation (normalized by Foot Unit — no hardcoded cm for all athletes)
// -------------------------------------------------------------------------------------------------

export interface FootOrientationInput {
  heel?: Vec3;
  toe?: Vec3;
  vis: number;
  /** Foot unit (L) in the same coordinate space as `heel`/`toe`. */
  footUnit: number;
  /** Stance camera yaw (`0` = front/back, `±π/2` = pure side). */
  camYawRad: number;
  /** Optional per-frame (heel, toe) pairs across the hold to evaluate directional stability. */
  samples?: { heel?: Vec3; toe?: Vec3 }[];
}

export interface FootOrientationReliability {
  observable: boolean;
  confidence: number;
  horizLenRatio: number;
  madDeg: number | null;
  reason?: string;
}

const MIN_FOOT_HORIZ_RATIO = 0.55;
const FRONTAL_DEPTH_RATIO_MIN = 0.72;
const MAX_FOOT_DIR_MAD_DEG = 18;

/**
 * Evaluate whether a single foot's horizontal yaw direction can be measured reliably.
 * - Normalizes heel-to-toe length by the athlete's `footUnit` (never a fixed cm threshold).
 * - Detects severe 3D depth collapse, frontal foreshortening (only when the foot points near
 *   the camera Z-axis so true sideways toe-splay remains detectable!), occlusion, and jitter.
 */
export function evaluateFootOrientationReliability(input: FootOrientationInput): FootOrientationReliability {
  const { heel, toe, vis, footUnit, camYawRad, samples } = input;
  const safeFoot = Number.isFinite(footUnit) && footUnit > 0.1 ? footUnit : FALLBACK_FOOT_M;
  if (!heel || !toe || vis < 0.7) {
    return { observable: false, confidence: 0, horizLenRatio: 0, madDeg: null, reason: 'foot_occluded' };
  }
  const dx = toe.x - heel.x;
  const dz = toe.z - heel.z;
  const horizLen = Math.hypot(dx, dz);
  const horizLenRatio = Math.round((horizLen / safeFoot) * 100) / 100;

  if (horizLenRatio < MIN_FOOT_HORIZ_RATIO) {
    return { observable: false, confidence: 0.25, horizLenRatio, madDeg: null, reason: '3d_foot_collapsed_or_foreshortened' };
  }

  // Frontal foreshortening guard: when viewed nearly head-on and the foot points close to the
  // camera depth axis (Z), small lateral landmark noise produces huge false yaw angles.
  // Genuine sideways toe splay has a larger |dx| / |dz| ratio and remains detectable.
  const cosT = Math.abs(Math.cos(camYawRad));
  const latOverDepth = Math.abs(dx) / Math.max(1e-4, Math.abs(dz));
  if (cosT >= 0.7 && latOverDepth < 0.5 && horizLenRatio < FRONTAL_DEPTH_RATIO_MIN) {
    return { observable: false, confidence: 0.35, horizLenRatio, madDeg: null, reason: 'frontal_depth_foreshortening' };
  }

  let madDeg: number | null = null;
  if (samples && samples.length >= 3) {
    const angles: number[] = [];
    for (const s of samples) {
      if (!s.heel || !s.toe) continue;
      const sdx = s.toe.x - s.heel.x;
      const sdz = s.toe.z - s.heel.z;
      if (Math.hypot(sdx, sdz) / safeFoot < 0.35) continue;
      angles.push(Math.atan2(sdx, sdz));
    }
    if (angles.length >= 3) {
      const refX = median(angles.map(Math.sin));
      const refZ = median(angles.map(Math.cos));
      const refAng = Math.atan2(refX, refZ);
      const diffs = angles.map((a) => (Math.abs(Math.atan2(Math.sin(a - refAng), Math.cos(a - refAng))) * 180) / Math.PI);
      madDeg = Math.round(median(diffs) * 10) / 10;
      if (madDeg > MAX_FOOT_DIR_MAD_DEG) {
        return { observable: false, confidence: 0.35, horizLenRatio, madDeg, reason: 'foot_direction_unstable' };
      }
    }
  }

  const lenScore = clamp01((horizLenRatio - MIN_FOOT_HORIZ_RATIO) / 0.45);
  const stabScore = madDeg !== null ? clamp01(1 - madDeg / (MAX_FOOT_DIR_MAD_DEG * 1.5)) : 0.8;
  const confidence = Math.round(clamp01(vis * (0.5 + 0.3 * lenScore + 0.2 * stabScore)) * 100) / 100;
  return { observable: true, confidence, horizLenRatio, madDeg };
}

// -------------------------------------------------------------------------------------------------
// Signed Knee Deviation (local hip -> ankle axis, normalized by athlete leg length)
// -------------------------------------------------------------------------------------------------

export interface KneeLegSample {
  hip: Vec3;
  knee: Vec3;
  ankle: Vec3;
  hipL: Vec3;
  hipR: Vec3;
}

export interface SignedKneeDeviationInput {
  side: 'L' | 'R';
  samples: KneeLegSample[];
  groundPlane: GroundPlane;
  /** Visibility score for this leg (0..1). When < 0.7, marked UNOBSERVABLE. */
  vis: number;
  /** Camera yaw relative to stance forward (`0` = front/back, `±π/2` = pure side-on). */
  camYawRad: number;
  /** Whether the stance view plane allows medial-lateral observation (frontal / oblique). */
  viewObservable: boolean;
  /** Optional supplementary foot orientation reliability (only used when `.observable === true`). */
  footReliability?: FootOrientationReliability;
  /** Optional median foot vector projected onto ground plane (only read when `footReliability?.observable`). */
  footDir?: { x: number; z: number };
}

export interface SignedKneeDeviationResult {
  side: 'L' | 'R';
  observable: boolean;
  confidence: number;
  /** Median signed perpendicular deviation from `hip -> ankle` axis in metres (`+` inward/medial, `-` outward/lateral). */
  signedDevM: number | null;
  /** Median signed deviation normalized as % of leg length (`+` inward/medial, `-` outward/lateral). */
  signedDevPct: number | null;
  /** Frame-to-frame stability (MAD of `signedDevPct` across samples). */
  madPct: number | null;
  /** Number of valid frames aggregated. */
  sampleCount: number;
  /** True only when foot orientation passed reliability gating and was used as a supplementary reference. */
  footRefUsed: boolean;
  /** Optional signed alignment angle (deg) between knee offset and foot direction when `footRefUsed === true`. */
  footRefAngleDeg: number | null;
  /** Reason when `observable === false`. */
  reason?: string;
}

const MIN_KNEE_COS_YAW = 0.55; // allows frontal & moderate oblique views; rejects near side-on
const MAX_KNEE_MAD_PCT = 6.0;

/**
 * Measure a bent leg's **Signed Knee Deviation** relative to its own local `hip -> ankle` axis.
 * - Positive (`+`): medial / inward collapse toward the body midline.
 * - Negative (`-`): lateral / outward opening away from the body midline.
 * - Normalized by the athlete's frame-level leg length (`|knee - hip| + |ankle - knee|`) so it is
 *   scale-invariant across children and adults.
 * - Aggregates across multiple stable hold frames via median to suppress single-frame jitter.
 * - Foot direction is ONLY consulted as a supplementary reference when `footReliability.observable` is true.
 * - NOTE: This is a pose-derived geometric proxy, NOT a direct clinical anatomical valgus/varus measurement.
 */
export function measureSignedKneeDeviation(input: SignedKneeDeviationInput): SignedKneeDeviationResult {
  const { side, samples, groundPlane, vis, camYawRad, viewObservable, footReliability, footDir } = input;
  const footRefUsed = Boolean(footReliability?.observable && footDir && Math.hypot(footDir.x, footDir.z) >= 0.04);

  const empty = (reason: string, confidence = 0): SignedKneeDeviationResult => ({
    side,
    observable: false,
    confidence,
    signedDevM: null,
    signedDevPct: null,
    madPct: null,
    sampleCount: 0,
    footRefUsed: false,
    footRefAngleDeg: null,
    reason,
  });

  if (!viewObservable || Math.abs(Math.cos(camYawRad)) < MIN_KNEE_COS_YAW) {
    return empty('view_not_frontal');
  }
  if (vis < 0.7) {
    return empty('leg_occluded', Math.round(clamp01(vis) * 100) / 100);
  }
  if (!samples.length) {
    return empty('no_samples');
  }

  const gn = groundPlane.normal;
  const projPlane = (v: Vec3): Vec3 => {
    const d = v.x * gn.x + v.y * gn.y + v.z * gn.z;
    return { x: v.x - d * gn.x, y: v.y - d * gn.y, z: v.z - d * gn.z };
  };

  const devMs: number[] = [];
  const devPcts: number[] = [];
  const refAngles: number[] = [];

  for (const s of samples) {
    const haX = s.ankle.x - s.hip.x;
    const haY = s.ankle.y - s.hip.y;
    const haZ = s.ankle.z - s.hip.z;
    const haLen2 = haX * haX + haY * haY + haZ * haZ;
    if (haLen2 < 0.04) continue;

    const hkX = s.knee.x - s.hip.x;
    const hkY = s.knee.y - s.hip.y;
    const hkZ = s.knee.z - s.hip.z;
    const kaX = s.ankle.x - s.knee.x;
    const kaY = s.ankle.y - s.knee.y;
    const kaZ = s.ankle.z - s.knee.z;

    const t = (hkX * haX + hkY * haY + hkZ * haZ) / haLen2;
    const off: Vec3 = {
      x: hkX - t * haX,
      y: hkY - t * haY,
      z: hkZ - t * haZ,
    };

    // Pelvis medial-lateral axis projected onto the ground plane (right hip -> left hip).
    const pelvLat = projPlane({
      x: s.hipL.x - s.hipR.x,
      y: s.hipL.y - s.hipR.y,
      z: s.hipL.z - s.hipR.z,
    });
    const pelvLen = Math.hypot(pelvLat.x, pelvLat.y, pelvLat.z);
    if (pelvLen < 0.08) continue;

    const uLatX = pelvLat.x / pelvLen;
    const uLatY = pelvLat.y / pelvLen;
    const uLatZ = pelvLat.z / pelvLen;
    // Left leg moving inward (toward right hip) = -uLat; right leg moving inward (toward left hip) = +uLat.
    const medialSign = side === 'L' ? -1 : 1;
    const offPlane = projPlane(off);
    const signedM = (offPlane.x * uLatX + offPlane.y * uLatY + offPlane.z * uLatZ) * medialSign;

    const legLen = Math.hypot(hkX, hkY, hkZ) + Math.hypot(kaX, kaY, kaZ);
    const safeLegLen = legLen >= 0.35 ? legLen : AVATAR_LEG_M;
    devMs.push(signedM);
    devPcts.push((signedM / safeLegLen) * 100);

    if (footRefUsed && footDir) {
      const fl = Math.hypot(footDir.x, footDir.z);
      const kv = projPlane({ x: hkX, y: hkY, z: hkZ });
      const kl = Math.hypot(kv.x, kv.z);
      if (kl >= 0.05 && fl >= 0.04) {
        const cos = Math.max(-1, Math.min(1, (kv.x * footDir.x + kv.z * footDir.z) / (kl * fl)));
        refAngles.push((Math.acos(cos) * 180) / Math.PI);
      }
    }
  }

  if (!devPcts.length) {
    return empty('degenerate_leg_geometry');
  }

  const signedDevM = Math.round(median(devMs) * 1000) / 1000;
  const signedDevPct = Math.round(median(devPcts) * 10) / 10;
  const madPct = devPcts.length >= 3
    ? Math.round(median(devPcts.map((v) => Math.abs(v - signedDevPct))) * 10) / 10
    : null;
  const footRefAngleDeg = refAngles.length ? Math.round(median(refAngles)) : null;

  if (madPct !== null && madPct > MAX_KNEE_MAD_PCT) {
    return {
      side,
      observable: false,
      confidence: 0.3,
      signedDevM,
      signedDevPct,
      madPct,
      sampleCount: devPcts.length,
      footRefUsed,
      footRefAngleDeg,
      reason: 'knee_deviation_unstable',
    };
  }

  const viewScore = clamp01((Math.abs(Math.cos(camYawRad)) - MIN_KNEE_COS_YAW) / 0.45);
  const stabScore = madPct !== null ? clamp01(1 - madPct / (MAX_KNEE_MAD_PCT * 1.5)) : 0.8;
  const sampleScore = clamp01(devPcts.length / 5);
  const confidence = Math.round(
    clamp01(vis * Math.min(1, 0.55 + 0.45 * groundPlane.confidence) * (0.45 + 0.25 * viewScore + 0.2 * stabScore + 0.1 * sampleScore)) * 100,
  ) / 100;

  return {
    side,
    observable: true,
    confidence,
    signedDevM,
    signedDevPct,
    madPct,
    sampleCount: devPcts.length,
    footRefUsed,
    footRefAngleDeg,
  };
}
