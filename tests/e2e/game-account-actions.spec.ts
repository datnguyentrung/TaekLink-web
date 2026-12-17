import { test, expect, type Page } from '@playwright/test';
import { setupApiMocks } from './game-v7-fixtures';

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
  });
  await setupApiMocks(page);
  await page.goto('/game');
  await page.waitForSelector('.game-shell');
  await openSettings(page);
}

async function openSettings(page: Page) {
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
  test('logout dialog fits at ' + width + 'x' + height + ' with enlarged text', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await setup(page);
    for (const fontSize of ['16px', '24px']) {
      await page.evaluate(size => { document.documentElement.style.fontSize = size; }, fontSize);
      await page.getByTestId('game-logout-open').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await noOverflow(page);
      await page.screenshot({ path: testInfo.outputPath('logout-' + fontSize + '.png') });
      await page.getByRole('button', { name: 'Hủy', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  });
}
