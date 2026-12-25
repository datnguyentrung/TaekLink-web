import type { Point } from '@/features/motion-core';
import { LANDMARK_CATALOG, LOW_CONFIDENCE_THRESHOLD } from './landmark-catalog';
import { estimateTorsoLengthNorm, measureAngle2D, pointConfidence } from './measurement-engine';

export interface NormalizedPose {
  points: { x: number; y: number; confidence: number }[];
  scale: number;
  origin: { x: number; y: number };
}

export interface JointAngleComparisonRow {
  id: string;
  label: string;
  a: number;
  b: number;
  c: number;
  angleA: number | null;
  angleB: number | null;
  deltaDeg: number | null;
}

export interface PoseComparisonSummary {
  /** Geometric similarity (0..100). NOT an official Taekwondo score. */
  geometricSimilarity: number | null;
  meanLandmarkError: number | null;
  jointRows: JointAngleComparisonRow[];
  comparedLandmarks: number;
}

const DEFAULT_COMPARISON_JOINTS: { id: string; label: string; a: number; b: number; c: number }[] = [
  { id: 'l-knee', label: 'Gối trái', a: 23, b: 25, c: 27 },
  { id: 'r-knee', label: 'Gối phải', a: 24, b: 26, c: 28 },
  { id: 'l-hip', label: 'Hông trái', a: 11, b: 23, c: 25 },
  { id: 'r-hip', label: 'Hông phải', a: 12, b: 24, c: 26 },
  { id: 'l-elbow', label: 'Khuỷu trái', a: 11, b: 13, c: 15 },
  { id: 'r-elbow', label: 'Khuỷu phải', a: 12, b: 14, c: 16 },
  { id: 'l-shoulder', label: 'Vai trái', a: 23, b: 11, c: 13 },
  { id: 'r-shoulder', label: 'Vai phải', a: 24, b: 12, c: 14 },
];

const CORE_ALIGN_INDICES = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

/**
 * Mirror landmarks horizontally around x=0.5 AND swap left/right landmark IDs
 * so comparing a left-side technique with a right-side technique maps homologous joints.
 */
export function mirrorLandmarksWithSwap(landmarks: readonly Point[]): Point[] {
  const out: Point[] = new Array(landmarks.length);
  for (let i = 0; i < landmarks.length; i++) {
    const meta = LANDMARK_CATALOG[i];
    const targetIdx = meta ? meta.mirrorId : i;
    const src = landmarks[i];
    if (src) {
      out[targetIdx] = {
        ...src,
        x: 1 - src.x,
      };
    }
  }
  return out;
}

/**
 * Normalize a 2D pose by translating hip midpoint to (0, 0) and scaling by torso length.
 * Makes poses from different camera distances and resolutions comparable.
 */
export function normalizePose(landmarks: readonly Point[], aspect = 1): NormalizedPose | null {
  const lh = landmarks[23];
  const rh = landmarks[24];
  if (!lh || !rh) return null;
  const originX = ((lh.x + rh.x) / 2) * aspect;
  const originY = (lh.y + rh.y) / 2;
  const scale = estimateTorsoLengthNorm(landmarks, aspect) ?? 0.25;
  const points = landmarks.map((p) => ({
    x: (p.x * aspect - originX) / scale,
    y: (p.y - originY) / scale,
    confidence: pointConfidence(p),
  }));
  return { points, scale, origin: { x: originX, y: originY } };
}

/**
 * Optional 2D Procrustes optimal rotation alignment of pose B onto pose A.
 */
export function alignPoseRotation(target: NormalizedPose, moving: NormalizedPose): NormalizedPose {
  let num = 0;
  let den = 0;
  for (const idx of CORE_ALIGN_INDICES) {
    const a = target.points[idx];
    const b = moving.points[idx];
    if (!a || !b || a.confidence < LOW_CONFIDENCE_THRESHOLD || b.confidence < LOW_CONFIDENCE_THRESHOLD) continue;
    num += b.x * a.y - b.y * a.x;
    den += b.x * a.x + b.y * a.y;
  }
  if (Math.hypot(num, den) < 1e-6) return moving;
  const theta = Math.atan2(num, den);
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  return {
    ...moving,
    points: moving.points.map((p) => ({
      ...p,
      x: p.x * cos - p.y * sin,
      y: p.x * sin + p.y * cos,
    })),
  };
}

export function comparePoses(
  landmarksA: readonly Point[],
  aspectA: number,
  landmarksB: readonly Point[],
  aspectB: number,
  options: { mirrorB?: boolean; alignRotation?: boolean } = {},
): PoseComparisonSummary {
  const effectiveB = options.mirrorB ? mirrorLandmarksWithSwap(landmarksB) : landmarksB;
  const normA = normalizePose(landmarksA, aspectA);
  let normB = normalizePose(effectiveB, aspectB);

  let meanLandmarkError: number | null = null;
  let geometricSimilarity: number | null = null;
  let comparedLandmarks = 0;

  if (normA && normB) {
    if (options.alignRotation) {
      normB = alignPoseRotation(normA, normB);
    }
    let sumErr = 0;
    for (const idx of CORE_ALIGN_INDICES) {
      const a = normA.points[idx];
      const b = normB.points[idx];
      if (!a || !b || a.confidence < LOW_CONFIDENCE_THRESHOLD || b.confidence < LOW_CONFIDENCE_THRESHOLD) continue;
      sumErr += Math.hypot(a.x - b.x, a.y - b.y);
      comparedLandmarks++;
    }
    if (comparedLandmarks > 0) {
      meanLandmarkError = sumErr / comparedLandmarks;
      // Exponential mapping of normalized torso-unit error into 0..100 descriptive similarity.
      geometricSimilarity = Math.round(Math.max(0, Math.min(100, Math.exp(-meanLandmarkError * 1.15) * 100)));
    }
  }

  const jointRows: JointAngleComparisonRow[] = DEFAULT_COMPARISON_JOINTS.map((j) => {
    const a = measureAngle2D(landmarksA, j.a, j.b, j.c, aspectA);
    const b = measureAngle2D(effectiveB, j.a, j.b, j.c, aspectB);
    return {
      ...j,
      angleA: a ? a.deg : null,
      angleB: b ? b.deg : null,
      deltaDeg: a && b ? a.deg - b.deg : null,
    };
  });

  return {
    geometricSimilarity,
    meanLandmarkError,
    jointRows,
    comparedLandmarks,
  };
}
