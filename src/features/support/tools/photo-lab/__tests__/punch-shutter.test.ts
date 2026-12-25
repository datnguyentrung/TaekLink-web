import type { Point } from '@/features/motion-core';
import { describe, expect, it } from 'vitest';
import { PunchShutter } from '../core/detection/punch-shutter';

function frame(x: number, visible = true) {
  const pose: Point[] = [];
  pose[15] = { x, y: 0.22, visibility: visible ? 1 : 0 };
  return pose;
}

describe('punch shutter', () => {
  it('takes one photo after a quick hit exits the circle', () => {
    const shutter = new PunchShutter();
    shutter.step(frame(0.3), 0, 1);
    expect(shutter.step(frame(0.5), 100, 1).action).toBeNull();
    expect(shutter.step(frame(0.3), 200, 1).action).toBeNull();
    expect(shutter.step(frame(0.3), 300, 1).action).toBe('photo');
    expect(shutter.step(frame(0.5), 400, 1).action).toBeNull();
  });

  it('switches to kick after 3 seconds without firing a photo', () => {
    const shutter = new PunchShutter();
    shutter.step(frame(0.3), 0, 1);
    shutter.step(frame(0.5), 100, 1);
    for (let t = 200; t < 3100; t += 100) expect(shutter.step(frame(0.5), t, 1).action).toBeNull();
    expect(shutter.step(frame(0.5), 3100, 1)).toEqual({ progress: 1, action: 'kick' });
    expect(shutter.step(frame(0.3), 3200, 1).action).toBeNull();
  });

  it('cancels contact if tracking drops and recognizes a strike that crosses between frames', () => {
    const shutter = new PunchShutter();
    shutter.step(frame(0.3), 0, 1);
    shutter.step(frame(0.5), 100, 1);
    expect(shutter.step(frame(0.5, false), 200, 1).action).toBeNull();
    expect(shutter.step(frame(0.3), 300, 1).action).toBeNull();
    expect(shutter.step(frame(0.7), 400, 1).action).toBe('photo');
  });
});
