import { expect, test } from '@playwright/test';
import path from 'node:path';

const VIDEO_TAN_1 = path.resolve(process.cwd(), 'public/video_test_task/poomsae/tan_1.mp4');

test('analyze tan_1.mp4 and inspect stance diagnostics', async ({ page }) => {
  test.setTimeout(180000);
  const diagLogs: string[] = [];
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('[STANCE_DIAG]')) {
      diagLogs.push(text);
    }
  });

  await page.goto('/support/poomsae');
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles(VIDEO_TAN_1);

  const resultHeading = page.getByRole('heading', { name: 'Kết quả chấm điểm' });
  const started = Date.now();
  while (Date.now() - started < 150000) {
    const alertDialog = page.getByRole('alertdialog');
    if (await alertDialog.isVisible().catch(() => false)) {
      const btn = alertDialog.getByRole('button', { name: /^OK, (dùng|tiếp tục bằng) CPU$/ });
      if (await btn.isVisible().catch(() => false)) await btn.click();
    }
    if (await resultHeading.isVisible().catch(() => false)) break;
    await page.waitForTimeout(500);
  }
  await expect(resultHeading).toBeVisible();

  await page.getByRole('button', { name: /Xem chi tiết|Đóng/ }).first().click();
  await page.waitForTimeout(300);
  const loiTab = page.getByRole('tab', { name: /Lỗi/ });
  if (await loiTab.isVisible().catch(() => false)) await loiTab.click();
  await page.waitForTimeout(200);

  const bodyText = await page.locator('body').innerText();
  console.log('=== DIAG_LOGS ===\n' + diagLogs.join('\n'));
  console.log('=== FAULT_SUMMARY ===\n' + bodyText);
});
