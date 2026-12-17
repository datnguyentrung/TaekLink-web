import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  _CATALOG_VERSION,
  parseApiError,
  type BossAttemptFinishResponse,
  type GameApiClient,
  type ProgressResponse,
  type RunDto,
} from '../api/game-run.api';
import { createInitialRunBuild } from '../catalog/skills';
import { mapPhysicalSnapshotToCombatStats } from '../catalog/student-stat-adapter';
import {
  LocalCacheRepository,
  RemoteProgressRepository,
  createMemoryStorage,
  mapBackendSceneToScene,
} from '../persistence/progress-repository';
import { setApiClientForTesting, useGameStore } from '../../state/useGameStore';

function makeRunDto(overrides: Partial<RunDto> = {}): RunDto {
  const stats = mapPhysicalSnapshotToCombatStats(null);
  const build = createInitialRunBuild(stats.maxHp);
  return {
    runId: '3a24222d-59f7-4d86-8130-9058f11cffac',
    chapterId: 'ch1_dojo',
    catalogVersion: _CATALOG_VERSION,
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

function makeProgressDto(overrides: Partial<ProgressResponse> = {}): ProgressResponse {
  return {
    playerId: 'student_1',
    tenantId: 'tenant_a',
    catalogVersion: _CATALOG_VERSION,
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

function createMockApi(overrides: Partial<GameApiClient> = {}): GameApiClient {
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
      attemptId: '21114245-345d-427a-a962-a4b2c4b36a15',
      runId: '3a24222d-59f7-4d86-8130-9058f11cffac',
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
    } satisfies BossAttemptFinishResponse),
    abandonRun: vi.fn().mockResolvedValue({ abandoned: true }),
    equipUltimate: vi.fn().mockResolvedValue(defaultProgress),
    equipSkin: vi.fn().mockResolvedValue(defaultProgress),
    purchaseTechnique: vi.fn().mockResolvedValue(defaultProgress),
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

describe(' API Error Parsing', () => {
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

    const parsedConflict = parseApiError(conflictErr);
    expect(parsedConflict).toBeInstanceOf(ApiError);
    expect(parsedConflict.code).toBe('REVISION_CONFLICT');
    expect(parsedConflict.status).toBe(409);
    expect(parsedConflict.retryable).toBe(false);

    const networkErr = new AxiosError('Network Error', 'ERR_NETWORK');
    const parsedNet = parseApiError(networkErr);
    expect(parsedNet.code).toBe('NETWORK_ERROR');
    expect(parsedNet.retryable).toBe(true);
    expect(mapBackendSceneToScene('BOSS_ARENA')).toBe('BOSS_COMBAT');
    expect(mapBackendSceneToScene('VICTORY')).toBe('BOSS_VICTORY');
  });
});

describe('LocalCacheRepository & RemoteProgressRepository', () => {
  it('queues retryable network failures with idempotency keys and flushes on reconnect', async () => {
    const cache = new LocalCacheRepository(createMemoryStorage());
    const checkpointMock = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError({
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

    const repo = new RemoteProgressRepository(createMockApi({ checkpointRun: checkpointMock }), cache);

    await expect(
      repo.checkpointRun('tenant_a', 'student_1', '3a24222d-59f7-4d86-8130-9058f11cffac', {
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

  it('deduplicates concurrent hydrateProgress() calls so GET /progress is only called once', async () => {
    const cache = new LocalCacheRepository(createMemoryStorage());
    const mockApi = createMockApi();
    const repo = new RemoteProgressRepository(mockApi, cache);

    const [res1, res2] = await Promise.all([repo.hydrateProgress(), repo.hydrateProgress()]);
    expect(mockApi.getProgress).toHaveBeenCalledTimes(1);
    expect(res1.progress.playerId).toBe(res2.progress.playerId);
  });
});

describe('useGameStore  server-authoritative sync flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hydrates progress, runs full boss victory flow, and applies server-authoritative rewards', async () => {
    const mockApi = createMockApi();
    const cache = new LocalCacheRepository(createMemoryStorage());
    setApiClientForTesting(mockApi, cache);

    await useGameStore.getState().adventureHydrateProgress();
    expect(useGameStore.getState().adventureHydrated).toBe(true);
    expect(useGameStore.getState().wallet.goldG).toBe(250);
    expect(useGameStore.getState().profile.accountLevel).toBe(3);

    await useGameStore.getState().adventureStartOrContinueRun('ch1_dojo', true);
    expect(useGameStore.getState().screen).toBe('_LOADOUT');
    expect(mockApi.startRun).not.toHaveBeenCalled();
    useGameStore.getState().goBack();
    expect(useGameStore.getState().screen).toBe('U04_HUB');
    await useGameStore.getState().adventureStartOrContinueRun('ch1_dojo', true);
    await useGameStore.getState().adventureStartRun('ch1_dojo');
    expect(mockApi.startRun).toHaveBeenCalledWith({
      chapterId: 'ch1_dojo',
      catalogVersion: _CATALOG_VERSION,
    });
    expect(useGameStore.getState().adventureProgress.activeRun?.runId).toBe('3a24222d-59f7-4d86-8130-9058f11cffac');

    await useGameStore.getState().adventureCompleteClimbTutorial();
    expect(mockApi.patchTutorialFlags).not.toHaveBeenCalled();

    await useGameStore.getState().adventureTriggerClimbSeal('ch1_seal_1');
    const pendingOffer = useGameStore.getState().adventureProgress.activeRun?.pendingOffer;
    expect(pendingOffer).toBeTruthy();
    expect(mockApi.createOffer).not.toHaveBeenCalled();

    const chosenOptionId = pendingOffer!.options[0].id;
    await useGameStore.getState().adventureSelectUpgradeOption(chosenOptionId);
    expect(mockApi.selectOffer).not.toHaveBeenCalled();

    await useGameStore.getState().adventureEnterBossGate();
    expect(useGameStore.getState().screen).toBe('_BOSS_GATE');
    expect(mockApi.enterBossGate).toHaveBeenCalledWith('3a24222d-59f7-4d86-8130-9058f11cffac', { expectedRevision: 2 });

    const attemptId = '21114245-345d-427a-a962-a4b2c4b36a15';
    await useGameStore.getState().adventureStartBossAttempt();
    expect(useGameStore.getState().adventureProgress.activeRun?.bossAttemptId).toBe(attemptId);
    expect(mockApi.startBossAttempt).toHaveBeenCalledTimes(1);

    await useGameStore.getState().adventureResolveBossVictory({
      clockSec: 42.5,
      damageDone: 540,
      ultimateCasts: [],
    });

    expect(mockApi.finishBossAttempt).toHaveBeenCalledWith(
      '3a24222d-59f7-4d86-8130-9058f11cffac',
      attemptId,
      expect.objectContaining({
        collectedSealIds: ['ch1_seal_1'],
        offerSelections: [
          {
            sourceType: 'climb_seal',
            sourceId: 'ch1_seal_1',
            optionId: chosenOptionId,
          },
        ],
        tutorialFlags: { climbDone: true },
      })
    );

    const state = useGameStore.getState();
    expect(state.adventureVictoryInfo).toMatchObject({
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
    expect(state.adventureProgress.unlockedChapterIds).toContain('ch2_bamboo');
  });

  it('handles 409 REVISION_CONFLICT by refetching progress and showing sync notice', async () => {
    const mockApi = createMockApi({
      finishBossAttempt: vi.fn().mockRejectedValue(
        new ApiError({
          code: 'REVISION_CONFLICT',
          status: 409,
          detail: 'Stale revision',
          retryable: false,
        })
      ),
    });
    const cache = new LocalCacheRepository(createMemoryStorage());
    setApiClientForTesting(mockApi, cache);

    await useGameStore.getState().adventureStartRun('ch1_dojo');
    await useGameStore.getState().adventureStartBossAttempt();
    await useGameStore.getState().adventureResolveBossVictory();

    expect(mockApi.getProgress).toHaveBeenCalled();
    expect(useGameStore.getState().adventureSyncNotice).toContain('đồng bộ lại');
  });
  it('keeps rewards unchanged when the server rejects the boss result', async () => {
    const mockApi = createMockApi({
      finishBossAttempt: vi.fn().mockRejectedValue(new ApiError({
        code: 'VERIFICATION_REJECTED',
        status: 422,
        detail: 'INSUFFICIENT_DAMAGE_FOR_VICTORY',
        retryable: false,
      })),
    });
    setApiClientForTesting(mockApi, new LocalCacheRepository(createMemoryStorage()));

    await useGameStore.getState().adventureHydrateProgress();
    await useGameStore.getState().adventureStartRun('ch1_dojo');
    await useGameStore.getState().adventureStartBossAttempt();
    await useGameStore.getState().adventureResolveBossVictory({ clockSec: 19.342, damageDone: 539.99 });

    expect(mockApi.finishBossAttempt).toHaveBeenCalledTimes(1);
    expect(useGameStore.getState()).toMatchObject({
      adventureVictoryInfo: null,
      wallet: { goldG: 250 },
      inlineError: 'Máy chủ chưa xác nhận kết quả trận đấu.',
    });
  });

  it('resets climbDone and bossPracticeDone tutorial flags and syncs via patchTutorialFlags', async () => {
    const mockApi = createMockApi();
    const cache = new LocalCacheRepository(createMemoryStorage());
    setApiClientForTesting(mockApi, cache);

    await useGameStore.getState().adventureHydrateProgress();
    await useGameStore.getState().adventureStartRun('ch1_dojo');
    expect(useGameStore.getState().adventureProgress.tutorialFlags).toEqual({
      climbDone: true,
      bossPracticeDone: true,
    });

    await useGameStore.getState().adventureResetTutorials();

    expect(mockApi.patchTutorialFlags).toHaveBeenCalledWith({
      flags: { climbDone: false, bossPracticeDone: false },
    });
    expect(useGameStore.getState().adventureProgress.tutorialFlags).toEqual({
      climbDone: false,
      bossPracticeDone: false,
    });
    expect(useGameStore.getState().adventureProgress.activeRun?.tutorialFlags).toEqual({
      climbDone: false,
      bossPracticeDone: false,
    });
    expect(useGameStore.getState().adventurePendingTutorialFlags).toBeNull();
  });
});
