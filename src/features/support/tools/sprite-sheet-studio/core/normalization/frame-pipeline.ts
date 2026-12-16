import type {
  AlignmentConfig,
  AlphaCleanupConfig,
  BackgroundRemovalConfig,
  CutRegion,
  FrameTransform,
  OutputFrameConfig,
  Point,
  Rect,
} from '../../types/studio.types';
import { computePlacementOffset } from '../alignment/anchor-alignment';
import {
  analyzeAlphaChannel,
  cleanupAlpha,
  removeBackgroundColor,
} from '../alpha/alpha-processing';

export interface RenderFrameOptions {
  mode: 'ORIGINAL' | 'PROCESSED';
  alphaConfig: AlphaCleanupConfig;
  bgRemovalConfig: BackgroundRemovalConfig;
  alignmentConfig: AlignmentConfig;
  outputConfig: OutputFrameConfig;
  transform: FrameTransform;
  referenceAnchor?: Point | null;
}

export interface RenderedFrameResult {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  clipped: boolean;
  visibleBounds: Rect | null;
  outputAnchor: Point;
}

/**
 * Extracts a rectangular region from the source RGBA buffer without mutating the source.
 */
export function extractRegionRgba(
  sourceRgba: Uint8ClampedArray,
  sourceWidth: number,
  sourceHeight: number,
  region: Rect,
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const w = Math.max(1, Math.floor(region.width));
  const h = Math.max(1, Math.floor(region.height));
  const out = new Uint8ClampedArray(w * h * 4);

  const rx = Math.floor(region.x);
  const ry = Math.floor(region.y);

  for (let y = 0; y < h; y++) {
    const sy = ry + y;
    if (sy < 0 || sy >= sourceHeight) continue;
    for (let x = 0; x < w; x++) {
      const sx = rx + x;
      if (sx < 0 || sx >= sourceWidth) continue;
      const srcIdx = (sy * sourceWidth + sx) * 4;
      const dstIdx = (y * w + x) * 4;
      out[dstIdx] = sourceRgba[srcIdx];
      out[dstIdx + 1] = sourceRgba[srcIdx + 1];
      out[dstIdx + 2] = sourceRgba[srcIdx + 2];
      out[dstIdx + 3] = sourceRgba[srcIdx + 3];
    }
  }

  return { rgba: out, width: w, height: h };
}

/**
 * Unified non-destructive frame rendering pipeline shared by Preview, Frame Editor,
 * Animation Player, and all Exporters.
 * Never mutates the original source image; never stretches X/Y independently.
 */
export function renderProcessedFrame(
  sourceRgba: Uint8ClampedArray,
  sourceWidth: number,
  sourceHeight: number,
  region: CutRegion | Rect,
  options: RenderFrameOptions,
): RenderedFrameResult {
  const extracted = extractRegionRgba(sourceRgba, sourceWidth, sourceHeight, region);

  if (options.mode === 'ORIGINAL') {
    const analysis = analyzeAlphaChannel(extracted.rgba, extracted.width, extracted.height, 1);
    return {
      rgba: extracted.rgba,
      width: extracted.width,
      height: extracted.height,
      clipped: false,
      visibleBounds: analysis.visibleBounds,
      outputAnchor: {
        x: Math.round(extracted.width / 2),
        y: Math.round(extracted.height / 2),
      },
    };
  }

  // 1. Alpha cleanup
  let workingRgba = cleanupAlpha(
    extracted.rgba,
    extracted.width,
    extracted.height,
    options.alphaConfig,
  ).rgba;

  // 2. Edge-connected background color removal
  workingRgba = removeBackgroundColor(
    workingRgba,
    extracted.width,
    extracted.height,
    options.bgRemovalConfig,
  ).rgba;

  const cellAnalysis = analyzeAlphaChannel(workingRgba, extracted.width, extracted.height, 8);

  // 3. Determine output canvas dimensions (never auto-crop or stretch)
  const outW =
    options.outputConfig.preset === 'ORIGINAL'
      ? extracted.width
      : Math.max(1, Math.floor(options.outputConfig.width));
  const outH =
    options.outputConfig.preset === 'ORIGINAL'
      ? extracted.height
      : Math.max(1, Math.floor(options.outputConfig.height));

  const pad = Math.max(0, options.outputConfig.padding);
  let uniformScale = Math.max(0.05, options.transform.scale);

  if (options.outputConfig.fitMode === 'CONTAIN' && options.outputConfig.preset !== 'ORIGINAL') {
    const availW = Math.max(1, outW - pad * 2);
    const availH = Math.max(1, outH - pad * 2);
    const fitScale = Math.min(availW / extracted.width, availH / extracted.height);
    uniformScale = uniformScale * fitScale;
  }

  // 4. Anchor alignment & placement
  const placement = computePlacementOffset(
    cellAnalysis.visibleBounds,
    extracted.width,
    extracted.height,
    outW,
    outH,
    pad,
    uniformScale,
    options.alignmentConfig,
    options.transform,
    options.referenceAnchor ?? null,
  );

  // 5. Composite with bilinear resampling onto transparent output canvas
  const outRgba = new Uint8ClampedArray(outW * outH * 4);
  let clipped = false;

  const invScale = 1 / uniformScale;
  const srcW = extracted.width;
  const srcH = extracted.height;

  // Check if visible foreground bounds exceed output canvas
  if (cellAnalysis.visibleBounds) {
    const vb = cellAnalysis.visibleBounds;
    const minDstX = placement.dx + vb.x * uniformScale;
    const minDstY = placement.dy + vb.y * uniformScale;
    const maxDstX = placement.dx + (vb.x + vb.width) * uniformScale;
    const maxDstY = placement.dy + (vb.y + vb.height) * uniformScale;
    if (minDstX < 0 || minDstY < 0 || maxDstX > outW || maxDstY > outH) {
      clipped = true;
    }
  }

  const startY = Math.max(0, Math.floor(placement.dy));
  const endY = Math.min(outH - 1, Math.ceil(placement.dy + srcH * uniformScale));
  const startX = Math.max(0, Math.floor(placement.dx));
  const endX = Math.min(outW - 1, Math.ceil(placement.dx + srcW * uniformScale));

  for (let dy = startY; dy <= endY; dy++) {
    const sy = (dy + 0.5 - placement.dy) * invScale - 0.5;
    if (sy < -0.5 || sy > srcH - 0.5) continue;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, sy - y0));

    for (let dx = startX; dx <= endX; dx++) {
      const sx = (dx + 0.5 - placement.dx) * invScale - 0.5;
      if (sx < -0.5 || sx > srcW - 0.5) continue;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, sx - x0));

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const a =
        workingRgba[i00 + 3] * w00 +
        workingRgba[i10 + 3] * w10 +
        workingRgba[i01 + 3] * w01 +
        workingRgba[i11 + 3] * w11;

      if (a < 0.5) continue;

      // Premultiplied alpha interpolation avoids dark fringes on transparent edges
      const a00 = workingRgba[i00 + 3];
      const a10 = workingRgba[i10 + 3];
      const a01 = workingRgba[i01 + 3];
      const a11 = workingRgba[i11 + 3];

      const r =
        (workingRgba[i00] * a00 * w00 +
          workingRgba[i10] * a10 * w10 +
          workingRgba[i01] * a01 * w01 +
          workingRgba[i11] * a11 * w11) /
        a;
      const g =
        (workingRgba[i00 + 1] * a00 * w00 +
          workingRgba[i10 + 1] * a10 * w10 +
          workingRgba[i01 + 1] * a01 * w01 +
          workingRgba[i11 + 1] * a11 * w11) /
        a;
      const b =
        (workingRgba[i00 + 2] * a00 * w00 +
          workingRgba[i10 + 2] * a10 * w10 +
          workingRgba[i01 + 2] * a01 * w01 +
          workingRgba[i11 + 2] * a11 * w11) /
        a;

      const dstIdx = (dy * outW + dx) * 4;
      outRgba[dstIdx] = Math.round(Math.min(255, Math.max(0, r)));
      outRgba[dstIdx + 1] = Math.round(Math.min(255, Math.max(0, g)));
      outRgba[dstIdx + 2] = Math.round(Math.min(255, Math.max(0, b)));
      outRgba[dstIdx + 3] = Math.round(Math.min(255, Math.max(0, a)));
    }
  }

  const outAnalysis = analyzeAlphaChannel(outRgba, outW, outH, 8);

  return {
    rgba: outRgba,
    width: outW,
    height: outH,
    clipped,
    visibleBounds: outAnalysis.visibleBounds,
    outputAnchor: placement.outputAnchor,
  };
}
