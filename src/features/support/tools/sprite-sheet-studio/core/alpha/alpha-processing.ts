import type {
  AlphaCleanupConfig,
  BackgroundRemovalConfig,
  Rect,
} from '../../types/studio.types';

export interface AlphaAnalysisResult {
  hasAlphaChannel: boolean;
  hasSemiTransparency: boolean;
  visibleBounds: Rect | null;
  foregroundPixelCount: number;
}

/**
 * Analyzes RGBA buffer for alpha channel presence, semi-transparency, and visible bounding box.
 */
export function analyzeAlphaChannel(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold = 1,
): AlphaAnalysisResult {
  let hasAlphaChannel = false;
  let hasSemiTransparency = false;
  let foregroundPixelCount = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const a = rgba[(rowOffset + x) * 4 + 3];
      if (a < 255) {
        hasAlphaChannel = true;
        if (a > 0) {
          hasSemiTransparency = true;
        }
      }
      if (a >= alphaThreshold) {
        foregroundPixelCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const visibleBounds: Rect | null =
    maxX >= minX && maxY >= minY
      ? {
          x: minX,
          y: minY,
          width: maxX - minX + 1,
          height: maxY - minY + 1,
        }
      : null;

  return {
    hasAlphaChannel,
    hasSemiTransparency,
    visibleBounds,
    foregroundPixelCount,
  };
}

/**
 * Non-destructive alpha cleanup: removes stray pixels / small components below minComponentArea
 * while preserving anti-aliased semi-transparent edges on kept components.
 */
export function cleanupAlpha(
  sourceRgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: AlphaCleanupConfig,
): { rgba: Uint8ClampedArray; removedPixels: number } {
  const out = new Uint8ClampedArray(sourceRgba);
  if (!config.enabled) {
    return { rgba: out, removedPixels: 0 };
  }

  const total = width * height;
  const threshold = Math.max(1, config.alphaThreshold);
  let removedPixels = 0;

  if (!config.preserveOriginalAlpha) {
    for (let i = 0; i < total; i++) {
      const idx = i * 4 + 3;
      if (out[idx] < threshold) {
        if (out[idx] > 0) removedPixels++;
        out[idx] = 0;
      }
    }
  }

  if (!config.removeStrayPixels || config.minComponentArea <= 1) {
    return { rgba: out, removedPixels };
  }

  // 8-connected component labeling on pixels with alpha >= threshold
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const componentPixels = new Int32Array(total);

  for (let start = 0; start < total; start++) {
    if (visited[start] || out[start * 4 + 3] < threshold) continue;

    let head = 0;
    let tail = 0;
    let compSize = 0;
    queue[tail++] = start;
    visited[start] = 1;

    while (head < tail) {
      const curr = queue[head++];
      componentPixels[compSize++] = curr;
      const cx = curr % width;
      const cy = (curr - cx) / width;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= width) continue;
          const nIdx = ny * width + nx;
          if (!visited[nIdx] && out[nIdx * 4 + 3] >= threshold) {
            visited[nIdx] = 1;
            queue[tail++] = nIdx;
          }
        }
      }
    }

    if (compSize < config.minComponentArea) {
      for (let k = 0; k < compSize; k++) {
        const p = componentPixels[k];
        out[p * 4 + 3] = 0;
        removedPixels++;
      }
    }
  }

  return { rgba: out, removedPixels };
}

/**
 * Removes background color. When edgeConnectedOnly is true (default), performs BFS flood-fill
 * from image borders so interior pixels of the same color (e.g. white uniform, eyes) are preserved.
 */
export function removeBackgroundColor(
  sourceRgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: BackgroundRemovalConfig,
): { rgba: Uint8ClampedArray; removedPixels: number } {
  const out = new Uint8ClampedArray(sourceRgba);
  if (!config.enabled) {
    return { rgba: out, removedPixels: 0 };
  }

  const { r: tr, g: tg, b: tb } = config.targetColor;
  const maxDistSq = config.colorTolerance * config.colorTolerance * 3;
  const total = width * height;
  let removedPixels = 0;

  const matchesTarget = (pixelIndex: number): boolean => {
    const off = pixelIndex * 4;
    if (out[off + 3] === 0) return true;
    const dr = out[off] - tr;
    const dg = out[off + 1] - tg;
    const db = out[off + 2] - tb;
    return dr * dr + dg * dg + db * db <= maxDistSq;
  };

  if (!config.edgeConnectedOnly) {
    for (let i = 0; i < total; i++) {
      if (out[i * 4 + 3] > 0 && matchesTarget(i)) {
        out[i * 4 + 3] = 0;
        removedPixels++;
      }
    }
    return { rgba: out, removedPixels };
  }

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number) => {
    const idx = y * width + x;
    if (visited[idx]) return;
    if (matchesTarget(idx)) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    tryEnqueue(x, 0);
    if (height > 1) tryEnqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    tryEnqueue(0, y);
    if (width > 1) tryEnqueue(width - 1, y);
  }

  while (head < tail) {
    const curr = queue[head++];
    const alphaIdx = curr * 4 + 3;
    if (out[alphaIdx] > 0) {
      out[alphaIdx] = 0;
      removedPixels++;
    }

    const cx = curr % width;
    const cy = (curr - cx) / width;
    if (cx > 0) tryEnqueue(cx - 1, cy);
    if (cx + 1 < width) tryEnqueue(cx + 1, cy);
    if (cy > 0) tryEnqueue(cx, cy - 1);
    if (cy + 1 < height) tryEnqueue(cx, cy + 1);
  }

  return { rgba: out, removedPixels };
}
