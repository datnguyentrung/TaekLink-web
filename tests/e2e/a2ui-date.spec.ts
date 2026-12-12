import { expect, test, type Page } from '@playwright/test';

const catalogId = 'https://taeklink.vn/a2ui/catalogs/tbot-generative-ui/v2/catalog.json';

async function openDateForm(page: Page, value = '', required = true) {
  const envelope = {
    messageId: 'date-test', conversationId: 'date-test', sessionId: 'date-test', requestId: 'date-test',
    role: 'assistant', schemaVersion: '1.0', catalogId,
    content: [{ type: 'a2ui', messages: [{ version: '1.0', createSurface: {
      surfaceId: 'date-surface', catalogId,
      components: [
        { id: 'root', component: 'form', title: 'Ngày sinh', submitLabel: 'Gửi ngày', children: ['dob'],
          action: { event: { name: 'admission.register_lead', context: {} } } },
        { id: 'dob', component: 'date_picker', label: 'Ngày sinh học viên', required, value: { '@path': '/form/birthDate' } },
      ], dataModel: { form: { birthDate: value } },
    } }] }],
  };
  await page.route('**/api/v1/agent/chat', (route) => route.fulfill({ json: envelope }));
  await page.route('**/api/v1/agent/actions', (route) => route.fulfill({ json: { ...envelope, messageId: 'receipt', content: [] } }));
  await page.goto('/tests/hybrid-a2ui.html');
  await page.getByRole('button', { name: 'Đăng ký học thử', exact: true }).click();
  return page.getByRole('textbox', { name: 'Ngày sinh học viên', exact: true });
}

for (const [typed, iso] of [['25/12/2015', '2015-12-25'], ['03/04/2015', '2015-04-03'], ['29/02/2024', '2024-02-29'], ['25122015', '2015-12-25']]) {
  test(`day-first date ${typed} submits ISO ${iso}`, async ({ page }) => {
    const input = await openDateForm(page);
    await expect(input).toHaveAttribute('placeholder', 'dd/mm/yyyy');
    await input.pressSequentially(typed.replaceAll('/', ''));
    await expect(input).toHaveValue(iso.split('-').reverse().join('/'));
    const sent = page.waitForRequest('**/api/v1/agent/actions');
    await page.getByRole('button', { name: 'Gửi ngày', exact: true }).click();
    expect((await sent).postDataJSON().action.context.value.birthDate).toBe(iso);
  });
}

test('ISO prefill displays day/month/year on a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const input = await openDateForm(page, '2015-04-03');
  await expect(input).toHaveValue('03/04/2015');
  await expect(page.getByRole('button', { name: 'Chọn ngày sinh học viên bằng lịch' })).toBeVisible();
  await page.screenshot({ path: 'artifacts/a2ui-date-day-first.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('slashes appear immediately after the day and month, and backspace still works', async ({ page }) => {
  const input = await openDateForm(page);
  await input.pressSequentially('25');
  await expect(input).toHaveValue('25/');
  await input.pressSequentially('12');
  await expect(input).toHaveValue('25/12/');
  await input.press('Backspace');
  await expect(input).toHaveValue('25/12');
  await input.press('Backspace');
  await expect(input).toHaveValue('25/1');
});

test('invalid optional date blocks submission instead of silently clearing the value', async ({ page }) => {
  let submissions = 0;
  page.on('request', (request) => { if (request.url().endsWith('/api/v1/agent/actions')) submissions++; });
  const input = await openDateForm(page, '', false);
  await input.fill('31/02/2024');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: 'Gửi ngày', exact: true }).click();
  await expect(input).toBeFocused();
  expect(submissions).toBe(0);
});
