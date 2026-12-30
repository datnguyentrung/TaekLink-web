import { describe, expect, it } from 'vitest';
import {
  computeMediaTimeMs,
  findFrameIndexAtTime,
  formatTimestampMs,
} from '../core/playback-clock';

describe('findFrameIndexAtTime', () => {
  const ts = new Float64Array([0, 33.333, 66.667, 100, 133.333]);

  it('clamps below start and above end', () => {
    expect(findFrameIndexAtTime(ts, -10)).toBe(0);
    expect(findFrameIndexAtTime(ts, 500)).toBe(4);
  });

  it('returns the last frame at or before target timestamp', () => {
    expect(findFrameIndexAtTime(ts, 0)).toBe(0);
    expect(findFrameIndexAtTime(ts, 50)).toBe(1);
    expect(findFrameIndexAtTime(ts, 66.667)).toBe(2);
    expect(findFrameIndexAtTime(ts, 99.9)).toBe(2);
    expect(findFrameIndexAtTime(ts, 100)).toBe(3);
  });
});

describe('computeMediaTimeMs', () => {
  it('advances strictly from anchor without drift across speeds', () => {
    const half = computeMediaTimeMs(1000, 100, 2000, 0.5, 0, 5000, false);
    expect(half.mediaTimeMs).toBe(600);
    expect(half.ended).toBe(false);

    const fast = computeMediaTimeMs(1000, 100, 2000, 2, 0, 5000, false);
    expect(fast.mediaTimeMs).toBe(2100);
    expect(fast.ended).toBe(false);
  });

  it('stops at end when loop is false and wraps when loop is true', () => {
    const ended = computeMediaTimeMs(0, 0, 3000, 1, 0, 2000, false);
    expect(ended.mediaTimeMs).toBe(2000);
    expect(ended.ended).toBe(true);

    const looped = computeMediaTimeMs(0, 0, 2500, 1, 0, 2000, true);
    expect(looped.mediaTimeMs).toBe(500);
    expect(looped.ended).toBe(false);
    expect(looped.wrapped).toBe(true);
  });
});

describe('formatTimestampMs', () => {
  it('formats milliseconds as mm:ss.mmm', () => {
    expect(formatTimestampMs(0)).toBe('00:00.000');
    expect(formatTimestampMs(65432)).toBe('01:05.432');
  });
});
