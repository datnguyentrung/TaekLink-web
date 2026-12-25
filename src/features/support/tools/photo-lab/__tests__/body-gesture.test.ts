import { describe, expect, it } from 'vitest';
import type { Point } from '@/features/motion-core';
import { handShape, readGesture } from '../core/gesture/body-gesture';

function hand(open: boolean): Point[] {
  const points = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  for (const [i, base] of [5, 9, 13, 17].entries()) {
    const x = (i - 1.5) * 0.025;
    points.splice(base, 4, { x, y: -0.08, z: 0 }, { x, y: -0.12, z: 0 },
      { x, y: open ? -0.15 : -0.12, z: open ? 0 : 0.022 },
      { x, y: open ? -0.18 : -0.10, z: open ? 0 : 0.028 });
  }
  points.splice(1, 4, { x: -0.03, y: -0.04, z: 0 }, { x: -0.05, y: -0.06, z: 0 },
    { x: -0.07, y: -0.08, z: 0 }, { x: -0.09, y: -0.10, z: 0 });
  return points;
}

const pose = () => {
  const p: Point[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  for (const [id, x, y] of [
    [0, 0.5, 0.25], [11, 0.62, 0.4], [12, 0.38, 0.4], [23, 0.60, 0.7], [24, 0.40, 0.7],
    [13, 0.68, 0.45], [14, 0.32, 0.45], [15, 0.70, 0.25], [16, 0.27, 0.6],
  ]) p[id] = { x, y, visibility: 1 };
  return p;
};
const at = (points: Point[], wrist: Point, scale: number) => points.map((p) => ({
  x: wrist.x + p.x * scale, y: wrist.y + p.y * scale, z: (p.z ?? 0) * scale,
}));

describe('body-relative recognition', () => {
  it('distinguishes a closed fist from an open palm', () => {
    expect(handShape(hand(false), 1).shape).toBe('fist');
    expect(handShape(hand(true), 1).shape).toBe('open');
  });

  it('accepts a raised fist at different image scales and rejects a guard near the face', () => {
    const p = pose();
    for (const scale of [1, 0.5, 0.25, 0.2]) {
      const q = p.map((v) => ({ ...v, x: 0.5 + (v.x - 0.5) * scale, y: 0.5 + (v.y - 0.5) * scale }));
      expect(readGesture(q, [at(hand(false), q[15], scale * 0.6)], 1, null).gesture).toBe('single-fist');
    }
    p[15] = { x: 0.53, y: 0.32, visibility: 1 };
    expect(readGesture(p, [at(hand(false), p[15], 0.6)], 1, null).gesture).toBeNull();
  });

  it('requires both hands for kick or burst and recognizes an X without hand landmarks', () => {
    const p = pose();
    p[16] = { x: 0.30, y: 0.25, visibility: 1 };
    expect(readGesture(p, [at(hand(false), p[15], 0.6)], 1, null).gesture).toBeNull();
    expect(readGesture(p, [15, 16].map((i) => at(hand(false), p[i], 0.6)), 1, null).gesture).toBe('double-fist');
    p[15].y = p[16].y = 0.12;
    expect(readGesture(p, [15, 16].map((i) => at(hand(true), p[i], 0.6)), 1, null).gesture).toBe('open-palms');
    p[13] = { x: 0.68, y: 0.60, visibility: 1 };
    p[14] = { x: 0.32, y: 0.60, visibility: 1 };
    p[15] = { x: 0.43, y: 0.44, visibility: 1 };
    p[16] = { x: 0.57, y: 0.44, visibility: 1 };
    expect(readGesture(p, [], 1, null).gesture).toBe('cross-arms');
  });
});
