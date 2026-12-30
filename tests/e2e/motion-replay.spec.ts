import { expect, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

function buildFixtureCsvs(frameCount = 20) {
  const framesLines = [
    'frame_id,video_id,sequence_id,subject_id,frame_index,timestamp_ms,pose_detected,stance_label,stance_side,stance_phase,stance_event_id,arm_label,arm_side,arm_phase,arm_event_id,kick_label,kick_side,kick_phase,kick_event_id',
  ];
  const poseLines = ['frame_id,landmark_index,x,y,z,world_x,world_y,world_z,visibility'];
  const handLines = ['frame_id,hand,landmark_index,world_x,world_y,world_z'];

  // Simple anatomical T-pose / punching silhouette in normalized + world coords
  const basePose: [number, number, number, number, number, number][] = Array.from(
    { length: 33 },
    (_, i) => [0.5, 0.2 + i * 0.015, 0, 0, -0.5 + i * 0.03, 0],
  );
  // Key joints for natural rendering
  basePose[0] = [0.5, 0.22, -0.1, 0, -0.62, -0.1]; // nose
  basePose[11] = [0.56, 0.34, 0, 0.17, -0.42, 0]; // L shoulder
  basePose[12] = [0.44, 0.34, 0, -0.17, -0.42, 0]; // R shoulder
  basePose[13] = [0.61, 0.44, -0.05, 0.28, -0.24, -0.05]; // L elbow
  basePose[14] = [0.39, 0.44, -0.05, -0.28, -0.24, -0.05]; // R elbow
  basePose[15] = [0.64, 0.54, -0.12, 0.34, -0.12, -0.15]; // L wrist
  basePose[16] = [0.36, 0.42, -0.22, -0.24, -0.26, -0.25]; // R wrist
  basePose[23] = [0.54, 0.58, 0, 0.1, 0, 0]; // L hip
  basePose[24] = [0.46, 0.58, 0, -0.1, 0, 0]; // R hip
  basePose[25] = [0.55, 0.72, 0, 0.12, 0.42, 0]; // L knee
  basePose[26] = [0.45, 0.72, 0, -0.12, 0.42, 0]; // R knee
  basePose[27] = [0.56, 0.86, 0, 0.14, 0.82, 0]; // L ankle
  basePose[28] = [0.44, 0.86, 0, -0.14, 0.82, 0]; // R ankle

  for (let f = 0; f < frameCount; f++) {
    const fid = `TEST_0001_${String(f).padStart(6, '0')}`;
    const ts = ((f * 1000) / 30).toFixed(3);
    const punchOffset = Math.sin((f / frameCount) * Math.PI * 2) * 0.06;

    framesLines.push(
      `${fid},TEST_0001,SEQ_TEST,SUBJ_01,${f},${ts},true,AP_KUBI,LEFT,END,S001,MOMTONG_JIREUGI,RIGHT,EXECUTING,A001,NONE,NONE,NONE,`,
    );

    for (let i = 0; i < 33; i++) {
      const [x, y, z, wx, wy, wz] = basePose[i];
      const dz = i === 16 ? -punchOffset * 2 : 0;
      const dy = i === 16 ? -punchOffset * 0.5 : 0;
      poseLines.push(
        `${fid},${i},${x.toFixed(4)},${(y + dy).toFixed(4)},${(z + dz).toFixed(4)},${wx.toFixed(4)},${(wy + dy).toFixed(4)},${(wz + dz).toFixed(4)},0.97`,
      );
    }

    for (const side of ['LEFT', 'RIGHT']) {
      for (let i = 0; i < 21; i++) {
        const spread = (i % 5) * 0.012;
        const reach = Math.floor(i / 5) * 0.025;
        handLines.push(`${fid},${side},${i},${spread.toFixed(4)},${(-reach).toFixed(4)},-0.01`);
      }
    }
  }

  return {
    framesCsv: framesLines.join('\n'),
    poseCsv: poseLines.join('\n'),
    handCsv: handLines.join('\n'),
  };
}

test.describe('Motion Replay (/support/motion-replay)', () => {
  test('supports ZIP, simultaneous 3-CSV, and individual CSV intake plus full playback controls', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    const fixtures = buildFixtureCsvs(24);
    const zipBytes = zipSync({
      'nested/dataset_frames.csv': strToU8(fixtures.framesCsv),
      'nested/pose_landmarks.csv': strToU8(fixtures.poseCsv),
      'nested/hand_landmarks.csv': strToU8(fixtures.handCsv),
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/support/motion-replay');
    await expect(page.getByTestId('motion-replay-dropzone')).toBeVisible();

    // 1. Upload ZIP containing all 3 CSVs -> auto-initializes player
    await page.getByTestId('bulk-file-input').setInputFiles({
      name: 'sample-motion.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(zipBytes),
    });
    await expect(page.getByTestId('skeleton-canvas')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('hud-frame')).toContainText('Frame 1 / 24');

    // Verify slim compact 3-file bar inline inside topBar
    const compactBox = await page.getByTestId('compact-intake-bar').boundingBox();
    expect(compactBox).not.toBeNull();
    expect(compactBox!.height).toBeLessThan(56);

    // Verify live technique labels sit in the RIGHT sidebar
    await expect(page.getByTestId('live-state-stance')).toContainText('AP_KUBI');
    await expect(page.getByTestId('live-state-arm')).toContainText('MOMTONG_JIREUGI');
    const canvasBox = await page.getByTestId('skeleton-canvas').boundingBox();
    const labelBox = await page.getByTestId('playhead-technique-bar').boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(labelBox).not.toBeNull();
    expect(labelBox!.x).toBeGreaterThan(canvasBox!.x + canvasBox!.width * 0.5);

    // Verify light-theme Energy chart & 3 lanes visible in the same single screen
    await expect(page.getByTestId('energy-chart-track')).toBeVisible();
    await expect(page.getByTestId('lane-stance')).toBeVisible();
    await expect(page.getByTestId('lane-arm')).toBeVisible();
    await expect(page.getByTestId('lane-kick')).toBeVisible();
    const energyBg = await page
      .getByTestId('energy-chart-track')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(energyBg).toBe('rgb(255, 255, 255)');

    // Verify zero vertical scroll on desktop 1280x800
    const verticalOverflow = await page.evaluate(
      () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
    );
    expect(verticalOverflow).toBeLessThanOrEqual(2);

    await page.getByTestId('toggle-energy-arm').click();
    await expect(page.getByTestId('toggle-energy-arm')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('toggle-energy-arm').click();

    // Step frame forward/backward & scrub timeline
    await page.getByTestId('step-next-btn').click();
    await expect(page.getByTestId('hud-frame')).toContainText('Frame 2 / 24');
    await page.getByTestId('step-prev-btn').click();
    await expect(page.getByTestId('hud-frame')).toContainText('Frame 1 / 24');

    await page.getByTestId('timeline-slider').fill('10');
    await expect(page.getByTestId('hud-frame')).toContainText('Frame 11 / 24');

    // Speed, Loop, Play/Pause, Restart
    await page.getByTestId('speed-1').click();
    await page.getByTestId('loop-btn').click();
    await expect(page.getByTestId('loop-btn')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('play-pause-btn').click();
    await expect
      .poll(() => page.getByTestId('hud-frame').textContent(), { timeout: 2000 })
      .not.toBe('Frame 11 / 24');
    await page.getByTestId('play-pause-btn').click();
    await page.getByTestId('speed-2').click();

    await page.getByTestId('restart-btn').click();
    await expect(page.getByTestId('hud-frame')).toContainText('Frame 1 / 24');

    // Layer toggles & 2D/3D toggle
    await page.getByTestId('toggle-left-hand-btn').click();
    await expect(page.getByTestId('toggle-left-hand-btn')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('toggle-left-hand-btn').click();

    await page.getByTestId('view-3d-btn').click();
    await page.getByTestId('zoom-in-btn').click();
    await page.getByTestId('reset-view-btn').click();
    await page.getByTestId('view-2d-btn').click();

    // Landmark inspection via sidebar list
    await page.getByTestId('landmark-row-pose-15').click();
    await expect(page.getByTestId('selected-landmark-info')).toContainText('Left Wrist');

    // Check desktop horizontal overflow
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(desktopOverflow).toBeLessThanOrEqual(1);

    // 2. Clear and upload 3 CSVs simultaneously in shuffled order with renamed names
    await page.getByTestId('clear-all-btn').click();
    await expect(page.getByTestId('motion-replay-dropzone')).toBeVisible();
    await page.getByTestId('bulk-file-input').setInputFiles([
      {
        name: 'custom_hands.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(fixtures.handCsv),
      },
      {
        name: 'custom_pose.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(fixtures.poseCsv),
      },
      {
        name: 'custom_frames.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(fixtures.framesCsv),
      },
    ]);
    await expect(page.getByTestId('skeleton-canvas')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('hud-frame')).toContainText('Frame 1 / 24');

    // 3. Clear and upload individual CSV files one by one
    await page.getByTestId('clear-all-btn').click();
    await page.getByTestId('input-dataset_frames').setInputFiles({
      name: 'dataset_frames.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(fixtures.framesCsv),
    });
    await expect(page.getByTestId('motion-replay-dropzone')).toBeVisible();

    await page.getByTestId('input-pose_landmarks').setInputFiles({
      name: 'pose_landmarks.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(fixtures.poseCsv),
    });
    await expect(page.getByTestId('skeleton-canvas')).toBeVisible({ timeout: 10000 });

    await page.getByTestId('input-hand_landmarks').setInputFiles({
      name: 'hand_landmarks.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(fixtures.handCsv),
    });
    await expect(page.getByTestId('toggle-left-hand-btn')).toContainText('(24)');

    // Remove optional hand file -> still plays pose cleanly
    await page.getByTestId('remove-hand_landmarks').click();
    await expect(page.getByTestId('toggle-left-hand-btn')).toContainText('(0)');

    // Mobile responsive check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBeLessThanOrEqual(1);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
