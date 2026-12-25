import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import path from 'node:path';

const POOMSAE_URL = '/support/poomsae';
const VIDEO_DIR = path.resolve(process.cwd(), 'public/video_test_task/poomsae');
const VIDEO_QUYEN_1_A = path.join(VIDEO_DIR, 'quyen_1(1).mp4');
const VIDEO_QUYEN_1_B = path.join(VIDEO_DIR, 'quyen_1(2).mp4');

/**
 * Installs a deterministic fake camera stream via canvas.captureStream(30)
 * so headless Chromium always provides a live video track without ending early.
 */
async function installFakeCamera(page: Page) {
  await page.addInitScript(() => {
    const mediaDevices = navigator.mediaDevices ?? ({} as MediaDevices);
    if (!navigator.mediaDevices) {
      Object.defineProperty(navigator, 'mediaDevices', {
        value: mediaDevices,
        configurable: true,
      });
    }
    mediaDevices.getUserMedia = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d')!;
      let tick = 0;
      const draw = () => {
        tick += 1;
        ctx.fillStyle = '#182230';
        ctx.fillRect(0, 0, 640, 480);
        // Simple moving human-like silhouette to give MediaRecorder real motion frames.
        const sway = Math.sin(tick / 12) * 14;
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(320 + sway, 130, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(298 + sway, 160, 44, 120);
        ctx.fillRect(295 + sway, 282, 18, 110);
        ctx.fillRect(327 + sway, 282, 18, 110);
      };
      draw();
      setInterval(draw, 33);
      return Promise.resolve(canvas.captureStream(30));
    };
  });
}

/**
 * Dismisses the optional GPU-unavailable fallback dialog if headless Chromium
 * cannot initialize a hardware WebGL delegate and prompts to switch to CPU.
 */
async function acceptCpuFallbackIfPrompted(page: Page): Promise<boolean> {
  const alertDialog = page.getByRole('alertdialog');
  if (await alertDialog.isVisible().catch(() => false)) {
    const acceptBtn = alertDialog.getByRole('button', { name: /^OK, (dùng|tiếp tục bằng) CPU$/ });
    if (await acceptBtn.isVisible().catch(() => false)) {
      await acceptBtn.click();
      return true;
    }
  }
  return false;
}

/**
 * Polls while analysis is running to observe Progress HUD signals and handle
 * optional GPU->CPU fallback dialog, until ResultModal or terminal state appears.
 */
async function waitForAnalysisCompletion(
  page: Page,
  timeoutMs: number,
): Promise<{
  sawProgressHud: boolean;
  progressSamples: string[];
  usedCpuFallback: boolean;
  elapsedMs: number;
}> {
  const startedAt = Date.now();
  let sawProgressHud = false;
  let usedCpuFallback = false;
  const progressSamples: string[] = [];

  const resultHeading = page.getByRole('heading', { name: 'Kết quả chấm điểm' });
  const errorAlert = page.locator('[role="alert"]');
  const progressBar = page.getByRole('progressbar', { name: 'Tiến độ phân tích' });

  while (Date.now() - startedAt < timeoutMs) {
    if (await acceptCpuFallbackIfPrompted(page)) {
      usedCpuFallback = true;
    }

    if (await resultHeading.isVisible().catch(() => false)) {
      return {
        sawProgressHud,
        progressSamples,
        usedCpuFallback,
        elapsedMs: Date.now() - startedAt,
      };
    }

    if (await progressBar.isVisible().catch(() => false)) {
      sawProgressHud = true;
      const text = ((await progressBar.textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
      if (text && progressSamples[progressSamples.length - 1] !== text) {
        if (progressSamples.length < 15) progressSamples.push(text);
        console.log(`[Progress +${Math.round((Date.now() - startedAt) / 1000)}s] ${text}`);
      }
    }

    // Fail fast if the session entered an explicit UI error alert (ignoring benign notices).
    if (await errorAlert.isVisible().catch(() => false)) {
      const errText = ((await errorAlert.textContent().catch(() => '')) ?? '').trim();
      if (errText) {
        throw new Error(`Poomsae UI reported error alert during analysis: ${errText}`);
      }
    }

    await page.waitForTimeout(300);
  }

  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for Poomsae analysis to complete. sawProgressHud=${sawProgressHud}, samples=${JSON.stringify(progressSamples)}`,
  );
}

/**
 * Extracts diagnostics key/value pairs from the Diagnostics <details> block if present.
 */
async function readDiagnostics(page: Page): Promise<Record<string, string>> {
  const summary = page.locator('summary', { hasText: 'Chẩn đoán xử lý khung hình' }).first();
  if (!(await summary.isVisible().catch(() => false))) return {};
  await summary.click();
  const dl = summary.locator('xpath=..').locator('dl');
  await dl.waitFor({ state: 'visible', timeout: 3000 }).catch(() => undefined);
  return dl.evaluate((el) => {
    const out: Record<string, string> = {};
    const dts = el.querySelectorAll('dt');
    const dds = el.querySelectorAll('dd');
    dts.forEach((dt, idx) => {
      const k = dt.textContent?.trim() ?? '';
      const v = dds[idx]?.textContent?.trim() ?? '';
      if (k) out[k] = v;
    });
    return out;
  });
}

test.describe('Poomsae PA1 + PA7 E2E', () => {
  test('1. Real Video Upload E2E (quyen_1(1).mp4): Progress HUD, scoring, Replay + skeleton overlay + Integrity UI', async ({
    page,
  }) => {
    test.setTimeout(180_000);

    const pageErrors: string[] = [];
    const consoleLogs: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') {
        consoleLogs.push(`[${msg.type()}] ${msg.text()}`);
      }
    });

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(POOMSAE_URL);
    await expect(page.getByRole('heading', { name: 'Chấm điểm Poomsae' })).toBeVisible();

    // Upload real MP4 via hidden file input.
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(VIDEO_QUYEN_1_A);

    let run;
    try {
      run = await waitForAnalysisCompletion(page, 150_000);
    } catch (err) {
      console.log('[E2E quyen_1(1).mp4 consoleLogs]', JSON.stringify(consoleLogs.slice(-30)));
      const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 1200)).catch(() => '');
      console.log('[E2E quyen_1(1).mp4 bodyText]', bodyText);
      throw err;
    }
    console.log('[E2E quyen_1(1).mp4]', JSON.stringify(run));
    console.log('[E2E quyen_1(1).mp4 consoleErrors]', JSON.stringify(consoleLogs.filter((l) => l.startsWith('[error]'))));

    // Verify Progress HUD appeared during analysis with % / frames / remaining or ETA.
    expect(run.sawProgressHud, 'Expected Progress HUD to render during analysis').toBe(true);
    expect(
      run.progressSamples.some((s) => /%/.test(s) && /khung/i.test(s)),
      `Expected Progress HUD to show % and frame counts, got: ${JSON.stringify(run.progressSamples)}`,
    ).toBe(true);

    // ResultModal is visible with score headline & actions.
    await expect(page.getByRole('heading', { name: 'Kết quả chấm điểm' })).toBeVisible();
    await page.getByRole('button', { name: 'Xem từng lỗi trên video' }).click();
    await expect(page.getByRole('heading', { name: 'Kết quả chấm điểm' })).toBeHidden();

    // Replay view: <video> + skeleton <canvas> overlay + Integrity/confidence UI.
    const workspace = page.locator('#poomsae-workspace');
    await expect(workspace).toBeVisible();

    const video = workspace.locator('video').first();
    await expect(video).toBeVisible();
    await expect.poll(async () => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);

    const canvas = workspace.locator('canvas').first();
    await expect(canvas).toBeVisible();
    const canvasSize = await canvas.evaluate((c: HTMLCanvasElement) => ({ w: c.width, h: c.height }));
    expect(canvasSize.w).toBeGreaterThan(0);
    expect(canvasSize.h).toBeGreaterThan(0);

    // Integrity / confidence UI in ReviewPlayer.
    const confidenceBadge = workspace.getByText(/Độ tin cậy (cao|trung bình|thấp)/);
    await expect(confidenceBadge).toBeVisible();

    const diagnostics = await readDiagnostics(page);
    console.log('[E2E quyen_1(1).mp4 diagnostics]', JSON.stringify(diagnostics));

    expect(pageErrors, `Uncaught pageerrors: ${pageErrors.join('; ')}`).toEqual([]);
  });

  test('2. Real Video Upload E2E (quyen_1(2).mp4): Second real video completes cleanly', async ({ page }) => {
    test.setTimeout(180_000);

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(POOMSAE_URL);
    await expect(page.getByRole('heading', { name: 'Chấm điểm Poomsae' })).toBeVisible();

    await page.locator('input[type="file"]').first().setInputFiles(VIDEO_QUYEN_1_B);

    const run = await waitForAnalysisCompletion(page, 150_000);
    console.log('[E2E quyen_1(2).mp4]', JSON.stringify(run));

    expect(run.sawProgressHud, 'Expected Progress HUD during second video analysis').toBe(true);
    await expect(page.getByRole('heading', { name: 'Kết quả chấm điểm' })).toBeVisible();

    await page.getByRole('button', { name: 'Xem từng lỗi trên video' }).click();
    const workspace = page.locator('#poomsae-workspace');
    await expect(workspace.locator('video').first()).toBeVisible();
    await expect(workspace.locator('canvas').first()).toBeVisible();
    await expect(workspace.getByText(/Độ tin cậy (cao|trung bình|thấp)/)).toBeVisible();

    const diagnostics = await readDiagnostics(page);
    console.log('[E2E quyen_1(2).mp4 diagnostics]', JSON.stringify(diagnostics));

    expect(pageErrors, `Uncaught pageerrors: ${pageErrors.join('; ')}`).toEqual([]);
  });

  test('3. PA7 Live Camera Record-First Smoke Test', async ({ page }) => {
    test.setTimeout(120_000);

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await installFakeCamera(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(POOMSAE_URL);

    // Switch to Camera tab.
    await page.getByRole('tab', { name: /Camera/ }).click();
    await expect(page.getByRole('heading', { name: 'Chấm điểm qua camera' })).toBeVisible();

    // Open camera -> verify ready state.
    await page.getByRole('button', { name: /Mở camera/ }).click();
    const startBtn = page.getByRole('button', { name: 'Bắt đầu chấm điểm' });
    await expect(startBtn).toBeVisible({ timeout: 20_000 });

    // Start recording -> verify PA7 record-only badge and no live skeleton inference errors.
    await startBtn.click();
    const recordBadge = page.getByText(/Đang ghi hình \(ưu tiên bảo toàn toàn bộ khung hình\)/).first();
    await expect(recordBadge).toBeVisible({ timeout: 10_000 });

    // Record ~2.5s.
    await page.waitForTimeout(2500);

    // Stop recording -> transitions into post-recording offline analysis.
    const stopBtn = page.getByRole('button', { name: 'Kết thúc và chấm điểm' });
    await expect(stopBtn).toBeVisible();
    await stopBtn.click();

    // Wait for offline analysis to finish cleanly (or complete with graceful short-video result).
    const startedOffline = Date.now();
    let sawOfflinePhase = false;
    let usedCpuFallback = false;
    let completed = false;
    let completionKind = '';

    const resultHeading = page.getByRole('heading', { name: 'Kết quả chấm điểm' });
    const progressBar = page.getByRole('progressbar', { name: 'Tiến độ phân tích' });
    const offlineHeading = page.locator('h2', {
      hasText: /(Đang tải mô hình|Đang phân tích|Đang tổng hợp điểm|Đang xử lý)/,
    });

    while (Date.now() - startedOffline < 90_000) {
      if (await acceptCpuFallbackIfPrompted(page)) {
        usedCpuFallback = true;
      }

      if (
        (await progressBar.isVisible().catch(() => false)) ||
        (await offlineHeading.isVisible().catch(() => false))
      ) {
        sawOfflinePhase = true;
      }

      if (await resultHeading.isVisible().catch(() => false)) {
        completed = true;
        completionKind = 'result-modal';
        break;
      }

      const errorAlert = page.locator('[role="alert"]');
      if (await errorAlert.isVisible().catch(() => false)) {
        const errText = ((await errorAlert.textContent().catch(() => '')) ?? '').trim();
        if (errText.includes('Chưa đủ dữ liệu khung xương để chấm điểm')) {
          completed = true;
          completionKind = 'graceful-no-pose-result';
          break;
        }
        throw new Error(`PA7 live offline analysis reported error alert: ${errText}`);
      }

      await page.waitForTimeout(250);
    }

    const elapsedMs = Date.now() - startedOffline;
    console.log(
      '[E2E PA7 Live Camera]',
      JSON.stringify({ sawOfflinePhase, usedCpuFallback, completed, completionKind, elapsedMs }),
    );

    expect(completed, 'Expected PA7 post-recording offline analysis to finish cleanly').toBe(true);
    expect(pageErrors, `Uncaught pageerrors in PA7 live flow: ${pageErrors.join('; ')}`).toEqual([]);
  });

  test('4. Responsive Zero Horizontal Scroll Check (320x500, 375x812, 430x800)', async ({ page }) => {
    const viewports = [
      { width: 320, height: 500 },
      { width: 375, height: 812 },
      { width: 430, height: 800 },
    ];

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(POOMSAE_URL);
    await expect(page.getByRole('heading', { name: 'Chấm điểm Poomsae' })).toBeVisible();

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(150);

      for (const tabName of [/Tải video/, /Camera/] as const) {
        await page.getByRole('tab', { name: tabName }).click();
        await page.waitForTimeout(100);

        const overflowReport = await page.evaluate(() => {
          const doc = document.documentElement;
          const docOverflow = doc.scrollWidth - doc.clientWidth;

          const containerOverflows: Array<{ tag: string; cls: string; scrollWidth: number; clientWidth: number }> = [];
          const nodes = document.querySelectorAll('main, section, header, aside, div');
          for (const el of nodes) {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) continue;
            const style = window.getComputedStyle(el);
            if (style.overflowX === 'hidden' || style.overflowX === 'clip') continue;
            if (el.scrollWidth > el.clientWidth + 1) {
              containerOverflows.push({
                tag: el.tagName.toLowerCase(),
                cls: String(el.className || '').slice(0, 60),
                scrollWidth: el.scrollWidth,
                clientWidth: el.clientWidth,
              });
            }
          }

          return {
            docScrollWidth: doc.scrollWidth,
            docClientWidth: doc.clientWidth,
            docOverflow,
            containerOverflows,
          };
        });

        expect(
          overflowReport.docScrollWidth,
          `Viewport ${vp.width}x${vp.height} (${tabName}): documentElement horizontal overflow: ${JSON.stringify(overflowReport)}`,
        ).toBeLessThanOrEqual(overflowReport.docClientWidth + 1);

        expect(
          overflowReport.containerOverflows,
          `Viewport ${vp.width}x${vp.height} (${tabName}): inner container horizontal overflow`,
        ).toEqual([]);
      }
    }

    expect(pageErrors, `Uncaught pageerrors during responsive check: ${pageErrors.join('; ')}`).toEqual([]);
  });
});
