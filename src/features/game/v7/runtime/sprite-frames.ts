import { getCachedImageSync, loadCachedImage } from './lifecycle.ts';

export interface CachedSpriteFrame {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

const DEFAULT_ALPHA_THRESHOLD = 12;

let sharedScratchCanvas: HTMLCanvasElement | null = null;
let sharedScratchCtx: CanvasRenderingContext2D | null = null;

function getScratchContext(
  width: number,
  height: number
): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined' || width <= 0 || height <= 0) {
    return null;
  }
  if (!sharedScratchCanvas) {
    sharedScratchCanvas = document.createElement('canvas');
    sharedScratchCtx = sharedScratchCanvas.getContext('2d', {
      willReadFrequently: true,
    });
  }
  if (!sharedScratchCtx) return null;
  if (sharedScratchCanvas.width < width) {
    sharedScratchCanvas.width = width;
  }
  if (sharedScratchCanvas.height < height) {
    sharedScratchCanvas.height = height;
  }
  return sharedScratchCtx;
}

/**
 * Extracts a rectangular region from `source`, trims transparent margins below
 * `alphaThreshold`, and returns a tightly cropped offscreen canvas.
 */
export function trimRegionToSpriteFrame(
  source: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  alphaThreshold = DEFAULT_ALPHA_THRESHOLD
): CachedSpriteFrame | null {
  if (sw <= 0 || sh <= 0 || typeof document === 'undefined') return null;

  const sCtx = getScratchContext(sw, sh);
  if (!sCtx || !sharedScratchCanvas) return null;

  sCtx.clearRect(0, 0, sw, sh);
  sCtx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);

  let data: Uint8ClampedArray;
  try {
    data = sCtx.getImageData(0, 0, sw, sh).data;
  } catch {
    return null;
  }

  let minX = sw;
  let minY = sh;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      const alpha = data[(y * sw + x) * 4 + 3];
      if (alpha > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null;
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  const frameCanvas = document.createElement('canvas');
  frameCanvas.width = cropW;
  frameCanvas.height = cropH;
  const fCtx = frameCanvas.getContext('2d');
  if (!fCtx) return null;

  fCtx.drawImage(sharedScratchCanvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
  return { canvas: frameCanvas, width: cropW, height: cropH };
}

/**
 * Draws a trimmed sprite frame anchored at bottom-center `(footX, footY)`,
 * scaled relative to `refHeight` so crouched/knockout poses preserve natural proportions.
 */
export function drawFootAnchoredFrame(
  ctx: CanvasRenderingContext2D,
  frame: CachedSpriteFrame,
  refHeight: number,
  footX: number,
  footY: number,
  targetHeight: number,
  facing: -1 | 1 = 1
): void {
  const safeRef = refHeight > 0 ? refHeight : frame.height || 1;
  const scale = targetHeight / safeRef;
  const drawW = frame.width * scale;
  const drawH = frame.height * scale;

  ctx.save();
  ctx.translate(footX, footY);
  ctx.scale(facing, 1);
  ctx.drawImage(frame.canvas, -drawW / 2, -drawH, drawW, drawH);
  ctx.restore();
}

/**
 * Grid-based sprite sheet slicer & alpha-trimmed offscreen frame cache.
 * Shared across Climbing and Boss Arena actors.
 */
export class GridSpriteSheet {
  private readonly cols: number;
  private readonly rows: number;
  private readonly refFrameIndex: number;
  private readonly frames: Array<CachedSpriteFrame | null>;
  private loaded = false;
  private refHeight = 1;

  constructor(src: string, cols = 4, rows = 3, refFrameIndex = 0) {
    this.cols = Math.max(1, cols);
    this.rows = Math.max(1, rows);
    this.refFrameIndex = Math.max(0, Math.min(this.cols * this.rows - 1, refFrameIndex));
    this.frames = new Array<CachedSpriteFrame | null>(this.cols * this.rows).fill(null);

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
    const cellW = Math.floor(img.naturalWidth / this.cols);
    const cellH = Math.floor(img.naturalHeight / this.rows);
    if (cellW <= 0 || cellH <= 0) return;

    const total = this.cols * this.rows;
    for (let idx = 0; idx < total; idx += 1) {
      const col = idx % this.cols;
      const row = Math.floor(idx / this.cols);
      this.frames[idx] = trimRegionToSpriteFrame(
        img,
        col * cellW,
        row * cellH,
        cellW,
        cellH
      );
    }

    const refFrame = this.frames[this.refFrameIndex];
    if (refFrame && refFrame.height > 0) {
      this.refHeight = refFrame.height;
    } else {
      const firstValid = this.frames.find((f) => f !== null);
      this.refHeight = firstValid ? firstValid.height : cellH;
    }

    this.loaded = this.frames.some((f) => f !== null);
  }

  /**
   * Draws `frameIndex` anchored at bottom-center `(footX, footY)` with horizontal `facing`.
   */
  public drawFrame(
    ctx: CanvasRenderingContext2D,
    frameIndex: number,
    footX: number,
    footY: number,
    targetHeight: number,
    facing: -1 | 1 = 1
  ): boolean {
    if (!this.loaded) return false;
    const clampedIdx = Math.max(
      0,
      Math.min(this.frames.length - 1, Math.floor(frameIndex))
    );
    const frame = this.frames[clampedIdx] ?? this.frames[0];
    if (!frame) return false;

    drawFootAnchoredFrame(
      ctx,
      frame,
      this.refHeight,
      footX,
      footY,
      targetHeight,
      facing
    );
    return true;
  }
}

/**
 * Discrete action-frame image cache with lazy alpha-trimming and per-refUrl height normalization.
 * Ideal for boss action frames stored as separate PNG files.
 */
export class ActionFrameBank {
  private readonly trimmedFrames = new Map<string, CachedSpriteFrame>();
  private readonly rawFallbacks = new Set<string>();
  private readonly preloadedUrls = new Set<string>();

  public preload(urls: readonly string[]): void {
    if (typeof Image === 'undefined') return;
    for (const url of urls) {
      if (!url || this.preloadedUrls.has(url)) continue;
      this.preloadedUrls.add(url);
      void loadCachedImage(url);
    }
  }

  private resolveFrame(url: string): CachedSpriteFrame | null {
    const existing = this.trimmedFrames.get(url);
    if (existing) return existing;
    if (this.rawFallbacks.has(url)) return null;

    const img = getCachedImageSync(url);
    if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
      return null;
    }

    const trimmed = trimRegionToSpriteFrame(
      img,
      0,
      0,
      img.naturalWidth,
      img.naturalHeight
    );
    if (trimmed) {
      this.trimmedFrames.set(url, trimmed);
      return trimmed;
    }

    this.rawFallbacks.add(url);
    return null;
  }

  /**
   * Draws `url` foot-anchored at `(footX, footY)`, scaled relative to `refUrl`
   * (e.g. `idle(1).png`) so knockout/crouch frames preserve natural proportions.
   */
  public drawFrame(
    ctx: CanvasRenderingContext2D,
    url: string,
    refUrl: string,
    footX: number,
    footY: number,
    targetHeight: number,
    facing: -1 | 1 = 1
  ): boolean {
    const frame = this.resolveFrame(url);
    if (frame) {
      const refFrame = refUrl ? this.resolveFrame(refUrl) : null;
      const refHeight = refFrame && refFrame.height > 0 ? refFrame.height : frame.height;
      drawFootAnchoredFrame(
        ctx,
        frame,
        refHeight,
        footX,
        footY,
        targetHeight,
        facing
      );
      return true;
    }

    const rawImg = getCachedImageSync(url);
    if (rawImg && rawImg.naturalWidth > 0 && rawImg.naturalHeight > 0) {
      const drawW = (targetHeight * rawImg.naturalWidth) / rawImg.naturalHeight;
      ctx.save();
      ctx.translate(footX, footY);
      ctx.scale(facing, 1);
      ctx.drawImage(rawImg, -drawW / 2, -targetHeight, drawW, targetHeight);
      ctx.restore();
      return true;
    }

    return false;
  }
}
