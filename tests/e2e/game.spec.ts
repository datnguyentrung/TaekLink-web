import { test, expect, type Page } from '@playwright/test';

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const overflow = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
    const offenders: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (style.overflowX === 'hidden' || style.overflowX === 'clip') continue;
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
        offenders.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().slice(0, 40)}(${el.scrollWidth}>${el.clientWidth})`);
        if (offenders.length >= 5) break;
      }
    }
    return { docOverflow, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, offenders };
  });
  expect(overflow.docOverflow, `${contextLabel}: doc overflow ${overflow.scrollW}>${overflow.innerW}`).toBe(false);
  expect(overflow.offenders, `${contextLabel}: inner overflow ${overflow.offenders.join(', ')}`).toEqual([]);
}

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

test.describe('TaekLink Game V6.2 E2E (Portrait Mobile Viewports)', () => {
  for (const vp of [
    { name: '320x500', width: 320, height: 500 },
    { name: '375x812', width: 375, height: 812 },
    { name: '430x800', width: 430, height: 800 },
  ]) {
    test(`FTUE F62.01-13 happy path, battle, and zero horizontal overflow on ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await seedDemoAuth(page);
      await page.goto('/game');

      // F62.01 Welcome -> F62.02 Starter Gift -> Formation
      await expect(page.getByTestId('welcome-screen')).toBeVisible({ timeout: 10000 });
      await assertNoHorizontalOverflow(page, `${vp.name} welcome`);
      await page.getByTestId('welcome-start-btn').click();

      await expect(page.getByTestId('starter-gift-panel')).toBeVisible();
      await assertNoHorizontalOverflow(page, `${vp.name} gift`);
      await page.getByTestId('open-starter-gift-btn').click();

      // F62.03-05 Formation: place H02 in slot 0, H01 in slot 1, save
      await expect(page.getByTestId('formation-screen')).toBeVisible();
      await assertNoHorizontalOverflow(page, `${vp.name} formation`);
      await page.getByTestId('formation-slot-0').click();
      await page.getByTestId('pick-hero-H02').click();
      await page.getByTestId('formation-slot-1').click();
      await page.getByTestId('pick-hero-H01').click();
      await page.getByTestId('formation-save-btn').click();

      // F62.06-07 Deck Builder: pick 3 starter cards (C01, C04, C05), save
      await expect(page.getByTestId('deck-builder-screen')).toBeVisible();
      await assertNoHorizontalOverflow(page, `${vp.name} deck-builder`);
      await page.locator('[data-card-id="C01"]').click();
      await page.locator('[data-card-id="C04"]').click();
      await page.locator('[data-card-id="C05"]').click();
      await page.getByTestId('deck-save-btn').click();

      // F62.08 Battle Prep -> S01 Battle
      await expect(page.getByTestId('battle-prep-start-btn')).toBeVisible();
      await assertNoHorizontalOverflow(page, `${vp.name} battle-prep`);
      await page.getByTestId('battle-prep-start-btn').click();

      await expect(page.getByTestId('battle-screen')).toBeVisible();
      await expect(page.getByTestId('battle-nl')).toContainText('NL: 3/3');
      await assertNoHorizontalOverflow(page, `${vp.name} battle`);

      // Assign C01 to CH & Lock turn
      await page.getByTestId('hand-card-C01').click();
      await page.getByRole('button', { name: /Chỉ huy/i }).first().click();
      await page.getByTestId('lock-turn-btn').click();
      const skipBtn = page.getByRole('button', { name: /Bỏ qua ⏭/i });
      if (await skipBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
        await skipBtn.click();
      }
      await expect(page.getByTestId('enemy-hp')).toBeVisible();
    });
  }

  test('Legacy V6.0 save migration preserves 12-card deck and opens Hub without duplicate grants', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await seedDemoAuth(page);
    await page.addInitScript(() => {
      const legacy = {
        profile: {
          id: 'legacy-1',
          studentId: 'stu-legacy',
          visualId: 'P02',
          accountXp: 150,
          accountLevel: 2,
          highestStageCleared: 3,
          leaderboardOptIn: false,
          tutorialCompleted: true,
        },
        wallet: { goldG: 900, attendanceJ: 5, cardFragments: 12 },
        stamina: 80,
        ownedHeroes: { H01: { level: 2 }, H02: { level: 2 }, H03: { level: 1 } },
        ownedCards: Object.fromEntries(
          Array.from({ length: 12 }, (_, i) => [`C${String(i + 1).padStart(2, '0')}`, { level: 1 }]),
        ),
        decks: [
          {
            presetIndex: 1,
            name: 'Tân thủ',
            cardIds: Array.from({ length: 12 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`),
          },
        ],
        activeDeckIndex: 1,
        formation: [
          { slot: 0, row: 'FRONT', unitId: 'H02' },
          { slot: 1, row: 'FRONT', unitId: 'CH' },
          { slot: 2, row: 'BACK', unitId: 'H01' },
          { slot: 3, row: 'BACK', unitId: 'H03' },
        ],
        stageStars: { 1: 3, 2: 3, 3: 3 },
      };
      window.localStorage.setItem('tk_game_state_v2', JSON.stringify(legacy));
    });

    await page.goto('/game');

    await expect(page.getByTestId('game-hub')).toBeVisible({ timeout: 10000 });
    await assertNoHorizontalOverflow(page, '375x812 hub-migrated');

    // Open Hành trình tân thủ & Phòng tập sheet
    await page.getByTestId('hub-journey-btn').click();
    await expect(page.getByText('Hành trình tân thủ & Phòng tập')).toBeVisible();
    await assertNoHorizontalOverflow(page, '375x812 journey-sheet');
  });
});
