import { describe, expect, it } from 'vitest';
import { CHAPTER_CATALOG, CHAPTER_LIST, getNextChapterId } from '../catalog/chapters.ts';
import { CLIMB_MODE_LIST, CLIMB_MODES } from '../catalog/climb-modes.ts';
import {
  ProgressRepository,
  mapBackendSceneToScene,
  type StorageLike,
} from '../persistence/progress-repository.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe(' Catalog: chapters', () => {
  it('defines 6 progressive chapters with expected platform counts and no boss/seal data', () => {
    expect(CHAPTER_LIST).toHaveLength(6);
    expect(CHAPTER_CATALOG.ch1_dojo.platforms).toHaveLength(11);
    expect(CHAPTER_CATALOG.ch2_bamboo.platforms).toHaveLength(14);
    expect(CHAPTER_CATALOG.ch3_cliff.platforms).toHaveLength(16);
    expect(CHAPTER_CATALOG.ch4_glacier.platforms).toHaveLength(23);
    expect(CHAPTER_CATALOG.ch5_tempest.platforms).toHaveLength(28);
    expect(CHAPTER_CATALOG.ch6_dragon_peak.platforms).toHaveLength(35);

    for (const ch of CHAPTER_LIST) {
      expect(ch.worldWidth).toBe(360);
      expect('boss' in ch).toBe(false);
      expect('seals' in ch).toBe(false);
      for (let i = 1; i < ch.platforms.length; i += 1) {
        const verticalGap = ch.platforms[i - 1].y - ch.platforms[i].y;
        expect(verticalGap).toBeGreaterThan(0);
        expect(verticalGap).toBeLessThanOrEqual(240);
      }
    }

    expect(getNextChapterId('ch1_dojo')).toBe('ch2_bamboo');
    expect(getNextChapterId('ch2_bamboo')).toBe('ch3_cliff');
    expect(getNextChapterId('ch3_cliff')).toBe('ch4_glacier');
    expect(getNextChapterId('ch4_glacier')).toBe('ch5_tempest');
    expect(getNextChapterId('ch5_tempest')).toBe('ch6_dragon_peak');
    expect(getNextChapterId('ch6_dragon_peak')).toBeNull();
  });
});

describe(' Catalog: climb modes', () => {
  it('defines Ascension (progress-driven) and Rush (time-driven) modes', () => {
    expect(CLIMB_MODE_LIST.map((m) => m.id)).toEqual(['ASCENSION', 'RUSH']);
    expect(CLIMB_MODES.ASCENSION.timeRisePxPerSec).toBe(0);
    expect(CLIMB_MODES.ASCENSION.progressGapPx).toBeNull();
    expect(CLIMB_MODES.RUSH.timeRisePxPerSec).toBeGreaterThan(0);
    const heights = CLIMB_MODES.RUSH.speedCurve.map((p) => p.heightPx);
    expect([...heights].sort((a, b) => a - b)).toEqual(heights);
  });
});

describe(' Backend scene mapping', () => {
  it('collapses legacy boss/upgrade scenes into the climb flow', () => {
    expect(mapBackendSceneToScene('BOSS_ARENA')).toBe('CLIMBING');
    expect(mapBackendSceneToScene('BOSS_GATE')).toBe('CLIMBING');
    expect(mapBackendSceneToScene('UPGRADE_SELECT')).toBe('CLIMBING');
    expect(mapBackendSceneToScene('VICTORY')).toBe('CLIMBING');
    expect(mapBackendSceneToScene('CLIMB_TUTORIAL')).toBe('CLIMB_TUTORIAL');
    expect(mapBackendSceneToScene('LOBBY')).toBe('LOBBY');
  });
});

describe(' ProgressRepository', () => {
  it('isolates data by tenantId + playerId and detects revision conflicts', () => {
    const repo = new ProgressRepository(createMemoryStorage());

    const runA = repo.createNewRun({
      tenantId: 'tenant_1',
      playerId: 'student_a',
      chapterId: 'ch1_dojo',
      seed: 101,
    });

    // Different tenant or player sees clean initial progress
    expect(repo.loadProgress('tenant_2', 'student_a').activeRun).toBeNull();
    expect(repo.loadProgress('tenant_1', 'student_b').activeRun).toBeNull();
    expect(repo.loadProgress('tenant_1', 'student_a').activeRun?.runId).toBe(runA.runId);

    const saved = repo.saveSafePlatformCheckpoint(runA, {
      platformId: 'ch1_p2',
      x: 100,
      y: -240,
      height: 240,
    });
    expect(saved.checkpoint.lastSafePlatformId).toBe('ch1_p2');
    expect(saved.checkpoint.bestHeight).toBe(240);

    // Stale expectedRevision fails
    const staleResult = repo.saveRunSnapshot(saved, 0);
    expect(staleResult).toEqual({ ok: false, reason: 'REVISION_CONFLICT' });
  });

  it('claims rewards idempotently and unlocks the next chapter on completion', () => {
    const repo = new ProgressRepository(createMemoryStorage());
    const first = repo.claimReward({
      tenantId: 't1',
      playerId: 'p1',
      sourceType: 'platform_coin',
      sourceId: 'ch1_p1',
      coins: 5,
      exp: 0,
    });
    expect(first.claimed).toBe(true);
    expect(first.progress.coins).toBe(5);

    const duplicate = repo.claimReward({
      tenantId: 't1',
      playerId: 'p1',
      sourceType: 'platform_coin',
      sourceId: 'ch1_p1',
      coins: 5,
      exp: 0,
    });
    expect(duplicate.claimed).toBe(false);
    expect(duplicate.progress.coins).toBe(5);

    const victory = repo.completeChapterVictory({
      tenantId: 't1',
      playerId: 'p1',
      chapterId: 'ch1_dojo',
      coins: 60,
      exp: 120,
    });
    expect(victory.claimed).toBe(true);
    expect(victory.nextChapterId).toBe('ch2_bamboo');
    expect(victory.progress.unlockedChapterIds).toContain('ch2_bamboo');
    expect(victory.progress.coins).toBe(65);
  });
});
