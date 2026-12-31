// Upload -> skeleton -> action model (faked here) -> score -> review -> history. Run against a built app.
import { expect, test } from '@playwright/test';
import type { Page, WebSocketRoute } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const VIDEO = path.resolve('public/video_test_task/poomsae/quyen_1(1).mp4');
const ARM: Record<string, string> = { ARAE_MAKKI: 'DO_HA', OLGUL_MAKKI: 'DO_THUONG', MOMTONG_MAKKI: 'DO_TRUNG', MOMTONG_JIREUGI: 'DAM' };
const STEPS = readFileSync('data/poomsae_templates.csv', 'utf8').split(/\r?\n/).filter((l) => l.startsWith('TAEGEUK_1,')).map((l) => {
  const [, , , , arm, armSide, kick, kickSide] = l.split(',');
  return kick === 'NONE' ? { group: 'arm', label: ARM[arm], side: armSide } : { group: 'kick', label: kick, side: kickSide };
});
/** The sixth step is done as a high block instead, so that there is something to review. */
const WRONG = 4;

/** Plays the model server: Taegeuk 1 spread evenly over the video. */
function fakeModel(socket: WebSocketRoute) {
  let total = 1;
  const send = (type: string, payload: unknown) => socket.send(JSON.stringify({ type, payload }));
  socket.onMessage((raw) => {
    const { type, payload } = JSON.parse(String(raw));
    if (type === 'session.init') {
      total = payload.total_estimated_frames;
      send('model.metadata', { max_in_flight_batches: 4 });
    }
    if (type === 'landmark.batch') {
      const frames = payload.frames.map((f: { frame_index: number; timestamp_ms: number }) => {
        const slot = total / STEPS.length, k = Math.min(STEPS.length - 1, Math.floor(f.frame_index / slot)), at = f.frame_index / slot - k;
        const step = STEPS[k], label = k === WRONG ? 'DO_THUONG' : step.label;
        const heads = Object.fromEntries(['stance', 'arm', 'kick'].map((g) => {
          const on = g === step.group && at > 0.3;
          return [g, { class_id: 0, label: on ? label : 'NONE', side: on ? step.side : 'NONE', confidence: 0.95, phase: on ? (at > 0.7 ? 'END' : 'EXECUTING') : 'NONE' }];
        }));
        return { frame_index: f.frame_index, timestamp_ms: f.timestamp_ms, heads };
      });
      send('prediction.result', { frames, latency: {} });
      send('batch.ack', { backpressure: 'ok' });
    }
    if (type === 'stream.eos') send('stream.completed', {});
  });
}

async function upload(page: Page) {
  await page.goto('/support/poomsae');
  await page.getByRole('combobox', { name: /Bài quyền/ }).selectOption('taegeuk-1');
  await page.locator('input[type="file"]').first().setInputFiles(VIDEO);
  await page.getByRole('button', { name: /Chấm toàn bộ video/ }).click();
}

/** Waits for `target`, accepting the CPU fallback a headless browser may ask for. */
async function reach(page: Page, target: ReturnType<Page['getByRole']>) {
  await expect(async () => {
    const cpu = page.getByRole('button', { name: /^OK, (dùng|tiếp tục bằng) CPU$/ });
    if (await cpu.isVisible()) await cpu.click();
    await expect(target).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 240000 });
}

test('a lost model server can be retried, a suggested fault reviewed, and the decision is kept', async ({ page }) => {
  let up = false;
  await page.routeWebSocket(/\/api\/v1\/inference\/ws\//, (socket) => (up ? fakeModel(socket) : void socket.close()));
  await upload(page);

  const again = page.getByRole('button', { name: 'Thử lại' });
  await reach(page, again);
  await expect(page.getByRole('alert')).toContainText('Không nhận diện được động tác');
  up = true;
  const asked = Date.now();
  await again.click();
  const result = page.getByRole('heading', { name: 'Kết quả chấm điểm' });
  await reach(page, result);
  expect(Date.now() - asked, 'a retry must not analyse the video again').toBeLessThan(20000);
  await expect(page.getByRole('dialog')).toContainText('Theo bài Taegeuk 1: đọc được 20/20 nhịp');

  await page.getByRole('button', { name: 'Xem từng lỗi trên video' }).click();
  await page.getByRole('tab', { name: /Duyệt/ }).click();
  const item = page.getByRole('listitem').filter({ hasText: 'Sai loại đòn tay' }).first();
  await expect(item).toBeVisible();
  const score = page.locator('p[aria-label$="trên 10 điểm"]').first();
  const before = await score.getAttribute('aria-label');
  const charge = item.getByRole('button', { name: /^Trừ/ }), skip = item.getByRole('button', { name: 'Bỏ qua' });
  const first = (await charge.getAttribute('aria-pressed')) === 'true' ? skip : charge;
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(score).not.toHaveAttribute('aria-label', before!);
  const after = (await score.getAttribute('aria-label'))!.split(' ')[0];

  await page.reload();
  await page.getByRole('button', { name: /Lịch sử/ }).click();
  await expect(page.getByRole('dialog')).toContainText(after);
});
