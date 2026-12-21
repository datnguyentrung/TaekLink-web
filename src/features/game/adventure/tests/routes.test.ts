import { describe, expect, it } from 'vitest';
import { CHAPTER_LIST } from '../catalog/chapters';
import { TOWER_REGIONS, regionAtProgress } from '../catalog/tower-regions';
import { validateClimbLevel } from '../climbing/map-validator';
import { chapterToClimbLevel } from '../climbing/physics';

describe('tower regions', () => {
  it('has 5 ordered regions and maps progress to them', () => {
    expect(TOWER_REGIONS).toHaveLength(5);
    expect(regionAtProgress(0).id).toBe('dojo_yard');
    expect(regionAtProgress(0.2).id).toBe('bamboo');
    expect(regionAtProgress(0.59).id).toBe('cliff');
    expect(regionAtProgress(0.8).id).toBe('summit');
    expect(regionAtProgress(5).id).toBe('summit');
    expect(regionAtProgress(Number.NaN).id).toBe('dojo_yard');
  });
});

describe('safe vs risky routes', () => {
  it.each(CHAPTER_LIST.map((c) => [c.id, c] as const))('%s: risky platforms are optional, narrower and pay more', (_id, ch) => {
    const risky = ch.platforms.filter((p) => p.route === 'risky');
    expect(risky.length).toBeGreaterThan(0);
    const safe = ch.platforms.filter((p) => p.route !== 'risky' && p.kind !== 'floor');
    const avgSafeWidth = safe.reduce((s, p) => s + p.width, 0) / safe.length;
    const avgSafeCoin = safe.reduce((s, p) => s + p.coinReward, 0) / safe.length;
    for (const p of risky) {
      expect(p.width).toBeLessThan(avgSafeWidth);
      expect(p.coinReward).toBeGreaterThanOrEqual(avgSafeCoin * 1.5);
    }
  });

  it.each(CHAPTER_LIST.map((c) => [c.id, c] as const))('%s: summit stays reachable using the safe route only', (_id, ch) => {
    const safeOnly = { ...ch, platforms: ch.platforms.filter((p) => p.route !== 'risky') };
    const res = validateClimbLevel(chapterToClimbLevel(safeOnly));
    expect(res.issues).toEqual([]);
    expect(res.valid).toBe(true);
  });

  it.each(CHAPTER_LIST.map((c) => [c.id, c] as const))('%s: risky platforms themselves are reachable', (_id, ch) => {
    const res = validateClimbLevel(chapterToClimbLevel(ch));
    expect(res.issues).toEqual([]);
  });
});
