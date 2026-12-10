import { expect, test } from '@playwright/test';

test('browser → Python HTTP → form → confirmation → business adapter → result', async ({ page, request }) => {
  const before = await (await request.get('http://127.0.0.1:18765/test/stats')).json();
  await page.goto('/tests/hybrid-a2ui.html');
  await page.getByRole('button', { name: 'Đăng ký học thử', exact: true }).click();
  await expect(page.getByText('Họ và tên', { exact: false })).toBeVisible();
  const inputs = page.locator('input');
  await inputs.nth(0).fill('Test User');
  await inputs.nth(1).fill('invalid');
  await inputs.nth(2).fill('2015-01-01');
  await page.getByRole('button', { name: 'Gửi đăng ký', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(inputs.nth(0)).toHaveValue('Test User');
  await inputs.nth(1).fill('0912345678');
  await page.getByRole('button', { name: 'Gửi đăng ký', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Xác nhận gửi', exact: true })).toBeVisible();
  const prepared = await (await request.get('http://127.0.0.1:18765/test/stats')).json();
  expect(prepared.writes).toBe(before.writes);
  await page.getByRole('button', { name: 'Xác nhận gửi', exact: true }).dblclick();
  await expect(page.getByText('Đã ghi nhận Lead kiểm thử; chưa xác nhận lịch học thử.')).toBeVisible();
  const after = await (await request.get('http://127.0.0.1:18765/test/stats')).json();
  expect(after.writes).toBe(before.writes + 1);
  expect(after.inference).toBe(before.inference + 1);
});

test('dismiss form without any business write on a narrow viewport', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const before = await (await request.get('http://127.0.0.1:18765/test/stats')).json();
  await page.goto('/tests/hybrid-a2ui.html');
  await page.getByRole('button', { name: 'Đăng ký học thử', exact: true }).click();
  await page.getByRole('button', { name: 'Để lần sau', exact: true }).click();
  await expect(page.getByText('Đã đóng biểu mẫu. Bạn có thể tiếp tục trò chuyện.')).toBeVisible();
  const after = await (await request.get('http://127.0.0.1:18765/test/stats')).json();
  expect(after.writes).toBe(before.writes);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
