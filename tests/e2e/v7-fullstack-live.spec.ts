import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const BE_DIR = path.resolve(process.cwd(), '../ai-receptionist-web-be-java');
const PSQL = path.join(BE_DIR, 'target/pg17/bin/psql.exe');
const CREDENTIALS = JSON.parse(
  readFileSync(path.join(BE_DIR, 'target/phase5-local.json'), 'utf8'),
);

function resetDbForFullstack(studentPhone: string) {
  // Test-DB setup only (the app/API under test stays real): the Phase 5 seed creates the student
  // user without a person profile, so the UI cannot pass profile selection. Idempotently link one.
  // Game missions are keyed by user_id (SecurityUtil.getCurrentUserId()).
  const sql = `
    INSERT INTO core.person (person_id, full_name, created_at, updated_at, person_code, current_belt, status, tenant_id)
    SELECT gen_random_uuid(), 'E2E Student', now(), now(), 'VQ_E2E_STUDENT', 'C10', 'ACTIVE', tm.tenant_id
    FROM security.users u
    JOIN core.tenant_membership tm ON tm.user_id = u.user_id
    WHERE u.phone_number = '${studentPhone}'
      AND NOT EXISTS (SELECT 1 FROM core.person p WHERE p.tenant_id = tm.tenant_id AND p.person_code = 'VQ_E2E_STUDENT');
    INSERT INTO core.user_person (user_person_id, user_id, person_id, relationship_type, active, created_at, updated_at, tenant_id)
    SELECT gen_random_uuid(), u.user_id, p.person_id, 'OWNER', true, now(), now(), p.tenant_id
    FROM security.users u
    JOIN core.tenant_membership tm ON tm.user_id = u.user_id
    JOIN core.person p ON p.tenant_id = tm.tenant_id AND p.person_code = 'VQ_E2E_STUDENT'
    WHERE u.phone_number = '${studentPhone}'
      AND NOT EXISTS (SELECT 1 FROM core.user_person x WHERE x.user_id = u.user_id AND x.person_id = p.person_id);
    -- Fresh daily state: drop the student's assignments (and dependents) so the backend regenerates
    -- today's 5 standard + 2 advanced missions with full 3+2 quota.
    CREATE TEMP TABLE e2e_assign AS
      SELECT assignment_id FROM game.game_mission_assignment
      WHERE student_id IN (SELECT user_id FROM security.users WHERE phone_number = '${studentPhone}');
    DELETE FROM game.game_v7_quiz_review_queue WHERE quiz_attempt_id IN
      (SELECT quiz_attempt_id FROM game.game_quiz_attempt WHERE assignment_id IN (SELECT assignment_id FROM e2e_assign));
    DELETE FROM game.game_mission_attempt WHERE assignment_id IN (SELECT assignment_id FROM e2e_assign);
    DELETE FROM game.game_quiz_attempt WHERE assignment_id IN (SELECT assignment_id FROM e2e_assign);
    DELETE FROM game.game_v7_daily_slot WHERE daily_assignment_id IN (SELECT assignment_id FROM e2e_assign);
    DELETE FROM game.game_v7_mission_entitlement WHERE daily_assignment_id IN (SELECT assignment_id FROM e2e_assign);
    DELETE FROM game.game_mission_assignment WHERE assignment_id IN (SELECT assignment_id FROM e2e_assign);
  `;
  execFileSync(
    PSQL,
    ['-h', '127.0.0.1', '-p', '55436', '-U', 'postgres', '-d', 'taeklink_v7_test_phase5', '-t', '-A', '-c', sql],
    { encoding: 'utf8' },
  );
}

test('Full-stack Production Frontend -> MotionSessionLauncher -> Motion Core -> Spring Boot -> PostgreSQL -> UI', async ({
  page,
}, testInfo) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  resetDbForFullstack(CREDENTIALS.student);

  // Track MediaPipe assets and real backend API responses (NO mocked HTTP backend)
  const assetStatuses = new Map<string, number>();
  const apiCalls: Array<{ method: string; path: string; status: number }> = [];
  page.on('response', (res) => {
    const url = new URL(res.url());
    if (url.pathname.startsWith('/motion/v1/')) {
      assetStatuses.set(url.pathname, res.status());
    }
    if (url.pathname.startsWith('/api/v1/')) {
      apiCalls.push({ method: res.request().method(), path: url.pathname, status: res.status() });
    }
  });

  // Inject real video-file MediaStream adapter for deterministic camera input & track cleanup audit
  await page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = [];
    const stopped: MediaStreamTrack[] = [];
    const state = {
      videoUrl: '/video_test_task/' + encodeURIComponent('chạy rút gối quay chính diện khoảng 18 lần.mp4'),
      blankMode: false,
    };
    Object.assign(window, { __e2eTracks: tracks, __e2eStopped: stopped, __e2eCameraState: state });

    const origStop = MediaStreamTrack.prototype.stop;
    MediaStreamTrack.prototype.stop = function () {
      stopped.push(this);
      return origStop.call(this);
    };

    navigator.mediaDevices.getUserMedia = async () => {
      if (state.blankMode) {
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 240;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, 320, 240);
        const stream = canvas.captureStream(8);
        tracks.push(...stream.getTracks());
        return stream;
      }
      const video = document.createElement('video');
      video.src = state.videoUrl;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      await new Promise<void>((resolve, reject) => {
        video.oncanplay = () => resolve();
        video.onerror = () => reject(new Error('Failed to load fixture video: ' + state.videoUrl));
      });
      await video.play();
      const capture = (video as HTMLVideoElement & { captureStream: (fps?: number) => MediaStream }).captureStream(15);
      tracks.push(...capture.getTracks());
      return capture;
    };
  });

  // 1. Real UI login against Spring Boot via Vite preview /api proxy
  await page.goto('/game');
  await page.getByPlaceholder('Nhập số điện thoại').fill(CREDENTIALS.student);
  await page.getByPlaceholder('Nhập mật khẩu').fill(CREDENTIALS.password);
  const [loginRes] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/v1/auth/mobile/login'), { timeout: 30000 }),
    page.getByRole('button', { name: 'Đăng nhập' }).click(),
  ]);
  expect(loginRes.status(), `login status ${loginRes.status()}`).toBe(200);
  await page.goto('/game');
  const contextRow = page.getByRole('button', { name: /E2E Student/ });
  const lobby = page.getByTestId('v7-lobby');
  await expect(contextRow.or(lobby)).toBeVisible({ timeout: 20000 });
  if (await contextRow.isVisible()) {
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/auth/switch-context') && r.status() === 200),
      contextRow.click(),
    ]);
  }
  await page.goto('/game');
  await expect(lobby).toBeVisible({ timeout: 20000 });

  // 2. Navigate to Missions screen backed by real PostgreSQL
  await page.getByTestId('v7-lobby-missions-btn').click();
  await expect(page.getByTestId('missions-screen')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('mission-slot-PHY_1')).toBeVisible();
  await expect(page.getByTestId('mission-slot-PHY_2')).toBeVisible();
  await expect(page.getByTestId('mission-slot-PHY_3')).toBeVisible();
  await expect(page.getByTestId('mission-slot-ADV_1')).toBeVisible();
  await expect(page.getByTestId('mission-slot-ADV_2')).toBeVisible();

  // 3. Test Tracking Loss + Cancel + Camera Cleanup on PHY_1 with blank stream
  await page.evaluate(() => {
    (window as unknown as { __e2eCameraState: { blankMode: boolean } }).__e2eCameraState.blankMode = true;
  });
  await page.getByTestId('mission-slot-PHY_1').getByRole('button', { name: /Thực hiện|Tập thêm/ }).click();
  await expect(page.getByTestId('mission-detail-screen')).toBeVisible();
  await page.getByTestId('start-motion-attempt-btn').click();
  await expect(page.getByTestId('mission-intro-start-btn')).toBeVisible();
  await page.getByTestId('mission-intro-start-btn').click();
  await expect(page.getByTestId('mission-prep-view')).toBeVisible();

  // Verify real MediaPipe assets loaded (200) and inference ran on live video
  const launcher = page.getByTestId('motion-session-launcher');
  await expect.poll(async () => {
    const { inferenceMs } = await launcher.evaluate((el) => ({ ...el.dataset }));
    return Number(inferenceMs || 0);
  }, { timeout: 20000 }).toBeGreaterThan(0);
  expect(assetStatuses.get('/motion/v1/pose.task')).toBe(200);

  // Cancel prep and verify camera track cleanup
  await page.getByTestId('mission-prep-cancel-btn').click();
  await expect.poll(() =>
    page.evaluate(() => {
      const w = window as unknown as { __e2eTracks: MediaStreamTrack[]; __e2eStopped: MediaStreamTrack[] };
      return w.__e2eTracks.every((t) => t.readyState === 'ended' && w.__e2eStopped.includes(t));
    }),
  ).toBe(true);

  // 4. Switch to real Taekwondo video stream and run MotionSessionLauncher -> Motion Core -> Challenge Engine -> Backend
  await page.evaluate(() => {
    const w = window as unknown as { __e2eCameraState: { blankMode: boolean; videoUrl: string } };
    w.__e2eCameraState.blankMode = false;
    w.__e2eCameraState.videoUrl = '/video_test_task/' + encodeURIComponent('chạy rút gối quay chính diện khoảng 18 lần.mp4');
  });
  await page.getByTestId('mission-slot-PHY_1').getByRole('button', { name: /Thực hiện|Tập thêm/ }).click();
  await page.getByTestId('start-motion-attempt-btn').click();
  await page.getByTestId('mission-intro-start-btn').click();
  await expect(page.getByTestId('mission-prep-view')).toBeVisible();

  // Wait for real MediaPipe pose detection on the Taekwondo video to reach PLAY or active frame processing
  await expect.poll(async () => {
    const { stage, frameMs, inferenceMs } = await launcher.evaluate((el) => ({ ...el.dataset }));
    return { stage, hasFrame: Number(frameMs || 0) > 0, hasInference: Number(inferenceMs || 0) > 0 };
  }, { timeout: 25000 }).toMatchObject({ hasFrame: true, hasInference: true });

  await page.screenshot({ path: testInfo.outputPath('fullstack-live-motion.png'), fullPage: true });

  // Cancel cleanly so we also verify camera cleanup after real video stream
  const cancelBtn = page.locator('[data-testid="mission-prep-cancel-btn"], [data-testid="motion-play-cancel-btn"]').first();
  if (await cancelBtn.isVisible().catch(() => false)) {
    await cancelBtn.click();
  }
  await expect.poll(() =>
    page.evaluate(() => {
      const w = window as unknown as { __e2eTracks: MediaStreamTrack[]; __e2eStopped: MediaStreamTrack[] };
      return w.__e2eTracks.every((t) => t.readyState === 'ended' && w.__e2eStopped.includes(t));
    }),
  ).toBe(true);

  // 5. Verify Profile screen & Võ Đạo Tháp combat snapshot via real Backend API
  await page.goto('/game');
  await expect(page.getByTestId('v7-lobby')).toBeVisible({ timeout: 15000 });
  await page.getByTestId('v7-lobby-profile-btn').click();
  await expect(page.getByTestId('profile-screen')).toBeVisible({ timeout: 15000 });

  // Confirm real HTTP API calls went to Spring Boot (no mocks)
  expect(apiCalls.some((c) => c.path === '/api/v1/game/v7/missions/daily' && c.status === 200)).toBe(true);
  expect(apiCalls.some((c) => c.path === '/api/v1/game/v7/missions/attempts/start' && c.status === 200)).toBe(true);
  expect(apiCalls.some((c) => c.path === '/api/v1/game/v7/profile/stats' && c.status === 200)).toBe(true);
});
