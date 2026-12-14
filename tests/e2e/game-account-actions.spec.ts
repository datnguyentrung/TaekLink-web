import { test, expect, type Page } from '@playwright/test';

async function setup(page: Page) {
  await page.goto('/login');
  await page.evaluate(() => {
    localStorage.setItem('taeklink.web.auth.tokens', JSON.stringify({ accessToken: 'demo-token', refreshToken: 'demo-refresh', isDemo: true }));
    const tenant = { tenantId: 'tenant-1', code: 'VQ', name: 'Võ đường Văn Quán', path: 'van-quan' };
    const context = { contextId: 'ctx-1', role: 'STUDENT', personId: 'person-1', displayName: 'Học viên Demo' };
    localStorage.setItem('taeklink.web.auth.snapshot', JSON.stringify({
      user: { id: 'demo-student', fullName: 'Học viên Demo', phoneNumber: '0900000000', role: 'STUDENT' },
      activeTenant: tenant, availableTenants: [tenant], requiresTenantSelection: false,
      activeContext: context, availableContexts: [context], requiresContextSelection: false,
    }));
    localStorage.setItem('tk_game_state_v2', JSON.stringify({
      schemaVersion: 62, startVersion: 'V62',
      profile: { id: 'test-profile', studentId: 'student-1', visualId: 'P02', accountXp: 700,
        accountLevel: 5, highestStageCleared: 8, tutorialCompleted: true, leaderboardOptIn: false },
      wallet: { goldG: 9321, attendanceJ: 45, cardFragments: 88 },
      guide: { coreState: 'DONE', coreStepId: 'F62.13', giftOpened: true },
      stageStars: { 1: 3, 8: 2 }, rewardClaimIds: ['earned-reward'],
    }));
  });
  await page.goto('/game');
  await page.waitForSelector('.game-shell');
  await openSettings(page);
}

async function openSettings(page: Page) {
  if (await page.getByTestId('welcome-screen').isVisible()) {
    await page.getByRole('button', { name: 'Bỏ qua hướng dẫn', exact: true }).click();
    await page.getByTestId('tutorial-confirm-skip').click();
  }
  await page.getByRole('button', { name: 'Cài đặt', exact: true }).click();
  await expect(page.getByTestId('settings-screen')).toBeVisible();
}

async function noOverflow(page: Page) {
  const offenders = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')]
    .filter(el => el.clientWidth > 0 && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
      && el.scrollWidth > el.clientWidth + 1)
    .map(el => `${el.tagName}.${String(el.className).slice(0, 70)}: ${el.scrollWidth}/${el.clientWidth}`));
  expect(offenders).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

for (const [width, height] of [[320, 500], [375, 812], [430, 800]]) {
  test(`account confirmations fit ${width}x${height} including enlarged text`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await setup(page);
    await noOverflow(page);
    for (const scale of [1, 1.5]) {
      await page.evaluate(scale => document.documentElement.style.fontSize = `${16 * scale}px`, scale);
      for (const action of ['tutorial', 'reset', 'logout']) {
        await page.getByTestId(`game-${action}-open`).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await noOverflow(page);
        if (action === 'reset') {
          await expect(page.getByTestId('game-account-confirm')).toBeDisabled();
          await page.getByRole('checkbox', { name: 'Tôi hiểu tiến trình hiện tại sẽ bị xóa.' }).check();
          await expect(page.getByTestId('game-account-confirm')).toBeEnabled();
        }
        await page.screenshot({ path: testInfo.outputPath(`${action}-${scale}.png`), fullPage: true });
        await page.getByRole('button', { name: 'Hủy', exact: true }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
    }
    const save = await page.evaluate(() => JSON.parse(localStorage.getItem('tk_game_state_v2')!));
    expect(save.wallet.goldG).toBe(9321);
    expect(save.guide.coreState).toBe('DONE');
  });
}

test('tutorial replay survives reload, goes through starter steps, and restores progress on exit', async ({ page }) => {
  await setup(page);
  await page.getByTestId('game-tutorial-open').click();
  await page.getByTestId('game-account-confirm').click();
  await expect(page.getByTestId('welcome-screen')).toBeVisible();
  await page.getByTestId('welcome-start-btn').click();
  await page.reload();
  await expect(page.getByTestId('starter-gift-panel')).toBeVisible();
  await page.getByTestId('open-starter-gift-btn').click();
  await expect(page.getByTestId('starter-gift-continue')).toContainText('Lập đội nào!');
  await page.getByTestId('starter-gift-continue').click();
  await expect(page.getByTestId('formation-screen')).toBeVisible();
  await page.getByRole('button', { name: 'Đang tập lại · Thoát', exact: true }).click();
  await openSettings(page);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('tk_game_state_v2')!));
  expect(save.wallet).toEqual({ goldG: 9321, attendanceJ: 45, cardFragments: 88 });
  expect(save.profile.highestStageCleared).toBe(8);
  expect(save.stageStars).toEqual({ 1: 3, 8: 2 });
  expect(save.rewardClaimIds).toEqual(['earned-reward']);
  expect(save.tutorialReplayBackup).toBeNull();
});

for (const [width, height] of [[320, 500], [375, 812], [430, 800]]) {
test(`replayed tutorial finishes without overflow at ${width}x${height}`, async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width, height });
  await setup(page);
  await page.getByTestId('game-tutorial-open').click();
  await page.getByTestId('game-account-confirm').click();
  await page.getByTestId('welcome-start-btn').click();
  await page.getByTestId('open-starter-gift-btn').click();
  await expect(page.getByTestId('starter-gift-continue')).toContainText('Lập đội nào!');
  await page.getByTestId('starter-gift-continue').click();
  await noOverflow(page);
  await page.getByTestId('formation-slot-0').click();
  await page.getByTestId('pick-hero-H02').click();
  await page.getByTestId('formation-slot-1').click();
  await page.getByTestId('pick-hero-H01').click();
  await page.getByTestId('formation-save-btn').click();
  await noOverflow(page);
  for (const id of ['C01', 'C04', 'C05']) await page.locator(`[data-card-id="${id}"]`).click();
  await page.getByTestId('deck-save-btn').click();
  await page.getByTestId('battle-prep-start-btn').click();
  await expect(page.getByTestId('battle-screen')).toBeVisible();
  await page.evaluate(async () => {
    // Match the app's module URL, including Vite's HMR version when present.
    const url = performance.getEntriesByType('resource').map(entry => entry.name)
      .find(name => name.includes('/src/features/game/state/useGameStore.ts'))!;
    const { useGameStore } = await import(url);
    const s = useGameStore.getState();
    const battle = structuredClone(s.authoritativeBattle);
    battle.phase = 'TERMINAL'; battle.outcome = 'WIN'; battle.stars = 3;
    useGameStore.setState({ authoritativeBattle: battle, settledBattleId: null });
    useGameStore.getState().finishPresentationDrain();
  });
  await expect(page.getByTestId('tutorial-victory-reward')).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: testInfo.outputPath('replay-victory.png') });
  await expect(page.getByTestId('quick-setup-open-btn')).toContainText('Xem đội');
  await page.getByTestId('quick-setup-open-btn').click();
  await page.getByTestId('quick-add-c02-btn').click();
  await noOverflow(page);
  await page.getByTestId('quick-save-deck4-btn').click();
  await expect(page.getByRole('button', { name: 'Đang tập lại · Thoát', exact: true })).toHaveCount(0);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('tk_game_state_v2')!));
  expect(save.wallet).toEqual({ goldG: 9321, attendanceJ: 45, cardFragments: 88 });
  expect(save.profile.highestStageCleared).toBe(8);
  expect(save.tutorialReplayBackup).toBeNull();
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
});
}

test('full reset persists a fresh tutorial and keeps login; logout clears login without resetting game', async ({ page }) => {
  await setup(page);
  await page.getByTestId('game-reset-open').click();
  await page.getByRole('checkbox', { name: 'Tôi hiểu tiến trình hiện tại sẽ bị xóa.' }).check();
  await page.getByTestId('game-account-confirm').click();
  await expect(page.getByTestId('welcome-screen')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('welcome-screen')).toBeVisible();
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('tk_game_state_v2')!));
  expect(save.profile.accountXp).toBe(0);
  expect(save.profile.highestStageCleared).toBe(0);
  expect(save.guide.coreStepId).toBe('F62.01');
  expect(save.wallet.goldG).toBe(500);
  await openSettings(page);
  await page.getByTestId('game-logout-open').click();
  await page.getByTestId('game-account-confirm').click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem('taeklink.web.auth.tokens'))).toBeNull();
  const afterLogout = await page.evaluate(() => JSON.parse(localStorage.getItem('tk_game_state_v2')!));
  expect(afterLogout.wallet).toEqual(save.wallet);
});
