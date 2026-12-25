import { describe, expect, it, vi } from 'vitest';
import { FrameRingBuffer } from '../core/burst/frame-ring-buffer';

describe('FrameRingBuffer', () => {
  it('enforces maxFrames and invokes onEvict on evicted items', () => {
    const evicted: number[] = [];
    const onEvict = vi.fn((f: { tMs: number }) => evicted.push(f.tMs));
    const buf = new FrameRingBuffer<{ size: number }>({
      maxFrames: 3,
      maxBytes: 1000,
      onEvict,
    });

    for (let i = 1; i <= 5; i++) {
      buf.push({ tMs: i * 100, blob: { size: 10 }, width: 100, height: 100, landmarks: null, worldLandmarks: null, aspect: 1 });
    }

    expect(buf.length).toBe(3);
    expect(evicted).toEqual([100, 200]);
    expect(onEvict).toHaveBeenCalledTimes(2);
    expect(buf.sliceWindow(300, 450).map((f) => f.tMs)).toEqual([300, 400]);

    buf.clear();
    expect(buf.length).toBe(0);
    expect(buf.bytes).toBe(0);
    expect(onEvict).toHaveBeenCalledTimes(5);
  });

  it('enforces maxBytes budget', () => {
    const buf = new FrameRingBuffer<{ size: number }>({
      maxFrames: 10,
      maxBytes: 250,
    });
    buf.push({ tMs: 1, blob: { size: 100 }, width: 10, height: 10, landmarks: null, worldLandmarks: null, aspect: 1 });
    buf.push({ tMs: 2, blob: { size: 100 }, width: 10, height: 10, landmarks: null, worldLandmarks: null, aspect: 1 });
    buf.push({ tMs: 3, blob: { size: 100 }, width: 10, height: 10, landmarks: null, worldLandmarks: null, aspect: 1 });
    expect(buf.length).toBe(2);
    expect(buf.bytes).toBe(200);
  });
});
