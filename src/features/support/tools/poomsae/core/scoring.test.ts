import { describe, expect, it } from 'vitest';
import { scorePoomsae } from './scoring';
import type { PoseSample } from './scoring';
import { NUM_LANDMARKS, STRIDE } from './types';

/** A person standing still, MediaPipe world space (metres, y down, hips at origin). */
function standing(jitter = 0, i = 0): number[] {
  const f = new Array<number>(NUM_LANDMARKS * STRIDE).fill(0);
  const set = (idx: number, x: number, y: number, z = 0) => {
    f[idx * STRIDE] = x + jitter * Math.sin(i * 0.7 + idx);
    f[idx * STRIDE + 1] = y;
    f[idx * STRIDE + 2] = z;
    f[idx * STRIDE + 3] = 1;
  };
  for (let k = 0; k < NUM_LANDMARKS; k++) set(k, 0, -0.5);
  set(0, 0, -0.65);
  set(11, 0.18, -0.5); set(12, -0.18, -0.5);
  set(13, 0.2, -0.25); set(14, -0.2, -0.25);
  set(15, 0.2, -0.02); set(16, -0.2, -0.02);
  set(23, 0.1, 0); set(24, -0.1, 0);
  set(25, 0.1, 0.45); set(26, -0.1, 0.45);
  set(27, 0.1, 0.9); set(28, -0.1, 0.9);
  set(29, 0.1, 0.93); set(30, -0.1, 0.93);
  set(31, 0.1, 0.93, -0.1); set(32, -0.1, 0.93, -0.1);
  return f;
}

const clip = (seconds: number, fps: number, jitter = 0): PoseSample[] =>
  Array.from({ length: Math.round(seconds * fps) }, (_, i) => ({ seq: i, t: i / fps, world: standing(jitter, i) }));

describe('scorePoomsae', () => {
  it('refuses to score with too little data and says why', () => {
    const r = scorePoomsae(clip(0.2, 30));
    expect(r.failure).toMatch(/dữ liệu/);
    expect(r.total).toBe(0);
    expect(r.detail).toBeNull();
  });

  it('scores a still person without crashing, with no techniques and an unreliable flag', () => {
    const r = scorePoomsae(clip(6, 30, 0.002));
    expect(r.failure).toBeNull();
    expect(r.techniqueCount).toBe(0);
    expect(r.reliable).toBe(false);
    expect(r.accuracy).toBeGreaterThanOrEqual(0);
    expect(r.accuracy).toBeLessThanOrEqual(4);
    expect(r.total).toBeLessThanOrEqual(10);
    expect(r.coverage.samplesIn).toBe(180);
  });

  it('is deterministic: identical samples give identical reports (upload and live share one engine)', () => {
    const a = scorePoomsae(clip(6, 30, 0.003));
    const b = scorePoomsae(clip(6, 30, 0.003));
    expect(b.total).toBe(a.total);
    expect(b.accuracy).toBe(a.accuracy);
    expect(b.presentation).toEqual(a.presentation);
    expect(b.topFaults).toEqual(a.topFaults);
  });

  it('ignores malformed samples instead of throwing', () => {
    const samples = [...clip(5, 30), { seq: 999, t: 99, world: [1, 2, 3] }];
    expect(() => scorePoomsae(samples)).not.toThrow();
  });
});
