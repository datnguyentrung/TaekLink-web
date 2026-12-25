import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: '320x500', width: 320, height: 500 },
  { name: '375x812', width: 375, height: 812 },
  { name: '430x800', width: 430, height: 800 },
  { name: '1440x900', width: 1440, height: 900 },
];

test.describe('TaekLink Photo Lab (/take-a-photo)', () => {
  test('opens from /support card and switches across all tabs and dialogs', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/support');
    const card = page.getByTestId('support-tool-card-photo-lab');
    await expect(card).toBeVisible();
    await page.getByTestId('open-tool-photo-lab').click();

    await expect(page).toHaveURL(/\/take-a-photo$/);
    await expect(page.getByTestId('photo-lab-page')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Photo Lab', exact: true })).toBeVisible();

    // Switch through all 4 tabs
    await page.getByTestId('photo-lab-tab-analyze').click();
    await expect(page.getByText('Chưa chọn ảnh để phân tích')).toBeVisible();

    await page.getByTestId('photo-lab-tab-compare').click();
    await expect(page.getByText('Cần ít nhất 2 ảnh để so sánh')).toBeVisible();

    await page.getByTestId('photo-lab-tab-motion').click();
    await expect(page.getByText('Chưa có chuỗi ảnh chuyển động')).toBeVisible();

    await page.getByTestId('photo-lab-tab-capture').click();
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await expect(page.getByRole('dialog', { name: 'Thiết lập nâng cao' })).toBeVisible();
    await page.getByRole('button', { name: 'Đóng' }).click();

    await page.getByRole('button', { name: 'Preset' }).click();
    await expect(page.getByRole('dialog', { name: 'Quản lý preset' })).toBeVisible();
    await page.getByRole('button', { name: 'Đóng' }).click();

    expect(errors).toEqual([]);
  });

  test('counts, moves and preserves photos when deleting albums', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/take-a-photo');
    await expect(page.getByTestId('photo-lab-page')).toBeVisible();
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('taeklink_photo_lab_v1');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = db.transaction(['photos', 'photoBlobs', 'albums'], 'readwrite');
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error);
          const albums = transaction.objectStore('albums');
          albums.put({ id: 'source-album', name: 'Album nguồn', createdAt: 1 });
          albums.put({ id: 'target-album', name: 'Album đích', createdAt: 2 });
          for (let i = 1; i <= 2; i++) {
            const id = `photo-move-${i}`;
            transaction.objectStore('photos').put({
              id, title: `Ảnh chuyển ${i}`, albumId: 'source-album', createdAt: i, favorite: i === 1,
              techniqueGroup: 'normal', captureMode: 'manual', width: 1, height: 1, softDeletedAt: null,
            });
            const originalBlob = new Blob(['photo bytes']);
            transaction.objectStore('photoBlobs').put({ photoId: id, originalBlob, thumbnailBlob: originalBlob });
          }
        });
      } finally {
        db.close();
      }
    });
    await page.reload();

    const gallery = page.getByRole('complementary', { name: 'Thư viện ảnh phiên' });
    const filter = gallery.getByRole('combobox', { name: 'Lọc album' });
    await expect(filter.locator('option[value="source-album"]')).toHaveText('Album nguồn (2)');
    await expect(filter.locator('option[value="target-album"]')).toHaveText('Album đích (0)');
    await filter.selectOption('source-album');
    const selectButtons = gallery.getByRole('button', { name: 'Chọn ảnh', exact: true });
    await expect(selectButtons).toHaveCount(2);
    for (const checkbox of await selectButtons.all()) {
      await checkbox.click();
    }
    await expect(gallery.getByText('Chuyển 2 ảnh đã chọn')).toBeVisible();
    await gallery.getByRole('combobox', { name: 'Album đích' }).selectOption('target-album');
    await gallery.getByRole('button', { name: 'Chuyển ảnh', exact: true }).click();
    await expect(gallery.getByRole('button', { name: 'Chọn ảnh', exact: true })).toHaveCount(0);

    await page.reload();
    await filter.selectOption('target-album');
    await expect(gallery.getByRole('button', { name: 'Chọn ảnh', exact: true })).toHaveCount(2);
    await expect(gallery.getByText('Ảnh chuyển 1', { exact: true })).toBeVisible();
    await expect(gallery.getByText('Ảnh chuyển 2', { exact: true })).toBeVisible();

    await expect(filter.locator('option[value="target-album"]')).toHaveText('Album đích (2)');
    await gallery.getByRole('button', { name: 'Xóa album', exact: true }).click();
    await gallery.getByRole('button', { name: 'Xác nhận xóa', exact: true }).click();
    await expect(filter).toHaveValue('none');
    await expect(filter.locator('option[value="none"]')).toHaveText('Chưa có album (2)');
    await expect(selectButtons).toHaveCount(2);

    await filter.selectOption('album-kick-ap-chagi');
    await gallery.getByRole('button', { name: 'Xóa album', exact: true }).click();
    await gallery.getByRole('button', { name: 'Xác nhận xóa', exact: true }).click();
    await expect(filter).toHaveValue('none');
    await page.reload();
    await filter.selectOption('none');
    await expect(filter.locator('option[value="album-kick-ap-chagi"]')).toHaveCount(0);
    await expect(filter.locator('option[value="target-album"]')).toHaveCount(0);
    await expect(selectButtons).toHaveCount(2);
  });

  test('opens a library photo directly in the light analysis workspace', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/take-a-photo');
    await page.getByTestId('photo-lab-tab-analyze').click();
    await page.getByRole('button', { name: 'Mở thư viện', exact: true }).click();
    const library = page.getByRole('dialog', { name: 'Thư viện ảnh' });
    await expect(library).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(library).not.toBeVisible();

    await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 420;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#abc0d4';
      ctx.fillRect(0, 0, 640, 420);
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob(value => resolve(value!), 'image/png'));
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('taeklink_photo_lab_v1');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(['photos', 'photoBlobs'], 'readwrite');
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          tx.objectStore('photos').put({
            id: 'review-photo', title: 'Ảnh kiểm tra', width: 640, height: 420, createdAt: 1,
            captureMode: 'manual', techniqueGroup: 'normal', note: '', albumId: null, analysisStatus: 'no-pose',
          });
          tx.objectStore('photoBlobs').put({ photoId: 'review-photo', originalBlob: blob, thumbnailBlob: blob });
        });
      } finally {
        db.close();
      }
    });
    await page.reload();
    await page.getByTestId('photo-lab-tab-analyze').click();
    await page.getByRole('button', { name: 'Mở thư viện', exact: true }).click();
    await library.getByRole('button', { name: 'Phân tích lại Ảnh kiểm tra', exact: true }).click();
    await expect(library).not.toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ảnh kiểm tra', exact: true })).toBeVisible();
    await expect(page.getByText('Không tìm thấy tư thế rõ trong ảnh.', { exact: false })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Hiển thị', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Lớp hiển thị' })).toBeVisible();
    await page.getByRole('button', { name: 'Đo & ghi chú', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Ghi chú ảnh' })).toBeVisible();
    await expect(page.getByTestId('photo-lab-page')).toHaveCSS('background-color', 'rgb(243, 246, 250)');

    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.getByRole('button', { name: 'Thư viện', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('contains a wide photo and saves, undoes and redoes a dragged landmark', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1080 });
    await page.goto('/take-a-photo');
    await page.getByTestId('photo-lab-tab-analyze').click();
    await expect(page.getByRole('button', { name: 'Mở thư viện', exact: true })).toBeVisible();
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1920;
      canvas.height = 1080;
      const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'));
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('taeklink_photo_lab_v1');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(['photos', 'photoBlobs', 'photoAnalysis'], 'readwrite');
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          const photoId = 'editable-photo';
          tx.objectStore('photos').put({
            id: photoId, title: 'Ảnh kéo điểm', width: 1920, height: 1080, createdAt: 1,
            techniqueGroup: 'kick', captureMode: 'manual', note: '', albumId: null,
          });
          tx.objectStore('photoBlobs').put({ photoId, originalBlob: blob, thumbnailBlob: blob });
          const landmarks = Array.from({ length: 33 }, (_, id) => id === 25
            ? { x: 0.5, y: 0.5, z: 0.2 } : { x: 0.2, y: 0.2, z: 0.1 });
          tx.objectStore('photoAnalysis').put({
            photoId, landmarks, worldLandmarks: landmarks, aspect: 16 / 9, targets: [],
            customAngles: [], customDistances: [], annotations: [],
          });
        });
      } finally {
        db.close();
      }
    });
    await page.reload();
    await page.getByTestId('photo-lab-tab-analyze').click();
    await page.getByRole('button', { name: 'Mở thư viện', exact: true }).click();
    await page.getByRole('dialog', { name: 'Thư viện ảnh' }).getByRole('button', { name: 'Ảnh kéo điểm', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Phân tích lại', exact: true })).toBeEnabled();
    const canvas = page.locator('canvas[aria-label="Ảnh kéo điểm"]');
    const box = (await canvas.boundingBox())!;
    const inspector = (await page.getByRole('complementary', { name: 'Bảng phân tích' }).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(inspector.x);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 30, { steps: 5 });
    await page.mouse.up();
    const savedX = () => page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>(resolve => {
        const request = indexedDB.open('taeklink_photo_lab_v1');
        request.onsuccess = () => resolve(request.result);
      });
      try {
        return await new Promise<number>(resolve => {
          const request = db.transaction('photoAnalysis').objectStore('photoAnalysis').get('editable-photo');
          request.onsuccess = () => resolve(request.result.landmarks[25].x);
        });
      } finally {
        db.close();
      }
    });
    await expect.poll(savedX).toBeGreaterThan(0.54);
    await page.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
    await expect.poll(savedX).toBe(0.5);
    await page.getByRole('button', { name: 'Làm lại', exact: true }).click();
    await expect.poll(savedX).toBeGreaterThan(0.54);
    await page.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
    await expect.poll(savedX).toBe(0.5);

    const zoomIn = page.getByRole('button', { name: 'Phóng to ảnh', exact: true });
    await zoomIn.click();
    await zoomIn.click();
    await expect(page.getByRole('button', { name: 'Vừa khung', exact: true })).toContainText('150%');
    const zoomedBox = (await canvas.boundingBox())!;
    expect(zoomedBox.width).toBe(box.width);
    expect(zoomedBox.x + zoomedBox.width).toBeLessThanOrEqual(inspector.x);

    await page.getByRole('button', { name: 'Kéo ảnh', exact: true }).click();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 80, y + 35, { steps: 5 });
    await page.mouse.up();
    expect(await savedX()).toBe(0.5);
    await page.getByRole('button', { name: 'Kéo điểm', exact: true }).click();
    await page.mouse.move(x + 80, y + 35);
    await page.mouse.down();
    await page.mouse.move(x + 125, y + 35, { steps: 5 });
    await page.mouse.up();
    await expect.poll(savedX).toBeGreaterThan(0.52);
    await expect.poll(savedX).toBeLessThan(0.54);
    await page.getByRole('button', { name: 'Vừa khung', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Vừa khung', exact: true })).toContainText('100%');
    await page.setViewportSize({ width: 375, height: 812 });
    await zoomIn.click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await page.reload();
    await expect.poll(savedX).toBeGreaterThan(0.52);
  });

  for (const vp of VIEWPORTS) {
    test(`has zero horizontal overflow at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/take-a-photo');
      await expect(page.getByTestId('photo-lab-page')).toBeVisible();

      const overflow = await page.evaluate(() => {
        const doc = document.documentElement;
        const pageOverflow = doc.scrollWidth > doc.clientWidth + 1;
        const badContainers: string[] = [];
        document.querySelectorAll('*').forEach((el) => {
          const style = getComputedStyle(el);
          if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
            if (el.scrollWidth > el.clientWidth + 1) {
              badContainers.push(`${el.tagName}.${el.className}: ${el.scrollWidth}>${el.clientWidth}`);
            }
          }
        });
        return {
          pageOverflow,
          scrollWidth: doc.scrollWidth,
          clientWidth: doc.clientWidth,
          badContainers,
        };
      });

      expect(overflow.pageOverflow, `Page overflow ${overflow.scrollWidth}>${overflow.clientWidth}`).toBe(false);
      expect(overflow.badContainers).toEqual([]);
    });
  }
});
