import type { Point } from '@/features/motion-core';
import type { CaptureTarget, TargetConfig } from '../../types';

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Shortest distance from point C to line segment A-B.
 * Used for 2D swept collision detection so fast kicks passing between two frames are still caught.
 */
export function distancePointToSegment(c: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) {
    return Math.hypot(c.x - a.x, c.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(c.x - projX, c.y - projY);
}

/**
 * Check if segment prev->curr intersects circular target (x, y, radius) in 2D image coordinates.
 * NOTE: This is 2D image intersection, NOT physical 3D collision.
 */
export function segmentIntersectsCircle(
  prev: Point2D,
  curr: Point2D,
  center: Point2D,
  radius: number,
  aspect = 1,
): boolean {
  const scaleX = aspect > 0 ? aspect : 1;
  const a = { x: prev.x * scaleX, y: prev.y };
  const b = { x: curr.x * scaleX, y: curr.y };
  const c = { x: center.x * scaleX, y: center.y };
  return distancePointToSegment(c, a, b) <= radius;
}

export function computeTargetYFromPose(
  landmarks: readonly Point[] | null | undefined,
  config: TargetConfig,
): number {
  if (!config.followBodyHeight || config.heightPreset === 'custom' || !landmarks || landmarks.length < 25) {
    return Math.max(0.1, Math.min(0.9, config.customY));
  }
  const nose = landmarks[0];
  const leftEye = landmarks[2];
  const rightEye = landmarks[5];
  const ls = landmarks[11];
  const rs = landmarks[12];
  const lh = landmarks[23];
  const rh = landmarks[24];

  const eyeY =
    leftEye && rightEye ? (leftEye.y + rightEye.y) / 2 : nose?.y ?? config.customY;
  const shoulderY = ls && rs ? (ls.y + rs.y) / 2 : eyeY + 0.14;
  const hipY = lh && rh ? (lh.y + rh.y) / 2 : shoulderY + 0.28;

  let y = eyeY;
  switch (config.heightPreset) {
    case 'head':
      y = Math.max(0.08, eyeY - 0.04);
      break;
    case 'eye':
      y = eyeY;
      break;
    case 'chest':
      y = shoulderY + (hipY - shoulderY) * 0.25;
      break;
    case 'belly':
      y = shoulderY + (hipY - shoulderY) * 0.72;
      break;
  }
  return Math.max(0.08, Math.min(0.88, y));
}

export function buildTargets(
  landmarks: readonly Point[] | null | undefined,
  config: TargetConfig,
): CaptureTarget[] {
  const y = computeTargetYFromPose(landmarks, config);
  const offset = Math.max(0.12, Math.min(0.45, config.horizontalOffset));
  const targets: CaptureTarget[] = [];
  if (config.sideMode === 'left' || config.sideMode === 'both') {
    targets.push({
      id: 'left',
      x: Math.max(0.06, 0.5 - offset),
      y,
      radius: config.radius,
      label: 'Trái',
    });
  }
  if (config.sideMode === 'right' || config.sideMode === 'both') {
    targets.push({
      id: 'right',
      x: Math.min(0.94, 0.5 + offset),
      y,
      radius: config.radius,
      label: 'Phải',
    });
  }
  return targets;
}
