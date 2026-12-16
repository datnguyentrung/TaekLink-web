import { expect, test, type Page } from '@playwright/test';

async function checkWidth(page: Page) {
  const overflow = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')]
    .filter(el => el.clientWidth > 0 && el.getClientRects().length > 0
      && getComputedStyle(el).visibility !== 'hidden' && el.scrollWidth > el.clientWidth + 1)
    .map(el => `${el.tagName}.${el.className}`));
  expect(overflow).toEqual([]);
}

for (const [width, height] of [[320, 500], [375, 812], [430, 800]]) {
  test(`currency destinations and return at ${width}x${height}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      localStorage.setItem('taeklink.web.auth.tokens', JSON.stringify({ accessToken: 'demo', refreshToken: 'demo', isDemo: true }));
      const tenant = { tenantId: 't1', name: 'Test', path: 'van-quan' };
      const context = { contextId: 'c1', displayName: 'Test', role: 'STUDENT' };
      localStorage.setItem('taeklink.web.auth.snapshot', JSON.stringify({
        user: { id: 'u1', phoneNumber: '0900000000' }, activeTenant: tenant, availableTenants: [tenant],
        activeContext: context, availableContexts: [context], requiresTenantSelection: false, requiresContextSelection: false,
      }));
      localStorage.setItem('tk_game_state_v2', JSON.stringify({ schemaVersion: 62,
        wallet: { goldG: 500, attendanceJ: 7, cardFragments: 2 },
        guide: { coreState: 'DONE', coreStepId: 'F62.13' },
      }));
    });
    await page.goto('/game');
    await expect(page.getByTestId('v7-lobby')).toBeVisible();
    await page.getByRole('button', { name: 'Vàng 500', exact: true }).click();
    await expect(page.getByTestId('v7-wallet-screen')).toBeVisible();
    await expect(page.getByTestId('v7-lobby')).toHaveCount(0);
    await expect(page.getByTestId('wallet-balance')).toHaveText('500 G');
    await checkWidth(page);
    await page.screenshot({ path: testInfo.outputPath('gold.png'), fullPage: true });
    await page.getByRole('button', { name: '← Quay lại', exact: true }).click();
    await expect(page.getByTestId('v7-lobby')).toBeVisible();
    await page.getByRole('button', { name: 'Điểm chuyên cần 7', exact: true }).click();
    await expect(page.getByTestId('wallet-balance')).toHaveText('7 J');
    await checkWidth(page);
    await page.screenshot({ path: testInfo.outputPath('attendance.png'), fullPage: true });
    await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
    await checkWidth(page);
    await page.screenshot({ path: testInfo.outputPath('attendance-large-text.png'), fullPage: true });
    await page.getByRole('button', { name: 'Vàng', exact: true }).click();
    await expect(page.getByTestId('wallet-balance')).toHaveText('500 G');
    await checkWidth(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    await page.getByRole('button', { name: 'Xem ngoại hình TBot', exact: true }).click();
    await expect(page.getByTestId('v7-collection-screen')).toBeVisible();
    await expect(page.getByText('Ngoại hình TBot chỉ thay đổi hiển thị', { exact: false })).toBeVisible();
    await checkWidth(page);
    await page.getByRole('button', { name: 'Điểm chuyên cần 7', exact: true }).click();
    await page.getByRole('button', { name: 'Xem nhiệm vụ hằng ngày', exact: true }).click();
    await expect(page.getByTestId('missions-screen')).toBeVisible();
  });
}
