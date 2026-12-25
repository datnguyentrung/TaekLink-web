import { angle as angle2DCore, type Point } from '@/features/motion-core';
import type { CalibrationConfig } from '../../types';
import { LOW_CONFIDENCE_THRESHOLD } from './landmark-catalog';

export interface AngleResult {
  deg: number;
  mode: '2d' | '3d';
  confidence: number;
  lowConfidence: boolean;
}

export interface DistanceResult {
  normalized: number;
  pixel: number;
  bodyHeightRatio: number | null;
  calibratedCm: number | null;
  confidence: number;
  lowConfidence: boolean;
}

export function pointConfidence(p: Point | undefined): number {
  if (!p) return 0;
  const vis = p.visibility ?? 1;
  const pres = p.presence ?? 1;
  return Math.min(vis, pres);
}

/**
 * Compute 2D joint angle ABC (vertex at B) respecting image aspect ratio.
 * Reuses `angle()` from `motion-core/engine.ts`.
 */
export function measureAngle2D(
  landmarks: readonly Point[],
  aIdx: number,
  bIdx: number,
  cIdx: number,
  aspect = 1,
): AngleResult | null {
  const a = landmarks[aIdx];
  const b = landmarks[bIdx];
  const c = landmarks[cIdx];
  if (!a || !b || !c) return null;
  const deg = angle2DCore(a, b, c, aspect > 0 ? aspect : 1);
  if (!Number.isFinite(deg)) return null;
  const confidence = Math.min(pointConfidence(a), pointConfidence(b), pointConfidence(c));
  return {
    deg,
    mode: '2d',
    confidence,
    lowConfidence: confidence < LOW_CONFIDENCE_THRESHOLD,
  };
}

/**
 * Compute 3D angle ABC (vertex at B) from MediaPipe `worldLandmarks`.
 * Clearly labelled as estimated 3D monocular pose angle.
 */
export function measureAngle3D(
  worldLandmarks: readonly Point[] | null | undefined,
  aIdx: number,
  bIdx: number,
  cIdx: number,
): AngleResult | null {
  if (!worldLandmarks) return null;
  const a = worldLandmarks[aIdx];
  const b = worldLandmarks[bIdx];
  const c = worldLandmarks[cIdx];
  if (!a || !b || !c) return null;
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const abz = (a.z ?? 0) - (b.z ?? 0);
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const cbz = (c.z ?? 0) - (b.z ?? 0);
  const mag1 = Math.hypot(abx, aby, abz);
  const mag2 = Math.hypot(cbx, cby, cbz);
  if (mag1 < 1e-6 || mag2 < 1e-6) return null;
  const cos = Math.max(-1, Math.min(1, (abx * cbx + aby * cby + abz * cbz) / (mag1 * mag2)));
  const deg = (Math.acos(cos) * 180) / Math.PI;
  const confidence = Math.min(pointConfidence(a), pointConfidence(b), pointConfidence(c));
  return {
    deg,
    mode: '3d',
    confidence,
    lowConfidence: confidence < LOW_CONFIDENCE_THRESHOLD,
  };
}

/** Estimate body height in aspect-corrected normalized units (nose/eye to lowest ankle/heel). */
export function estimateBodyHeightNorm(landmarks: readonly Point[], aspect = 1): number | null {
  const nose = landmarks[0];
  const leftAnkle = landmarks[27];
  const rightAnkle = landmarks[28];
  const leftHeel = landmarks[29];
  const rightHeel = landmarks[30];
  if (!nose) return null;
  const feet = [leftHeel, rightHeel, leftAnkle, rightAnkle].filter(
    (p): p is Point => !!p && pointConfidence(p) >= 0.35,
  );
  if (feet.length === 0) return null;
  const lowestFootY = Math.max(...feet.map((f) => f.y));
  const rawH = Math.abs(lowestFootY - nose.y);
  // Nose sits slightly below top of skull (~6–8% of stature).
  const adjusted = rawH * 1.08;
  return adjusted > 0.08 && Number.isFinite(aspect) ? adjusted : null;
}

/** Estimate torso length (hip midpoint to shoulder midpoint) in aspect-corrected coordinates. */
export function estimateTorsoLengthNorm(landmarks: readonly Point[], aspect = 1): number | null {
  const ls = landmarks[11];
  const rs = landmarks[12];
  const lh = landmarks[23];
  const rh = landmarks[24];
  if (!ls || !rs || !lh || !rh) return null;
  const sx = ((ls.x + rs.x) / 2) * aspect;
  const sy = (ls.y + rs.y) / 2;
  const hx = ((lh.x + rh.x) / 2) * aspect;
  const hy = (lh.y + rh.y) / 2;
  const len = Math.hypot(sx - hx, sy - hy);
  return len > 0.03 ? len : null;
}

export function measureDistance(
  landmarks: readonly Point[],
  aIdx: number,
  bIdx: number,
  width: number,
  height: number,
  calibration?: CalibrationConfig,
): DistanceResult | null {
  const a = landmarks[aIdx];
  const b = landmarks[bIdx];
  if (!a || !b) return null;
  const aspect = height > 0 ? width / height : 1;
  const dxPx = (a.x - b.x) * width;
  const dyPx = (a.y - b.y) * height;
  const pixel = Math.hypot(dxPx, dyPx);
  const normalized = Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  const bodyH = estimateBodyHeightNorm(landmarks, aspect);
  const bodyHeightRatio = bodyH ? normalized / bodyH : null;

  let calibratedCm: number | null = null;
  if (calibration?.enabled && calibration.p1 && calibration.p2 && calibration.referenceLengthCm > 0) {
    const refPx = Math.hypot(
      (calibration.p1.x - calibration.p2.x) * width,
      (calibration.p1.y - calibration.p2.y) * height,
    );
    if (refPx > 4) {
      calibratedCm = (pixel / refPx) * calibration.referenceLengthCm;
    }
  }

  const confidence = Math.min(pointConfidence(a), pointConfidence(b));
  return {
    normalized,
    pixel,
    bodyHeightRatio,
    calibratedCm,
    confidence,
    lowConfidence: confidence < LOW_CONFIDENCE_THRESHOLD,
  };
}

/** Angle of a segment relative to the horizontal axis (0..90 deg). */
export function segmentTiltFromHorizontal(
  a: Point,
  b: Point,
  aspect = 1,
): number {
  const dx = (b.x - a.x) * aspect;
  const dy = b.y - a.y;
  const deg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
  return deg > 90 ? 180 - deg : deg;
}

/** Angle of a segment relative to the vertical axis (0..90 deg). */
export function segmentTiltFromVertical(
  a: Point,
  b: Point,
  aspect = 1,
): number {
  const dx = (b.x - a.x) * aspect;
  const dy = b.y - a.y;
  const deg = Math.abs((Math.atan2(dx, -dy) * 180) / Math.PI);
  return deg > 90 ? 180 - deg : deg;
}
