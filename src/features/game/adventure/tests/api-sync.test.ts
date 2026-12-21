import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  _CATALOG_VERSION,
  parseApiError,
  type GameApiClient,
  type ProgressResponse,
  type RunDto,
} from '../api/game-run.api';
import {
  LocalCacheRepository,
  RemoteProgressRepository,
  createMemoryStorage,
  mapBackendSceneToScene,
} from '../persistence/progress-repository';
import { setApiClientForTesting, useGameStore } from '../../state/useGameStore';

const RUN_ID = '3a24222d-59f7-4d86-8130-9058f11cffac';

function makeRunDto(overrides: Partial<RunDto> = {}): RunDto {
  return {
    runId: RUN_ID,
    chapterId: 'ch1_dojo',
    catalogVersion: _CATALOG_VERSION,
    status: 'ACTIVE',
    scene: 'CLIMBING',
    seed: 4242,
    lastSafeX: 180,
    lastSafeY: 0,
    bestHeight: 0,
    visitedPlatformIds: ['ch1_p0'],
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
    ownedSkinIds: ['tbot_classic'],
    activeSkinId: 'tbot_classic',
    tutorialFlags: { climbDone: true },
    activeRun: null,
    revision: 5,
    updatedAt: '2026-12-16T00:00:00Z',
    ...overrides,
  };
}

function createMockApi(overrides: Partial<GameApiClient> = {}): GameApiClient {
  const defaultProgress = makeProgressDto();
  return {
    getCatalog: vi.fn(),
    getProgress: vi.fn().mockResolvedValue(defaultProgress),
    startRun: vi.fn().mockResolvedValue(makeRunDto()),
    getActiveRun: vi.fn().mockResolvedValue(null),
    checkpointRun: vi.fn().mockResolvedValue({
      run: makeRunDto({ revision: 3 }),
      coinsDelta: 10,
      totalCoins: 260,
    }),
    completeRun: vi.fn().mockResolvedValue({ completed: true }),
    abandonRun: vi.fn().mockResolvedValue({ abandoned: true }),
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
    expect(mapBackendSceneToScene('BOSS_ARENA')).toBe('CLIMBING');
    expect(mapBackendSceneToScene('VICTORY')).toBe('CLIMBING');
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

  it('hydrates progress and starts a climb run straight into the climbing screen', async () => {
    const mockApi = createMockApi();
    setApiClientForTesting(mockApi, new LocalCacheRepository(createMemoryStorage()));

    await useGameStore.getState().adventureHydrateProgress();
    expect(useGameStore.getState().adventureHydrated).toBe(true);
    expect(useGameStore.getState().wallet.goldG).toBe(250);
    expect(useGameStore.getState().profile.accountLevel).toBe(3);

    await useGameStore.getState().adventureStartOrContinueRun('ch1_dojo', true);
    expect(mockApi.startRun).toHaveBeenCalledWith({
      chapterId: 'ch1_dojo',
      catalogVersion: _CATALOG_VERSION,
    });
    expect(useGameStore.getState().screen).toBe('_CLIMBING');
    expect(useGameStore.getState().adventureProgress.activeRun?.runId).toBe(RUN_ID);

    await useGameStore.getState().adventureCompleteClimbTutorial();
    expect(mockApi.patchTutorialFlags).not.toHaveBeenCalled();
  });

  it('records a death on the spikes with a per-mode record and no reward or unlock', async () => {
    const mockApi = createMockApi();
    setApiClientForTesting(mockApi, new LocalCacheRepository(createMemoryStorage()));
    useGameStore.setState({ adventureClimbResult: null, adventureBestHeightByMode: { ASCENSION: 0, RUSH: 0 } });

    await useGameStore.getState().adventureHydrateProgress();
    useGameStore.getState().adventureSetClimbMode('RUSH');
    await useGameStore.getState().adventureStartRun('ch1_dojo');
    await useGameStore.getState().adventureFinishClimb({ heightPx: 640, timeMs: 21000, reachedSummit: false });

    const state = useGameStore.getState();
    expect(state.adventureClimbResult).toMatchObject({
      mode: 'RUSH',
      heightPx: 640,
      bestHeightPx: 640,
      newRecord: true,
      reachedSummit: false,
    });
    expect(state.adventureBestHeightByMode).toEqual({ ASCENSION: 0, RUSH: 640 });
    expect(state.adventureProgress.activeRun).toBeNull();
    expect(state.adventureProgress.unlockedChapterIds).toEqual(['ch1_dojo']);
    expect(mockApi.abandonRun).toHaveBeenCalledWith(RUN_ID);

    // A lower retry does not replace the record
    useGameStore.setState({ adventureClimbResult: null });
    await useGameStore.getState().adventureStartRun('ch1_dojo');
    await useGameStore.getState().adventureFinishClimb({ heightPx: 300, timeMs: 9000, reachedSummit: false });
    expect(useGameStore.getState().adventureClimbResult).toMatchObject({ bestHeightPx: 640, newRecord: false });
  });

  it('unlocks the next chapter locally when the summit is reached', async () => {
    const mockApi = createMockApi();
    setApiClientForTesting(mockApi, new LocalCacheRepository(createMemoryStorage()));
    useGameStore.setState({ adventureClimbResult: null });

    await useGameStore.getState().adventureHydrateProgress();
    await useGameStore.getState().adventureStartRun('ch1_dojo');
    await useGameStore.getState().adventureFinishClimb({ heightPx: 1240, timeMs: 90000, reachedSummit: true });

    const state = useGameStore.getState();
    expect(state.adventureClimbResult?.reachedSummit).toBe(true);
    expect(state.adventureProgress.completedChapterIds).toContain('ch1_dojo');
    expect(state.adventureProgress.unlockedChapterIds).toContain('ch2_bamboo');
    // The summit is recorded server-side; a death only abandons the run
    expect(mockApi.completeRun).toHaveBeenCalledTimes(1);
    expect(mockApi.abandonRun).not.toHaveBeenCalled();
  });

  it('resets the climbDone tutorial flag and syncs via patchTutorialFlags', async () => {
    const mockApi = createMockApi();
    setApiClientForTesting(mockApi, new LocalCacheRepository(createMemoryStorage()));

    await useGameStore.getState().adventureHydrateProgress();
    await useGameStore.getState().adventureStartRun('ch1_dojo');
    expect(useGameStore.getState().adventureProgress.tutorialFlags).toEqual({ climbDone: true });

    await useGameStore.getState().adventureResetTutorials();

    expect(mockApi.patchTutorialFlags).toHaveBeenCalledWith({ flags: { climbDone: false } });
    expect(useGameStore.getState().adventureProgress.tutorialFlags).toEqual({ climbDone: false });
    expect(useGameStore.getState().adventureProgress.activeRun?.tutorialFlags).toEqual({ climbDone: false });
    expect(useGameStore.getState().adventurePendingTutorialFlags).toBeNull();
  });
});
