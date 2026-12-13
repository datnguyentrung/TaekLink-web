import type { CutLineCollision, SmartCutSuggestion } from '../../types/studio.types';

/**
 * Measures foreground pixel impact along a vertical or horizontal cut line
 * within +/- bufferPx.
 */
function measureCutLineImpact(
  rgba: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  axis: 'VERTICAL' | 'HORIZONTAL',
  pos: number,
  alphaThreshold: number,
  bufferPx: number,
): { impactedPixels: number; maxAlpha: number } {
  let impactedPixels = 0;
  let maxAlpha = 0;

  if (axis === 'VERTICAL') {
    const xStart = Math.max(0, pos - bufferPx);
    const xEnd = Math.min(imgW - 1, pos + bufferPx);
    for (let y = 0; y < imgH; y++) {
      const rowBase = y * imgW;
      for (let x = xStart; x <= xEnd; x++) {
        const a = rgba[(rowBase + x) * 4 + 3];
        if (a > maxAlpha) maxAlpha = a;
        if (a >= alphaThreshold) {
          impactedPixels++;
        }
      }
    }
  } else {
    const yStart = Math.max(0, pos - bufferPx);
    const yEnd = Math.min(imgH - 1, pos + bufferPx);
    for (let y = yStart; y <= yEnd; y++) {
      const rowBase = y * imgW;
      for (let x = 0; x < imgW; x++) {
        const a = rgba[(rowBase + x) * 4 + 3];
        if (a > maxAlpha) maxAlpha = a;
        if (a >= alphaThreshold) {
          impactedPixels++;
        }
      }
    }
  }

  return { impactedPixels, maxAlpha };
}

/**
 * Analyzes interior vertical and horizontal cut lines for alpha boundary collisions.
 */
export function analyzeCutLineCollisions(
  rgba: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  verticalLines: number[],
  horizontalLines: number[],
  alphaThreshold = 16,
  bufferPx = 0,
): CutLineCollision[] {
  const collisions: CutLineCollision[] = [];
  const cols = Math.max(0, verticalLines.length - 1);
  const rows = Math.max(0, horizontalLines.length - 1);

  for (let i = 1; i < verticalLines.length - 1; i++) {
    const pos = verticalLines[i];
    const { impactedPixels, maxAlpha } = measureCutLineImpact(
      rgba,
      imgW,
      imgH,
      'VERTICAL',
      pos,
      alphaThreshold,
      bufferPx,
    );

    const affectedFrameIndices: number[] = [];
    if (impactedPixels > 0) {
      for (let r = 0; r < rows; r++) {
        affectedFrameIndices.push(r * cols + (i - 1));
        affectedFrameIndices.push(r * cols + i);
      }
    }

    const severity: CutLineCollision['severity'] =
      impactedPixels === 0 ? 'SAFE' : impactedPixels <= 6 ? 'WARNING' : 'ERROR';

    collisions.push({
      axis: 'VERTICAL',
      lineIndex: i,
      position: pos,
      impactedPixels,
      maxAlphaFound: maxAlpha,
      severity,
      affectedFrameIndices,
      nearestSafePosition: null,
    });
  }

  for (let i = 1; i < horizontalLines.length - 1; i++) {
    const pos = horizontalLines[i];
    const { impactedPixels, maxAlpha } = measureCutLineImpact(
      rgba,
      imgW,
      imgH,
      'HORIZONTAL',
      pos,
      alphaThreshold,
      bufferPx,
    );

    const affectedFrameIndices: number[] = [];
    if (impactedPixels > 0) {
      for (let c = 0; c < cols; c++) {
        affectedFrameIndices.push((i - 1) * cols + c);
        affectedFrameIndices.push(i * cols + c);
      }
    }

    const severity: CutLineCollision['severity'] =
      impactedPixels === 0 ? 'SAFE' : impactedPixels <= 6 ? 'WARNING' : 'ERROR';

    collisions.push({
      axis: 'HORIZONTAL',
      lineIndex: i,
      position: pos,
      impactedPixels,
      maxAlphaFound: maxAlpha,
      severity,
      affectedFrameIndices,
      nearestSafePosition: null,
    });
  }

  return collisions;
}

export interface SmartCutOptions {
  alphaThreshold?: number;
  minCellSize?: number;
  searchRadiusRatio?: number;
}

export interface SmartCutAnalysisResult {
  suggestions: SmartCutSuggestion[];
  suggestedVerticalLines: number[];
  suggestedHorizontalLines: number[];
  allSafe: boolean;
  unresolvableCount: number;
}

/**
 * Searches for nearest transparent gutter for each colliding interior cut line while
 * maintaining strict ascending line order and minimum cell size.
 * Never claims a cut is safe when no zero-impact gutter exists in the search range.
 */
export function suggestSmartCutLines(
  rgba: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  verticalLines: number[],
  horizontalLines: number[],
  options: SmartCutOptions = {},
): SmartCutAnalysisResult {
  const alphaThreshold = options.alphaThreshold ?? 16;
  const minCellSize = options.minCellSize ?? 16;
  const searchRadiusRatio = options.searchRadiusRatio ?? 0.35;

  const suggestedVerticalLines = [...verticalLines];
  const suggestedHorizontalLines = [...horizontalLines];
  const suggestions: SmartCutSuggestion[] = [];
  let unresolvableCount = 0;

  const searchAxis = (
    lines: number[],
    axis: 'VERTICAL' | 'HORIZONTAL',
    maxExtent: number,
  ) => {
    for (let i = 1; i < lines.length - 1; i++) {
      const orig = lines[i];
      const currentImpact = measureCutLineImpact(
        rgba,
        imgW,
        imgH,
        axis,
        orig,
        alphaThreshold,
        0,
      ).impactedPixels;

      if (currentImpact === 0) continue;

      const leftBound = lines[i - 1] + minCellSize;
      const rightBound = lines[i + 1] - minCellSize;
      const avgSpan = (lines[i + 1] - lines[i - 1]) / 2;
      const maxRadius = Math.max(8, Math.floor(avgSpan * searchRadiusRatio));

      let bestPos = orig;
      let bestImpact = currentImpact;

      for (let delta = 1; delta <= maxRadius; delta++) {
        const candidates = [orig - delta, orig + delta];
        let foundZero = false;
        for (const cand of candidates) {
          if (cand < leftBound || cand > rightBound || cand <= 0 || cand >= maxExtent) continue;
          const impact = measureCutLineImpact(
            rgba,
            imgW,
            imgH,
            axis,
            cand,
            alphaThreshold,
            0,
          ).impactedPixels;
          if (impact < bestImpact) {
            bestImpact = impact;
            bestPos = cand;
          }
          if (impact === 0) {
            bestImpact = 0;
            bestPos = cand;
            foundZero = true;
            break;
          }
        }
        if (foundZero) break;
      }

      const safe = bestImpact === 0;
      if (safe) {
        lines[i] = bestPos;
      } else {
        unresolvableCount++;
      }

      suggestions.push({
        axis,
        lineIndex: i,
        originalPosition: orig,
        suggestedPosition: bestPos,
        shiftPx: bestPos - orig,
        impactedPixelsAfter: bestImpact,
        safe,
        reason: safe
          ? `Found transparent gutter at ${bestPos}px (shift ${bestPos - orig >= 0 ? '+' : ''}${bestPos - orig}px).`
          : `No transparent gutter found within ±${maxRadius}px (min remaining impact: ${bestImpact}px). Use Manual Slice or adjust source sheet.`,
      });
    }
  };

  searchAxis(suggestedVerticalLines, 'VERTICAL', imgW);
  searchAxis(suggestedHorizontalLines, 'HORIZONTAL', imgH);

  return {
    suggestions,
    suggestedVerticalLines,
    suggestedHorizontalLines,
    allSafe: unresolvableCount === 0,
    unresolvableCount,
  };
}
