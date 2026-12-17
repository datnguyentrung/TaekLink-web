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
      const run = buildSeededV7Progress({scene:'CLIMBING', chapterId:body.chapterId}).v7Progress.activeRun;
      return route.fulfill({json:{...run, combatStats:run.statSnapshot, lastSafeX:180, lastSafeY:0, bestHeight:0,revision:1}});
    }
    if (path.endsWith('/tutorial-flags')) {
      const cached = await page.evaluate(() => JSON.parse(localStorage.getItem('taeklink:adventure:cache:v2:tenant-1:person-1')!));
      const run = cached.activeRun;
      return route.fulfill({json:{...cached, tutorialFlags:{...cached.tutorialFlags,...body.flags},
        activeRun:{...run,combatStats:run.statSnapshot,activeBossAttemptId:run.bossAttemptId,
        lastSafeX:run.checkpoint.playerX,lastSafeY:run.checkpoint.playerY,bestHeight:0}}});
    }
    if (path.endsWith('/boss-attempts')) return route.fulfill({json:{attemptId:'c57733ce-7c36-4e56-b91a-252ada46849d',runRevision:3,equippedUltimateId:'cuon360'}});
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

function buildSeededV7Progress(opts: {
  scene: 'CLIMBING' | 'BOSS_GATE' | 'BOSS_ARENA';
  climbDone?: boolean;
  bossPracticeDone?: boolean;
  playerX?: number;
  playerY?: number;
  maxHp?: number;
  damageMult?: number;
  cadenceMult?: number;
  techniques?: string[];
  enhancements?: Record<string, number>;
  chapterId?: 'ch1_dojo' | 'ch2_bamboo' | 'ch3_cliff';
}) {
  const chapterId = opts.chapterId ?? 'ch1_dojo';
  const techniques = opts.techniques ?? ['tolo', 'combo', 'spin', 'shot'];
  const enhancements = opts.enhancements ?? {};
  const maxHp = opts.maxHp ?? 110;
  const build = {
    techniques,
    enhancements,
    powerMult: 1 + (enhancements.power ?? 0) * 0.12,
    rateMult: 1 + (enhancements.speed ?? 0) * 0.1,
    moveMult: 1,
    kiGainMult: 1.25 ** (enhancements.ki ?? 0),
    pierce: false,
    homing: false,
    shotRange: 230,
    hp: maxHp,
    maxHp,
    appliedOfferIds: [],
  };
  const statSnapshot = {
    source: 'default',
    capturedAt: '2026-12-15T10:00:00.000Z',
    damageMult: opts.damageMult ?? 1.0,
    maxHp: opts.maxHp ?? 110,
    speedMult: 1.05,
    cadenceMult: opts.cadenceMult ?? 1.0,
    climbRecoverMult: 0.95,
  };
  const v7Progress = {
    schemaVersion: 2,
    tenantId: 'tenant-1',
    playerId: 'person-1',
    revision: 2,
    unlockedChapterIds: ['ch1_dojo'],
    completedChapterIds: [],
    ownedUltimateIds: ['cuon360'],
    equippedUltimateId: 'cuon360',
    coins: 50,
    exp: 0,
    claims: {},
    tutorialFlags: {
      climbDone: opts.climbDone ?? true,
      bossPracticeDone: opts.bossPracticeDone ?? true,
    },
    activeRun: {
      runId: 'cc7f0511-36a1-45bb-a7c0-714d0b63ac25',
      chapterId,
      chapterVersion: 1,
      scene: opts.scene === 'BOSS_ARENA' ? 'BOSS_COMBAT' : opts.scene,
      seed: 12345,
      statSnapshot,
      climbingBuild: build,
      activeBuild: build,
      equippedUltimateId: 'cuon360',
      checkpoint: {
        chapterId,
        lastSafePlatformId: opts.scene === 'CLIMBING' ? 'ch1_p1' : 'ch1_p9',
        playerX: opts.playerX ?? 180,
        playerY: opts.playerY ?? (opts.scene === 'CLIMBING' ? -115 : -1240),
        bestHeightPx: opts.scene === 'CLIMBING' ? 115 : 1240,
        claimedPlatformIds: opts.scene === 'CLIMBING' ? ['ch1_p0', 'ch1_p1'] : ['ch1_p0', 'ch1_p9'],
        collectedSealIds: [],
        gateUnlocked: opts.scene !== 'CLIMBING',
        revision: 1,
      },
      offerHistory: [],
      pendingOffer: null,
      bossAttemptId: opts.scene === 'BOSS_ARENA' ? '2d03007c-be06-4961-baba-12c149cb938c' : null,
      bossLootClaimedThresholds: [],
      tutorialFlags: {
        climbDone: opts.climbDone ?? true,
        bossPracticeDone: opts.bossPracticeDone ?? true,
      },
      startedAt: '2026-12-15T10:00:00.000Z',
      updatedAt: '2026-12-15T10:00:00.000Z',
    },
    updatedAt: '2026-12-15T10:00:00.000Z',
  };

  return {
    v7Progress,
    screen:
      opts.scene === 'BOSS_GATE'
        ? '_BOSS_GATE'
        : opts.scene === 'BOSS_ARENA'
          ? '_BOSS_ARENA'
          : '_CLIMBING',
  };
}

test.describe('TaekLink Game V7 E2E', () => {
  for (const vp of VIEWPORTS) {
    test(`loadout opens and returns to the lobby at ${vp.name}`, async ({ page }, testInfo) => {
      await page.setViewportSize(vp);
      await seedDemoAuth(page);
      await page.addInitScript(() => {
        localStorage.setItem('tk_game_state_v2', JSON.stringify({ screen: 'U04_HUB' }));
      });
      await page.goto('/game');
      await page.getByTestId('play-cta').click();
      const loadout = page.getByTestId('technique-loadout-screen');
      await expect(loadout.getByTestId('loadout-slot-ultimate')).toBeVisible();
      await expect(loadout.getByTestId('start-climb-from-loadout-btn')).toBeEnabled();
      await assertNoHorizontalOverflow(page, vp.name + ' loadout');
      await page.evaluate(() => { document.documentElement.style.fontSize = '150%'; });
      await assertNoHorizontalOverflow(page, vp.name + ' loadout with larger text');
      await page.screenshot({ path: testInfo.outputPath('loadout.png') });
      await loadout.getByRole('button', { name: 'Quay lại' }).click();
      await expect(page.getByTestId('lobby')).toBeVisible();
    });

    test(`boss plays before and after rotating at ${vp.name}`, async ({ page }, testInfo) => {
      await page.setViewportSize(vp);
      await seedDemoAuth(page);
      await page.addInitScript((seed) => {
        localStorage.setItem('taeklink:adventure:cache:v2:tenant-1:person-1', JSON.stringify(seed.v7Progress));
        localStorage.setItem('tk_game_state_v2', JSON.stringify({ screen: seed.screen }));
        // Exercise the browser fallback even on a platform with orientation lock.
        if (screen.orientation) Object.defineProperty(screen.orientation, 'lock', { value: undefined });
        Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined });
      }, buildSeededV7Progress({ scene: 'BOSS_GATE', maxHp: 500 }));
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('/game');
      const portrait = page.getByTestId('boss-gate-screen').locator('.boss-gate-portrait img');
      await expect.poll(() => portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
      await assertNoHorizontalOverflow(page, vp.name + ' boss gate');
      await page.screenshot({ path: testInfo.outputPath('boss-gate.png') });
      await page.getByTestId('enter-boss-arena-btn').click();
      const arena = page.getByTestId('boss-arena-screen');
      await expect(arena).toHaveAttribute('data-rotated', 'true');
      const canvas = page.getByTestId('boss-arena-canvas');
      await expect(canvas).toHaveCSS('object-fit', 'fill');
      await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => {
        const pixels = element.getContext('2d')!.getImageData(0, 0, element.width, 1).data;
        return [3, pixels.length - 1].map((offset) => pixels[offset]);
      })).toEqual([255, 255]);
      await assertNoHorizontalOverflow(page, vp.name + ' rotated boss');
      await page.screenshot({ path: testInfo.outputPath('boss-rotated.png') });

      const joystick = page.getByTestId('boss-joystick');
      const box = (await joystick.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 28);
      await expect(joystick.locator('div')).not.toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
      await page.screenshot({ path: testInfo.outputPath('boss-running.png') });
      await page.mouse.up();

      await page.setViewportSize({ width: vp.height, height: vp.width });
      await expect(arena).toHaveAttribute('data-rotated', 'false');
      const attack = (await page.getByTestId('boss-basic-attack-btn').boundingBox())!;
      await page.mouse.move(attack.x + attack.width / 2, attack.y + attack.height / 2);
      await page.mouse.down();
      await expect(arena.getByText(/P1 · (?!540\/540)\d+\/540/)).toBeVisible();
      await page.mouse.up();
      await page.getByTestId('boss-pause-btn').click();
      await expect(page.getByTestId('pause-overlay')).toBeVisible();
      await assertNoHorizontalOverflow(page, vp.name + ' boss pause dialog');
      await page.screenshot({ path: testInfo.outputPath('boss-pause.png') });
      await page.getByTestId('pause-resume').click();
      await expect(page.getByTestId('pause-overlay')).toBeHidden();
      await page.evaluate(() => { document.documentElement.style.fontSize = '125%'; });
      await assertNoHorizontalOverflow(page, vp.name + ' landscape with larger text');
      await page.screenshot({ path: testInfo.outputPath('boss-landscape.png') });

      await page.getByTestId('boss-skill-2-btn').click();
      await expect(page.getByTestId('boss-skill-2-btn')).toHaveAttribute('data-cooling', 'true');
      await page.evaluate(async () => {
        // Open a real boss loot offer without having to win the preceding phases.
        const path = '/src/features/game/state/useGameStore.ts';
        const { useGameStore } = await import(/* @vite-ignore */ path);
        await useGameStore.getState().adventureTriggerBossLoot(360);
      });
      const loot = page.getByTestId('upgrade-modal');
      await expect(loot).toHaveClass('boss-loot-content');
      await expect(loot.getByTestId(/^upgrade-opt-/)).toHaveCount(3);
      await page.setViewportSize(vp);
      await assertNoHorizontalOverflow(page, vp.name + ' boss upgrade with larger text');
      await page.screenshot({ path: testInfo.outputPath('boss-upgrade.png') });
      await page.evaluate(async () => {
        const path = '/src/features/game/state/useGameStore.ts';
        const { useGameStore } = await import(/* @vite-ignore */ path);
        useGameStore.getState().navigate('_COLLECTION');
      });
      await page.getByTestId('tab-techniques').click();
      await expect(page.locator('[data-testid^="buy-tech-"]').first()).toBeVisible();
      await assertNoHorizontalOverflow(page, vp.name + ' collection with unowned techniques');
      await page.screenshot({ path: testInfo.outputPath('collection.png') });
      expect(errors).toEqual([]);
    });
  }

  for (const vp of VIEWPORTS) {
    test(`fires inner energy while moving at ${vp.name}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await seedDemoAuth(page);
      const payload = buildSeededV7Progress({ scene: 'BOSS_ARENA', bossPracticeDone: true, maxHp: 500 });
      await page.addInitScript((seed) => {
        localStorage.setItem('taeklink:adventure:cache:v2:tenant-1:person-1', JSON.stringify(seed.v7Progress));
        localStorage.setItem('tk_game_state_v2', JSON.stringify({ screen: seed.screen, adventureSelectedChapterId: 'ch1_dojo' }));
      }, payload);
      await page.goto('/game');
      await expect(page.getByTestId('boss-arena-screen')).toBeVisible();
      // Observe the real engine without changing its input, positions or damage.
      await page.evaluate(async () => {
        const modulePath = '/src/features/game/adventure/boss/BossSimulation.ts';
        const { BossSimulation } = await import(/* @vite-ignore */ modulePath);
        const metrics = { movingShots: 0, movingDamage: 0, movedFrames: 0, movingTime: 0 };
        Object.assign(window, { rangedAttackMetrics: metrics });
        const original = BossSimulation.prototype.step;
        BossSimulation.prototype.step = function(dt: number, input: { moveX: number; moveY: number }) {
          const timer = this.nextBasicShot;
          const x = this.player.x;
          const y = this.player.y;
          const result = original.call(this, dt, input);
          if (Math.hypot(input.moveX, input.moveY) > 0.12) {
            metrics.movingTime += dt;
            if (this.nextBasicShot > timer) metrics.movingShots++;
            metrics.movingDamage += result.hitDamage;
            if (x !== this.player.x || y !== this.player.y) metrics.movedFrames++;
          }
          return result;
        };
      });
      const attack = (await page.getByTestId('boss-basic-attack-btn').boundingBox())!;
      await page.mouse.move(attack.x + attack.width / 2, attack.y + attack.height / 2);
      await page.mouse.down();
      await page.keyboard.down('ArrowUp');
      const waitForMovement = (seconds:number) => page.waitForFunction(t =>
        (window as Window & {rangedAttackMetrics:{movingTime:number}}).rangedAttackMetrics.movingTime>=t, seconds);
      await waitForMovement(0.60);
      let target = 0.60;
      await page.keyboard.up('ArrowUp');
      for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight']) {
        await page.keyboard.down(key);
        await waitForMovement(target += 0.40);
        await page.keyboard.up(key);
      }
      await page.mouse.up();
      const metrics = await page.evaluate(() => (window as unknown as {
        rangedAttackMetrics: { movingShots: number; movingDamage: number; movedFrames: number }
      }).rangedAttackMetrics);
      expect(metrics.movingShots).toBeGreaterThanOrEqual(2);
      expect(metrics.movingDamage).toBeGreaterThan(0);
      expect(metrics.movedFrames).toBeGreaterThan(10);
      await assertNoHorizontalOverflow(page, `${vp.name} moving ranged attack`);
      await page.screenshot({ path: testInfo.outputPath('moving-ranged-attack.png') });
    });
  }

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
      await expect(page.getByTestId('chapter-ch1_dojo')).toBeVisible();
      await expect(page.getByTestId('chapter-ch2_bamboo')).toBeDisabled();
      await expect(page.getByTestId('chapter-ch3_cliff')).toBeDisabled();
      await assertNoHorizontalOverflow(page, `${vp.name} lobby`);

      // Collection (Ultimates + Skins, no card deck)
      await page.getByTestId('lobby-collection-btn').click();
      await expect(page.getByTestId('collection-screen')).toBeVisible();
      await assertNoHorizontalOverflow(page, `${vp.name} collection-ultimates`);
      await page.getByTestId('tab-skins').click();
      await expect(page.getByText('TBot Võ Đường')).toBeVisible();
      await assertNoHorizontalOverflow(page, `${vp.name} collection-skins`);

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

  for (const rejectResult of [false, true]) {
    test('Climbing Upgrade Seal to Boss finish (' + (rejectResult ? 'server rejects' : 'server confirms') + ')', async ({
      page,
    }, testInfo) => {
      test.setTimeout(60000);
      await seedDemoAuth(page);
      if (rejectResult) {
        await page.route('**/boss-attempts/*/finish', route => route.fulfill({
          status: 422,
          json: { type: '/errors/verification-rejected', title: 'Verification Rejected', detail: 'INSUFFICIENT_DAMAGE_FOR_VICTORY', status: 422 },
        }));
      }

      const seededClimb = buildSeededV7Progress({ scene: 'CLIMBING', climbDone: true });
      const offer = {
        offerId: 'responsive-upgrade', source: 'climb_seal', sourceId: 'ch1_seal_1', seed: 12345, selectedId: null,
        options: [
          { id: 'slide', category: 'technique', name: 'Lướt Tolo', description: 'Lướt nhanh để thu hẹp khoảng cách từ xa và áp sát mục tiêu.', currentStacks: 0, maxStacks: 1 },
          { id: 'power', category: 'enhancement', name: 'Tăng sức mạnh', description: 'Tăng sát thương cho các kỹ thuật đang sử dụng.', currentStacks: 0, maxStacks: 3 },
          { id: 'heal', category: 'enhancement', name: 'Hồi phục', description: 'Hồi máu để tiếp tục trận đấu.', currentStacks: 0, maxStacks: 1 },
        ],
      };
      await page.addInitScript(({ payload, pendingOffer }) => {
        if (!localStorage.getItem('tk_game_state_v2')) {
          const progress = { ...payload.v7Progress, activeRun: { ...payload.v7Progress.activeRun, pendingOffer } };
          localStorage.setItem('taeklink:adventure:cache:v2:tenant-1:person-1', JSON.stringify(progress));
          localStorage.setItem('tk_game_state_v2', JSON.stringify({ screen: payload.screen }));
        }
      }, { payload: seededClimb, pendingOffer: offer });

      await page.goto('/game');
      await expect(page.getByTestId('upgrade-modal')).toBeVisible({ timeout: 10000 });
      await page.getByTestId('upgrade-info-0').hover();
      await expect(page.getByTestId('upgrade-detail-0')).toBeVisible();
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
        await assertNoHorizontalOverflow(page, vp.name + ' upgrade detail with large text');
        await page.screenshot({ path: testInfo.outputPath('upgrade-' + vp.name + '.png') });
      }
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
      await page.setViewportSize({ width: 375, height: 812 });
      await page.getByTestId('upgrade-opt-0').click();
      await expect(page.getByTestId('upgrade-modal')).toHaveCount(0);
      // Now test Boss Gate + Ultimate Equip + Boss Practice + Boss Combat + Ultimate CG + Victory
      const seededGate = buildSeededV7Progress({
        scene: 'BOSS_GATE',
        climbDone: true,
        bossPracticeDone: false,
        damageMult: 1.3,
        cadenceMult: 0.92,
        maxHp: 500,
        techniques: ['tolo', 'combo', 'spin', 'side', 'slide', 'shot'],
        enhancements: { power: 3, speed: 3, ki: 6 },
      });
      await page.evaluate((payload) => {
        window.localStorage.setItem('taeklink:adventure:cache:v2:tenant-1:person-1', JSON.stringify(payload.v7Progress));
        window.localStorage.setItem(
          'tk_game_state_v2',
          JSON.stringify({
            screen: payload.screen,
            adventureSelectedChapterId: 'ch1_dojo',
          })
        );
      }, seededGate);

      await page.reload();
      await expect(page.getByTestId('boss-gate-screen')).toBeVisible({ timeout: 10000 });
      await expect(page.getByTestId('gate-ult-cuon360')).toContainText('Đang trang bị');
      await assertNoHorizontalOverflow(page, '375x812 boss-gate');

      // Enter Arena -> starts in Boss Practice mode (FTUE)
      await page.getByTestId('enter-arena-btn').click();
      await expect(page.getByTestId('boss-arena-screen')).toBeVisible();
      await expect(page.getByTestId('boss-practice-banner')).toBeVisible();
      await assertNoHorizontalOverflow(page, '375x812 boss-practice');

      // Skip practice to enter Boss Combat
      await page.getByTestId('boss-practice-skip').click();
      await expect(page.getByTestId('boss-practice-banner')).toHaveCount(0);

      // Move up into optimal melee/mid range (gap ~45-80, not gap 0)
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(1100);
      await page.keyboard.up('KeyW');

      // Stand still to auto-attack until Ultimate button is enabled (KI >= 100)
      const ultBtn = page.getByTestId('boss-ult-btn');
      await expect(ultBtn).toBeVisible({ timeout: 10000 });
      await expect(ultBtn).toBeEnabled({ timeout: 15000 });

      // Move slightly if Ultimate is amber (OUT_OF_RANGE / BLOCKED), then click when READY
      for (let i = 0; i < 6; i++) {
        const isAmber = await ultBtn
          .evaluate((el) => el.className.includes('border-amber-400'))
          .catch(() => true);
        if (!isAmber) break;
        await page.keyboard.down('KeyW');
        await page.waitForTimeout(250);
        await page.keyboard.up('KeyW');
        await page.waitForTimeout(200);
      }

      await ultBtn.click();
      await expect(page.getByTestId('cg-overlay')).toBeVisible({ timeout: 5000 });
      await expect(page.locator('[data-testid="cg-overlay"] :is(video[src="/game/v7/cuon360.mp4"],img[src="/cards/C31_phuong_vu.png"]):visible').first()).toBeVisible();
      await assertNoHorizontalOverflow(page, '375x812 boss-cg');

      // Skip CG -> idempotent resolve
      await page.getByTestId('cg-skip-btn').click();
      await expect(page.getByTestId('cg-overlay')).toHaveCount(0);

      if (rejectResult) {
        await expect(page.getByText('Chưa xác nhận được kết quả trận đấu.', { exact: true })).toBeVisible({ timeout: 20000 });
        await expect(page.getByTestId('victory-modal')).toHaveCount(0);
        for (const vp of VIEWPORTS) {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
          await assertNoHorizontalOverflow(page, vp.name + ' unconfirmed boss result');
          await page.screenshot({ path: testInfo.outputPath('unconfirmed-' + vp.name + '.png') });
        }
        return;
      }

      // Wait for the server-confirmed victory
      await expect(page.getByTestId('victory-modal')).toBeVisible({ timeout: 20000 });
      await assertNoHorizontalOverflow(page, '375x812 boss-victory');

      // Advance to Next Chapter (ch2_bamboo)
      await page.getByTestId('next-chapter-btn').click();
      await expect(page.getByTestId('climbing-screen')).toBeVisible();
      await expect(page.getByTestId('climbing-screen')).toContainText('Chương 2');
    });
  }

  test('Boss verification rejection keeps the finished arena after progress refresh', async ({ page }, testInfo) => {
    const seed = buildSeededV7Progress({ scene: 'BOSS_ARENA', chapterId: 'ch2_bamboo' });
    await seedDemoAuth(page);
    await page.setViewportSize(VIEWPORTS[0]);
    await page.addInitScript(({ v7Progress, screen }) => {
      localStorage.setItem('taeklink:adventure:cache:v2:tenant-1:person-1', JSON.stringify(v7Progress));
      localStorage.setItem('tk_game_state_v2', JSON.stringify({ screen }));
    }, seed);

    let submittedDamage: number | undefined;
    const refreshedAttemptId = '7da915c4-42b2-4f2c-b6b9-2a74e5af43f2';
    await page.route('**/api/v1/game/progress', async (route) => {
      if (submittedDamage === undefined) return route.fallback();
      const run = seed.v7Progress.activeRun;
      await route.fulfill({
        json: {
          ...seed.v7Progress,
          activeRun: {
            ...run,
            activeBossAttemptId: refreshedAttemptId,
            combatStats: run.statSnapshot,
          },
        },
      });
    });
    await page.route('**/boss-attempts/*/finish', async (route) => {
      submittedDamage = route.request().postDataJSON().damageDone;
      await route.fulfill({
        status: 422,
        json: { type: '/errors/verification-rejected', status: 422, detail: 'INSUFFICIENT_DAMAGE_FOR_VICTORY' },
      });
    });

    await page.goto('/game');
    const arena = page.getByTestId('boss-arena-screen');
    await expect(arena).toBeVisible();
    await page.evaluate(async () => {
      const modulePath = '/src/features/game/adventure/boss/BossSimulation.ts';
      const { BossSimulation } = await import(/* @vite-ignore */ modulePath);
      const step = BossSimulation.prototype.step;
      BossSimulation.prototype.step = function (dt: number, input: { moveX: number; moveY: number }) {
        BossSimulation.prototype.step = step;
        this.player.ki = this.ultimateSpec.kiCost;
        const cast = this.castUltimate();
        if (cast) {
          cast.damage = this.boss.maxHp;
          this.resolveUltimate(cast.castId);
        }
        return step.call(this, dt, input);
      };
    });
    await expect(arena.getByRole('heading', { name: 'Chưa xác nhận được kết quả trận đấu.' })).toBeVisible();
    expect(submittedDamage).toBe(640);
    await expect.poll(() => page.evaluate(async () => {
      const storePath = '/src/features/game/state/useGameStore.ts';
      const { useGameStore } = await import(/* @vite-ignore */ storePath);
      return useGameStore.getState().adventureProgress.activeRun?.bossAttemptId;
    })).toBe(refreshedAttemptId);
    await expect(arena.getByText(/P2 · 0\/640/)).toBeVisible();
    await expect(page.getByTestId('victory-modal')).toHaveCount(0);
    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      await page.evaluate(() => { document.documentElement.style.fontSize = '150%'; });
      await assertNoHorizontalOverflow(page, vp.name + ' unconfirmed boss result');
      await page.screenshot({ path: testInfo.outputPath('unconfirmed-' + vp.name + '.png') });
    }
  });

  test('Boss Defeat & Retry resets attempt cleanly', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 320, height: 500 });
    await seedDemoAuth(page);

    const seededDefeat = buildSeededV7Progress({
      scene: 'BOSS_ARENA',
      climbDone: true,
      bossPracticeDone: true,
      maxHp: 5,
      damageMult: 0.9,
      techniques: ['tolo'],
      chapterId: 'ch1_dojo',
    });

    await page.addInitScript((payload) => {
      window.localStorage.setItem('taeklink:adventure:cache:v2:tenant-1:person-1', JSON.stringify(payload.v7Progress));
      window.localStorage.setItem(
        'tk_game_state_v2',
        JSON.stringify({
          screen: payload.screen,
          adventureSelectedChapterId: 'ch1_dojo',
        })
      );
    }, seededDefeat);

    await page.goto('/game');
    await expect(page.getByTestId('boss-arena-screen')).toBeVisible({ timeout: 10000 });
    await assertNoHorizontalOverflow(page, '320x500 boss-arena');

    // Walk toward boss so boss circle/projectile hits player quickly
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1600);
    await page.keyboard.up('KeyW');

    await expect(page.getByTestId('defeat-modal')).toBeVisible({ timeout: 25000 });
    await assertNoHorizontalOverflow(page, '320x500 boss-defeat');

    // Retry resets attempt and hides defeat modal
    await page.getByTestId('retry-boss-btn').click();
    await expect(page.getByTestId('defeat-modal')).toHaveCount(0);
    await expect(page.getByTestId('boss-arena-screen')).toBeVisible();
  });
});
