import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  V7ApiError,
  V7_CATALOG_VERSION,
  parseV7ApiError,
  type V7BossAttemptFinishResponse,
  type V7GameApiClient,
  type V7ProgressResponse,
  type V7RunDto,
} from '../api/v7-game.api';
import { createInitialRunBuild } from '../catalog/skills';
import { mapPhysicalSnapshotToCombatStats } from '../catalog/student-stat-adapter';
import {
  LocalV7CacheRepository,
  RemoteV7ProgressRepository,
  createMemoryStorage,
  mapBackendSceneToV7Scene,
} from '../persistence/progress-repository';
import { setV7ApiClientForTesting, useGameStore } from '../../state/useGameStore';

function makeRunDto(overrides: Partial<V7RunDto> = {}): V7RunDto {
  const stats = mapPhysicalSnapshotToCombatStats(null);
  const build = createInitialRunBuild(stats.maxHp);
  return {
    runId: 'srv_run_1',
    chapterId: 'ch1_dojo',
    catalogVersion: V7_CATALOG_VERSION,
    status: 'ACTIVE',
    scene: 'CLIMBING',
    seed: 4242,
    gateUnlocked: false,
    lastSafeX: 180,
    lastSafeY: 0,
    bestHeight: 0,
    visitedPlatformIds: ['ch1_p0'],
    collectedSealIds: [],
    bossLootClaimedThresholds: [],
    physicalSnapshot: {
      studentId: 'student_1',
      version: 1,
      source: 'default_baseline',
      updatedAt: '2026-12-16T00:00:00Z',
      strength: 50,
      endurance: 50,
      speed: 50,
      agility: 50,
    },
    combatStats: stats,
    climbingBuild: build,
    activeBuild: build,
    activeBossAttemptId: null,
    revision: 2,
    startedAt: '2026-12-16T00:00:00Z',
    ...overrides,
  };
}

function makeProgressDto(overrides: Partial<V7ProgressResponse> = {}): V7ProgressResponse {
  return {
    playerId: 'student_1',
    tenantId: 'tenant_a',
    catalogVersion: V7_CATALOG_VERSION,
    coins: 250,
    exp: 180,
    level: 3,
    unlockedChapterIds: ['ch1_dojo'],
    completedChapterIds: [],
    ownedUltimateIds: ['cuon360'],
    equippedUltimateId: 'cuon360',
    ownedSkinIds: ['tbot_classic'],
    activeSkinId: 'tbot_classic',
    tutorialFlags: { climbDone: true, bossPracticeDone: true },
    physicalSnapshot: {
      studentId: 'student_1',
      version: 1,
      source: 'default_baseline',
      updatedAt: '2026-12-16T00:00:00Z',
      strength: 50,
      endurance: 50,
      speed: 50,
      agility: 50,
    },
    combatStats: mapPhysicalSnapshotToCombatStats(null),
    activeRun: null,
    revision: 5,
    updatedAt: '2026-12-16T00:00:00Z',
    ...overrides,
  };
}

function createMockApi(overrides: Partial<V7GameApiClient> = {}): V7GameApiClient {
  const defaultProgress = makeProgressDto();
  const defaultRun = makeRunDto();
  return {
    getCatalog: vi.fn(),
    getProgress: vi.fn().mockResolvedValue(defaultProgress),
    startRun: vi.fn().mockResolvedValue(defaultRun),
    getActiveRun: vi.fn().mockResolvedValue(null),
    checkpointRun: vi.fn().mockResolvedValue({
      run: makeRunDto({ revision: 3 }),
      coinsDelta: 10,
      totalCoins: 260,
    }),
    createOffer: vi.fn().mockResolvedValue({
      offerId: 'srv_offer_1',
      sourceType: 'climb_seal',
      sourceId: 'ch1_seal_1',
      choices: [
        {
          id: 'combo',
          category: 'technique',
          name: 'Liên Hoàn',
          description: 'Đòn liên hoàn',
          currentStacks: 0,
          maxStacks: 1,
        },
      ],
      status: 'PENDING',
      selectedOptionId: null,
      runRevision: 3,
    }),
    selectOffer: vi.fn().mockResolvedValue(
      makeRunDto({
        revision: 4,
        scene: 'CLIMBING',
      })
    ),
    enterBossGate: vi.fn().mockResolvedValue(makeRunDto({ revision: 5, scene: 'BOSS_GATE', gateUnlocked: true })),
    startBossAttempt: vi.fn().mockResolvedValue({
      attemptId: 'srv_att_1',
      runId: 'srv_run_1',
      chapterId: 'ch1_dojo',
      equippedUltimateId: 'cuon360',
      status: 'ACTIVE',
      runRevision: 6,
      startedAt: '2026-12-16T00:00:00Z',
    }),
    finishBossAttempt: vi.fn().mockResolvedValue({
      verified: true,
      outcome: 'victory',
      rewardCoins: 60,
      rewardExp: 120,
      newCoins: 310,
      newExp: 300,
      newLevel: 4,
      leveledUp: true,
      unlockedChapterId: 'ch2_bamboo',
      progress: makeProgressDto({
        coins: 310,
        exp: 300,
        level: 4,
        unlockedChapterIds: ['ch1_dojo', 'ch2_bamboo'],
        completedChapterIds: ['ch1_dojo'],
        revision: 7,
      }),
    } satisfies V7BossAttemptFinishResponse),
    abandonRun: vi.fn().mockResolvedValue({ abandoned: true }),
    equipUltimate: vi.fn().mockResolvedValue(defaultProgress),
    equipSkin: vi.fn().mockResolvedValue(defaultProgress),
    unlockSkin: vi.fn().mockResolvedValue(
      makeProgressDto({
        coins: 130,
        ownedSkinIds: ['tbot_classic', 'tbot_gold'],
        activeSkinId: 'tbot_gold',
      })
    ),
    patchTutorialFlags: vi.fn().mockResolvedValue(defaultProgress),
    ...overrides,
  };
}

describe('V7 API Error Parsing', () => {
  it('parses RFC 7807 ProblemDetail error codes and network failures', () => {
    const headers = new AxiosHeaders();
    const conflictErr = new AxiosError('Conflict', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 409,
      statusText: 'Conflict',
      headers,
      config: { headers },
      data: {
        title: 'Revision conflict',
        status: 409,
        detail: 'Expected revision 2 but server is 3',
        errorCode: 'REVISION_CONFLICT',
      },
    });

    const parsedConflict = parseV7ApiError(conflictErr);
    expect(parsedConflict).toBeInstanceOf(V7ApiError);
    expect(parsedConflict.code).toBe('REVISION_CONFLICT');
    expect(parsedConflict.status).toBe(409);
    expect(parsedConflict.retryable).toBe(false);

    const networkErr = new AxiosError('Network Error', 'ERR_NETWORK');
    const parsedNet = parseV7ApiError(networkErr);
    expect(parsedNet.code).toBe('NETWORK_ERROR');
    expect(parsedNet.retryable).toBe(true);
    expect(mapBackendSceneToV7Scene('BOSS_ARENA')).toBe('BOSS_COMBAT');
    expect(mapBackendSceneToV7Scene('VICTORY')).toBe('BOSS_VICTORY');
  });
});

describe('LocalV7CacheRepository & RemoteV7ProgressRepository', () => {
  it('queues retryable network failures with idempotency keys and flushes on reconnect', async () => {
    const cache = new LocalV7CacheRepository(createMemoryStorage());
    const checkpointMock = vi
      .fn()
      .mockRejectedValueOnce(
        new V7ApiError({
          code: 'NETWORK_ERROR',
          status: 0,
          detail: 'Offline',
          retryable: true,
        })
      )
      .mockResolvedValueOnce({
        run: makeRunDto({ revision: 3 }),
        coinsDelta: 5,
        totalCoins: 255,
      });

    const repo = new RemoteV7ProgressRepository(createMockApi({ checkpointRun: checkpointMock }), cache);

    await expect(
      repo.checkpointRun('tenant_a', 'student_1', 'srv_run_1', {
        expectedRevision: 2,
        platformIds: ['ch1_p1'],
        lastSafeX: 120,
        lastSafeY: -120,
        bestHeight: 120,
        events: [],
        idempotencyKey: 'idem_chk_1',
      })
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });

    expect(cache.listRecoveryOps('tenant_a', 'student_1')).toHaveLength(1);

    const flushRes = await repo.flushPendingRecoveryOps('tenant_a', 'student_1');
    expect(flushRes.flushedCount).toBe(1);
    expect(flushRes.remainingCount).toBe(0);
    expect(cache.listRecoveryOps('tenant_a', 'student_1')).toHaveLength(0);
  });
});

describe('useGameStore V7 server-authoritative sync flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hydrates progress, runs full boss victory flow, and applies server-authoritative rewards', async () => {
    const mockApi = createMockApi();
    const cache = new LocalV7CacheRepository(createMemoryStorage());
    setV7ApiClientForTesting(mockApi, cache);

    await useGameStore.getState().v7HydrateProgress();
    expect(useGameStore.getState().v7Hydrated).toBe(true);
    expect(useGameStore.getState().wallet.goldG).toBe(250);
    expect(useGameStore.getState().profile.accountLevel).toBe(3);

    await useGameStore.getState().v7StartOrContinueRun('ch1_dojo', true);
    expect(mockApi.startRun).toHaveBeenCalledWith({
      chapterId: 'ch1_dojo',
      catalogVersion: V7_CATALOG_VERSION,
    });
    expect(useGameStore.getState().v7Progress.activeRun?.runId).toBe('srv_run_1');

    await useGameStore.getState().v7TriggerClimbSeal('ch1_seal_1');
    expect(useGameStore.getState().v7Progress.activeRun?.pendingOffer?.offerId).toBe('srv_offer_1');

    await useGameStore.getState().v7SelectUpgradeOption('combo');
    expect(mockApi.selectOffer).toHaveBeenCalledWith('srv_run_1', 'srv_offer_1', {
      expectedRevision: 3,
      optionId: 'combo',
    });

    await useGameStore.getState().v7EnterBossGate();
    expect(useGameStore.getState().screen).toBe('V7_BOSS_GATE');

    await useGameStore.getState().v7StartBossAttempt();
    expect(useGameStore.getState().v7Progress.activeRun?.bossAttemptId).toBe('srv_att_1');

    await useGameStore.getState().v7ResolveBossVictory({
      clockSec: 42.5,
      damageDone: 540,
      ultimateCasts: [],
    });

    const state = useGameStore.getState();
    expect(state.v7VictoryInfo).toMatchObject({
      chapterId: 'ch1_dojo',
      nextChapterId: 'ch2_bamboo',
      coins: 60,
      exp: 120,
      leveledUp: true,
      newLevel: 4,
    });
    expect(state.wallet.goldG).toBe(310);
    expect(state.profile.accountXp).toBe(300);
    expect(state.profile.accountLevel).toBe(4);
    expect(state.v7Progress.unlockedChapterIds).toContain('ch2_bamboo');
  });

  it('handles 409 REVISION_CONFLICT by refetching progress and showing sync notice', async () => {
    const mockApi = createMockApi({
      enterBossGate: vi.fn().mockRejectedValue(
        new V7ApiError({
          code: 'REVISION_CONFLICT',
          status: 409,
          detail: 'Stale revision',
          retryable: false,
        })
      ),
    });
    const cache = new LocalV7CacheRepository(createMemoryStorage());
    setV7ApiClientForTesting(mockApi, cache);

    await useGameStore.getState().v7StartOrContinueRun('ch1_dojo', true);
    await useGameStore.getState().v7EnterBossGate();

    expect(mockApi.getProgress).toHaveBeenCalled();
    expect(useGameStore.getState().v7SyncNotice).toContain('đồng bộ lại');
  });
});
