import { describe, expect, it } from 'vitest';
import type { Point } from '@/features/motion-core';
import { distancePointToSegment, segmentIntersectsCircle } from '../core/detection/swept-collision';
import { KickDetector } from '../core/detection/kick-detector';
import { DEFAULT_TARGET_CONFIG } from '../store/usePhotoLabStore';

function makeStandingPose(footX: number, footY: number): Point[] {
  const pts: Point[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));
  pts[0] = { x: 0.5, y: 0.2, visibility: 0.95 };
  pts[11] = { x: 0.44, y: 0.34, visibility: 0.95 };
  pts[12] = { x: 0.56, y: 0.34, visibility: 0.95 };
  pts[23] = { x: 0.46, y: 0.56, visibility: 0.95 };
  pts[24] = { x: 0.54, y: 0.56, visibility: 0.95 };
  pts[25] = { x: 0.46, y: 0.72, visibility: 0.95 };
  pts[26] = { x: (0.54 + footX) / 2, y: (0.56 + footY) / 2, visibility: 0.95 };
  pts[27] = { x: 0.46, y: 0.88, visibility: 0.95 };
  pts[28] = { x: footX, y: footY, visibility: 0.95 };
  pts[30] = { x: footX, y: footY, visibility: 0.95 };
  pts[32] = { x: footX, y: footY, visibility: 0.95 };
  return pts;
}

describe('swept-collision & KickDetector', () => {
  it('computes point-to-segment distance accurately', () => {
    expect(distancePointToSegment({ x: 0.5, y: 0.5 }, { x: 0, y: 0.5 }, { x: 1, y: 0.5 })).toBeCloseTo(0);
    expect(distancePointToSegment({ x: 0.5, y: 0.8 }, { x: 0, y: 0.5 }, { x: 1, y: 0.5 })).toBeCloseTo(0.3);
  });

  it('detects a fast kick skipping right across a target circle between two frames', () => {
    expect(
      segmentIntersectsCircle({ x: 0.65, y: 0.35 }, { x: 0.95, y: 0.35 }, { x: 0.82, y: 0.35 }, 0.06, 1),
    ).toBe(true);

    const detector = new KickDetector();
    const target = { id: 'right' as const, x: 0.82, y: 0.34, radius: 0.08, label: 'Phải' };
    detector.evaluate(makeStandingPose(0.62, 0.38), [target], DEFAULT_TARGET_CONFIG, 100, 1);
    const hit = detector.evaluate(makeStandingPose(0.95, 0.32), [target], DEFAULT_TARGET_CONFIG, 150, 1);
    expect(hit).not.toBeNull();
    expect(hit?.side).toBe('right');
  });

  it('rejects slow foot motion passing through target (anti walking false-positive)', () => {
    const detector = new KickDetector();
    const target = { id: 'right' as const, x: 0.78, y: 0.34, radius: 0.08, label: 'Phải' };
    detector.evaluate(makeStandingPose(0.75, 0.34), [target], DEFAULT_TARGET_CONFIG, 100, 1);
    const hit = detector.evaluate(makeStandingPose(0.79, 0.34), [target], DEFAULT_TARGET_CONFIG, 260, 1);
    expect(hit).toBeNull();
  });

  it('triggers on the first contact frame when the foot retracts on the very next frame', () => {
    const detector = new KickDetector();
    const target = { id: 'right' as const, x: 0.82, y: 0.34, radius: 0.08, label: 'Phải' };
    expect(detector.evaluate(makeStandingPose(0.62, 0.38), [target], DEFAULT_TARGET_CONFIG, 100)).toBeNull();
    expect(detector.evaluate(makeStandingPose(0.82, 0.34), [target], DEFAULT_TARGET_CONFIG, 133))
      .toMatchObject({ kind: 'kick', side: 'right', tMs: 133 });
    expect(detector.evaluate(makeStandingPose(0.62, 0.38), [target], DEFAULT_TARGET_CONFIG, 166)).toBeNull();
  });
});
