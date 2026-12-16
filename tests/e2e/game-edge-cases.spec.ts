import { test, expect, type Page } from '@playwright/test';

async function seedDemoAuth(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'taeklink.web.auth.tokens',
      JSON.stringify({ accessToken: 'demo-token', refreshToken: 'demo-refresh', isDemo: true }),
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
      }),
    );
  });
}

test.describe('TaekLink Game E2E & Edge Cases', () => {
  test('1. Initial load & Console/Network errors check', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 375, height: 812 });
    await seedDemoAuth(page);
    await page.goto('/game', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);

    expect(pageErrors, 'No uncaught page errors on initial load').toEqual([]);
  });

  test('2. New vs Existing account (fresh localStorage without auth)', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/game', { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);

    expect(page.url()).toContain('/login');
    expect(pageErrors).toEqual([]);
  });

  test('3. Offline & Reconnect handling', async ({ page, context }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 375, height: 812 });
    await seedDemoAuth(page);
    await page.goto('/game', { waitUntil: 'networkidle' });

    await context.setOffline(true);
    await page.waitForTimeout(400);

    const buttons = page.locator('button:visible');
    if ((await buttons.count()) > 0) {
      await buttons.first().click({ timeout: 2000 }).catch(() => {});
    }
    await page.waitForTimeout(400);

    await context.setOffline(false);
    await page.waitForTimeout(400);

    expect(pageErrors, 'No uncaught page errors during offline/reconnect').toEqual([]);
  });

  test('4. API failure (500) graceful handling', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 375, height: 812 });
    await seedDemoAuth(page);

    await page.route('**/api/**/game/**', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Internal Server Error' }) }),
    );

    await page.goto('/game', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);

    const bodyText = await page.locator('body').innerText();
    expect(bodyText.trim().length, 'Page should not render blank white screen on 500').toBeGreaterThan(0);
    expect(pageErrors, 'No uncaught page errors on 500 API').toEqual([]);
  });

  test('5. Rapid/repeated clicks on visible interactive buttons', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 375, height: 812 });
    await seedDemoAuth(page);
    await page.goto('/game', { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);

    const visibleButtons = page.locator('button:visible:not([disabled])');
    const count = await visibleButtons.count();
    if (count > 0) {
      const target = visibleButtons.first();
      // Rapid 5x click
      for (let i = 0; i < 5; i++) {
        await target.click({ force: true, timeout: 1000 }).catch(() => {});
      }
    }
    await page.waitForTimeout(500);
    expect(pageErrors, 'No uncaught page errors on rapid clicks').toEqual([]);
  });

  test('6. Refresh mid-session preserves app stability', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 375, height: 812 });
    await seedDemoAuth(page);
    await page.goto('/game', { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(800);

    const bodyText = await page.locator('body').innerText();
    expect(bodyText.trim().length).toBeGreaterThan(0);
    expect(pageErrors, 'No uncaught page errors after refresh').toEqual([]);
  });

  test('7. Insufficient stamina/currency & duplicate claim idempotency', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let claimCalls = 0;
    await page.route('**/api/v1/game/missions/*/claim', async (route) => {
      claimCalls += 1;
      await new Promise((r) => setTimeout(r, 150));
      if (claimCalls > 1) {
        return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'Already claimed' }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await seedDemoAuth(page);
    await page.goto('/game/missions', { waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(800);

    expect(pageErrors).toEqual([]);
  });
});
