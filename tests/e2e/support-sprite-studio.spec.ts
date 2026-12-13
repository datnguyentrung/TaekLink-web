import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

/**
 * Generates a valid synthetic RGBA PNG buffer in Node without external image deps.
 */
function buildSyntheticPngBuffer(
  width: number,
  height: number,
  drawPixel: (x: number, y: number) => [number, number, number, number],
): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };
  const makeChunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 4, 'ascii');
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = drawPixel(x, y);
      const p = rowStart + 1 + x * 4;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
      raw[p + 3] = a;
    }
  }

  const idat = deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

test.describe('Support Tools Hub & Sprite Sheet Studio E2E', () => {
  test('Scenario 01: Support Hub lists Sprite Sheet Studio and navigates cleanly', async ({
    page,
  }) => {
    await page.goto('/support');
    await expect(page.getByRole('heading', { name: 'Support Tools' })).toBeVisible();
    await expect(page.getByTestId('support-tool-card-sprite-sheet-studio')).toBeVisible();

    await page.getByTestId('open-tool-sprite-sheet-studio').click();
    await expect(page).toHaveURL(/\/support\/sprite-sheet-studio$/);
    await expect(page.getByTestId('sprite-sheet-studio-workspace')).toBeVisible();

    await page.getByRole('link', { name: 'Công cụ hỗ trợ' }).click();
    await expect(page).toHaveURL(/\/support$/);
  });

  test('Scenarios 02, 03, 10, 11, 12, 13, 14: Import, 9x9 Slice, Multi-Sequence, Exports & Volatility', async ({
    page,
  }) => {
    await page.goto('/support/sprite-sheet-studio');

    // Right panel starts collapsed before Generate
    await expect(page.getByTestId('studio-right-panel')).toHaveCount(0);

    // Create a 288x288 PNG with 9x9 colored sprites (32x32 each)
    const png9x9 = buildSyntheticPngBuffer(288, 288, (x, y) => {
      const lx = x % 32;
      const ly = y % 32;
      if (lx >= 6 && lx < 26 && ly >= 6 && ly < 26) {
        const cell = Math.floor(y / 32) * 9 + Math.floor(x / 32);
        return [(cell * 17) % 255, (cell * 37) % 255, 200, 255];
      }
      return [0, 0, 0, 0];
    });

    await page.getByTestId('image-file-input').setInputFiles({
      name: 'hero_9x9.png',
      mimeType: 'image/png',
      buffer: png9x9,
    });

    await expect(page.getByTestId('source-image-meta')).toContainText('288 × 288');
    await expect(page.getByTestId('source-image-meta')).toContainText('Có (RGBA)');

    // Select 9x9 grid preset -> 81 frames
    await page.getByTestId('grid-preset-9x9').click();
    await page.getByTestId('generate-frames-btn').click();

    // Right panel auto-opens with 81 frames
    await expect(page.getByTestId('studio-right-panel')).toBeVisible();
    await expect(page.getByTestId('studio-status-bar')).toContainText('Số frame: 81');

    // Viewport layout lock check: no outer/horizontal/left scroll; only right panel tabContent scrolls vertically
    await page.setViewportSize({ width: 1280, height: 768 });
    const layoutMetrics = await page.evaluate(() => {
      const doc = document.documentElement;
      const leftPanel = document.querySelector('aside:first-of-type');
      const rightTabContent = document.querySelector('[data-testid="studio-right-panel"] > div:nth-child(2)');
      const leftCs = leftPanel ? getComputedStyle(leftPanel) : null;
      const rightCs = rightTabContent ? getComputedStyle(rightTabContent) : null;
      return {
        docScrollH: doc.scrollHeight,
        winInnerH: window.innerHeight,
        docScrollW: doc.scrollWidth,
        winInnerW: window.innerWidth,
        leftOverflowY: leftCs?.overflowY,
        leftOverflowX: leftCs?.overflowX,
        rightOverflowY: rightCs?.overflowY,
        rightOverflowX: rightCs?.overflowX,
      };
    });
    expect(layoutMetrics.docScrollH).toBeLessThanOrEqual(layoutMetrics.winInnerH);
    expect(layoutMetrics.docScrollW).toBeLessThanOrEqual(layoutMetrics.winInnerW);
    expect(layoutMetrics.leftOverflowY).toBe('hidden');
    expect(layoutMetrics.leftOverflowX).toBe('hidden');
    expect(layoutMetrics.rightOverflowY).toBe('auto');
    expect(layoutMetrics.rightOverflowX).toBe('hidden');

    // Select frame #0 and frame #1, add to Idle sequence, then add #0 again (duplicate frame ref)
    await page.getByTestId('frame-card-0').click();
    await page.getByTestId('add-selected-to-seq-btn').click();
    await page.getByTestId('frame-card-1').click();
    await page.getByTestId('add-selected-to-seq-btn').click();
    await page.getByTestId('frame-card-0').click();
    await page.getByTestId('add-selected-to-seq-btn').click();

    await page.getByTestId('right-tab-ANIMATIONS').click();
    await expect(page.getByTestId('timeline-item-0')).toBeVisible();
    await expect(page.getByTestId('timeline-item-1')).toBeVisible();
    await expect(page.getByTestId('timeline-item-2')).toBeVisible();

    // Create a second sequence "Walk" and verify switching preserves Idle's 3 items
    await page.getByTestId('new-sequence-name-input').fill('Walk');
    await page.getByTestId('create-sequence-btn').click();
    await expect(page.getByTestId('sequence-selector')).toContainText('Idle (3 items)');

    // Switch back to Idle for exports
    const idleOptionValue = await page
      .getByTestId('sequence-selector')
      .locator('option', { hasText: 'Idle' })
      .getAttribute('value');
    await page.getByTestId('sequence-selector').selectOption(idleOptionValue!);

    // Export GIF, APNG, WebP, Atlas, and Bulk ZIP
    await page.getByTestId('right-tab-EXPORT').click();

    const gifDl = page.waitForEvent('download');
    await page.getByTestId('export-gif-btn').click();
    const gifFile = await gifDl;
    expect(gifFile.suggestedFilename()).toMatch(/\.gif$/);
    const gifBytes = await fs.readFile(await gifFile.path());
    expect(gifBytes.subarray(0, 6).toString('ascii')).toBe('GIF89a');

    const apngDl = page.waitForEvent('download');
    await page.getByTestId('export-apng-btn').click();
    const apngFile = await apngDl;
    expect(apngFile.suggestedFilename()).toMatch(/\.apng$/);
    const apngBytes = await fs.readFile(await apngFile.path());
    expect(apngBytes.includes(Buffer.from('acTL'))).toBe(true);

    const webpDl = page.waitForEvent('download');
    await page.getByTestId('export-webp-btn').click();
    const webpFile = await webpDl;
    expect(webpFile.suggestedFilename()).toMatch(/\.webp$/);
    const webpBytes = await fs.readFile(await webpFile.path());
    expect(webpBytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(webpBytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    expect(webpBytes.includes(Buffer.from('ANIM'))).toBe(true);

    const zipDl = page.waitForEvent('download');
    await page.getByTestId('export-zip-btn').click();
    const zipFile = await zipDl;
    expect(zipFile.suggestedFilename()).toBe('sprite-assets.zip');
    const zipBytes = await fs.readFile(await zipFile.path());
    expect(zipBytes.subarray(0, 2).toString('ascii')).toBe('PK');

    // Scenario 14: Reload resets RAM-only workspace and leaves zero persisted image/workspace data
    await page.reload();
    await expect(page.getByTestId('studio-status-bar')).toContainText('Chưa tải ảnh');
    await expect(page.getByTestId('studio-status-bar')).toContainText('Số frame: 0');
    const storageCheck = await page.evaluate(() => ({
      localKeys: Object.keys(localStorage).filter((k) => k.includes('sprite')),
      sessionKeys: Object.keys(sessionStorage).filter((k) => k.includes('sprite')),
    }));
    expect(storageCheck.localKeys).toHaveLength(0);
    expect(storageCheck.sessionKeys).toHaveLength(0);
  });

  test('Scenarios 04 & 05: Boundary violation suggest/apply and No-Safe-Cut honest failure', async ({
    page,
  }) => {
    await page.goto('/support/sprite-sheet-studio');

    // Scenario 04: 100x50 2x1 sheet where left sprite extends to x=53, transparent gutter at x=54..56
    const offsetSheet = buildSyntheticPngBuffer(100, 50, (x, y) => {
      if (y >= 10 && y < 40 && ((x >= 10 && x <= 53) || (x >= 57 && x <= 90))) {
        return [220, 40, 40, 255];
      }
      return [0, 0, 0, 0];
    });

    await page.getByTestId('image-file-input').setInputFiles({
      name: 'boundary_violation.png',
      mimeType: 'image/png',
      buffer: offsetSheet,
    });
    await page.getByTestId('grid-columns-input').fill('2');
    await page.getByTestId('grid-rows-input').fill('1');

    await page.getByTestId('suggest-cuts-btn').click();
    await expect(page.getByTestId('smart-cut-status')).toContainText('Found safe transparent gutters');
    await page.getByTestId('apply-cuts-btn').click();
    await expect(page.getByTestId('smart-cut-status')).toContainText('Applied suggested cut lines cleanly');

    // Scenario 05: Continuous opaque band across x=50 with no safe gutter
    const overlapSheet = buildSyntheticPngBuffer(100, 50, (x, y) => {
      if (y >= 10 && y < 40 && x >= 10 && x <= 90) {
        return [40, 220, 40, 255];
      }
      return [0, 0, 0, 0];
    });
    await page.getByTestId('image-file-input').setInputFiles({
      name: 'no_safe_cut.png',
      mimeType: 'image/png',
      buffer: overlapSheet,
    });
    await page.getByTestId('grid-columns-input').fill('2');
    await page.getByTestId('grid-rows-input').fill('1');

    await page.getByTestId('suggest-cuts-btn').click();
    await expect(page.getByTestId('smart-cut-status')).toContainText('unavoidable sprite overlap');
  });
});
