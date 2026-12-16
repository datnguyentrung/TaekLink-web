import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('D:/ai-receptionist-web/TaekLink-web/public/.temp/phase3-audit/after');
const OUT_DIR_31 = path.resolve('D:/ai-receptionist-web/TaekLink-web/public/.temp/phase3-1/after');
const OUT_DIR_32 = path.resolve('D:/ai-receptionist-web/TaekLink-web/public/.temp/phase3-2');
const OUT_DIR_33A = path.resolve('D:/ai-receptionist-web/TaekLink-web/public/.temp/phase3-3a/after');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR_31, { recursive: true });
fs.mkdirSync(OUT_DIR_32, { recursive: true });
fs.mkdirSync(OUT_DIR_33A, { recursive: true });

const VIEWPORTS = [
  { name: '320x500', width: 320, height: 500 },
  { name: '360x640', width: 360, height: 640 },
  { name: '375x812', width: 375, height: 812 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '1280x800', width: 1280, height: 800 },
] as const;

async function seedDemoAuth(page: Page) {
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
    kiGainMult: 1 + (enhancements.ki ?? 0) * 0.2,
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
    maxHp,
    speedMult: 1.05,
    cadenceMult: opts.cadenceMult ?? 1.0,
    climbRecoverMult: 0.95,
  };
  const v7Progress = {
    schemaVersion: 1,
    tenantId: 'default',
    playerId: 'student-1',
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
      runId: 'audit_run_1',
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
      bossAttemptId: opts.scene === 'BOSS_ARENA' ? 'audit_attempt_1' : null,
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
        ? 'V7_BOSS_GATE'
        : opts.scene === 'BOSS_ARENA'
          ? 'V7_BOSS_ARENA'
          : 'V7_CLIMBING',
  };
}

async function inspectLayout(page: Page, label: string, checkVerticalLobby = false) {
  return page.evaluate(
    ({ label: lbl, checkVert }) => {
      const docOverflowX = document.documentElement.scrollWidth > window.innerWidth + 1;
      const docOverflowY = document.documentElement.scrollHeight > window.innerHeight + 2;
      const innerOverflowX: string[] = [];
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        if (style.overflowX === 'hidden' || style.overflowX === 'clip') continue;
        if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
          innerOverflowX.push(
            `${el.tagName.toLowerCase()}.${(el.className || '').toString().slice(0, 40)}(${el.scrollWidth}>${el.clientWidth})`
          );
          if (innerOverflowX.length >= 6) break;
        }
      }

      const buttons = Array.from(document.querySelectorAll<HTMLElement>('button, [role="button"]')).filter((el) => {
        const s = window.getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });

      const smallTargets: string[] = [];
      const rects = buttons
        .map((el) => {
          let r = el.getBoundingClientRect();
          let top = r.top;
          let bottom = r.bottom;
          let left = r.left;
          let right = r.right;
          let p = el.parentElement;
          while (p) {
            const ps = window.getComputedStyle(p);
            if (ps.overflowY === 'auto' || ps.overflowY === 'scroll' || ps.overflowY === 'hidden') {
              const pr = p.getBoundingClientRect();
              top = Math.max(top, pr.top);
              bottom = Math.min(bottom, pr.bottom);
              left = Math.max(left, pr.left);
              right = Math.min(right, pr.right);
            }
            p = p.parentElement;
          }
          const visibleW = Math.max(0, right - left);
          const visibleH = Math.max(0, bottom - top);
          const id = el.dataset.testid || el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 24) || el.tagName;
          if (visibleW > 0 && visibleH > 0 && (r.width < 40 || r.height < 40)) {
            smallTargets.push(`${id}(${Math.round(r.width)}x${Math.round(r.height)})`);
          }
          return { id, r: { top, bottom, left, right, width: visibleW, height: visibleH } };
        })
        .filter((item) => item.r.width > 0 && item.r.height > 0);

      const overlaps: string[] = [];
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i].r;
          const b = rects[j].r;
          const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          if (ox > 4 && oy > 4) {
            overlaps.push(`${rects[i].id} <-> ${rects[j].id}`);
            if (overlaps.length >= 6) break;
          }
        }
        if (overlaps.length >= 6) break;
      }

      return {
        label: lbl,
        docOverflowX,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        docOverflowY: checkVert ? docOverflowY : false,
        scrollH: document.documentElement.scrollHeight,
        innerH: window.innerHeight,
        innerOverflowX,
        smallTargets: smallTargets.slice(0, 10),
        overlaps,
      };
    },
    { label, checkVert: checkVerticalLobby }
  );
}

async function measureRafFps(page: Page, perfKey: 'climbing' | 'boss', durationMs = 1500) {
  return page.evaluate(
    ({ key, dur }) =>
      new Promise<{
        raf: { fps: number; p95Ms: number; avgMs: number; samples: number };
        tkV7Perf: unknown;
      }>((resolve) => {
        const deltas: number[] = [];
        let last = performance.now();
        const start = last;
        function tick(now: number) {
          const dt = now - last;
          last = now;
          if (dt > 0 && dt < 500) deltas.push(dt);
          if (now - start >= dur) {
            const sorted = [...deltas].sort((a, b) => a - b);
            const avg = deltas.reduce((s, v) => s + v, 0) / Math.max(1, deltas.length);
            const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
            const win = window as unknown as {
              __tkV7Perf?: Record<string, { getStats?: () => unknown }>;
            };
            const tkV7Perf = win.__tkV7Perf?.[key]?.getStats?.() ?? null;
            resolve({
              raf: {
                fps: Math.round((1000 / Math.max(1, avg)) * 10) / 10,
                p95Ms: Math.round(p95 * 10) / 10,
                avgMs: Math.round(avg * 10) / 10,
                samples: deltas.length,
              },
              tkV7Perf,
            });
            return;
          }
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      }),
    { key: perfKey, dur: durationMs }
  );
}

test.describe('Phase 3A Baseline Gameplay Audit', () => {
  test('Full 6-viewport layout audit + FPS telemetry + BEFORE screenshots', async ({ page }) => {
    test.setTimeout(150000);
    const report: Record<string, unknown> = {
      viewports: [] as unknown[],
      fps: {} as Record<string, unknown>,
      journey: {} as Record<string, unknown>,
      screenshots: [] as string[],
      consoleErrors: [] as string[],
      pageErrors: [] as string[],
    };

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        (report.consoleErrors as string[]).push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      (report.pageErrors as string[]).push(err.message);
    });

    await seedDemoAuth(page);

    // 1. Lobby across all 6 viewports
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/game');
      await expect(page.getByTestId('v7-lobby')).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(250);
      const res = await inspectLayout(page, `lobby-${vp.name}`, true);
      (report.viewports as unknown[]).push(res);

      if (vp.name === '320x500' || vp.name === '375x812' || vp.name === '1280x800') {
        const file = path.join(OUT_DIR, `lobby-${vp.name}.png`);
        await page.screenshot({ path: file });
        (report.screenshots as string[]).push(`public/.temp/phase3-audit/after/lobby-${vp.name}.png`);
      }
    }

    // 2. Sub-screens on 375x812: Daily Missions, Quiz, Physical Profile
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/game');
    await expect(page.getByTestId('v7-lobby')).toBeVisible();

    await page.getByRole('button', { name: 'Nhiệm vụ', exact: true }).click();
    await expect(page.getByTestId('missions-screen')).toBeVisible();
    (report.viewports as unknown[]).push(await inspectLayout(page, 'daily-missions-375x812'));

    await page.getByRole('button', { name: /Thực hiện Vận động nhẹ/i }).click();
    await page.getByRole('button', { name: /Quiz/i }).first().click();
    await expect(page.getByTestId('quiz-screen')).toBeVisible();
    (report.viewports as unknown[]).push(await inspectLayout(page, 'quiz-375x812'));
    await page.getByRole('button', { name: 'Quay lại' }).click();

    await page.getByRole('button', { name: 'Thể chất', exact: true }).click();
    await expect(page.getByTestId('commander-screen')).toBeVisible();
    (report.viewports as unknown[]).push(await inspectLayout(page, 'physical-profile-375x812'));
    await page.getByRole('button', { name: 'Võ đường' }).click();
    await expect(page.getByTestId('v7-lobby')).toBeVisible();

    // 3. Climbing Tutorial -> Climbing + FPS measurement
    await page.getByTestId('v7-play-cta').click();
    await expect(page.getByTestId('v7-climbing-screen')).toBeVisible();
    (report.viewports as unknown[]).push(await inspectLayout(page, 'climbing-ftue-375x812'));
    await page.getByTestId('v7-climb-tutorial-skip').click();
    await page.waitForTimeout(250);
    (report.viewports as unknown[]).push(await inspectLayout(page, 'climbing-375x812'));

    const climbShot = path.join(OUT_DIR, 'climbing-375x812.png');
    await page.screenshot({ path: climbShot });
    (report.screenshots as string[]).push('public/.temp/phase3-audit/after/climbing-375x812.png');
    await page.screenshot({ path: path.join(OUT_DIR_32, 'climbing-seal-375x812.png') });
    (report.screenshots as string[]).push('public/.temp/phase3-2/climbing-seal-375x812.png');

    (report.fps as Record<string, unknown>).climbing_375x812 = await measureRafFps(page, 'climbing', 1500);

    // Check climbing layout on 320x500 and 1280x800
    await page.setViewportSize({ width: 320, height: 500 });
    (report.viewports as unknown[]).push(await inspectLayout(page, 'climbing-320x500'));
    await page.setViewportSize({ width: 1280, height: 800 });
    (report.viewports as unknown[]).push(await inspectLayout(page, 'climbing-1280x800'));

    // 4. Upgrade Seal test (seeded climbing at ch1_p1 -> jump left to ch1_p2)
    await page.setViewportSize({ width: 375, height: 812 });
    const seededClimb = buildSeededV7Progress({
      scene: 'CLIMBING',
      climbDone: true,
      playerX: 205,
      playerY: -115,
    });
    await page.evaluate((payload) => {
      window.localStorage.setItem('taeklink:v7:progress:v1:default:student-1', JSON.stringify(payload.v7Progress));
      window.localStorage.setItem(
        'tk_game_state_v2',
        JSON.stringify({ screen: payload.screen, v7SelectedChapterId: 'ch1_dojo' })
      );
    }, seededClimb);
    await page.reload();
    await expect(page.getByTestId('v7-climbing-screen')).toBeVisible({ timeout: 10000 });
    await page.keyboard.down('ArrowLeft');
    await page.keyboard.down('Space');
    await page.waitForTimeout(520);
    await page.keyboard.up('Space');
    await page.waitForTimeout(250);
    await page.keyboard.up('ArrowLeft');
    const modalVisible = await page
      .getByTestId('v7-upgrade-modal')
      .isVisible({ timeout: 4000 })
      .catch(() => false);
    (report.journey as Record<string, unknown>).upgradeSealTriggered = modalVisible;
    if (modalVisible) {
      const modalText = await page.getByTestId('v7-upgrade-modal').innerText();
      expect(modalText).toMatch(/DMG/i);
      (report.viewports as unknown[]).push(await inspectLayout(page, 'upgrade-seal-375x812'));
      await page.screenshot({ path: path.join(OUT_DIR_31, 'upgrade-modal-375x812.png') });
      await page.screenshot({ path: path.join(OUT_DIR_33A, 'upgrade-modal-375x812.png') });
      (report.screenshots as string[]).push('public/.temp/phase3-3a/after/upgrade-modal-375x812.png');
      await page.getByTestId('v7-upgrade-opt-0').click();
      await expect(page.getByTestId('v7-upgrade-modal')).toHaveCount(0);
    }

    // 5. Boss Gate + Ultimate Equip + Boss Practice + Boss Combat (multiple techniques + Ultimate CG + Victory)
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
      window.localStorage.setItem('taeklink:v7:progress:v1:default:student-1', JSON.stringify(payload.v7Progress));
      window.localStorage.setItem(
        'tk_game_state_v2',
        JSON.stringify({ screen: payload.screen, v7SelectedChapterId: 'ch1_dojo' })
      );
    }, seededGate);
    await page.reload();
    await expect(page.getByTestId('v7-boss-gate-screen')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('v7-gate-ult-cuon360')).toContainText('Đang trang bị');
    await page.waitForTimeout(200);
    (report.viewports as unknown[]).push(await inspectLayout(page, 'boss-gate-375x812'));
    const gateShot = path.join(OUT_DIR, 'boss-gate-375x812.png');
    await page.screenshot({ path: gateShot });
    (report.screenshots as string[]).push('public/.temp/phase3-audit/after/boss-gate-375x812.png');

    // Boss Practice
    await page.getByTestId('v7-enter-arena-btn').click();
    await expect(page.getByTestId('v7-boss-arena-screen')).toBeVisible();
    await expect(page.getByTestId('v7-boss-practice-banner')).toBeVisible();
    (report.viewports as unknown[]).push(await inspectLayout(page, 'boss-practice-375x812'));
    await page.getByTestId('v7-boss-practice-skip').click();
    await expect(page.getByTestId('v7-boss-practice-banner')).toHaveCount(0);

    // Boss Combat + Phase 3.3A HUD check across all 6 viewports + FPS measurement
    await expect(page.getByTestId('v7-combat-skill-hud')).toBeVisible();
    const ultCheckBtn = page.getByTestId('v7-boss-ult-btn');
    await expect(ultCheckBtn).toBeVisible();
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(120);
      (report.viewports as unknown[]).push(await inspectLayout(page, `boss-arena-${vp.name}`));
      const ultRect = await ultCheckBtn.boundingBox();
      expect(ultRect, `ultBtn boundingBox at ${vp.name}`).toBeTruthy();
      if (ultRect) {
        expect(ultRect.width, `ultBtn width >= 60 at ${vp.name}`).toBeGreaterThanOrEqual(60);
        expect(ultRect.height, `ultBtn height >= 60 at ${vp.name}`).toBeGreaterThanOrEqual(60);
        expect(ultRect.x, `ultBtn left >= 0 at ${vp.name}`).toBeGreaterThanOrEqual(0);
        expect(ultRect.y, `ultBtn top >= 0 at ${vp.name}`).toBeGreaterThanOrEqual(0);
        expect(ultRect.x + ultRect.width, `ultBtn right <= ${vp.width}`).toBeLessThanOrEqual(vp.width + 1);
        expect(ultRect.y + ultRect.height, `ultBtn bottom <= ${vp.height}`).toBeLessThanOrEqual(vp.height + 1);
      }
      if (vp.name === '320x500' || vp.name === '375x812') {
        await page.screenshot({ path: path.join(OUT_DIR_31, `boss-arena-${vp.name}.png`) });
        await page.screenshot({ path: path.join(OUT_DIR_33A, `boss-arena-${vp.name}.png`) });
        (report.screenshots as string[]).push(`public/.temp/phase3-3a/after/boss-arena-${vp.name}.png`);
      }
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(150);
    const arenaShot = path.join(OUT_DIR, 'boss-arena-375x812.png');
    await page.screenshot({ path: arenaShot });
    (report.screenshots as string[]).push('public/.temp/phase3-audit/after/boss-arena-375x812.png');
    await page.screenshot({ path: path.join(OUT_DIR_32, 'boss-arena-ch1_dojo-375x812.png') });
    (report.screenshots as string[]).push('public/.temp/phase3-2/boss-arena-ch1_dojo-375x812.png');

    (report.fps as Record<string, unknown>).boss_arena_375x812 = await measureRafFps(page, 'boss', 1500);

    // Move into melee/mid range & trigger Ultimate CG + Victory Sequence
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1100);
    await page.keyboard.up('KeyW');
    const ultBtn = page.getByTestId('v7-boss-ult-btn');
    await expect(ultBtn).toBeVisible({ timeout: 10000 });
    await expect(ultBtn).toBeEnabled({ timeout: 15000 });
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
    await expect(page.getByTestId('v7-cg-overlay')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(OUT_DIR_33A, 'ultimate-cutin-375x812.png') });
    (report.screenshots as string[]).push('public/.temp/phase3-3a/after/ultimate-cutin-375x812.png');
    (report.viewports as unknown[]).push(await inspectLayout(page, 'boss-cg-375x812'));
    await page.getByTestId('v7-cg-skip-btn').click();
    await expect(page.getByTestId('v7-victory-modal')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR_31, 'victory-375x812.png') });
    await page.screenshot({ path: path.join(OUT_DIR_33A, 'victory-375x812.png') });
    (report.screenshots as string[]).push('public/.temp/phase3-3a/after/victory-375x812.png');
    const skipVictoryBtn = page.getByTestId('v7-victory-skip-btn');
    if (await skipVictoryBtn.isVisible().catch(() => false)) {
      await skipVictoryBtn.click();
    }
    await expect(page.getByTestId('v7-next-chapter-btn')).toBeVisible({ timeout: 5000 });
    (report.viewports as unknown[]).push(await inspectLayout(page, 'boss-victory-375x812'));
    (report.journey as Record<string, unknown>).victoryReached = true;

    // 6. Boss Defeat on 320x500
    await page.setViewportSize({ width: 320, height: 500 });
    const seededDefeat = buildSeededV7Progress({
      scene: 'BOSS_ARENA',
      climbDone: true,
      bossPracticeDone: true,
      maxHp: 5,
      damageMult: 0.9,
      techniques: ['tolo'],
    });
    await page.evaluate((payload) => {
      window.localStorage.setItem('taeklink:v7:progress:v1:default:student-1', JSON.stringify(payload.v7Progress));
      window.localStorage.setItem(
        'tk_game_state_v2',
        JSON.stringify({ screen: payload.screen, v7SelectedChapterId: 'ch1_dojo' })
      );
    }, seededDefeat);
    await page.reload();
    await expect(page.getByTestId('v7-boss-arena-screen')).toBeVisible({ timeout: 10000 });
    (report.viewports as unknown[]).push(await inspectLayout(page, 'boss-arena-320x500'));
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1600);
    await page.keyboard.up('KeyW');
    await expect(page.getByTestId('v7-defeat-modal')).toBeVisible({ timeout: 25000 });
    (report.viewports as unknown[]).push(await inspectLayout(page, 'boss-defeat-320x500'));
    (report.journey as Record<string, unknown>).defeatReached = true;

    // 7. Phase 3.2: Chapter 2 (Bamboo Cluster) & Chapter 3 (Cliff Boulder) Boss Arenas at 375x812
    await page.setViewportSize({ width: 375, height: 812 });
    for (const chId of ['ch2_bamboo', 'ch3_cliff'] as const) {
      const seededCh = buildSeededV7Progress({
        scene: 'BOSS_ARENA',
        climbDone: true,
        bossPracticeDone: true,
        chapterId: chId,
      });
      await page.evaluate(
        ({ payload, chapterId }) => {
          window.localStorage.setItem(
            'taeklink:v7:progress:v1:default:student-1',
            JSON.stringify(payload.v7Progress)
          );
          window.localStorage.setItem(
            'tk_game_state_v2',
            JSON.stringify({ screen: payload.screen, v7SelectedChapterId: chapterId })
          );
        },
        { payload: seededCh, chapterId: chId }
      );
      await page.reload();
      await expect(page.getByTestId('v7-boss-arena-screen')).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(350);
      (report.viewports as unknown[]).push(await inspectLayout(page, `boss-arena-${chId}-375x812`));
      await page.screenshot({ path: path.join(OUT_DIR_32, `boss-arena-${chId}-375x812.png`) });
      (report.screenshots as string[]).push(`public/.temp/phase3-2/boss-arena-${chId}-375x812.png`);
    }

    expect(report.consoleErrors, 'Zero console errors').toEqual([]);
    expect(report.pageErrors, 'Zero page errors').toEqual([]);

    console.log('=== PHASE3_AUDIT_JSON_START ===');
    console.log(JSON.stringify(report, null, 2));
    console.log('=== PHASE3_AUDIT_JSON_END ===');

    // Assert P0/P1 resolutions from Phase 3A audit
    const viewportsList = report.viewports as Array<{
      label: string;
      docOverflowX: boolean;
      innerOverflowX: string[];
      overlaps: string[];
      smallTargets: string[];
    }>;
    for (const vpRes of viewportsList) {
      expect(vpRes.docOverflowX, `${vpRes.label} docOverflowX`).toBe(false);
      expect(vpRes.innerOverflowX, `${vpRes.label} innerOverflowX`).toEqual([]);
    }
    const missionsRes = viewportsList.find((v) => v.label === 'daily-missions-375x812');
    expect(missionsRes?.overlaps, 'Daily Missions CTA must not overlap GameDock').toEqual([]);

    const lobby375 = viewportsList.find((v) => v.label === 'lobby-375x812');
    expect(
      lobby375?.smallTargets.some((t) => t.startsWith('v7-lobby-collection-btn')),
      'v7-lobby-collection-btn must be >= 40px'
    ).toBe(false);

    const climb375 = viewportsList.find((v) => v.label === 'climbing-375x812');
    expect(
      climb375?.smallTargets.some((t) => t.startsWith('v7-climb-music-btn') || t.startsWith('v7-climb-pause-btn')),
      'v7-climb-music-btn and v7-climb-pause-btn must be >= 40px'
    ).toBe(false);

    const fpsMap = report.fps as {
      climbing_375x812?: { tkV7Perf?: { fps?: number } | null };
      boss_arena_375x812?: { tkV7Perf?: { fps?: number } | null };
    };
    expect(fpsMap.climbing_375x812?.tkV7Perf).toBeTruthy();
    expect(fpsMap.boss_arena_375x812?.tkV7Perf).toBeTruthy();
  });
});
