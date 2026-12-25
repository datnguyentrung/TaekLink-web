import { describe, expect, it } from 'vitest';
import type { Point } from '@/features/motion-core';
import { comparePoses, mirrorLandmarksWithSwap, normalizePose } from '../core/analysis/pose-normalizer';

function makeBasePose(scale = 1, offsetX = 0): Point[] {
  const pts: Point[] = Array.from({ length: 33 }, () => ({
    x: offsetX + 0.5 * scale,
    y: 0.5 * scale,
    visibility: 0.95,
  }));
  pts[11] = { x: offsetX + 0.44 * scale, y: 0.3 * scale, visibility: 0.95 };
  pts[12] = { x: offsetX + 0.56 * scale, y: 0.3 * scale, visibility: 0.95 };
  pts[13] = { x: offsetX + 0.4 * scale, y: 0.42 * scale, visibility: 0.95 };
  pts[14] = { x: offsetX + 0.6 * scale, y: 0.42 * scale, visibility: 0.95 };
  pts[15] = { x: offsetX + 0.38 * scale, y: 0.52 * scale, visibility: 0.95 };
  pts[16] = { x: offsetX + 0.62 * scale, y: 0.52 * scale, visibility: 0.95 };
  pts[23] = { x: offsetX + 0.46 * scale, y: 0.55 * scale, visibility: 0.95 };
  pts[24] = { x: offsetX + 0.54 * scale, y: 0.55 * scale, visibility: 0.95 };
  pts[25] = { x: offsetX + 0.46 * scale, y: 0.72 * scale, visibility: 0.95 };
  pts[26] = { x: offsetX + 0.54 * scale, y: 0.72 * scale, visibility: 0.95 };
  pts[27] = { x: offsetX + 0.46 * scale, y: 0.9 * scale, visibility: 0.95 };
  pts[28] = { x: offsetX + 0.54 * scale, y: 0.9 * scale, visibility: 0.95 };
  return pts;
}

describe('pose-normalizer', () => {
  it('swaps left/right landmark IDs and flips X when mirroring', () => {
    const pose = makeBasePose();
    pose[15] = { x: 0.2, y: 0.4, visibility: 0.9 }; // LEFT_WRIST
    const mirrored = mirrorLandmarksWithSwap(pose);
    expect(mirrored[16].x).toBeCloseTo(0.8); // mapped to RIGHT_WRIST
    expect(mirrored[16].y).toBeCloseTo(0.4);
  });

  it('produces scale-invariant normalized pose comparison', () => {
    const poseA = makeBasePose(1, 0);
    const poseB = makeBasePose(0.5, 0.25);
    const normA = normalizePose(poseA, 1);
    const normB = normalizePose(poseB, 1);
    expect(normA).not.toBeNull();
    expect(normB).not.toBeNull();
    const cmp = comparePoses(poseA, 1, poseB, 1);
    expect(cmp.geometricSimilarity).toBeGreaterThanOrEqual(99);
  });
});
