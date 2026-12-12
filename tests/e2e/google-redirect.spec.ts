import { expect, test } from '@playwright/test';

// These tests use a local Supabase URL/public key supplied to the test Vite
// process. OAuth navigation and tenant lookup are mocked; no Google account.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: `test.${btoa(JSON.stringify({ sub: 'google-user', exp: expiresAt }))}.signature`,
      refresh_token: 'test-refresh-token', expires_at: expiresAt, expires_in: 3600, token_type: 'bearer',
      user: { id: 'google-user', email: 'test@example.com', aud: 'authenticated',
        created_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'google' }, user_metadata: { full_name: 'Google Test' } },
    }));
  });
  await page.route('**/api/v1/public/tenants/by-path/*', (route) => {
    const path = new URL(route.request().url()).pathname.split('/').at(-1)!;
    return route.fulfill({ json: { tenantId: `id-${path}`, path, name: `Trung tâm ${path}`, status: 'ACTIVE' } });
  });
});

test('Google chat uses the account and tenant after callback, reload and /login', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('taeklink.web.auth.tenant_path', JSON.stringify('trung-tam-khac')));
  const historyHeaders: Record<string, string>[] = [];
  await page.route('**/api/v1/chat/conversations?**', (route) => {
    historyHeaders.push(route.request().headers());
    return route.fulfill({ json: { items: [], total: 0, hasMore: false, nextOffset: null } });
  });
  let guestCalls = 0;
  await page.route('**/chat/guest-session', (route) => { guestCalls++; return route.abort(); });
  await page.goto('/auth/callback');
  await expect(page).toHaveURL('http://127.0.0.1:4179/trung-tam-khac');
  await expect(page.getByText('Google Test', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toHaveCount(0);
  await expect(page.getByText('Khách (Chưa đăng nhập)', { exact: true })).toHaveCount(0);
  await expect.poll(() => historyHeaders.length).toBeGreaterThan(0);
  expect(historyHeaders.at(-1)?.['x-auth-provider']).toBe('supabase');
  expect(historyHeaders.at(-1)?.['x-tenant-id']).toBe('id-trung-tam-khac');
  expect(historyHeaders.at(-1)?.authorization).toMatch(/^Bearer test\./);
  expect(historyHeaders.at(-1)?.['x-guest-token']).toBeUndefined();

  const stream = page.waitForRequest('**/api/v1/agent/chat/stream');
  await page.route('**/api/v1/agent/chat/stream', (route) => route.fulfill({
    contentType: 'text/event-stream', body: 'event: done\ndata: {"type":"done"}\n\n',
  }));
  const composer = page.getByPlaceholder(/Hỏi .* bất cứ điều gì/);
  await composer.fill('Xin chào');
  await composer.press('Enter');
  const request = await stream;
  expect(request.headers()['x-user-id']).toBe('google-user');
  expect(request.headers()['x-auth-provider']).toBe('supabase');
  expect(request.headers()['x-tenant-id']).toBe('id-trung-tam-khac');
  expect(request.headers()['x-guest-token']).toBeUndefined();
  await page.reload();
  await expect(page.getByText('Google Test', { exact: true })).toBeVisible();
  await page.goto('/login');
  await expect(page).toHaveURL('http://127.0.0.1:4179/trung-tam-khac');
  await expect(page.getByRole('heading', { name: 'Đăng nhập vào TaekLink' })).toHaveCount(0);
  expect(guestCalls).toBe(0);
  await page.getByRole('button', { name: 'Mở menu tài khoản và tri thức trung tâm' }).click();
  await page.getByRole('menuitem', { name: 'Hồ sơ', exact: true }).click();
  await expect(page.getByText('Email: test@example.com', { exact: true })).toBeVisible();
  await expect(page.getByText('Đã xác thực', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.route('**/test-supabase/auth/v1/logout?**', (route) => route.fulfill({ status: 204, body: '' }));
  await page.getByRole('button', { name: 'Mở menu tài khoản và tri thức trung tâm' }).click();
  await expect(page.getByRole('menuitem', { name: 'Đăng nhập', exact: true })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Đăng xuất', exact: true }).click();
  await expect(page.getByRole('main').getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible();
  await expect(page.getByText('Google Test', { exact: true })).toHaveCount(0);
});

test('root restores the remembered tenant for a Google session', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('taeklink.web.auth.tenant_path', JSON.stringify('trung-tam-moi')));
  await page.goto('/');
  await expect(page).toHaveURL('http://127.0.0.1:4179/trung-tam-moi');
});

test('callback with no prior tenant does not guess a center', async ({ page }) => {
  await page.goto('/auth/callback');
  await expect(page).toHaveURL('http://127.0.0.1:4179/login');
});
