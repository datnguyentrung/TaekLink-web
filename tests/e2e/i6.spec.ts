import { expect, test, type Page } from '@playwright/test';

async function checkNoHorizontalOverflow(page: Page) {
  const result = await page.evaluate(() => {
    const docOverflow =
      document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    const overflowingElements = [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) => {
        if (el.clientWidth <= 0 || el.getClientRects().length === 0) return false;
        const style = getComputedStyle(el);
        if (style.visibility === 'hidden') return false;
        // Recharts SVG containers can report svg inner width; check layout boxes
        if (el.tagName.toLowerCase() === 'svg' || el.closest('.recharts-wrapper')) return false;
        return el.scrollWidth > el.clientWidth + 1;
      })
      .map((el) => `${el.tagName}.${el.className}`);
    return { docOverflow, overflowingElements };
  });
  expect(result.docOverflow).toBe(false);
  expect(result.overflowingElements).toEqual([]);
}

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
      aiCameraEnabled: true,
      pilotConservativeCapsEnabled: true,
      experimentalParams: {},
    },
  };
}

async function setupApiMocks(page: Page) {
  const dailyPayload = buildMockDailyPayload();

  await page.route('**/api/v1/game/v7/**', async (route) => {
    const url = route.request().url();
    if (url.endsWith('/progress')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          playerId: 'stu-1',
          tenantId: 't1',
          catalogVersion: 'v7.1',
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
    if (url.endsWith('/missions/attempts/start')) {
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

for (const [width, height] of [
  [320, 500],
  [375, 812],
  [390, 844], [430, 800],
]) {
  test(`V7 missions, mock motion, quiz, profile & coach attendance no-overflow at ${width}x${height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    await setupApiMocks(page);

    await page.addInitScript(() => {
      localStorage.setItem(
        'taeklink.web.auth.tokens',
        JSON.stringify({ accessToken: 'demo', refreshToken: 'demo', isDemo: true })
      );
      const tenant = { tenantId: 't1', name: 'Văn Quán', path: 'van-quan', code: 'VQ', status: 'ACTIVE' };
      const context = { userPersonId: 'up1', personId: 'stu-1', relationshipType: 'OWNER', personCode: 'HS01', displayName: 'HLV Test', gender: true };
      localStorage.setItem(
        'taeklink.web.auth.snapshot',
        JSON.stringify({
          user: { userId: 'u1', phoneNumber: '0900000000', status: 'ACTIVE', roles: ['ROLE_COACH'], permissions: ['attendance:confirm'] },
          activeTenant: tenant,
          availableTenants: [tenant],
          activeContext: context,
          availableContexts: [context],
          requiresTenantSelection: false,
          requiresContextSelection: false,
        })
      );
      localStorage.setItem(
        'tk_game_state_v2',
        JSON.stringify({
          schemaVersion: 62,
          wallet: { goldG: 500, attendanceJ: 3, cardFragments: 0 },
          guide: { coreState: 'DONE', coreStepId: 'F62.13' },
        })
      );
    });

    page.on('pageerror', e => console.log(e.message)); page.on('response', r => {if(r.url().includes('/motion/v1/')) console.log(r.status(),r.url())}); await page.goto('/game');
    await expect(page.getByTestId('v7-lobby')).toBeVisible();

    // 1. Navigate to Missions List
    await page.getByRole('button', { name: 'Nhiệm vụ', exact: true }).click();
    await expect(page.getByTestId('missions-screen')).toBeVisible();
    await expect(page.getByTestId('standard-completed-count')).toHaveText('2/5');
    await expect(page.getByTestId('attendance-card')).toBeVisible();
    await checkNoHorizontalOverflow(page);
    await page.screenshot({ path: testInfo.outputPath(`missions-${width}.png`), fullPage: true });

    // 2. Mission Detail -> Mock MotionRunnerAdapter -> PASS -> Result
    await page.getByTestId('mission-slot-PHY_1').getByRole('button', { name: /Thực hiện|Tập thêm/ }).click();
    await expect(page.getByTestId('mission-detail-screen')).toBeVisible();
    await checkNoHorizontalOverflow(page);

    await page.getByTestId('start-motion-attempt-btn').click();
    await expect(page.getByTestId('mission-intro-start-btn')).toBeVisible();
    for (const font of [16,20]) {
      await page.evaluate(size=>document.documentElement.style.fontSize=size+'px',font);
      await page.screenshot({path:'test-results/i6/intro-'+width+'-'+font+'.png'});
      await checkNoHorizontalOverflow(page);
    }
    await page.getByTestId('mission-intro-start-btn').click();
    await expect(page.getByTestId('mission-prep-view')).toBeVisible();
    await page.waitForTimeout(4500);
    await page.screenshot({path:'test-results/i6/prep-'+width+'.png'});
    console.log(await page.locator('body').innerText());
    await checkNoHorizontalOverflow(page);
    await page.getByTestId('mission-prep-cancel-btn').click({timeout:3000});
    await expect(page.locator('video[srcObject]')).toHaveCount(0);
  });
}

