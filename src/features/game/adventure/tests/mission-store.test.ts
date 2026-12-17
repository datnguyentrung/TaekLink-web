import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setMissionApiClientForTesting, useGameStore } from '../../state/useGameStore';
import type { MissionApiClient } from '../api/game-mission.api';
import { ApiError } from '../api/game-run.api';
import {
  isMockMotionRunnerAllowed,
  mockMotionRunnerAdapter,
} from '../motion/MockMotionRunnerAdapter';
import type {
  ActiveForm,
  ChallengeConfig,
  CharacterStatGrowth,
  DailyMissionAssignment,
  MissionAttempt,
  PracticeQuota,
  QuizSession,
} from '../contracts/mission.contracts';

function makeMockActiveForm(): ActiveForm {
  const bucket = (axis: 'STR' | 'END' | 'SPD' | 'REF' | 'ACC' | 'INT') => ({
    axis,
    value: 80,
    lastQualifiedDate: '2026-12-16',
    lastDecayDate: null,
  });
  return {
    studentId: 'stu-1',
    buckets: {
      STR: bucket('STR'),
      END: bucket('END'),
      SPD: bucket('SPD'),
      REF: bucket('REF'),
      ACC: bucket('ACC'),
      INT: bucket('INT'),
    },
    unifiedForm: 80,
    restFreezeDates: [],
    effectiveCombatMultipliers: {
      STR: 1.15,
      END: 1.1,
      SPD: 1.05,
      REF: 1.05,
      ACC: 1.05,
      INT: 1.05,
    },
  };
}

function makeMockStats(): CharacterStatGrowth {
  return {
    studentId: 'stu-1',
    axes: { STR: 24, END: 18, SPD: 15, REF: 12, ACC: 10, INT: 14 },
    dailyStatPointsUsed: 4,
    dailyStatPointsCap: 12,
    revision: 3,
    updatedAt: '2026-12-16T10:00:00Z',
  };
}

function makeMockAssignment(): DailyMissionAssignment {
  return {
    tenantId: 't1',
    studentId: 'stu-1',
    businessDate: '2026-12-16',
    swapUsed: false,
    standardCompletedCount: 1,
    milestonesClaimed: [],
    slots: [
      {
        dailyAssignmentId: 'da-1',
        slotId: 'PHY_1',
        slotType: 'STD_PHYSICAL',
        templateId: 'FIT-01',
        templateVersion: 1,
        playableDifficulty: 'EASY',
        unlockedDifficultyMax: 'MEDIUM',
        state: 'ASSIGNED',
        firstCompletedAt: null,
        eligible: true,
        entitlements: [0, 1, 2, 3, 4].map((idx) => ({
          entitlementId: `ent-${idx}`,
          dailyAssignmentId: 'da-1',
          slotId: 'PHY_1',
          entitlementIndex: idx as 0 | 1 | 2 | 3 | 4,
          source: idx < 3 ? 'FREE' : 'QUIZ',
          status: idx < 3 ? 'AVAILABLE' : 'LOCKED',
          unlockProofId: null,
          reservedAttemptId: null,
          consumedAttemptId: null,
        })),
      },
    ],
  };
}

function makeMockAttempt(): { attempt: MissionAttempt; challengeConfig: ChallengeConfig } {
  return {
    attempt: {
      attemptId: 'att-1',
      dailyAssignmentId: 'da-1',
      slotId: 'PHY_1',
      entitlementIndex: 0,
      templateId: 'FIT-01',
      templateVersion: 1,
      difficulty: 'EASY',
      challengeMode: 'REP',
      motionId: 'HIGH_KNEE_RUN',
      algorithmVersion: '5.0.1',
      status: 'ACTIVE',
      lease: {
        leaseToken: 'lease-tok-1',
        deviceId: 'web-dev-1',
        ttlSeconds: 120,
        expiresAt: '2026-12-16T10:05:00Z',
        revision: 1,
      },
      startedAt: '2026-12-16T10:00:00Z',
      accountedElapsedMs: 0,
      retryCount: 0,
    },
    challengeConfig: {
      mode: 'REP',
      motionId: 'HIGH_KNEE_RUN',
      targetCount: 10,
      maxDurationSec: 30,
      sidePolicy: 'ALTERNATING',
      algorithmVersion: '5.0.1',
    },
  };
}

describe(' Mission Store & MockMotionRunnerAdapter', () => {
  let mockApi: MissionApiClient;

  beforeEach(() => {
    const quota: PracticeQuota = {
      businessDate: '2026-12-16',
      slotId: 'PHY_1',
      maxRewardedCompletions: 5,
      completedRewardedCount: 0,
      freeEntitlementsRemaining: 3,
      unlockableEntitlementsRemaining: 2,
      nextUnlockEntitlementIndex: null,
      dailyDurationUsedSec: 0,
      dailyDurationCapSec: 600,
      quotaExhausted: false,
    };

    const { attempt, challengeConfig } = makeMockAttempt();
    const quizSession: QuizSession = {
      quizSessionId: 'qs-1',
      purpose: 'UNLOCK',
      mode: 'COUNT',
      group: 'TKD_KNOWLEDGE',
      dailyAssignmentId: 'da-1',
      targetSlotId: 'PHY_1',
      targetEntitlementIndex: 3,
      questionVersion: 1,
      questions: [
        {
          questionId: 'q1',
          questionType: 'ABCD',
          prompt: 'Chon dap an dung?',
          options: [
            { id: 'a', label: 'A' },
            { id: 'b', label: 'B' },
          ],
        },
      ],
      status: 'IN_PROGRESS',
      score: 0,
      totalQuestions: 1,
    };

    mockApi = {
      getDailyMissions: vi.fn().mockResolvedValue({
        assignment: makeMockAssignment(),
        quotasBySlot: { PHY_1: quota },
        activeForm: makeMockActiveForm(),
        flags: {
          aiCameraEnabled: false,
          pilotConservativeCapsEnabled: true,
          experimentalParams: {},
        },
      }),
      swapDailySlot: vi.fn().mockResolvedValue({
        assignment: { ...makeMockAssignment(), swapUsed: true },
        swappedSlot: makeMockAssignment().slots[0],
      }),
      getActiveAttempt: vi.fn().mockResolvedValue({ attempt: null, challengeConfig: null }),
      startMissionAttempt: vi.fn().mockResolvedValue({
        attempt,
        challengeConfig,
        entitlement: makeMockAssignment().slots[0].entitlements[0],
      }),
      heartbeatMissionAttempt: vi.fn().mockResolvedValue({
        attemptId: 'att-1',
        lease: attempt.lease,
        accountedElapsedMs: 5000,
        serverExpired: false,
      }),
      finishMissionAttempt: vi.fn().mockResolvedValue({
        attempt: { ...attempt, status: 'VERIFIED' },
        result: {
          attemptId: 'att-1',
          passed: true,
          validCount: 10,
          missCount: 0,
          maxCombo: 10,
          qualityFactor: 0.88,
          verificationReason: 'TARGET_MET',
          rewardClaimId: 'rc-1',
          rewards: { coins: 25, exp: 30, statDeltas: { STR: 2 }, formDelta: 3 },
          milestonesTriggered: [2],
          nextUnlockedDifficulty: 'MEDIUM',
        },
        updatedQuota: { ...quota, completedRewardedCount: 1, freeEntitlementsRemaining: 2 },
        updatedStats: makeMockStats(),
        updatedForm: makeMockActiveForm(),
      }),
      retryMissionAttempt: vi.fn().mockResolvedValue({
        attempt: { ...attempt, retryCount: 1 },
      }),
      cancelMissionAttempt: vi.fn().mockResolvedValue({
        attemptId: 'att-1',
        status: 'CANCELLED',
        accountedElapsedMs: 3000,
        entitlementReleased: true,
      }),
      expireMissionAttempt: vi.fn().mockResolvedValue({
        attemptId: 'att-1',
        status: 'EXPIRED',
        accountedElapsedMs: 30000,
        entitlementReleased: true,
      }),
      startQuizSession: vi.fn().mockResolvedValue({ session: quizSession }),
      submitQuizSession: vi.fn().mockResolvedValue({
        session: { ...quizSession, status: 'PASSED', score: 3, totalQuestions: 3, unlockProofId: 'up-1' },
        feedback: [{ questionId: 'q1', correct: true, explanation: 'Chinh xac' }],
        unlockedEntitlement: {
          entitlementId: 'ent-3',
          dailyAssignmentId: 'da-1',
          slotId: 'PHY_1',
          entitlementIndex: 3,
          source: 'QUIZ',
          status: 'AVAILABLE',
          unlockProofId: 'up-1',
          reservedAttemptId: null,
          consumedAttemptId: null,
        },
      }),
      confirmAttendance: vi.fn().mockResolvedValue({
        confirmed: true,
        rewardClaim: {
          claimId: 'rc-att-1',
          businessKey: 'ATTENDANCE:t1:stu-1:cs-1',
          source: 'ATTENDANCE',
          coinsDelta: 20,
          expDelta: 20,
          statDeltas: { END: 1 },
          formDelta: 5,
          createdAt: '2026-12-16T11:00:00Z',
        },
        updatedForm: makeMockActiveForm(),
      }),
      getCharacterStatsAndForm: vi.fn().mockResolvedValue({
        stats: makeMockStats(),
        activeForm: makeMockActiveForm(),
        recentClaims: [],
      }),
    };

    setMissionApiClientForTesting(mockApi);
  });

  it('allows mock motion runner in dev/test and builds PASS/FAIL/UNSCORABLE payloads', () => {
    expect(isMockMotionRunnerAllowed()).toBe(true);
    const { attempt, challengeConfig } = makeMockAttempt();

    const pass = mockMotionRunnerAdapter.buildSubmission({ attempt, challengeConfig }, 'PASS');
    expect(pass.validCount).toBe(10);
    expect(pass.qualityFactor).toBeGreaterThan(0);

    const fail = mockMotionRunnerAdapter.buildSubmission({ attempt, challengeConfig }, 'FAIL');
    expect(fail.validCount).toBeLessThan(10);
    expect(fail.missCount).toBe(3);

    const unscorable = mockMotionRunnerAdapter.buildSubmission(
      { attempt, challengeConfig },
      'UNSCORABLE'
    );
    expect(unscorable.validCount).toBe(0);
    expect(unscorable.eventsSummary.unscorableCount).toBeGreaterThan(0);
  });

  it('fetches daily missions, starts attempt, finishes via server, and updates stats/form', async () => {
    const store = useGameStore.getState();
    const daily = await store.adventureFetchDailyMissions();
    expect(daily?.assignment.slots).toHaveLength(1);

    const started = await store.adventureStartMissionAttempt('PHY_1', 0, 'EASY');
    expect(started?.attempt.attemptId).toBe('att-1');

    const payload = mockMotionRunnerAdapter.buildSubmission(
      { attempt: started!.attempt, challengeConfig: started!.challengeConfig },
      'PASS'
    );
    const finished = await store.adventureFinishMissionAttempt('att-1', payload);
    expect(finished?.result.passed).toBe(true);
    expect(useGameStore.getState().adventureCharacterStats?.axes.STR).toBe(24);
    expect(useGameStore.getState().adventureActiveForm?.unifiedForm).toBe(80);
  });

  it('replays a lost finish response with identical payload and assignment revision', async () => {
    const store = useGameStore.getState();
    const daily = await store.adventureFetchDailyMissions();
    useGameStore.setState({ adventureDailyMissions: {
      ...daily!, assignment: { ...daily!.assignment, revision: 47 },
    } });
    const started = await store.adventureStartMissionAttempt('PHY_1', 0, 'EASY');
    expect(mockApi.startMissionAttempt).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 47 }));
    const payload = mockMotionRunnerAdapter.buildSubmission(started!, 'PASS');
    const finish = vi.mocked(mockApi.finishMissionAttempt);
    finish.mockRejectedValueOnce(new ApiError({ code: 'NETWORK_ERROR', status: 0, detail: 'lost' }));
    expect((await store.adventureFinishMissionAttempt('att-1', payload))?.result.passed).toBe(true);
    expect(finish.mock.calls).toEqual([['att-1', payload], ['att-1', payload]]);
  });

  it('recovers the exact submitted result after a reload', async () => {
    const values = new Map<string, string>();
    vi.stubGlobal('window', { sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } });
    try {
      const store = useGameStore.getState();
      await store.adventureFetchDailyMissions();
      const started = await store.adventureStartMissionAttempt('PHY_1', 0, 'EASY');
      const payload = mockMotionRunnerAdapter.buildSubmission(started!, 'PASS');
      const finish = vi.mocked(mockApi.finishMissionAttempt);
      const response = await mockApi.finishMissionAttempt('att-1', payload);
      finish.mockClear();
      finish.mockRejectedValueOnce(new Error('offline'));
      expect(await store.adventureFinishMissionAttempt('att-1', payload)).toBeNull();
      expect(values.size).toBe(1);
      useGameStore.setState({ adventureActiveAttempt: null });
      finish.mockResolvedValueOnce(response);
      await store.adventureRecoverActiveAttempt();
      expect(finish.mock.calls).toEqual([['att-1', payload], ['att-1', payload]]);
      expect(values.size).toBe(0);
      expect(useGameStore.getState().adventureLastMissionResult?.result.passed).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  it('retains the active lease when cancellation loses its response', async () => {
    const store = useGameStore.getState();
    await store.adventureFetchDailyMissions();
    const started = await store.adventureStartMissionAttempt('PHY_1', 0, 'EASY');
    vi.mocked(mockApi.cancelMissionAttempt).mockRejectedValueOnce(new Error('offline'));
    await expect(store.adventureCancelMissionAttempt('att-1', {
      leaseToken: started!.attempt.lease.leaseToken,
      deviceId: started!.attempt.lease.deviceId,
      clientElapsedMs: 1000, reason: 'USER_EXIT',
    })).rejects.toThrow('offline');
    expect(useGameStore.getState().adventureActiveAttempt?.attempt.attemptId).toBe('att-1');
  });

  it('refreshes daily missions and retries with the latest revision on 409 REVISION_CONFLICT', async () => {
    const store = useGameStore.getState();
    const daily = (await store.adventureFetchDailyMissions())!;
    const revision = daily.assignment.revision ?? 0;
    vi.mocked(mockApi.getDailyMissions).mockResolvedValueOnce({
      ...daily,
      assignment: { ...daily.assignment, revision: revision + 1 },
    });
    const start = vi.mocked(mockApi.startMissionAttempt).mockRejectedValueOnce(
      new ApiError({ code: 'REVISION_CONFLICT', status: 409, detail: 'Stale revision' })
    );

    const started = await store.adventureStartMissionAttempt('PHY_1', 0, 'EASY');

    expect(mockApi.getDailyMissions).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenNthCalledWith(1, expect.objectContaining({ expectedRevision: revision }));
    expect(start).toHaveBeenNthCalledWith(2, expect.objectContaining({
      slotId: 'PHY_1',
      expectedRevision: revision + 1,
    }));
    expect(started?.attempt.attemptId).toBe('att-1');
  });

  it('handles 409 ATTEMPT_LEASE_CONFLICT on startMissionAttempt', async () => {
    vi.mocked(mockApi.startMissionAttempt).mockRejectedValueOnce(
      new ApiError({
        code: 'ATTEMPT_LEASE_CONFLICT',
        status: 409,
        detail: 'Conflict on another device',
      })
    );
    await useGameStore.getState().adventureFetchDailyMissions();
    const started = await useGameStore.getState().adventureStartMissionAttempt('PHY_1', 0, 'EASY');
    expect(started).toBeNull();
    expect(useGameStore.getState().adventureLeaseConflict?.code).toBe('ATTEMPT_LEASE_CONFLICT');
  });

  it('submits UNLOCK quiz and receives unlocked entitlement from server', async () => {
    const session = await useGameStore.getState().adventureStartQuizSession({
      purpose: 'UNLOCK',
      mode: 'COUNT',
      group: 'TKD_KNOWLEDGE',
      dailyAssignmentId: 'da-1',
      targetSlotId: 'PHY_1',
      targetEntitlementIndex: 3,
    });
    expect(session?.quizSessionId).toBe('qs-1');

    const res = await useGameStore.getState().adventureSubmitQuizSession('qs-1', {
      answers: [{ questionId: 'q1', selectedOptionId: 'a' }],
      clientElapsedMs: 12000,
      idempotencyKey: 'idem-q-1',
    });
    expect(res?.unlockedEntitlement?.entitlementIndex).toBe(3);
    expect(res?.unlockedEntitlement?.status).toBe('AVAILABLE');
  });

  it('confirms coach attendance and appends confirmation history', async () => {
    const res = await useGameStore.getState().adventureConfirmAttendance({
      studentId: 'stu-1',
      classSessionId: 'cs-1',
      note: 'Tot',
      idempotencyKey: 'idem-att-1',
    });
    expect(res?.confirmed).toBe(true);
    expect(useGameStore.getState().adventureAttendanceHistory[0]?.classSessionId).toBe('cs-1');
  });
});
