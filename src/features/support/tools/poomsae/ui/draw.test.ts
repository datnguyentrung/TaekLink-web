import { describe, expect, it } from 'vitest';
import { frameIndexAt } from './draw';

describe('frameIndexAt', () => {
  const t = [0.0167, 0.05, 0.0833, 0.1167];
  it('picks the analysed frame that is on screen', () => {
    expect(frameIndexAt(t, 0)).toBe(-1);
    expect(frameIndexAt(t, 0.0167)).toBe(0);
    expect(frameIndexAt(t, 0.06)).toBe(1);
    expect(frameIndexAt(t, 0.1167)).toBe(3);
    expect(frameIndexAt(t, 99)).toBe(3);
    expect(frameIndexAt([], 1)).toBe(-1);
  });
});
