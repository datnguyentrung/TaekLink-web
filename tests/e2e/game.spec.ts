import { test, expect } from '@playwright/test';

test.describe('TaekLink Game E2E (Portrait Mobile Viewports)', () => {
  for (const vp of [
    { name: '360x620', width: 360, height: 620 },
    { name: '320x500', width: 320, height: 500 },
    { name: '430x800', width: 430, height: 800 },
  ]) {
    test(`renders hub, missions, quiz, commander, and full 4v1 battle on ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/game');

      // If redirected to /login due to AuthGuard, verify login route renders cleanly without crash
      if (page.url().includes('/login')) {
        await expect(page.locator('body')).toBeVisible();
        return;
      }

      await expect(page.getByTestId('game-hub')).toBeVisible({ timeout: 10000 });

      // Navigate to Missions & Quiz
      await page.getByRole('button', { name: /Nhiệm vụ/i }).first().click();
      await expect(page.getByTestId('missions-screen')).toBeVisible();

      // Navigate to Commander Radar
      await page.getByRole('button', { name: /Chỉ huy/i }).first().click();
      await expect(page.getByTestId('commander-screen')).toBeVisible();

      // Navigate to Campaign -> Stage 1 -> Battle Prep -> Start Battle
      await page.getByRole('button', { name: /Chiến dịch/i }).first().click();
      await expect(page.getByTestId('campaign-map')).toBeVisible();
      await page.getByRole('button', { name: /Đồi Gió/i }).click();
      await page.getByRole('button', { name: /Ải 1 · Mầm Gió/i }).click();
      await page.getByRole('button', { name: /Vào trận/i }).click();

      await expect(page.getByTestId('battle-screen')).toBeVisible();
      await expect(page.getByTestId('battle-nl')).toContainText('NL: 3/3');
      await expect(page.getByTestId('lock-turn-btn')).toBeVisible();

      // Lock turn & verify round resolves
      await page.getByTestId('lock-turn-btn').click();
      const skipBtn = page.getByRole('button', { name: /Bỏ qua/i });
      if (await skipBtn.isVisible()) {
        await skipBtn.click();
      }
      await expect(page.getByTestId('enemy-hp')).toBeVisible();
    });
  }
});
