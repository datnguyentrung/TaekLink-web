import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: '375x812', width: 375, height: 812 },
  { name: '1280x800', width: 1280, height: 800 },
];

test.describe('Video Pose Dataset (/take-a-photo)', () => {
  test('opens from /support card and renders light-mode dropzone with zero console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/support');
    const card = page.getByTestId('support-tool-card-photo-lab');
    await expect(card).toBeVisible();
    await page.getByTestId('open-tool-photo-lab').click();

    await expect(page).toHaveURL(/\/take-a-photo$/);
    await expect(page.getByTestId('photo-lab-page')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cắt video & Xuất Pose Dataset', exact: true })).toBeVisible();
    await expect(page.getByTestId('choose-video-btn')).toBeVisible();
    await expect(page.getByText('dataset_frames.csv')).toBeVisible();
    await expect(page.getByText('pose_landmarks.csv')).toBeVisible();

    expect(errors).toEqual([]);
  });

  for (const vp of VIEWPORTS) {
    test(`has zero horizontal overflow at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/take-a-photo');
      await expect(page.getByTestId('photo-lab-page')).toBeVisible();

      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
      });
      expect(overflow).toBe(false);
    });
  }
});
