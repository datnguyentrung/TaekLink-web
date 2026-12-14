import { test, expect, type Page } from '@playwright/test';

async function swipeUp(page: Page) {
  const session = await page.context().newCDPSession(page);
  const { width, height } = page.viewportSize()!;
  const x = Math.round(width / 2);
  const start = Math.round(height * 0.75);
  const end = Math.round(height * 0.3);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: start }] });
  for (let y = start - 15; y >= end; y -= 15) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await page.waitForTimeout(20);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await session.detach();
}

for (const [width, height] of [[320, 500], [375, 812], [430, 800]]) {
  test(`native Android swipe reaches document at ${width}x${height}`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36' });
    const page = await context.newPage();
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.setItem('taeklink.web.auth.tokens', JSON.stringify({ accessToken: 'demo', refreshToken: 'demo', isDemo: true }));
      const tenant = { tenantId: 't1', name: 'Test', path: 'van-quan' };
      const userContext = { contextId: 'c1', displayName: 'Test', role: 'STUDENT' };
      localStorage.setItem('taeklink.web.auth.snapshot', JSON.stringify({ user: { id: 'u1', phoneNumber: '0900000000' },
        activeTenant: tenant, availableTenants: [tenant], activeContext: userContext, availableContexts: [userContext],
        requiresTenantSelection: false, requiresContextSelection: false }));
      localStorage.setItem('tk_game_state_v2', JSON.stringify({ schemaVersion: 62, guide: { coreState: 'DONE', coreStepId: 'F62.13' } }));
    });
    await page.goto('/game');
    await expect(page.locator('.tk-game-root--scroll-assist')).toBeVisible();
    await expect(page.locator('.rpg-edge-swipe-cue, .rpg-immersive-toast')).toHaveCount(0);
    await swipeUp(page);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(20);
    const bounds = await page.locator('.game-shell').boundingBox();
    expect(Math.abs(bounds!.y)).toBeLessThan(2);
    const overflow = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')]
      .filter(el => el.clientWidth > 0 && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
        && el.scrollWidth > el.clientWidth + 1).map(el => el.className));
    expect(overflow).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath('android-swiped.png') });
    await page.getByRole('button', { name: 'Cài đặt', exact: true }).click();
    await page.getByRole('button', { name: 'Ẩn thanh trình duyệt', exact: true }).click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
    await expect(page.locator('.rpg-edge-swipe-cue, .rpg-immersive-toast')).toHaveCount(0);
    await expect(page.locator('.tk-game-root--scroll-assist')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('android-fullscreen.png') });
    await page.getByRole('button', { name: 'Hiện thanh trình duyệt', exact: true }).click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
    await expect(page.locator('.tk-game-root--scroll-assist')).toBeVisible();
    await context.close();
  });
}
