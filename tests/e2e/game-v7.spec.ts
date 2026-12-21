import { setupApiMocks } from './game-v7-fixtures';
import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { name: '320x500', width: 320, height: 500 },
  { name: '375x812', width: 375, height: 812 },
  { name: '430x800', width: 430, height: 800 },
] as const;

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const overflow = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
    const offenders: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const scrollsVertically = style.overflowY === 'auto' || style.overflowY === 'scroll';
      if (!scrollsVertically && (style.overflowX === 'hidden' || style.overflowX === 'clip')) continue;
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
        offenders.push(
          `${el.tagName.toLowerCase()}.${(el.className || '').toString().slice(0, 48)}(${el.scrollWidth}>${el.clientWidth})`
        );
        if (offenders.length >= 6) break;
      }
    }
    return {
      docOverflow,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      offenders,
    };
  });
  expect(overflow.docOverflow, `${contextLabel}: doc overflow ${overflow.scrollW}>${overflow.innerW}`).toBe(false);
  expect(overflow.offenders, `${contextLabel}: inner overflow ${overflow.offenders.join(', ')}`).toEqual([]);
}

async function seedDemoAuth(page: Page) {
  // Gameplay regression only. Real acceptance uses the separate live suite.
  await page.route('**/api/v1/game/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON() ?? {};
    if (path.endsWith('/progress')) return route.fulfill({status:503,json:{}});
    if (path.endsWith('/runs')) {
      const run = buildClimbingRun(body.chapterId);
      return route.fulfill({json:{...run, lastSafeX:180, lastSafeY:0, bestHeight:0,revision:1}});
    }
    if (path.endsWith('/tutorial-flags')) {
      const cached = await page.evaluate(() => JSON.parse(localStorage.getItem('taeklink:adventure:cache:v2:tenant-1:person-1')!));
      const run = cached.activeRun;
      return route.fulfill({json:{...cached, tutorialFlags:{...cached.tutorialFlags,...body.flags},
        activeRun:{...run,
        lastSafeX:run.checkpoint.playerX,lastSafeY:run.checkpoint.playerY,bestHeight:0}}});
    }
    if (path.endsWith('/finish')) {
      const won = body.outcome === 'victory';
      return route.fulfill({json:{verified:true,outcome:body.outcome,rewardCoins:won?10:0,rewardExp:won?5:0,newCoins:won?60:50,newExp:won?5:0,newLevel:1,unlockedChapterId:won?'ch2_bamboo':null}});
    }
    return route.fulfill({status:503,json:{}});
  });
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'taeklink.web.auth.tokens',
      JSON.stringify({ accessToken: 'demo-token', refreshToken: 'demo-refresh', isDemo: true })
    );
    window.localStorage.setItem(
      'taeklink.web.auth.snapshot',
      JSON.stringify({
        user: { id: 'demo-student-1', fullName: 'Học viên Demo', phoneNumber: '0900000000', role: 'STUDENT' },
        activeTenant: { tenantId: 'tenant-1', code: 'VQ', name: 'Võ đường Văn Quán', path: 'van-quan' },
        availableTenants: [{ tenantId: 'tenant-1', code: 'VQ', name: 'Võ đường Văn Quán', path: 'van-quan' }],
        requiresTenantSelection: false,
        activeContext: { contextId: 'ctx-1', role: 'STUDENT', personId: 'person-1', displayName: 'Học viên Demo' },
        availableContexts: [{ contextId: 'ctx-1', role: 'STUDENT', personId: 'person-1', displayName: 'Học viên Demo' }],
        requiresContextSelection: false,
      })
    );
  });
}

function buildClimbingRun(chapterId: 'ch1_dojo' | 'ch2_bamboo' | 'ch3_cliff' = 'ch1_dojo') {
  return {
    runId: 'cc7f0511-36a1-45bb-a7c0-714d0b63ac25',
    chapterId,
    chapterVersion: 1,
    scene: 'CLIMBING',
    seed: 12345,
    checkpoint: {
      chapterId,
      lastSafePlatformId: 'ch1_p1',
      playerX: 180,
      playerY: -115,
      bestHeightPx: 115,
      claimedPlatformIds: ['ch1_p0', 'ch1_p1'],
      revision: 1,
    },
    tutorialFlags: { climbDone: true },
    startedAt: '2026-12-15T10:00:00.000Z',
    updatedAt: '2026-12-15T10:00:00.000Z',
  };
}

test.describe('TaekLink Game V7 E2E', () => {
  for (const vp of VIEWPORTS) {
    test(`Lobby, Daily Missions, Quiz, Physical Profile, Collection & zero horizontal overflow at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await seedDemoAuth(page);
      await page.goto('/game');

      // V7 Lobby (replaces old V6.2 welcome/formation/deck screens)
      await expect(page.getByTestId('lobby')).toBeVisible({ timeout: 10000 });
      await expect(page.getByTestId('play-cta')).toBeVisible();
      const slippery = page.getByTestId('modifier-SLIPPERY');
      await expect(slippery).toHaveAttribute('aria-pressed', 'false');
      await slippery.click();
      await expect(slippery).toHaveAttribute('aria-pressed', 'true');
      await slippery.click();
      await expect(slippery).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByTestId('chapter-ch1_dojo')).toBeVisible();
      await expect(page.getByTestId('chapter-ch2_bamboo')).toBeDisabled();
      await expect(page.getByTestId('chapter-ch3_cliff')).toBeDisabled();
      await assertNoHorizontalOverflow(page, `${vp.name} lobby`);

      // Wardrobe (skins only)
      await page.getByTestId('lobby-collection-btn').click();
      await expect(page.getByTestId('collection-screen')).toBeVisible();
      await expect(page.getByText('TBot Võ Đường')).toBeVisible();
      await assertNoHorizontalOverflow(page, `${vp.name} collection`);

      // Daily Missions + Quiz
      await setupApiMocks(page);
      await page.getByRole('button', { name: 'Nhiệm vụ' }).click();
      await expect(page.getByTestId('missions-screen')).toBeVisible();
      await assertNoHorizontalOverflow(page, `${vp.name} missions`);
      await page.getByTestId('mission-slot-PHY_1').getByRole('button',{name:/Thực hiện|Tập thêm/}).click();
      await expect(page.getByTestId('mission-detail-screen')).toBeVisible();
      await page.getByRole('button', { name: 'Quay lại' }).click();
      await page.getByRole('button',{name:'Nhiệm vụ',exact:true}).click();
      await page.getByTestId('practice-quiz-btn').click();
      await expect(page.getByTestId('quiz-screen')).toBeVisible();
      await assertNoHorizontalOverflow(page, `${vp.name} quiz`);
      await page.getByRole('button', { name: 'Quay lại' }).click();

      // Physical Profile
      await page.getByRole('button', { name: 'Thể chất', exact: true }).click();
      await expect(page.getByTestId('commander-screen')).toBeVisible();
      await assertNoHorizontalOverflow(page, `${vp.name} physical-profile`);

      // Back to Lobby
      await page.getByRole('button', { name: 'Võ đường', exact: true }).click();
      await expect(page.getByTestId('lobby')).toBeVisible();
    });
  }

  test('Climbing Tutorial (FTUE), real jump controls, Pause & Replay, and zero overflow across viewports', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await seedDemoAuth(page);
    await page.goto('/game');

    await expect(page.getByTestId('lobby')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('play-cta').click();

    await expect(page.getByTestId('climbing-screen')).toBeVisible();
    await expect(page.getByTestId('ctrl-left')).toHaveCount(0);
    await expect(page.getByTestId('ctrl-right')).toHaveCount(0);
    await expect(page.getByTestId('ctrl-jump')).toBeVisible();
    await expect(page.getByTestId('climb-music-btn')).toBeVisible();
    await page.getByTestId('climb-music-btn').click();
    await page.getByTestId('climb-music-btn').click();
    await expect(page.getByTestId('climb-tutorial')).toBeVisible();
    await expect(page.getByTestId('climb-tutorial')).toContainText('Bước 1/3');
    await assertNoHorizontalOverflow(page, '375x812 climbing-tutorial-step1');

    // Step 1: Move left/right via keyboard or pointer
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(180);
    await page.keyboard.up('ArrowRight');
    await expect(page.getByTestId('climb-tutorial')).toContainText('Bước 2/3');

    // Step 2: Hold jump to charge KI, release to jump
    const jumpBtn = page.getByTestId('ctrl-jump');
    await jumpBtn.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true });
    await page.waitForTimeout(320);
    await jumpBtn.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true });
    await expect(page.getByTestId('climb-tutorial')).toContainText('Bước 3/3');

    // Step 3: Complete tutorial
    await page.getByTestId('climb-tutorial-done').click();
    await expect(page.getByTestId('climb-tutorial')).toHaveCount(0);

    // Pause -> Replay Tutorial -> Skip
    await page.getByTestId('climb-pause-btn').click();
    await expect(page.getByTestId('pause-overlay')).toBeVisible();
    await assertNoHorizontalOverflow(page, '375x812 climbing-pause');
    await page.getByRole('button', { name: 'Xem lại hướng dẫn nhảy' }).click();
    await expect(page.getByTestId('climb-tutorial')).toBeVisible();
    await page.getByTestId('climb-tutorial-skip').click();
    await expect(page.getByTestId('climb-tutorial')).toHaveCount(0);

    // Check 320x500 and 430x800 overflow in climbing screen
    await page.setViewportSize({ width: 320, height: 500 });
    await assertNoHorizontalOverflow(page, '320x500 climbing');
    await page.setViewportSize({ width: 430, height: 800 });
    await assertNoHorizontalOverflow(page, '430x800 climbing');
  });

  test('Rush mode: idle player is caught by the spikes, result shows, retry starts a fresh climb', async ({ page }, testInfo) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 375, height: 812 });
    await seedDemoAuth(page);
    await page.goto('/game');

    await expect(page.getByTestId('lobby')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('mode-RUSH').click();
    await page.getByTestId('play-cta').click();
    await expect(page.getByTestId('climbing-screen')).toBeVisible();
    await expect(page.getByTestId('climb-mode-chip')).toContainText('Truy đuổi');
    await page.getByTestId('climb-tutorial-skip').click();

    // Standing still in Rush mode must end in the spikes (no boss, no cards)
    await expect(page.getByTestId('climb-result')).toBeVisible({ timeout: 60000 });
    await page.screenshot({ path: testInfo.outputPath('rush-result.png') });
    await assertNoHorizontalOverflow(page, '375x812 climb-result');
    await expect(page.getByText('CHẠM GAI!')).toBeVisible();
    await expect(page.getByTestId('climb-result-rank')).toContainText('Hạng #1');

    await page.getByTestId('climb-retry').click();
    await expect(page.getByTestId('climb-result')).toHaveCount(0);
    await expect(page.getByTestId('climbing-screen')).toBeVisible();

    // Pause -> exit returns to the lobby
    await page.getByTestId('climb-pause-btn').click();
    await page.getByTestId('pause-exit').click();
    await expect(page.getByTestId('lobby')).toBeVisible();
  });
});
