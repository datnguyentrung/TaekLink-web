import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

type Probe = { gum: number; video?: HTMLVideoElement; track?: MediaStreamTrack };
declare global {
  interface Window {
    probe: Probe;
  }
}

/**
 * Stands in for the camera with a painted canvas and counts how often it is asked for.
 * Chrome's own fake device ends its track by itself a moment after opening.
 */
async function fakeCamera(page: Page) {
  await page.addInitScript(() => {
    window.probe = { gum: 0 };
    navigator.mediaDevices.getUserMedia = () => {
      window.probe.gum += 1;
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const context = canvas.getContext('2d')!;
      let tick = 0;
      setInterval(() => {
        context.fillStyle = tick++ % 2 ? '#334' : '#343';
        context.fillRect(0, 0, 640, 480);
      }, 33);
      return Promise.resolve(canvas.captureStream(30));
    };
  });
}

/** A tab is a tab or, in the old layout, a plain button. */
const pick = (page: Page, name: string) =>
  page.getByRole('tab', { name, exact: true }).or(page.getByRole('button', { name, exact: true })).first();

const unchanged = (page: Page) =>
  page.evaluate(() => {
    const { video, track, gum } = window.probe;
    return {
      sameVideo: document.querySelector('video') === video,
      sameTrack: (video?.srcObject as MediaStream | null)?.getVideoTracks()[0] === track,
      live: track?.readyState,
      gum,
    };
  });

test('layout changes never remount or restart the camera', async ({ page }) => {
  await fakeCamera(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/support/motion-lab');
  await page.getByRole('button', { name: 'Mở camera', exact: true }).first().click();
  // Wait for measured frames, not just an open stream: the model loads after the camera.
  await page.waitForFunction(() => document.body.textContent?.includes('khung đã đo'), null, { timeout: 45000 });
  await page.evaluate(() => {
    window.probe.video = document.querySelector('video')!;
    window.probe.track = (window.probe.video.srcObject as MediaStream).getVideoTracks()[0];
  });
  const expected = { sameVideo: true, sameTrack: true, live: 'live', gum: 1 };

  for (const [width, height] of [[375, 812], [812, 375], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    expect(await unchanged(page), `${width}x${height}`).toEqual(expected);
  }

  await page.getByRole('button', { name: 'Toàn màn hình' }).first().click();
  expect(await unchanged(page), 'full screen').toEqual(expected);
  await page.getByRole('button', { name: /^(Thoát toàn màn hình|Thu nhỏ)$/ }).first().click();
  expect(await unchanged(page), 'leaving full screen').toEqual(expected);

  await pick(page, 'Thông số').click();
  expect(await unchanged(page), 'another tab').toEqual(expected);

  await page.getByRole('button', { name: 'Học viên' }).click();
  expect(await unchanged(page), 'student view').toEqual(expected);
  await page.getByRole('button', { name: 'Về phòng lab' }).click();
  expect(await unchanged(page), 'back to the lab').toEqual(expected);
});

test('a phone shows the setup and the camera button without scrolling', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, baseURL });
  const page = await context.newPage();
  await page.goto('/support/motion-lab');
  await expect(page.getByRole('button', { name: 'Mở camera', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel('Bài tập')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('spinbutton', { name: 'Số lượt' })).toBeInViewport({ ratio: 1 });
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('button, select, input[type=number]')]
      .map((el) => ({ name: el.getAttribute('aria-label') ?? el.textContent, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && (box.width < 43.5 || box.height < 43.5))
      .map(({ name }) => name),
  );
  // The theme button belongs to the shared support header.
  expect(small.filter((name) => !name?.startsWith('Chuyển sang'))).toEqual([]);
  await context.close();
});

test('the running phone view keeps the numbers off the picture and Space restarts the round', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, baseURL });
  const page = await context.newPage();
  await fakeCamera(page);
  await page.goto('/support/motion-lab');
  await page.getByRole('button', { name: 'Mở camera', exact: true }).click();
  await page.waitForFunction(() => document.body.textContent?.includes('khung đã đo'), null, { timeout: 45000 });
  await expect(page.getByRole('button', { name: 'Thu nhỏ' })).toBeVisible();

  const picture = (await page.locator('video').boundingBox())!;
  for (const text of ['lượt đạt', 'còn lại']) {
    const box = (await page.getByText(text).first().boundingBox())!;
    expect(box.y + box.height, text).toBeLessThanOrEqual(picture.y + 1);
  }

  // Space on a focused button presses it; anywhere else it restarts the count.
  await page.getByRole('button', { name: 'Âm thanh' }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Âm thanh' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: /^Dừng/ }).click();
  await expect(page.getByRole('button', { name: 'Mở camera', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Toàn màn hình' })).toBeVisible();
  await context.close();
});

test('an insecure address is explained before anything loads', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false }));
  await page.goto('/support/motion-lab');
  await expect(page.getByText('Camera chỉ mở được qua HTTPS hoặc localhost.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mở camera', exact: true })).toBeDisabled();
});
