import type { Page } from '@playwright/test';

function buildMockDailyPayload() {
  const mkEntitlements = (isStdPhy: boolean) =>
    isStdPhy
      ? [0, 1, 2, 3, 4].map((idx) => ({
          entitlementId: `ent-${idx}`,
          dailyAssignmentId: 'da-1',
          slotId: 'PHY_1',
          entitlementIndex: idx,
          source: idx < 3 ? 'FREE' : 'QUIZ',
          status: idx < 3 ? 'AVAILABLE' : 'LOCKED',
          unlockProofId: null,
          reservedAttemptId: null,
          consumedAttemptId: null,
        }))
      : [
          {
            entitlementId: 'ent-0',
            dailyAssignmentId: 'da-1',
            slotId: 'OTHER',
            entitlementIndex: 0,
            source: 'FREE',
            status: 'AVAILABLE',
            unlockProofId: null,
            reservedAttemptId: null,
            consumedAttemptId: null,
          },
        ];

  const slots = [
    { slotId: 'PHY_1', slotType: 'STD_PHYSICAL', templateId: 'FIT-01', playableDifficulty: 'EASY', unlockedDifficultyMax: 'MEDIUM' },
    { slotId: 'PHY_2', slotType: 'STD_PHYSICAL', templateId: 'FIT-02', playableDifficulty: 'EASY', unlockedDifficultyMax: 'EASY' },
    { slotId: 'PHY_3', slotType: 'STD_PHYSICAL', templateId: 'TEC-01', playableDifficulty: 'EASY', unlockedDifficultyMax: 'EASY' },
    { slotId: 'KNW_1', slotType: 'STD_KNOWLEDGE', templateId: 'TKQ-01', playableDifficulty: 'EASY', unlockedDifficultyMax: 'EASY' },
    { slotId: 'KNW_2', slotType: 'STD_KNOWLEDGE', templateId: 'CTQ-01', playableDifficulty: 'EASY', unlockedDifficultyMax: 'EASY' },
    { slotId: 'ADV_1', slotType: 'ADV_PHYSICAL', templateId: 'ADV-FIT-01', playableDifficulty: 'MEDIUM', unlockedDifficultyMax: 'MEDIUM' },
    { slotId: 'ADV_2', slotType: 'ADV_PHYSICAL', templateId: 'ADV-TEC-01', playableDifficulty: 'MEDIUM', unlockedDifficultyMax: 'MEDIUM' },
    { slotId: 'ATT_1', slotType: 'ATTENDANCE', templateId: 'ATT-01', playableDifficulty: 'EASY', unlockedDifficultyMax: 'EASY' },
  ].map((s) => ({
    dailyAssignmentId: 'da-1',
    ...s,
    templateVersion: 1,
    state: 'ASSIGNED',
    firstCompletedAt: null,
    entitlements: mkEntitlements(s.slotType === 'STD_PHYSICAL'),
    eligible: true,
  }));

  const activeForm = {
    studentId: 'stu-1',
    buckets: {
      STR: { axis: 'STR', value: 82, lastQualifiedDate: '2026-12-16', lastDecayDate: null },
      END: { axis: 'END', value: 78, lastQualifiedDate: '2026-12-16', lastDecayDate: null },
      SPD: { axis: 'SPD', value: 75, lastQualifiedDate: '2026-12-16', lastDecayDate: null },
      REF: { axis: 'REF', value: 74, lastQualifiedDate: '2026-12-16', lastDecayDate: null },
      ACC: { axis: 'ACC', value: 76, lastQualifiedDate: '2026-12-16', lastDecayDate: null },
      INT: { axis: 'INT', value: 80, lastQualifiedDate: '2026-12-16', lastDecayDate: null },
    },
    unifiedForm: 78,
    restFreezeDates: [],
    effectiveCombatMultipliers: {
      STR: 1.15,
      END: 1.12,
      SPD: 1.08,
      REF: 1.08,
      ACC: 1.1,
      INT: 1.1,
    },
  };

  return {
    assignment: {
      tenantId: 't1',
      studentId: 'stu-1',
      businessDate: '2026-12-16',
      swapUsed: false,
      standardCompletedCount: 2,
      milestonesClaimed: [2],
      slots,
    },
    quotasBySlot: {
      PHY_1: {
        businessDate: '2026-12-16',
        slotId: 'PHY_1',
        maxRewardedCompletions: 5,
        completedRewardedCount: 1,
        freeEntitlementsRemaining: 2,
        unlockableEntitlementsRemaining: 2,
        nextUnlockEntitlementIndex: null,
        dailyDurationUsedSec: 20,
        dailyDurationCapSec: 600,
        quotaExhausted: false,
      },
    },
    activeForm,
    flags: {
      aiCameraEnabled: false,
      pilotConservativeCapsEnabled: true,
      experimentalParams: {},
    },
  };
}

export async function setupApiMocks(page: Page, camera = false) {
  const dailyPayload = buildMockDailyPayload(); dailyPayload.flags.aiCameraEnabled = camera;

  await page.route('**/api/v1/game/**', async (route) => {
    const url = route.request().url();
    if (url.endsWith('/progress')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          playerId: 'stu-1',
          tenantId: 't1',
          catalogVersion: 'adventure.1',
          coins: 500,
          exp: 120,
          level: 3,
          unlockedChapterIds: ['ch1_dojo'],
          completedChapterIds: [],
          ownedUltimateIds: ['ult_dragon'],
          equippedUltimateId: 'ult_dragon',
          ownedSkinIds: ['tbot_classic'],
          activeSkinId: 'tbot_classic',
          tutorialFlags: { climbDone: true, bossPracticeDone: true },
          physicalSnapshot: { studentId: 'stu-1', version: 1, source: 'v7', updatedAt: '2026-12-16T00:00:00Z', strength: 50, endurance: 50, speed: 50, agility: 50 },
          combatStats: { damageMult: 1, maxHp: 100, speedMult: 1, cadenceMult: 1, climbRecoverMult: 1, sourceVersion: 1 },
          activeRun: null,
          revision: 1,
        }),
      });
    }
    if (url.endsWith('/missions/daily')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dailyPayload) });
    }
    if (url.endsWith('/missions/attempts/active')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ attempt: null, challengeConfig: null }) });
    }
    if (url.endsWith('/missions/attempts/start') || url.endsWith('/retry')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          attempt: {
            attemptId: 'att-e2e-1',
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
            lease: { leaseToken: 'lt-1', deviceId: 'web-e2e', ttlSeconds: 120, expiresAt: '2026-12-16T12:00:00Z', revision: 1 },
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
          entitlement: dailyPayload.assignment.slots[0].entitlements[0],
        }),
      });
    }
    if (url.includes('/missions/attempts/') && url.endsWith('/finish')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          attempt: { attemptId: 'att-e2e-1', slotId: 'PHY_1', status: 'VERIFIED' },
          result: {
            attemptId: 'att-e2e-1',
            passed: true,
            validCount: 10,
            missCount: 0,
            maxCombo: 10,
            qualityFactor: 0.88,
            verificationReason: 'TARGET_MET',
            rewardClaimId: 'rc-1',
            rewards: { coins: 30, exp: 40, statDeltas: { STR: 2 }, formDelta: 3 },
            milestonesTriggered: [3],
            nextUnlockedDifficulty: 'MEDIUM',
          },
          updatedQuota: dailyPayload.quotasBySlot.PHY_1,
          updatedStats: {
            studentId: 'stu-1',
            axes: { STR: 32, END: 25, SPD: 20, REF: 18, ACC: 15, INT: 22 },
            dailyStatPointsUsed: 4,
            dailyStatPointsCap: 12,
            revision: 2,
            updatedAt: '2026-12-16T10:05:00Z',
          },
          updatedForm: dailyPayload.activeForm,
        }),
      });
    }
    if (url.endsWith('/quiz/sessions/start')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          session: {
            quizSessionId: 'qs-e2e-1',
            purpose: 'PRACTICE',
            mode: 'COUNT',
            group: 'TKD_KNOWLEDGE',
            questionVersion: 1,
            questions: [
              {
                questionId: 'q-1',
                questionType: 'ABCD',
                prompt: 'Taegeuk Il Jang có bao nhiêu động tác?',
                options: [
                  { id: 'o1', label: '18 động tác' },
                  { id: 'o2', label: '20 động tác' },
                ],
              },
            ],
            status: 'IN_PROGRESS',
            score: 0,
            totalQuestions: 1,
          },
        }),
      });
    }
    if (url.includes('/quiz/sessions/') && url.endsWith('/submit')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          session: {
            quizSessionId: 'qs-e2e-1',
            purpose: 'PRACTICE',
            mode: 'COUNT',
            group: 'TKD_KNOWLEDGE',
            questionVersion: 1,
            questions: [],
            status: 'PASSED',
            score: 1,
            totalQuestions: 1,
          },
          feedback: [{ questionId: 'q-1', correct: true, explanation: 'Taegeuk Il Jang gồm 18 động tác.' }],
        }),
      });
    }
    if (url.endsWith('/missions/profile/stats')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          stats: {
            studentId: 'stu-1',
            axes: { STR: 32, END: 25, SPD: 20, REF: 18, ACC: 15, INT: 22 },
            dailyStatPointsUsed: 4,
            dailyStatPointsCap: 12,
            revision: 2,
            updatedAt: '2026-12-16T10:05:00Z',
          },
          activeForm: dailyPayload.activeForm,
          recentClaims: [
            {
              claimId: 'rc-1',
              businessKey: 'MISSION:da-1:PHY_1:0',
              source: 'MISSION_PHYSICAL',
              coinsDelta: 30,
              expDelta: 40,
              statDeltas: { STR: 2 },
              formDelta: 3,
              createdAt: '2026-12-16T10:05:00Z',
            },
          ],
        }),
      });
    }
    if (url.endsWith('/missions/attendance/confirm')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          confirmed: true,
          rewardClaim: {
            claimId: 'rc-att-1',
            businessKey: 'ATTENDANCE:t1:stu-1:cs-1',
            source: 'ATTENDANCE',
            coinsDelta: 20,
            expDelta: 20,
            statDeltas: { END: 1 },
            formDelta: 5,
            createdAt: '2026-12-16T10:10:00Z',
          },
          updatedForm: dailyPayload.activeForm,
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
}
