import { expect, test, type Page } from '@playwright/test';

async function openGame(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('taeklink.web.auth.tokens', JSON.stringify({ accessToken: 'demo', refreshToken: 'demo', isDemo: true }));
    const tenant = { tenantId: 't1', name: 'Test', path: 'van-quan' };
    const context = { contextId: 'c1', displayName: 'Test', role: 'STUDENT' };
    localStorage.setItem('taeklink.web.auth.snapshot', JSON.stringify({
      user: { id: 'u1', phoneNumber: '0900000000' }, activeTenant: tenant, availableTenants: [tenant],
      activeContext: context, availableContexts: [context], requiresTenantSelection: false, requiresContextSelection: false,
    }));
  });
  await page.goto('/game');
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('v7-lobby')).toBeVisible();
}

async function noOverflow(page: Page) {
  const offenders = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')]
    .filter(el => el.clientWidth > 0 && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
      && el.scrollWidth > el.clientWidth + 1)
    .map(el => `${el.tagName}.${el.className}: ${el.scrollWidth}/${el.clientWidth}`));
  expect(offenders).toEqual([]);
  const outsideControls = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, input, select')]
    .filter(el => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && getComputedStyle(el).visibility !== 'hidden' &&
        (rect.left < -1 || rect.right > innerWidth + 1);
    }).map(el => el.textContent));
  expect(outsideControls).toEqual([]);
}

for (const [width, height] of [[320, 500], [375, 812], [430, 800]]) {
  test(`jump stays centered and swipe-up cancels safely at ${width}x${height}`, async ({ browser }, info) => {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.addInitScript(({ width }) => {
      const pulses: number[] = [];
      Object.assign(window, { jumpTestPulses: pulses });
      Object.defineProperty(navigator, 'vibrate', { configurable: true, value: width === 375 ? undefined : (duration: number) => {
        pulses.push(duration);
        if (width === 430) throw new Error('Vibration blocked');
        return true;
      } });
    }, { width });
    const pulses = () => page.evaluate(() => Reflect.get(window, 'jumpTestPulses') as number[]);
    await openGame(page);
    // Observe the real engine through its public snapshot interface.
    await page.evaluate(async () => {
      const path = '/src/features/game/v7/climbing/ClimbingEngine.ts';
      const { ClimbingEngine } = await import(path);
      const snapshot = ClimbingEngine.prototype.getSnapshot;
      ClimbingEngine.prototype.getSnapshot = function () {
        const current = snapshot.call(this);
        Object.assign(window, { jumpTestSnapshot: current });
        return current;
      };
    });
    const snapshot = () => page.evaluate(() => Reflect.get(window, 'jumpTestSnapshot') as {
      chargePower: number; grounded: boolean; heightPx: number;
    });
    await page.getByTestId('v7-play-cta').click();
    await page.getByTestId('v7-climb-tutorial-skip').click();
    const jump = page.getByTestId('v7-ctrl-jump');
    const zone = page.locator('.v7-jump-cancel-zone');
    const cue = page.locator('.v7-jump-swipe-cue');
    const box = (await jump.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const baseline = (await snapshot()).heightPx;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(cue).toBeVisible();
    await expect(zone).toHaveCount(0);
    await expect.poll(async () => (await snapshot()).chargePower).toBeGreaterThan(0.2);
    const held = (await jump.boundingBox())!;
    expect(Math.abs(held.x + held.width / 2 - x)).toBeLessThan(1);
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath('jump-held-centered.png') });
    await page.mouse.move(x, y - 24, { steps: 4 });
    await expect(zone).toContainText('Kéo lên');
    await page.mouse.move(x, y - 80, { steps: 4 });
    await expect(zone).toHaveCount(0);
    await expect(jump).not.toHaveClass(/--active/);
    expect(await pulses()).toEqual(width === 375 ? [] : [20]);
    await expect(jump).toContainText('Nhảy');
    await expect.poll(async () => (await jump.boundingBox())?.width).toBe(box.width);
    await expect(jump).toHaveAttribute('aria-pressed', 'false');
    expect(await snapshot()).toMatchObject({ grounded: true, chargePower: 0, heightPx: baseline });
    // Hold in the cancel zone, then move back without lifting: cancellation stays latched.
    await page.waitForTimeout(350);
    expect(await snapshot()).toMatchObject({ grounded: true, chargePower: 0, heightPx: baseline });
    await page.mouse.move(x, y);
    await jump.dispatchEvent('pointerdown', { pointerId: 99, button: 0, clientX: x, clientY: y });
    await page.waitForTimeout(350);
    await expect(zone).toHaveCount(0);
    await expect(jump).toContainText('Nhảy');
    await expect(cue).toHaveCount(0);
    expect(await snapshot()).toMatchObject({ grounded: true, chargePower: 0, heightPx: baseline });
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath('jump-cancel-ready.png') });
    await page.mouse.up();
    await expect(jump).toHaveAttribute('aria-pressed', 'false');
    await expect(zone).toHaveCount(0);
    await page.waitForTimeout(200);
    expect(await snapshot()).toMatchObject({ grounded: true, chargePower: 0, heightPx: baseline });
    expect(await pulses()).toEqual(width === 375 ? [] : [20]);

    // A fresh press charges again. Moving back before crossing the threshold still permits jumping.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await jump.dispatchEvent('pointerup', { pointerId: 99, clientX: x, clientY: y });
    await expect(jump).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await snapshot()).chargePower).toBeGreaterThan(0.1);
    await page.mouse.move(x, y - 24);
    await expect(zone).toContainText('Kéo lên');
    await page.mouse.move(x, y);
    await expect(zone).toHaveCount(0);
    await page.mouse.up();
    await expect.poll(async () => (await snapshot()).grounded).toBe(false);
    await expect.poll(async () => (await snapshot()).grounded).toBe(true);

    // OS cancellation and lost capture discard charge rather than launching it.
    for (const event of ['pointercancel', 'lostpointercapture']) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await expect.poll(async () => (await snapshot()).chargePower).toBeGreaterThan(0.1);
      await jump.dispatchEvent(event, { pointerId: 1, clientX: x, clientY: y });
      await page.mouse.up();
      await expect(jump).toHaveAttribute('aria-pressed', 'false');
      await page.waitForTimeout(100);
      expect(await snapshot()).toMatchObject({ grounded: true, chargePower: 0 });
    }

    // Exercise an actual touch gesture and larger text, not only mouse events.
    expect(await pulses()).toEqual(width === 375 ? [] : [20]);
    await page.evaluate(() => { document.documentElement.style.fontSize = '20px'; });
    const touch = await context.newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await expect(jump).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await snapshot()).chargePower).toBeGreaterThan(0.1);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 80 }] });
    await expect(zone).toHaveCount(0);
    await expect(jump).toContainText('Nhảy');
    await expect(jump).toHaveAttribute('aria-pressed', 'false');
    expect(await snapshot()).toMatchObject({ grounded: true, chargePower: 0 });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await page.waitForTimeout(300);
    expect(await snapshot()).toMatchObject({ grounded: true, chargePower: 0 });
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath('jump-touch-cancel-large-text.png') });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await pulses()).toEqual(width === 375 ? [] : [20, 20]);
    await expect(jump).toHaveAttribute('aria-pressed', 'false');
    expect(await snapshot()).toMatchObject({ grounded: true, chargePower: 0 });
    await touch.detach();
    if (width === 375) {
      await jump.focus();
      await page.keyboard.down('Space');
      await expect.poll(async () => (await snapshot()).chargePower).toBeGreaterThan(0.1);
      await page.keyboard.press('Escape');
      await page.keyboard.up('Space');
      expect(await snapshot()).toMatchObject({ grounded: true, chargePower: 0 });
      await expect(jump).toHaveAttribute('aria-pressed', 'false');
      await page.mouse.move(x, y);
      await page.mouse.down();
      await expect.poll(async () => (await snapshot()).chargePower).toBeGreaterThan(0.1);
      await page.getByTestId('v7-climb-pause-btn').evaluate(el => (el as HTMLButtonElement).click());
      await page.mouse.up();
      await expect(page.getByTestId('v7-pause-overlay')).toBeVisible();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await expect(jump).toHaveAttribute('aria-pressed', 'false');
      expect(await snapshot()).toMatchObject({ grounded: true, chargePower: 0 });
    }
    await context.close();
  });
}

for (const [width, height] of [[320, 500], [375, 812], [430, 800]]) {
  test(`selection, hold, fullscreen and responsive game at ${width}x${height}`, async ({ browser }, info) => {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36' });
    const page = await context.newPage();
    await openGame(page);
    await expect(page.getByRole('button', { name: 'Toàn màn hình', exact: true })).toBeVisible();
    await noOverflow(page);
    await page.getByTestId('v7-lobby-collection-btn').click();
    await expect(page.getByTestId('v7-collection-screen')).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath('collection.png') });
    await page.getByRole('button', { name: 'Võ đường', exact: true }).click();
    await page.getByTestId('v7-play-cta').click();
    await expect(page.getByTestId('v7-climbing-screen')).toBeVisible();
    await page.getByTestId('v7-climb-tutorial-skip').click();
    const music = page.getByTestId('v7-climb-music-btn');
    expect(await music.evaluate(el => ({
      select: getComputedStyle(el).userSelect,
      callout: getComputedStyle(el).getPropertyValue('-webkit-touch-callout'),
      contextBlocked: !el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
      selectBlocked: !el.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })),
      copyBlocked: !el.dispatchEvent(new Event('copy', { bubbles: true, cancelable: true })),
    }))).toMatchObject({ select: 'none', contextBlocked: true, selectBlocked: true, copyBlocked: true });
    await music.click({ clickCount: 3 });
    await page.keyboard.press('ControlOrMeta+a');
    expect(await page.evaluate(() => getSelection()?.toString())).toBe('');
    const jump = page.getByTestId('v7-ctrl-jump');
    const box = (await jump.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(jump).toHaveClass(/v7-floating-jump-btn--active/);
    await page.waitForTimeout(650);
    await page.mouse.up();
    await expect(jump).not.toHaveClass(/v7-floating-jump-btn--active/);
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath('climbing.png') });
    await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
    await expect(page.getByRole('dialog', { name: 'Chơi toàn màn hình' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Thoát toàn màn hình', exact: true })).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath('fullscreen.png') });
    await page.getByRole('button', { name: 'Thoát toàn màn hình', exact: true }).click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
    await page.getByTestId('v7-climb-pause-btn').click();
    await noOverflow(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = '20px'; });
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath('pause-large-text.png') });
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await page.evaluate(async () => {
      const storePath = '/src/features/game/state/useGameStore.ts';
      const { useGameStore } = await import(storePath);
      useGameStore.getState().v7TriggerClimbSeal('ch1_seal_1');
    });
    await expect(page.getByTestId('v7-upgrade-modal')).toBeVisible();
    // Stress long descriptions while inspecting all containers, including clipped ones.
    await page.getByTestId('v7-upgrade-opt-0').locator('p').evaluate(el => {
      el.textContent += ' Kỹ thuật liên hoàn nhiều đòn với mô tả dài để kiểm tra khả năng xuống dòng trên màn hình nhỏ.';
    });
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath('upgrade-large-text.png') });
    await page.getByTestId('v7-upgrade-opt-0').click();
    await page.evaluate(async () => {
      const storePath = '/src/features/game/state/useGameStore.ts';
      const { useGameStore } = await import(storePath);
      useGameStore.getState().v7StartBossAttempt({ practice: true });
    });
    await expect(page.getByTestId('v7-boss-arena-screen')).toBeVisible();
    const arena = page.locator('canvas');
    const bounds = (await arena.boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * 0.75, bounds.y + bounds.height * 0.4, { steps: 8 });
    await page.mouse.up();
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath('boss-drag-large-text.png') });
    await context.close();
  });
}

for (const [width, height] of [[320, 500], [375, 812], [430, 800]]) {
test(`iOS fullscreen guide opens immediately and stays centered at ${width}x${height}`, async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1' });
  const page = await context.newPage();
  await page.addInitScript(() => { Object.defineProperty(document, 'fullscreenEnabled', { value: false }); });
  await openGame(page);
  if (width === 375) await page.emulateMedia({ reducedMotion: 'no-preference' });
  const button = page.getByRole('button', { name: 'Toàn màn hình', exact: true });
  await page.evaluate(() => window.scrollTo(0, 72));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(72);
  const background = () => page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>('.game-shell')!;
    const main = shell.querySelector('main')!;
    const rect = shell.getBoundingClientRect();
    return {
      scrollY, scrollHeight: document.scrollingElement!.scrollHeight,
      shell: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      mainScroll: main.scrollTop, filter: getComputedStyle(shell).filter,
      transform: getComputedStyle(shell).transform,
    };
  });
  const before = await background();
  // Inspect synchronously in the click task: no timer, scroll or fullscreen request.
  expect(await button.evaluate(el => {
    const before = scrollY;
    (el as HTMLButtonElement).click();
    return { scrollUnchanged: scrollY === before };
  })).toEqual({ scrollUnchanged: true });
  const guide = page.getByRole('dialog', { name: 'Chơi toàn màn hình' });
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('Thêm vào Màn hình chính');
  await expect(guide.getByRole('region', { name: 'Ẩn tạm thanh địa chỉ' })).toContainText('vuốt nhẹ lên');
  await expect(guide.getByRole('region', { name: 'Mở ứng dụng PWA' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await page.waitForTimeout(350);
  expect(await background()).toEqual(before);
  expect(await guide.evaluate(el => ({ background: getComputedStyle(el).backgroundColor, blur: getComputedStyle(el).backdropFilter })))
    .toEqual({ background: 'rgba(0, 0, 0, 0)', blur: 'none' });
  expect(await guide.evaluate(el => getComputedStyle(el.parentElement!).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  const panel = page.locator('.rpg-ios-fullscreen-guide');
  expect(await panel.evaluate(el => getComputedStyle(el).animationName)).toBe(width === 375 ? 'rpgFullscreenReveal' : 'none');
  const bounds = (await panel.boundingBox())!;
  expect(Math.abs(bounds.x + bounds.width / 2 - width / 2)).toBeLessThan(2);
  expect(Math.abs(bounds.y + bounds.height / 2 - height / 2)).toBeLessThan(2);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await noOverflow(page);
  await page.screenshot({ path: info.outputPath('iphone-fullscreen-guide.png') });
  await page.mouse.move(3, 3);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(150);
  expect(await background()).toEqual(before);
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 3, y: height - 40 }] });
  for (let y = height - 60; y > height - 160; y -= 20) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 3, y }] });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
  expect(await background()).toEqual(before);
  const body = panel.locator('.rpg-sheet-body');
  await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await noOverflow(page);
  expect(await background()).toEqual(before);
  await page.screenshot({ path: info.outputPath('iphone-guide-pwa.png') });
  const doneBounds = (await page.getByRole('button', { name: 'Đã hiểu, quay lại game' }).boundingBox())!;
  expect(doneBounds.y + doneBounds.height).toBeLessThanOrEqual(height - 16);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Đã hiểu, quay lại game' }).click();
  await expect(guide).toHaveCount(0);
  expect(await background()).toEqual(before);
  await button.click();
  await page.keyboard.press('Escape');
  await expect(guide).toHaveCount(0);
  await page.getByTestId('v7-play-cta').click();
  await expect(page.getByTestId('v7-climbing-screen')).toBeVisible();
  await page.getByTestId('v7-climb-tutorial-skip').click();
  await page.evaluate(() => { document.documentElement.style.fontSize = '20px'; });
  await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).click();
  await expect(guide).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: info.outputPath('iphone-climbing-guide-large-text.png') });
  await page.getByRole('button', { name: 'Đóng', exact: true }).click();
  await page.evaluate(async () => {
    const routerPath = '/src/routes/router.tsx';
    const { appRouter } = await import(routerPath);
    await appRouter.navigate('/login');
  });
  await expect(page.getByTestId('v7-lobby')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/tk-game-immersive/);
  await expect(page.locator('link[rel="manifest"][href="/game.webmanifest"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })))).toBe(true);
  await context.close();
});
}

test('Android fullscreen rejection does not open iOS instructions', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36' });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: true });
    Element.prototype.requestFullscreen = async () => { throw new Error('Browser rejected fullscreen'); };
  });
  await openGame(page);
  await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Chơi toàn màn hình' })).toHaveCount(0);
  await context.close();
});
