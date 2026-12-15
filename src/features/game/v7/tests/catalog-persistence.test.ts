import { describe, expect, it } from 'vitest';
import { CHAPTER_CATALOG, CHAPTER_LIST, getNextChapterId } from '../catalog/chapters.ts';
import {
  applyUpgradeChoice,
  createInitialRunBuild,
  createSeededRng,
  ENHANCEMENT_CATALOG,
  generateUpgradeOffer,
  TECHNIQUE_CATALOG,
} from '../catalog/skills.ts';
import {
  createDefaultPhysicalSnapshot,
  mapPhysicalSnapshotToCombatStats,
} from '../catalog/student-stat-adapter.ts';
import {
  computeUltimateDamage,
  DEFAULT_ULTIMATE_ID,
  ULTIMATE_CATALOG,
  ULTIMATE_LIST,
} from '../catalog/ultimates.ts';
import {
  ProgressRepository,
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

describe('V7 Catalog: skills & deterministic upgrade offers', () => {
  it('defines exact V2.1 technique parameters', () => {
    expect(TECHNIQUE_CATALOG.tolo).toMatchObject({
      activationMin: 22,
      activationMax: 72,
      damage: 24,
      rate: 0.67,
      step: 10,
      cooldown: 0,
      kiGain: 9,
    });
    expect(TECHNIQUE_CATALOG.combo).toMatchObject({
      activationMin: 26,
      activationMax: 65,
      damage: 33,
      rate: 0.76,
      step: 7,
      cooldown: 1.8,
      kiGain: 12,
    });
    expect(TECHNIQUE_CATALOG.spin).toMatchObject({
      activationMin: 34,
      activationMax: 87,
      damage: 48,
      rate: 1.12,
      step: 8,
      cooldown: 3.1,
      kiGain: 12,
    });
    expect(TECHNIQUE_CATALOG.side).toMatchObject({
      activationMin: 55,
      activationMax: 112,
      damage: 34,
      rate: 0.88,
      step: 14,
      cooldown: 1.7,
      kiGain: 12,
    });
    expect(TECHNIQUE_CATALOG.slide).toMatchObject({
      activationMin: 92,
      activationMax: 172,
      damage: 38,
      rate: 1.05,
      step: 48,
      cooldown: 2.5,
      kiGain: 12,
    });
    expect(TECHNIQUE_CATALOG.shot).toMatchObject({
      activationMin: 88,
      activationMax: 230,
      damage: 8,
      rate: 0.78,
      step: 0,
      cooldown: 0,
      kiGain: 3,
    });
  });

  it('produces identical deterministic offers for the same seed and build', () => {
    const rngA = createSeededRng(12345);
    const rngB = createSeededRng(12345);
    expect([rngA(), rngA(), rngA()]).toEqual([rngB(), rngB(), rngB()]);

    const build = createInitialRunBuild(100);
    const offer1 = generateUpgradeOffer({
      offerId: 'offer_1',
      source: 'climb_seal',
      sourceId: 'ch1_seal_1',
      seed: 98765,
      build,
      sealIndex: 0,
    });
    const offer2 = generateUpgradeOffer({
      offerId: 'offer_1',
      source: 'climb_seal',
      sourceId: 'ch1_seal_1',
      seed: 98765,
      build,
      sealIndex: 0,
    });

    expect(offer1).toEqual(offer2);
    expect(offer1.options).toHaveLength(3);
    expect(new Set(offer1.options.map((o) => o.id)).size).toBe(3);
    expect(offer1.options.every((o) => o.category === 'technique')).toBe(true);
  });

  it('enforces enhancement caps, range cap 330, heal hp<90 guard, and idempotent apply', () => {
    let build = createInitialRunBuild(100);
    expect(ENHANCEMENT_CATALOG.power.maxStacks).toBe(3);
    expect(ENHANCEMENT_CATALOG.pierce.maxStacks).toBe(1);

    // At full HP (100), heal should never be offered
    const fullHpOffer = generateUpgradeOffer({
      offerId: 'full_hp',
      source: 'boss_loot',
      sourceId: 'th_72',
      seed: 42,
      build,
    });
    expect(fullHpOffer.options.some((o) => o.id === 'heal')).toBe(false);

    // Apply range twice -> 230 * 1.2 = 276, 276 * 1.2 = 331 -> capped at 330
    const rangeOffer1 = {
      offerId: 'r1',
      source: 'boss_loot' as const,
      sourceId: 's1',
      seed: 1,
      options: [
        {
          id: 'range',
          category: 'enhancement' as const,
          name: 'Viễn Kích',
          description: '',
          currentStacks: 0,
          maxStacks: 2,
        },
      ],
      selectedId: null,
    };
    build = applyUpgradeChoice(build, rangeOffer1, 'range').build;
    expect(build.shotRange).toBe(276);

    // Re-applying the same offerId must be idempotent
    const duplicateApply = applyUpgradeChoice(build, rangeOffer1, 'range').build;
    expect(duplicateApply.shotRange).toBe(276);
    expect(duplicateApply.enhancements.range).toBe(1);

    const rangeOffer2 = { ...rangeOffer1, offerId: 'r2' };
    build = applyUpgradeChoice(build, rangeOffer2, 'range').build;
    expect(build.shotRange).toBe(330);
    expect(build.enhancements.range).toBe(2);

    // Once range is at cap 2, it should not appear in future offers
    for (let s = 1; s <= 20; s += 1) {
      const nextOffer = generateUpgradeOffer({
        offerId: `check_${s}`,
        source: 'boss_loot',
        sourceId: 's',
        seed: s,
        build,
      });
      expect(nextOffer.options.some((o) => o.id === 'range')).toBe(false);
    }
  });
});

describe('V7 Catalog: ultimates', () => {
  it('provides cuon360 by default and 2 locked unlockable ultimates', () => {
    expect(DEFAULT_ULTIMATE_ID).toBe('cuon360');
    expect(ULTIMATE_CATALOG.cuon360).toMatchObject({
      ownedByDefault: true,
      gapMin: 22,
      gapMax: 100,
      kiCost: 100,
      requiresLos: false,
      videoUrl: '/game/v7/cuon360.mp4',
    });
    expect(computeUltimateDamage('cuon360', 1)).toBe(156);
    expect(computeUltimateDamage('cuon360', 1.2)).toBe(187);

    const locked = ULTIMATE_LIST.filter((u) => !u.ownedByDefault);
    expect(locked).toHaveLength(2);
  });
});

describe('V7 Catalog: chapters', () => {
  it('defines 3 chapters with expected platform/seal counts and boss configs', () => {
    expect(CHAPTER_LIST).toHaveLength(3);
    expect(CHAPTER_CATALOG.ch1_dojo.platforms).toHaveLength(10);
    expect(CHAPTER_CATALOG.ch1_dojo.seals).toHaveLength(3);
    expect(CHAPTER_CATALOG.ch1_dojo.boss.id).toBe('vo_su_ho_phap');
    expect(CHAPTER_CATALOG.ch1_dojo.boss.maxHp).toBe(540);

    expect(CHAPTER_CATALOG.ch2_bamboo.platforms).toHaveLength(12);
    expect(CHAPTER_CATALOG.ch2_bamboo.seals).toHaveLength(3);
    expect(CHAPTER_CATALOG.ch2_bamboo.boss.id).toBe('ho_ve_truc_lam');
    expect(CHAPTER_CATALOG.ch2_bamboo.boss.maxHp).toBe(640);

    expect(CHAPTER_CATALOG.ch3_cliff.platforms).toHaveLength(14);
    expect(CHAPTER_CATALOG.ch3_cliff.seals).toHaveLength(4);
    expect(CHAPTER_CATALOG.ch3_cliff.boss.id).toBe('thach_vuong');
    expect(CHAPTER_CATALOG.ch3_cliff.boss.maxHp).toBe(720);

    for (const ch of CHAPTER_LIST) {
      expect(ch.worldWidth).toBe(360);
      for (let i = 1; i < ch.platforms.length; i += 1) {
        const verticalGap = ch.platforms[i - 1].y - ch.platforms[i].y;
        expect(verticalGap).toBeGreaterThan(0);
        expect(verticalGap).toBeLessThanOrEqual(240);
      }
    }

    expect(getNextChapterId('ch1_dojo')).toBe('ch2_bamboo');
    expect(getNextChapterId('ch2_bamboo')).toBe('ch3_cliff');
    expect(getNextChapterId('ch3_cliff')).toBeNull();
  });
});

describe('V7 StudentStatAdapter', () => {
  it('maps baseline physical snapshot to neutral combat stats and bounds extremes', () => {
    const baseline = mapPhysicalSnapshotToCombatStats(createDefaultPhysicalSnapshot('s1'));
    expect(baseline.damageMult).toBe(1);
    expect(baseline.maxHp).toBe(100);
    expect(baseline.speedMult).toBe(1);
    expect(baseline.cadenceMult).toBe(1);
    expect(baseline.climbRecoverMult).toBeGreaterThanOrEqual(0.85);
    expect(baseline.climbRecoverMult).toBeLessThanOrEqual(1);

    const low = mapPhysicalSnapshotToCombatStats({
      studentId: 's2',
      version: 2,
      source: 'assessment',
      updatedAt: '2026-12-15T00:00:00Z',
      strength: -50,
      endurance: 0,
      speed: 0,
      agility: 0,
    });
    expect(low.damageMult).toBe(0.9);
    expect(low.maxHp).toBe(95);
    expect(low.speedMult).toBe(0.95);
    expect(low.cadenceMult).toBe(1.05);
    expect(low.climbRecoverMult).toBe(1);

    const high = mapPhysicalSnapshotToCombatStats({
      studentId: 's3',
      version: 3,
      source: 'assessment',
      updatedAt: '2026-12-15T00:00:00Z',
      strength: 200,
      endurance: 100,
      speed: 100,
      agility: 100,
    });
    expect(high.damageMult).toBe(1.3);
    expect(high.maxHp).toBe(125);
    expect(high.speedMult).toBe(1.15);
    expect(high.cadenceMult).toBe(0.92);
    expect(high.climbRecoverMult).toBe(0.85);
  });
});

describe('V7 ProgressRepository', () => {
  it('isolates data by tenantId + playerId and detects revision conflicts', () => {
    const repo = new ProgressRepository(createMemoryStorage());
    const stats = mapPhysicalSnapshotToCombatStats(null);

    const runA = repo.createNewRun({
      tenantId: 'tenant_1',
      playerId: 'student_a',
      chapterId: 'ch1_dojo',
      statSnapshot: stats,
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

  it('claims rewards idempotently and resets attempt-only buffs on boss defeat', () => {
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

    // Create run, add climbing upgrade, enter gate, add attempt-only boss loot, then defeat
    let run = repo.createNewRun({
      tenantId: 't1',
      playerId: 'p1',
      chapterId: 'ch1_dojo',
      statSnapshot: mapPhysicalSnapshotToCombatStats(null),
      seed: 55,
    });
    const climbOffer = generateUpgradeOffer({
      offerId: 'climb_1',
      source: 'climb_seal',
      sourceId: 'ch1_seal_1',
      seed: 55,
      build: run.activeBuild,
      sealIndex: 0,
    });
    const climbApplied = applyUpgradeChoice(run.activeBuild, climbOffer, climbOffer.options[0].id);
    run = { ...run, activeBuild: climbApplied.build };
    run = repo.enterBossGate(run);
    run = repo.startBossAttempt(run, 'att_1');

    // Simulate attempt-only power buff picked up during boss fight
    const bossOffer = {
      offerId: 'boss_loot_72',
      source: 'boss_loot' as const,
      sourceId: '0.72',
      seed: 99,
      options: [
        {
          id: 'power',
          category: 'enhancement' as const,
          name: 'Cường Lực',
          description: '',
          currentStacks: 0,
          maxStacks: 3,
        },
      ],
      selectedId: null,
    };
    const bossApplied = applyUpgradeChoice(run.activeBuild, bossOffer, 'power');
    run = { ...run, activeBuild: bossApplied.build };
    expect(run.activeBuild.powerMult).toBe(1.2);

    const afterDefeat = repo.resetOnBossDefeat(run);
    expect(afterDefeat.scene).toBe('BOSS_DEFEAT');
    expect(afterDefeat.activeBuild.powerMult).toBe(1);
    expect(afterDefeat.activeBuild.techniques).toEqual(climbApplied.build.techniques);

    // Victory unlocks ch2_bamboo idempotently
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
