import { describe, expect, it } from 'vitest';
import type { Point } from '@/features/motion-core';
import { measureAngle2D, measureAngle3D } from '../core/analysis/measurement-engine';

describe('measurement-engine', () => {
  it('computes 90° 2D angle accurately', () => {
    const pts: Point[] = [
      { x: 0, y: 1, visibility: 0.9 },
      { x: 0, y: 0, visibility: 0.9 },
      { x: 1, y: 0, visibility: 0.9 },
    ];
    const res = measureAngle2D(pts, 0, 1, 2, 1);
    expect(res?.deg).toBeCloseTo(90, 1);
    expect(res?.mode).toBe('2d');
    expect(res?.lowConfidence).toBe(false);
  });

  it('flags low confidence when any vertex visibility < 0.5', () => {
    const pts: Point[] = [
      { x: 0, y: 1, visibility: 0.9 },
      { x: 0, y: 0, visibility: 0.25 },
      { x: 1, y: 0, visibility: 0.9 },
    ];
    const res = measureAngle2D(pts, 0, 1, 2, 1);
    expect(res?.lowConfidence).toBe(true);
  });

  it('computes 3D angle from worldLandmarks', () => {
    const world: Point[] = [
      { x: 0, y: 0, z: 1, visibility: 0.9 },
      { x: 0, y: 0, z: 0, visibility: 0.9 },
      { x: 1, y: 0, z: 0, visibility: 0.9 },
    ];
    const res = measureAngle3D(world, 0, 1, 2);
    expect(res?.deg).toBeCloseTo(90, 1);
    expect(res?.mode).toBe('3d');
  });
});
