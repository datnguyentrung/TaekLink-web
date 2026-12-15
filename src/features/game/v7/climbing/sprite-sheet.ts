import { getCachedImageSync, loadCachedImage } from '../runtime/lifecycle';

/**
 * ClimbSpriteSheet — 4x3 (12-frame) spritesheet slicer & bottom-center foot-anchored
 * offscreen canvas cache for TBot climbing animations.
 */

export interface CachedSpriteFrame {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

const ALPHA_THRESHOLD = 12;
const COLS = 4;
const ROWS = 3;

export class ClimbSpriteSheet {
  private readonly frames: Array<CachedSpriteFrame | null> = new Array(COLS * ROWS).fill(null);
  private loaded = false;
  private refHeight = 1;

  constructor(src = '/game/v7/tbot-climb-sheet.png') {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return;
    const cached = getCachedImageSync(src);
    if (cached && cached.naturalWidth > 0 && cached.naturalHeight > 0) {
      this.sliceAndCache(cached);
      return;
    }
    void loadCachedImage(src).then((img) => {
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        this.sliceAndCache(img);
      }
    });
  }

  public isLoaded(): boolean {
    return this.loaded;
  }

  private sliceAndCache(img: HTMLImageElement): void {
    const cellW = Math.floor(img.naturalWidth / COLS);
    const cellH = Math.floor(img.naturalHeight / ROWS);
    if (cellW <= 0 || cellH <= 0) return;

    const scratch = document.createElement('canvas');
    scratch.width = cellW;
    scratch.height = cellH;
    const sCtx = scratch.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return;

    for (let idx = 0; idx < COLS * ROWS; idx++) {
      const col = idx % COLS;
      const row = Math.floor(idx / COLS);
      sCtx.clearRect(0, 0, cellW, cellH);
      sCtx.drawImage(img, col * cellW, row * cellH, cellW, cellH, 0, 0, cellW, cellH);

      const { data } = sCtx.getImageData(0, 0, cellW, cellH);
      let minX = cellW;
      let minY = cellH;
      let maxX = -1;
      let maxY = -1;

      for (let y = 0; y < cellH; y++) {
        for (let x = 0; x < cellW; x++) {
          const alpha = data[(y * cellW + x) * 4 + 3];
          if (alpha > ALPHA_THRESHOLD) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX < minX || maxY < minY) {
        this.frames[idx] = null;
        continue;
      }

      const cropW = maxX - minX + 1;
      const cropH = maxY - minY + 1;

      const frameCanvas = document.createElement('canvas');
      frameCanvas.width = cropW;
      frameCanvas.height = cropH;
      const fCtx = frameCanvas.getContext('2d');
      if (!fCtx) continue;

      fCtx.drawImage(scratch, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
      this.frames[idx] = { canvas: frameCanvas, width: cropW, height: cropH };
    }

    // Use frame 0 (IDLE) height as reference scale so squashed/splatted frames keep natural proportions
    const idleFrame = this.frames[0];
    if (idleFrame && idleFrame.height > 0) {
      this.refHeight = idleFrame.height;
    } else {
      const firstValid = this.frames.find((f) => f !== null);
      this.refHeight = firstValid ? firstValid.height : cellH;
    }

    this.loaded = this.frames.some((f) => f !== null);
  }

  /**
   * Draws `frameIndex` (0..11) anchored at bottom-center `(footX, footY)`
   * with `facing` (`-1 | 1`) horizontal flip. Returns false if frame not ready.
   */
  public drawFrame(
    ctx: CanvasRenderingContext2D,
    frameIndex: number,
    footX: number,
    footY: number,
    targetHeight: number,
    facing: -1 | 1 = 1,
  ): boolean {
    if (!this.loaded) return false;
    const clampedIdx = Math.max(0, Math.min(this.frames.length - 1, Math.floor(frameIndex)));
    const frame = this.frames[clampedIdx] ?? this.frames[0];
    if (!frame) return false;

    const scale = targetHeight / this.refHeight;
    const drawW = frame.width * scale;
    const drawH = frame.height * scale;

    ctx.save();
    ctx.translate(footX, footY);
    ctx.scale(facing, 1);
    ctx.drawImage(frame.canvas, -drawW / 2, -drawH, drawW, drawH);
    ctx.restore();
    return true;
  }
}
