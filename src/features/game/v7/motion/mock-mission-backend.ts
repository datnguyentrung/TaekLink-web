import type {
  ActiveForm,
  AttemptStatus,
  CancelMissionAttemptRequest,
  CancelMissionAttemptResponse,
  ChallengeConfig,
  CharacterStatGrowth,
  EntitlementIndex,
  FinishMissionAttemptRequest,
  FinishMissionAttemptResponse,
  HeartbeatMissionAttemptRequest,
  HeartbeatMissionAttemptResponse,
  MissionAttempt,
  MissionDifficulty,
  MissionResult,
  PracticeQuota,
  RetryMissionAttemptRequest,
  RetryMissionAttemptResponse,
  RewardEntitlement,
  StartMissionAttemptRequest,
  StartMissionAttemptResponse,
} from '../contracts/v7-mission.contracts';

export type MockBackendFaultMode = 'NONE' | 'NETWORK_DROP' | 'TIMEOUT';

export interface MockMissionBackendOptions {
  studentId?: string;
  businessDate?: string;
  maxDurationSec?: number;
  targetCount?: number;
  challengeConfig?: Partial<ChallengeConfig>;
  initialCompletedRewarded?: number;
  maxRewardedCompletions?: 5 | 1;
}

export class MockBackendNetworkError extends Error {
  readonly code = 'NETWORK_DROP';
  constructor(message = 'Mất kết nối mạng (Mock Network Drop)') {
    super(message);
    this.name = 'MockBackendNetworkError';
  }
}

export class MockBackendTimeoutError extends Error {
  readonly code = 'TIMEOUT';
  constructor(message = 'Hết thời gian chờ máy chủ (Mock Timeout)') {
    super(message);
    this.name = 'MockBackendTimeoutError';
  }
}

export function isMockMissionBackendAllowed(): boolean {
  if (import.meta.env.PROD && import.meta.env.MODE !== 'test') {
    return false;
  }
  return Boolean(import.meta.env.DEV || import.meta.env.MODE === 'test');
}

interface StoredAttemptRecord {
  attempt: MissionAttempt;
  challengeConfig: ChallengeConfig;
  entitlement: RewardEntitlement;
  finishResponse?: FinishMissionAttemptResponse;
  finishIdempotencyKey?: string;
}

/**
 * Dev/Test-only mock backend adapter implementing the Workstream A <-> B
 * mission lifecycle contract (`start`, `heartbeat`, `finish`, `retry`, `cancel`).
 * Never active in production builds.
 */
export class MockMissionBackendAdapter {
  private readonly studentId: string;
  private readonly businessDate: string;
  private readonly baseChallengeConfig: ChallengeConfig;
  private quota: PracticeQuota;
  private stats: CharacterStatGrowth;
  private activeForm: ActiveForm;
  private attempts = new Map<string, StoredAttemptRecord>();
  private entitlements = new Map<EntitlementIndex, RewardEntitlement>();
  private faultNextCall: Partial<
    Record<'start' | 'heartbeat' | 'finish' | 'retry' | 'cancel', MockBackendFaultMode>
  > = {};
  private attemptSeq = 0;

  // Call counters for integration assertions
  public finishCallCount = 0;
  public rewardCreditCount = 0;

  constructor(options: MockMissionBackendOptions = {}) {
    if (!isMockMissionBackendAllowed()) {
      throw new Error('MockMissionBackendAdapter is strictly disabled in production.');
    }

    this.studentId = options.studentId ?? 'mock-student-01';
    this.businessDate = options.businessDate ?? '2026-12-16';
    const maxRewarded = options.maxRewardedCompletions ?? 5;
    const completed = Math.min(maxRewarded, options.initialCompletedRewarded ?? 0);

    this.baseChallengeConfig = {
      mode: 'REP',
      motionId: 'HIGH_KNEE_RUN',
      targetCount: options.targetCount ?? 10,
      maxDurationSec: options.maxDurationSec ?? 45,
      sidePolicy: 'ALTERNATING',
      algorithmVersion: 'v7-core-1.0',
      ...options.challengeConfig,
    };

    const freeMax = maxRewarded === 1 ? 1 : 3;
    const freeRemaining = Math.max(0, freeMax - completed);
    const unlockableRemaining = maxRewarded === 1 ? 0 : Math.max(0, 5 - Math.max(3, completed));

    this.quota = {
      businessDate: this.businessDate,
      slotId: 'slot-std-phys-1',
      maxRewardedCompletions: maxRewarded,
      completedRewardedCount: completed,
      freeEntitlementsRemaining: freeRemaining,
      unlockableEntitlementsRemaining: unlockableRemaining,
      nextUnlockEntitlementIndex: completed >= 3 && completed < 5 ? (completed as 3 | 4) : null,
      dailyDurationUsedSec: 0,
      dailyDurationCapSec: 900,
      quotaExhausted: completed >= maxRewarded,
    };

    const indices: EntitlementIndex[] = maxRewarded === 1 ? [0] : [0, 1, 2, 3, 4];
    for (const idx of indices) {
      const isConsumed = idx < completed;
      const isLocked = idx >= freeMax && !isConsumed;
      this.entitlements.set(idx, {
        entitlementId: `ent-${idx}`,
        dailyAssignmentId: 'assign-mock-01',
        slotId: 'slot-std-phys-1',
        entitlementIndex: idx,
        source: idx < freeMax ? 'FREE' : 'QUIZ',
        status: isConsumed ? 'CONSUMED' : isLocked ? 'LOCKED' : 'AVAILABLE',
        unlockProofId: idx >= freeMax ? `unlock-${idx}` : null,
        reservedAttemptId: null,
        consumedAttemptId: isConsumed ? `prev-attempt-${idx}` : null,
      });
    }

    this.stats = {
      studentId: this.studentId,
      axes: { STR: 10, END: 12, SPD: 14, REF: 11, ACC: 10, INT: 10 },
      dailyStatPointsUsed: 0,
      dailyStatPointsCap: 15,
      revision: 1,
      updatedAt: new Date().toISOString(),
    };

    const makeBucket = (axis: keyof ActiveForm['buckets']) => ({
      axis,
      value: 75,
      lastQualifiedDate: this.businessDate,
      lastDecayDate: null,
    });

    this.activeForm = {
      studentId: this.studentId,
      buckets: {
        STR: makeBucket('STR'),
        END: makeBucket('END'),
        SPD: makeBucket('SPD'),
        REF: makeBucket('REF'),
        ACC: makeBucket('ACC'),
        INT: makeBucket('INT'),
      },
      unifiedForm: 75,
      restFreezeDates: [],
      effectiveCombatMultipliers: {
        STR: 1.1,
        END: 1.1,
        SPD: 1.1,
        REF: 1.1,
        ACC: 1.1,
        INT: 1.1,
      },
    };
  }

  injectNextFault(
    endpoint: 'start' | 'heartbeat' | 'finish' | 'retry' | 'cancel',
    mode: MockBackendFaultMode
  ): void {
    this.faultNextCall[endpoint] = mode;
  }

  private consumeFault(endpoint: 'start' | 'heartbeat' | 'finish' | 'retry' | 'cancel'): void {
    const mode = this.faultNextCall[endpoint] ?? 'NONE';
    this.faultNextCall[endpoint] = 'NONE';
    if (mode === 'NETWORK_DROP') {
      throw new MockBackendNetworkError();
    }
    if (mode === 'TIMEOUT') {
      throw new MockBackendTimeoutError();
    }
  }

  getQuota(): PracticeQuota {
    return { ...this.quota };
  }

  getStats(): CharacterStatGrowth {
    return {
      ...this.stats,
      axes: { ...this.stats.axes },
    };
  }

  getAttempt(attemptId: string): MissionAttempt | null {
    const rec = this.attempts.get(attemptId);
    return rec ? { ...rec.attempt, lease: { ...rec.attempt.lease } } : null;
  }

  async startAttempt(req: StartMissionAttemptRequest): Promise<StartMissionAttemptResponse> {
    this.consumeFault('start');

    const entitlement = this.entitlements.get(req.entitlementIndex);
    if (!entitlement) {
      throw new Error(`Entitlement ${req.entitlementIndex} not found`);
    }
    if (entitlement.status !== 'AVAILABLE') {
      throw new Error(`Entitlement ${req.entitlementIndex} is ${entitlement.status}`);
    }

    this.attemptSeq += 1;
    const attemptId = `mock-attempt-${this.attemptSeq}`;
    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + 60_000).toISOString();

    const difficultyMultiplier =
      req.difficulty === 'HARD' ? 1.5 : req.difficulty === 'MEDIUM' ? 1.2 : 1;
    const challengeConfig: ChallengeConfig = {
      ...this.baseChallengeConfig,
      targetCount: Math.max(1, Math.round(this.baseChallengeConfig.targetCount * difficultyMultiplier)),
    };

    const attempt: MissionAttempt = {
      attemptId,
      dailyAssignmentId: req.dailyAssignmentId,
      slotId: req.slotId,
      entitlementIndex: req.entitlementIndex,
      templateId: 'tpl-mock-high-knee',
      templateVersion: 1,
      difficulty: req.difficulty,
      challengeMode: challengeConfig.mode,
      motionId: challengeConfig.motionId,
      algorithmVersion: challengeConfig.algorithmVersion,
      status: 'ACTIVE',
      lease: {
        leaseToken: `lease-${attemptId}`,
        deviceId: req.deviceId,
        ttlSeconds: 60,
        expiresAt: expiresIso,
        revision: 1,
      },
      startedAt: nowIso,
      accountedElapsedMs: 0,
      retryCount: 0,
    };

    entitlement.status = 'RESERVED';
    entitlement.reservedAttemptId = attemptId;

    this.attempts.set(attemptId, {
      attempt,
      challengeConfig,
      entitlement,
    });

    return {
      attempt: { ...attempt, lease: { ...attempt.lease } },
      challengeConfig: { ...challengeConfig },
      entitlement: { ...entitlement },
    };
  }

  async heartbeatAttempt(
    attemptId: string,
    req: HeartbeatMissionAttemptRequest
  ): Promise<HeartbeatMissionAttemptResponse> {
    this.consumeFault('heartbeat');

    const rec = this.requireActiveRecord(attemptId, req.leaseToken, req.deviceId);
    rec.attempt.accountedElapsedMs = Math.max(rec.attempt.accountedElapsedMs, req.clientElapsedMs);
    rec.attempt.lease.revision += 1;
    rec.attempt.lease.expiresAt = new Date(Date.now() + 60_000).toISOString();

    const serverExpired =
      rec.attempt.accountedElapsedMs > rec.challengeConfig.maxDurationSec * 1000 + 15_000;
    if (serverExpired) {
      rec.attempt.status = 'EXPIRED';
      this.releaseEntitlement(rec.entitlement);
    }

    return {
      attemptId,
      lease: { ...rec.attempt.lease },
      accountedElapsedMs: rec.attempt.accountedElapsedMs,
      serverExpired,
    };
  }

  async finishAttempt(
    attemptId: string,
    req: FinishMissionAttemptRequest
  ): Promise<FinishMissionAttemptResponse> {
    this.finishCallCount += 1;
    this.consumeFault('finish');

    const rec = this.attempts.get(attemptId);
    if (!rec) {
      throw new Error(`Attempt ${attemptId} not found`);
    }

    // Duplicate finish guard: idempotent replay returns cached result without double-crediting
    if (rec.finishResponse) {
      if (rec.finishIdempotencyKey === req.idempotencyKey) {
        return rec.finishResponse;
      }
      return rec.finishResponse;
    }

    if (rec.attempt.lease.leaseToken !== req.leaseToken || rec.attempt.lease.deviceId !== req.deviceId) {
      throw new Error('Invalid lease token or deviceId');
    }

    if (rec.attempt.status === 'CANCELLED' || rec.attempt.status === 'EXPIRED') {
      throw new Error(`Cannot finish attempt in status ${rec.attempt.status}`);
    }

    rec.attempt.accountedElapsedMs = Math.max(rec.attempt.accountedElapsedMs, req.clientElapsedMs);
    rec.attempt.submittedAt = new Date().toISOString();
    this.quota.dailyDurationUsedSec += Math.round(req.clientElapsedMs / 1000);

    const isUnscorable =
      req.eventsSummary.unscorableCount > 0 && req.validCount === 0;
    const passed = !isUnscorable && req.validCount >= rec.challengeConfig.targetCount;

    let finalStatus: AttemptStatus;
    let verificationReason: string;
    if (isUnscorable) {
      finalStatus = 'UNSCORABLE';
      verificationReason = 'Camera mất dấu hoặc thiếu khung hình để chấm hợp lệ (chưa trừ lượt).';
    } else if (passed) {
      finalStatus = 'VERIFIED';
      verificationReason = 'Hoàn thành đạt mục tiêu!';
    } else {
      finalStatus = 'REJECTED';
      verificationReason = `Chưa đạt mục tiêu (${req.validCount}/${rec.challengeConfig.targetCount}).`;
    }

    rec.attempt.status = finalStatus;

    let coins = 0;
    let exp = 0;
    let statDelta = 0;
    let formDelta = 0;

    if (passed) {
      this.rewardCreditCount += 1;
      const diffScale =
        rec.attempt.difficulty === 'HARD' ? 1.5 : rec.attempt.difficulty === 'MEDIUM' ? 1.25 : 1;
      coins = Math.round(40 * diffScale);
      exp = Math.round(60 * diffScale);
      statDelta = 2;
      formDelta = 4;

      rec.entitlement.status = 'CONSUMED';
      rec.entitlement.consumedAttemptId = attemptId;
      rec.entitlement.reservedAttemptId = null;

      this.quota.completedRewardedCount += 1;
      if (rec.entitlement.source === 'FREE') {
        this.quota.freeEntitlementsRemaining = Math.max(0, this.quota.freeEntitlementsRemaining - 1);
      } else {
        this.quota.unlockableEntitlementsRemaining = Math.max(
          0,
          this.quota.unlockableEntitlementsRemaining - 1
        );
      }
      this.quota.quotaExhausted =
        this.quota.completedRewardedCount >= this.quota.maxRewardedCompletions;

      this.stats.axes.END = Math.min(100, this.stats.axes.END + statDelta);
      this.stats.axes.SPD = Math.min(100, this.stats.axes.SPD + 1);
      this.stats.dailyStatPointsUsed += statDelta + 1;
      this.stats.revision += 1;
      this.stats.updatedAt = new Date().toISOString();

      this.activeForm.unifiedForm = Math.min(100, this.activeForm.unifiedForm + formDelta);
    } else {
      // Fail or Unscorable releases entitlement so student can retry without losing quota
      this.releaseEntitlement(rec.entitlement);
    }

    const result: MissionResult = {
      attemptId,
      passed,
      validCount: req.validCount,
      missCount: req.missCount,
      maxCombo: req.maxCombo,
      qualityFactor: req.qualityFactor,
      verificationReason,
      rewardClaimId: passed ? `claim-${attemptId}` : undefined,
      rewards: {
        coins,
        exp,
        statDeltas: passed ? { END: statDelta, SPD: 1 } : {},
        formDelta,
      },
      milestonesTriggered: [],
      nextUnlockedDifficulty:
        passed && rec.attempt.difficulty === 'EASY'
          ? ('MEDIUM' as MissionDifficulty)
          : undefined,
    };

    const response: FinishMissionAttemptResponse = {
      attempt: { ...rec.attempt, lease: { ...rec.attempt.lease } },
      result,
      updatedQuota: this.getQuota(),
      updatedStats: this.getStats(),
      updatedForm: { ...this.activeForm },
    };

    rec.finishResponse = response;
    rec.finishIdempotencyKey = req.idempotencyKey;

    return response;
  }

  async retryAttempt(
    attemptId: string,
    req: RetryMissionAttemptRequest
  ): Promise<RetryMissionAttemptResponse> {
    this.consumeFault('retry');

    const rec = this.requireActiveRecord(attemptId, req.leaseToken, req.deviceId);
    rec.attempt.retryCount += 1;
    rec.attempt.accountedElapsedMs = Math.max(rec.attempt.accountedElapsedMs, req.clientElapsedMs);
    rec.attempt.lease.revision += 1;

    return {
      attempt: { ...rec.attempt, lease: { ...rec.attempt.lease } },
    };
  }

  async cancelAttempt(
    attemptId: string,
    req: CancelMissionAttemptRequest
  ): Promise<CancelMissionAttemptResponse> {
    this.consumeFault('cancel');

    const rec = this.attempts.get(attemptId);
    if (!rec) {
      throw new Error(`Attempt ${attemptId} not found`);
    }
    if (rec.attempt.status === 'CANCELLED') {
      return {
        attemptId,
        status: 'CANCELLED',
        accountedElapsedMs: rec.attempt.accountedElapsedMs,
        entitlementReleased: true,
      };
    }

    rec.attempt.status = 'CANCELLED';
    rec.attempt.accountedElapsedMs = Math.max(rec.attempt.accountedElapsedMs, req.clientElapsedMs);
    this.releaseEntitlement(rec.entitlement);

    return {
      attemptId,
      status: 'CANCELLED',
      accountedElapsedMs: rec.attempt.accountedElapsedMs,
      entitlementReleased: true,
    };
  }

  private requireActiveRecord(
    attemptId: string,
    leaseToken: string,
    deviceId: string
  ): StoredAttemptRecord {
    const rec = this.attempts.get(attemptId);
    if (!rec) {
      throw new Error(`Attempt ${attemptId} not found`);
    }
    if (rec.attempt.lease.leaseToken !== leaseToken || rec.attempt.lease.deviceId !== deviceId) {
      throw new Error('Lease token or deviceId mismatch');
    }
    if (rec.attempt.status !== 'ACTIVE' && rec.attempt.status !== 'CREATED') {
      throw new Error(`Attempt ${attemptId} is not active (${rec.attempt.status})`);
    }
    return rec;
  }

  private releaseEntitlement(entitlement: RewardEntitlement): void {
    if (entitlement.status === 'RESERVED') {
      entitlement.status = 'AVAILABLE';
      entitlement.reservedAttemptId = null;
    }
  }
}
