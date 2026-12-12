import { expect, test, type Page } from '@playwright/test';

async function setupGuestChatMocks(page: Page) {
  await page.route('**/public/tenants/by-path/*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        tenantId: 't-vq',
        path: 'van-quan',
        name: 'CLB Taekwondo Văn Quán',
        status: 'ACTIVE',
      }),
    });
  });

  await page.route('**/public/tenants/*/chat/guest-session', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        tenantId: 't-vq',
        guestId: 'guest-e2e',
        guestToken: 'guest-token-e2e',
        expiresAt: '2099-01-01T00:00:00Z',
      }),
    });
  });

  await page.route('**/api/v1/chat/conversations*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], total: 0, hasMore: false, nextOffset: null }),
    });
  });
}

function sseBody(events: Array<{ event: string; data: Record<string, unknown> }>): string {
  return events
    .map((e) => `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`)
    .join('');
}

async function sendPrompt(page: Page, text: string) {
  const input = page.locator('textarea').first();
  await input.fill(text);
  await input.press('Enter');
}

const STREAM_CASES = [
  {
    name: '503 model overloaded',
    expectedText: 'TBot đang hơi bận một chút. Bạn vui lòng thử lại sau ít phút nhé!',
    fulfill: async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
      await route.fulfill({ status: 503, contentType: 'text/plain', body: 'Service Unavailable' });
    },
  },
  {
    name: '429 rate limited',
    expectedText: 'Hiện tại TBot đang tiếp nhận khá nhiều yêu cầu. Bạn vui lòng thử lại sau ít phút nhé!',
    fulfill: async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
      await route.fulfill({ status: 429, contentType: 'text/plain', body: 'Too Many Requests' });
    },
  },
  {
    name: '500 internal server error',
    expectedText: 'TBot chưa thể xử lý yêu cầu của bạn lúc này. Bạn vui lòng thử lại sau nhé!',
    fulfill: async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
      await route.fulfill({ status: 500, contentType: 'text/plain', body: 'Internal Server Error' });
    },
  },
  {
    name: 'request timeout (504)',
    expectedText: 'TBot chưa kịp xử lý yêu cầu của bạn. Bạn có thể thử lại nhé!',
    fulfill: async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
      await route.fulfill({ status: 504, contentType: 'text/plain', body: 'Gateway Timeout' });
    },
  },
  {
    name: 'network disconnected / Python unavailable',
    expectedText: 'TBot đang gặp một chút gián đoạn kết nối. Bạn vui lòng thử lại sau nhé!',
    fulfill: async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
      await route.abort('connectionrefused');
    },
  },
  {
    name: 'FunctionTool exception SSE fallback',
    expectedText: 'TBot chưa thể xử lý yêu cầu của bạn lúc này. Bạn vui lòng thử lại sau nhé!',
    fulfill: async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: sseBody([
          { event: 'session', data: { sessionId: 's-1', userId: 'u-1', requestId: 'req-1' } },
          {
            event: 'error',
            data: {
              type: 'error',
              requestId: 'req-1',
              code: 'PROCESSING_FAILED',
              message: 'TBot chưa thể xử lý yêu cầu của bạn lúc này. Bạn vui lòng thử lại sau nhé!',
            },
          },
          {
            event: 'final',
            data: {
              type: 'final',
              requestId: 'req-1',
              messageId: 'msg-fallback-tool',
              content: 'TBot chưa thể xử lý yêu cầu của bạn lúc này. Bạn vui lòng thử lại sau nhé!',
              fallbackUsed: true,
              errorCode: 'PROCESSING_FAILED',
            },
          },
          { event: 'done', data: { type: 'done', sessionId: 's-1', userId: 'u-1', status: 'FAILED' } },
        ]),
      });
    },
  },
  {
    name: 'invalid response (non-SSE content-type)',
    expectedText: 'TBot chưa thể xử lý yêu cầu của bạn lúc này. Bạn vui lòng thử lại sau nhé!',
    fulfill: async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"unexpected": true}',
      });
    },
  },
  {
    name: 'unknown exception SSE fallback',
    expectedText: 'TBot đang gặp một chút trục trặc. Bạn vui lòng thử lại sau nhé!',
    fulfill: async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: sseBody([
          { event: 'session', data: { sessionId: 's-1', userId: 'u-1', requestId: 'req-1' } },
          {
            event: 'error',
            data: {
              type: 'error',
              requestId: 'req-1',
              code: 'UNKNOWN_ERROR',
              message: 'TBot đang gặp một chút trục trặc. Bạn vui lòng thử lại sau nhé!',
            },
          },
          {
            event: 'final',
            data: {
              type: 'final',
              requestId: 'req-1',
              messageId: 'msg-fallback-unk',
              content: 'TBot đang gặp một chút trục trặc. Bạn vui lòng thử lại sau nhé!',
              fallbackUsed: true,
              errorCode: 'UNKNOWN_ERROR',
            },
          },
          { event: 'done', data: { type: 'done', sessionId: 's-1', userId: 'u-1', status: 'FAILED' } },
        ]),
      });
    },
  },
];

for (const sc of STREAM_CASES) {
  test(`graceful fallback for ${sc.name}`, async ({ page }) => {
    await setupGuestChatMocks(page);
    await page.route('**/api/v1/agent/chat/stream', sc.fulfill);

    await page.goto('/van-quan');
    await sendPrompt(page, 'Cho mình hỏi lịch học');

    await expect(page.getByText(sc.expectedText)).toBeVisible();
    await expect(page.getByText('Không gửi được')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();
  });
}

test('SSE interrupted preserves partial content, shows incomplete state, and retries cleanly without duplicates', async ({
  page,
}) => {
  await setupGuestChatMocks(page);

  let attempt = 0;
  const sentClientIds: string[] = [];

  await page.route('**/api/v1/agent/chat/stream', async (route) => {
    attempt += 1;
    const bodyJson = route.request().postDataJSON() as { clientMessageId?: string };
    if (bodyJson?.clientMessageId) {
      sentClientIds.push(bodyJson.clientMessageId);
    }

    if (attempt === 1) {
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: sseBody([
          { event: 'session', data: { sessionId: 's-1', userId: 'u-1', requestId: 'req-1' } },
          {
            event: 'content_block',
            data: {
              requestId: 'req-1',
              messageId: 'msg-partial-1',
              index: 0,
              catalogId: 'https://taeklink.vn/a2ui/catalogs/tbot-generative-ui/v2/catalog.json',
              block: { type: 'markdown', text: 'Lịch tập buổi tối bắt đầu lúc 18h00' },
            },
          },
          // Stream abruptly ends without `final`
        ]),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: sseBody([
        { event: 'session', data: { sessionId: 's-1', userId: 'u-1', requestId: 'req-2' } },
        {
          event: 'final',
          data: {
            type: 'final',
            requestId: 'req-2',
            messageId: 'msg-complete-2',
            content: 'Lịch tập các ca trong tuần từ thứ 2 đến chủ nhật lúc 18h00 - 19h30.',
          },
        },
        { event: 'done', data: { type: 'done', sessionId: 's-1', userId: 'u-1', status: 'COMPLETED' } },
      ]),
    });
  });

  await page.goto('/van-quan');
  await sendPrompt(page, 'Cho mình hỏi lịch học');

  await expect(page.getByText('Lịch tập buổi tối bắt đầu lúc 18h00')).toBeVisible();
  await expect(page.getByText('Phản hồi bị gián đoạn')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();

  await page.getByRole('button', { name: 'Thử lại' }).click();

  await expect(
    page.getByText('Lịch tập các ca trong tuần từ thứ 2 đến chủ nhật lúc 18h00 - 19h30.'),
  ).toBeVisible();
  await expect(page.getByText('Phản hồi bị gián đoạn')).toHaveCount(0);
  await expect(page.getByText('Cho mình hỏi lịch học')).toHaveCount(1);
  expect(sentClientIds).toHaveLength(2);
  expect(sentClientIds[0]).toBe(sentClientIds[1]);
});
