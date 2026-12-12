import { expect, test } from '@playwright/test';

test('prompt-driven form → submit → registered handler; no extra inference and no duplicate write', async ({ page, request }) => {
  const before = await (await request.get('http://127.0.0.1:18765/test/stats')).json();
  await page.goto('/tests/hybrid-a2ui.html');
  await page.getByRole('button', { name: 'Đăng ký học thử', exact: true }).click();
  await expect(page.getByText('Họ và tên', { exact: false })).toBeVisible();
  const inputs = page.locator('input');
  await inputs.nth(0).fill('Test User');
  await inputs.nth(1).fill('0912345678');
  await page.getByRole('textbox', { name: 'Ngày sinh', exact: true }).fill('01/01/2015');
  await page.getByRole('button', { name: 'Xác nhận ghi danh', exact: true }).click();
  await expect(page.getByText('Ghi danh đã được ghi nhận; yêu cầu lặp lại không tạo thêm Lead.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận ghi danh', exact: true })).toBeDisabled();
  const after = await (await request.get('http://127.0.0.1:18765/test/stats')).json();
  expect(after.writes).toBe(before.writes + 1);
  expect(after.inference).toBe(before.inference + 1);
});

test('required form fields block submission on a narrow viewport', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const before = await (await request.get('http://127.0.0.1:18765/test/stats')).json();
  await page.goto('/tests/hybrid-a2ui.html');
  await page.getByRole('button', { name: 'Đăng ký học thử', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận ghi danh', exact: true }).click();
  await expect(page.getByText('Vui lòng điền các trường bắt buộc.')).toBeVisible();
  const after = await (await request.get('http://127.0.0.1:18765/test/stats')).json();
  expect(after.writes).toBe(before.writes);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
