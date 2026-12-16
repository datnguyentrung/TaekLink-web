import { setupApiMocks } from './game-v7-fixtures';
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

for (const [width, height] of [
  [320, 500],
  [375, 812],
  [430, 800],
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

    await page.goto('/game');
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
    await expect(page.getByTestId('mock-motion-runner')).toBeVisible();
    await checkNoHorizontalOverflow(page);

    await page.getByTestId('mock-motion-pass').click();
    await expect(page.getByTestId('move-result-screen')).toBeVisible();
    await checkNoHorizontalOverflow(page);

    await page.getByRole('button', { name: 'Về Nhiệm vụ ngày' }).click();
    await expect(page.getByTestId('missions-screen')).toBeVisible();

    // 3. Practice Quiz Mini-Game
    await page.getByTestId('practice-quiz-btn').click();
    await expect(page.getByTestId('quiz-screen')).toBeVisible();
    await checkNoHorizontalOverflow(page);
    await page.getByRole('radio').first().click();
    await page.getByTestId('quiz-submit-btn').click();
    await expect(page.getByTestId('quiz-result-screen')).toBeVisible();
    await expect(page.getByTestId('quiz-combo-count')).toHaveText('1x');
    await checkNoHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Về Nhiệm vụ ngày' }).click();

    // 4. Coach Attendance Screen
    await page.getByTestId('coach-attendance-nav-btn').click();
    await expect(page.getByTestId('coach-attendance-screen')).toBeVisible();
    await page.getByTestId('coach-att-student-input').fill('stu-1');
    await page.getByTestId('coach-att-session-input').fill('cs-1');
    await page.getByTestId('coach-att-submit-btn').click();
    await expect(page.getByTestId('coach-att-history-item')).toBeVisible();
    await checkNoHorizontalOverflow(page);
    await page.getByRole('button', { name: /Quay lại/ }).click();

    // 5. Character Profile (6-axis Radar + Unified Form)
    await page.getByRole('button', { name: 'Thể chất', exact: true }).click();
    await expect(page.getByTestId('commander-screen')).toBeVisible();
    await expect(page.getByTestId('unified-form-value')).toHaveText('78/100');
    await expect(page.getByTestId('stat-axis-STR')).toBeVisible();
    await expect(page.getByTestId('stat-axis-INT')).toBeVisible();
    await checkNoHorizontalOverflow(page);
    await page.screenshot({ path: testInfo.outputPath(`profile-${width}.png`), fullPage: true });
  });
}
