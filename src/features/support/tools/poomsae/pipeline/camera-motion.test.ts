import { describe, expect, it } from 'vitest';
import { CameraTracker, GREY_H, GREY_W, boxOf } from './camera-motion';

/** A smooth random floor, so that it can be moved by parts of a pixel. */
const floor = (() => {
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const waves = Array.from({ length: 40 }, () => ({ x: (random() - 0.5) * 0.7, y: (random() - 0.5) * 0.7, p: random() * 7 }));
  return (x: number, y: number) => 128 + waves.reduce((s, w) => s + Math.sin(w.x * x + w.y * y + w.p), 0) * 9;
})();
/** The floor seen with the picture shifted by (dx, dy) pixels; `athlete` = left edge of a figure that is not part of it. */
function picture(dx: number, dy: number, athlete = -100): Uint8Array {
  const out = new Uint8Array(GREY_W * GREY_H);
  for (let y = 0; y < GREY_H; y++) for (let x = 0; x < GREY_W; x++) out[y * GREY_W + x] = x >= athlete && x < athlete + 60 ? 240 * ((x + y) % 2) : Math.max(0, Math.min(255, floor(x - dx, y - dy)));
  return out;
}
const box = (athlete: number) => ({ x0: athlete / GREY_W, x1: (athlete + 60) / GREY_W, y0: 0, y1: 1 });

describe('CameraTracker', () => {
  it('follows a camera that pans across more than a tenth of the picture', () => {
    const tracker = new CameraTracker();
    let shift = tracker.next(picture(0, 0), null);
    for (let k = 1; k <= 40; k++) shift = tracker.next(picture(k * 1.7, k * -0.2), null);
    expect(shift.part).toBe(0);
    expect(shift.x * GREY_W).toBeCloseTo(68, 0);
    expect(shift.y * GREY_H).toBeCloseTo(-8, 0);
  }, 20000); // drawing 41 test pictures is slow on a busy machine

  it('is not moved by the athlete', () => {
    const tracker = new CameraTracker();
    let shift = tracker.next(picture(0, 0, 100), box(100));
    for (let k = 1; k <= 20; k++) shift = tracker.next(picture(0, 0, 100 + k * 4), box(100 + k * 4));
    expect(shift.part).toBe(0);
    expect(Math.abs(shift.x * GREY_W)).toBeLessThan(0.3);
  });

  it('starts a new part when the floor cannot be followed, and measures nothing on a bare floor', () => {
    const tracker = new CameraTracker();
    tracker.next(picture(0, 0), null);
    expect(tracker.next(picture(150, 60), null).part).toBe(1);
    const bare = new CameraTracker(), grey = new Uint8Array(GREY_W * GREY_H).fill(120);
    bare.next(grey, null);
    expect(bare.next(grey, null).part).toBe(1);
  });

  it('has no box without a person', () => expect(boxOf(null)).toBeNull());
});
