import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type {
  ChallengeConfig,
  FinishMissionAttemptRequest,
  MissionAttempt,
  MissionResult,
} from '../../contracts/v7-mission.contracts';
import { MissionIntroView } from '../MissionIntroView';
import { MissionPlayHud } from '../MissionPlayHud';
import { MissionPrepView } from '../MissionPrepView';
import { MissionResultView } from '../MissionResultView';
import { MotionSessionLauncher } from '../MotionSessionLauncher';
import {
  MockBackendNetworkError,
  MockBackendTimeoutError,
  MockMissionBackendAdapter,
} from '../mock-mission-backend';
import {
  MotionSfxController,
  computeProgressRatio,
  createMotionPopup,
  pruneMotionPopups,
} from '../motion-vfx-sfx';

function buildFinishPayload(
  attempt: MissionAttempt,
  challengeConfig: ChallengeConfig,
  overrides: Partial<FinishMissionAttemptRequest> = {}
): FinishMissionAttemptRequest {
  const validCount = overrides.validCount ?? challengeConfig.targetCount;
  const missCount = overrides.missCount ?? 0;
  const unscorableCount = overrides.eventsSummary?.unscorableCount ?? 0;

  return {
    leaseToken: attempt.lease.leaseToken,
    deviceId: attempt.lease.deviceId,
    algorithmVersion: attempt.algorithmVersion,
    validCount,
    missCount,
    maxCombo: overrides.maxCombo ?? validCount,
    qualityFactor: overrides.qualityFactor ?? 0.9,
    clientElapsedMs: overrides.clientElapsedMs ?? 15_000,
    eventsSummary: overrides.eventsSummary ?? {
      totalEvents: validCount + missCount + unscorableCount,
      hitCount: validCount,
      missCount,
      invalidCount: 0,
      unscorableCount,
      avgQualityScore: 0.9,
      avgLatencyMs: 280,
    },
    idempotencyKey: overrides.idempotencyKey ?? `finish-${attempt.attemptId}`,
  };
}

describe('MockMissionBackendAdapter integration', () => {
  it('completes PASS flow, confirms rewards, and consumes one free entitlement', async () => {
    const backend = new MockMissionBackendAdapter({ targetCount: 10, maxDurationSec: 45 });
    const started = await backend.startAttempt({
      dailyAssignmentId: 'assign-mock-01',
      slotId: 'slot-std-phys-1',
      entitlementIndex: 0,
      difficulty: 'EASY',
      deviceId: 'dev-1',
      expectedRevision: 1,
      idempotencyKey: 'start-1',
    });

    expect(started.attempt.status).toBe('ACTIVE');
    expect(started.entitlement.status).toBe('RESERVED');

    const hb = await backend.heartbeatAttempt(started.attempt.attemptId, {
      leaseToken: started.attempt.lease.leaseToken,
      deviceId: 'dev-1',
      clientElapsedMs: 6000,
    });
    expect(hb.accountedElapsedMs).toBe(6000);
    expect(hb.serverExpired).toBe(false);

    const finished = await backend.finishAttempt(
      started.attempt.attemptId,
      buildFinishPayload(started.attempt, started.challengeConfig)
    );

    expect(finished.attempt.status).toBe('VERIFIED');
    expect(finished.result.passed).toBe(true);
    expect(finished.result.rewards.coins).toBeGreaterThan(0);
    expect(finished.result.rewards.exp).toBeGreaterThan(0);
    expect(finished.updatedQuota.completedRewardedCount).toBe(1);
    expect(finished.updatedQuota.freeEntitlementsRemaining).toBe(2);
    expect(backend.rewardCreditCount).toBe(1);
  });

  it('prevents duplicate finish double-crediting via idempotency guard', async () => {
    const backend = new MockMissionBackendAdapter({ targetCount: 8 });
    const started = await backend.startAttempt({
      dailyAssignmentId: 'assign-mock-01',
      slotId: 'slot-std-phys-1',
      entitlementIndex: 0,
      difficulty: 'EASY',
      deviceId: 'dev-1',
      expectedRevision: 1,
      idempotencyKey: 'start-dup',
    });

    const payload = buildFinishPayload(started.attempt, started.challengeConfig, {
      idempotencyKey: 'finish-dup-key',
    });

    const first = await backend.finishAttempt(started.attempt.attemptId, payload);
    const second = await backend.finishAttempt(started.attempt.attemptId, payload);

    expect(first.result.rewardClaimId).toBe(second.result.rewardClaimId);
    expect(backend.finishCallCount).toBe(2);
    expect(backend.rewardCreditCount).toBe(1);
    expect(backend.getQuota().completedRewardedCount).toBe(1);
  });

  it('handles FAIL and UNSCORABLE without consuming quota', async () => {
    const backend = new MockMissionBackendAdapter({ targetCount: 10 });
    const failStart = await backend.startAttempt({
      dailyAssignmentId: 'assign-mock-01',
      slotId: 'slot-std-phys-1',
      entitlementIndex: 0,
      difficulty: 'EASY',
      deviceId: 'dev-1',
      expectedRevision: 1,
      idempotencyKey: 'start-fail',
    });

    const failRes = await backend.finishAttempt(
      failStart.attempt.attemptId,
      buildFinishPayload(failStart.attempt, failStart.challengeConfig, {
        validCount: 4,
        missCount: 3,
      })
    );
    expect(failRes.attempt.status).toBe('REJECTED');
    expect(failRes.result.passed).toBe(false);
    expect(failRes.result.rewards.coins).toBe(0);
    expect(failRes.updatedQuota.freeEntitlementsRemaining).toBe(3);

    // Same entitlement 0 can be used again after FAIL
    const unscorableStart = await backend.startAttempt({
      dailyAssignmentId: 'assign-mock-01',
      slotId: 'slot-std-phys-1',
      entitlementIndex: 0,
      difficulty: 'EASY',
      deviceId: 'dev-1',
      expectedRevision: 1,
      idempotencyKey: 'start-unscorable',
    });

    const unscorableRes = await backend.finishAttempt(
      unscorableStart.attempt.attemptId,
      buildFinishPayload(unscorableStart.attempt, unscorableStart.challengeConfig, {
        validCount: 0,
        missCount: 0,
        qualityFactor: 0,
        eventsSummary: {
          totalEvents: 4,
          hitCount: 0,
          missCount: 0,
          invalidCount: 0,
          unscorableCount: 4,
          avgQualityScore: 0,
        },
      })
    );

    expect(unscorableRes.attempt.status).toBe('UNSCORABLE');
    expect(unscorableRes.result.passed).toBe(false);
    expect(unscorableRes.updatedQuota.freeEntitlementsRemaining).toBe(3);
  });

  it('supports retry and cancel while releasing entitlement', async () => {
    const backend = new MockMissionBackendAdapter({ targetCount: 10 });
    const started = await backend.startAttempt({
      dailyAssignmentId: 'assign-mock-01',
      slotId: 'slot-std-phys-1',
      entitlementIndex: 0,
      difficulty: 'EASY',
      deviceId: 'dev-1',
      expectedRevision: 1,
      idempotencyKey: 'start-rc',
    });

    const retried = await backend.retryAttempt(started.attempt.attemptId, {
      leaseToken: started.attempt.lease.leaseToken,
      deviceId: 'dev-1',
      reason: 'TRACKING_LOST',
      clientElapsedMs: 4200,
    });
    expect(retried.attempt.retryCount).toBe(1);

    const cancelled = await backend.cancelAttempt(started.attempt.attemptId, {
      leaseToken: started.attempt.lease.leaseToken,
      deviceId: 'dev-1',
      reason: 'USER_EXIT',
      clientElapsedMs: 6500,
    });
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.entitlementReleased).toBe(true);
    expect(backend.getQuota().freeEntitlementsRemaining).toBe(3);
  });

  it('handles injected NETWORK_DROP and TIMEOUT faults safely before succeeding on resubmit', async () => {
    const backend = new MockMissionBackendAdapter({ targetCount: 6 });
    const started = await backend.startAttempt({
      dailyAssignmentId: 'assign-mock-01',
      slotId: 'slot-std-phys-1',
      entitlementIndex: 0,
      difficulty: 'EASY',
      deviceId: 'dev-1',
      expectedRevision: 1,
      idempotencyKey: 'start-fault',
    });

    backend.injectNextFault('heartbeat', 'TIMEOUT');
    await expect(
      backend.heartbeatAttempt(started.attempt.attemptId, {
        leaseToken: started.attempt.lease.leaseToken,
        deviceId: 'dev-1',
        clientElapsedMs: 3000,
      })
    ).rejects.toBeInstanceOf(MockBackendTimeoutError);

    const payload = buildFinishPayload(started.attempt, started.challengeConfig, {
      idempotencyKey: 'finish-fault-retry',
    });

    backend.injectNextFault('finish', 'NETWORK_DROP');
    await expect(backend.finishAttempt(started.attempt.attemptId, payload)).rejects.toBeInstanceOf(
      MockBackendNetworkError
    );
    expect(backend.rewardCreditCount).toBe(0);

    // Resubmit after transient network drop succeeds once
    const recovered = await backend.finishAttempt(started.attempt.attemptId, payload);
    expect(recovered.result.passed).toBe(true);
    expect(backend.rewardCreditCount).toBe(1);
  });
});

describe('Student UX Views & VFX/SFX helpers', () => {
  const sampleAttempt: MissionAttempt = {
    attemptId: 'att-ux-1',
    dailyAssignmentId: 'assign-1',
    slotId: 'slot-1',
    entitlementIndex: 0,
    templateId: 'tpl-1',
    templateVersion: 1,
    difficulty: 'EASY',
    challengeMode: 'RANDOM_REFLEX',
    motionId: 'HIGH_KNEE_RUN',
    algorithmVersion: '5.0.1',
    status: 'ACTIVE',
    lease: {
      leaseToken: 'lease-1',
      deviceId: 'dev-1',
      ttlSeconds: 60,
      expiresAt: '2026-12-16T18:00:00Z',
      revision: 1,
    },
    startedAt: '2026-12-16T17:59:00Z',
    accountedElapsedMs: 0,
    retryCount: 0,
  };

  const sampleConfig: ChallengeConfig = {
    mode: 'RANDOM_REFLEX',
    motionId: 'HIGH_KNEE_RUN',
    targetCount: 12,
    maxDurationSec: 45,
    cueWindowMs: 1600,
    missLimit: 3,
    sidePolicy: 'RANDOM_CUE',
    algorithmVersion: '5.0.1',
  };

  it('renders MissionIntroView with mission info, front-camera notice, and action buttons', () => {
    const html = renderToStaticMarkup(
      createElement(MissionIntroView, {
        attempt: sampleAttempt,
        challengeConfig: sampleConfig,
        remainingQuota: 3,
        maxQuota: 5,
        onStart: vi.fn(),
        onBack: vi.fn(),
        onFallbackQuiz: vi.fn(),
      })
    );

    expect(html).toContain('data-testid="mission-intro-view"');
    expect(html).toContain('Chạy nâng cao đùi');
    expect(html).toContain('12 lần');
    expect(html).toContain('3/5 lượt hôm nay');
    expect(html).toContain('data-testid="mission-intro-start-btn"');
    expect(html).toContain('data-testid="mission-intro-back-btn"');
    expect(html).toContain('data-testid="mission-intro-quiz-btn"');
    expect(html).not.toContain('overflow-x-auto');
  });

  it('renders MissionPrepView framing guidance and 3-2-1 countdown', () => {
    const html = renderToStaticMarkup(
      createElement(MissionPrepView, {
        missionTitle: 'Chạy nâng cao đùi',
        framingStatus: 'COUNTDOWN',
        countdownValue: 2,
        onCancel: vi.fn(),
      })
    );

    expect(html).toContain('data-testid="mission-prep-status-badge"');
    expect(html).toContain('CHUẨN BỊ');
    expect(html).toContain('data-testid="mission-prep-countdown"');
    expect(html).toContain('>2<');
  });

  it('renders MissionPlayHud counters, L/R cue, and mute/reduced-motion toggles', () => {
    const html = renderToStaticMarkup(
      createElement(MissionPlayHud, {
        missionTitle: 'Chạy nâng cao đùi',
        validCount: 7,
        targetCount: 12,
        timeLeftSec: 22,
        combo: 4,
        missCount: 1,
        missLimit: 3,
        activeCueSide: 'LEFT',
        qualityStatus: 'GOOD',
        muted: false,
        reducedMotion: false,
        onToggleMute: vi.fn(),
        onToggleReducedMotion: vi.fn(),
        onCancel: vi.fn(),
      })
    );

    expect(html).toContain('data-testid="hud-valid-count"');
    expect(html).toContain('7');
    expect(html).toContain('/12');
    expect(html).toContain('BÊN TRÁI');
    expect(html).toContain('COMBO x4');
    expect(html).toContain('data-testid="hud-mute-toggle"');
    expect(html).toContain('data-testid="hud-reduced-motion-toggle"');
  });

  it('renders MissionResultView without self-crediting while verifying, then shows backend rewards', () => {
    const verifyingHtml = renderToStaticMarkup(
      createElement(MissionResultView, {
        missionTitle: 'Chạy nâng cao đùi',
        validCount: 12,
        targetCount: 12,
        elapsedMs: 19_000,
        maxCombo: 6,
        qualityFactor: 0.91,
        verifying: true,
        result: null,
        onClose: vi.fn(),
      })
    );

    expect(verifyingHtml).toContain('Đang xác nhận');
    expect(verifyingHtml).not.toContain('data-testid="result-backend-rewards"');

    const confirmed: MissionResult = {
      attemptId: 'att-ux-1',
      passed: true,
      validCount: 12,
      missCount: 0,
      maxCombo: 6,
      qualityFactor: 0.91,
      verificationReason: 'Hoàn thành xuất sắc!',
      rewardClaimId: 'claim-1',
      rewards: {
        coins: 45,
        exp: 70,
        statDeltas: { END: 2, SPD: 1 },
        formDelta: 4,
      },
      milestonesTriggered: [],
    };

    const confirmedHtml = renderToStaticMarkup(
      createElement(MissionResultView, {
        missionTitle: 'Chạy nâng cao đùi',
        validCount: 12,
        targetCount: 12,
        elapsedMs: 19_000,
        maxCombo: 6,
        qualityFactor: 0.91,
        verifying: false,
        result: confirmed,
        remainingQuota: 2,
        maxQuota: 5,
        onClose: vi.fn(),
      })
    );

    expect(confirmedHtml).toContain('data-testid="result-backend-rewards"');
    expect(confirmedHtml).toContain('+45 Vàng');
    expect(confirmedHtml).toContain('+70 EXP');
    expect(confirmedHtml).toContain('Sức bền +2');
  });

  it('computes VFX progress/popups and honors mute state in MotionSfxController', () => {
    expect(computeProgressRatio(5, 10)).toBe(0.5);
    expect(computeProgressRatio(20, 10)).toBe(1);

    const p1 = createMotionPopup('PERFECT', 5, 1000);
    expect(p1.label).toBe('CHUẨN ĐẸP!');
    expect(pruneMotionPopups([p1], 1500, 850)).toHaveLength(1);
    expect(pruneMotionPopups([p1], 2000, 850)).toHaveLength(0);

    const sfx = new MotionSfxController(true);
    expect(sfx.isMuted()).toBe(true);
    expect(() => sfx.play('HIT')).not.toThrow();
  });

  it('renders MotionSessionLauncher in INTRO stage wired to MockMissionBackendAdapter callbacks', async () => {
    const backend = new MockMissionBackendAdapter({ targetCount: 10 });
    const started = await backend.startAttempt({
      dailyAssignmentId: 'assign-mock-01',
      slotId: 'slot-std-phys-1',
      entitlementIndex: 0,
      difficulty: 'EASY',
      deviceId: 'dev-1',
      expectedRevision: 1,
      idempotencyKey: 'start-launcher',
    });

    const html = renderToStaticMarkup(
      createElement(MotionSessionLauncher, {
        attempt: started.attempt,
        challengeConfig: started.challengeConfig,
        flags: {
          aiCameraEnabled: true,
          pilotConservativeCapsEnabled: true,
          experimentalParams: {},
        },
        onHeartbeat: (p) => backend.heartbeatAttempt(started.attempt.attemptId, p),
        onComplete: async (p) => {
          await backend.finishAttempt(started.attempt.attemptId, p);
        },
        onRetry: (p) => backend.retryAttempt(started.attempt.attemptId, p),
        onCancel: async (p) => {
          await backend.cancelAttempt(started.attempt.attemptId, p);
        },
        onFallbackQuiz: vi.fn(),
        remainingQuota: 3,
        maxQuota: 5,
      })
    );

    expect(html).toContain('data-testid="motion-session-launcher"');
    expect(html).toContain('data-testid="mission-intro-view"');
    expect(html).toContain('Bắt đầu tập ngay');
  });
});
