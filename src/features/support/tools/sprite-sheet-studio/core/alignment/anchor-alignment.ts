import type {
  AlignmentConfig,
  FrameTransform,
  Point,
  Rect,
} from '../../types/studio.types';

/**
 * Computes the logical anchor point in source-cell coordinates for a frame.
 */
export function computeFrameAnchor(
  visibleBounds: Rect | null,
  cellWidth: number,
  cellHeight: number,
  config: AlignmentConfig,
  frameTransform: FrameTransform,
  referenceAnchor: Point | null = null,
): Point {
  if (frameTransform.anchorX !== null && frameTransform.anchorY !== null) {
    return { x: frameTransform.anchorX, y: frameTransform.anchorY };
  }

  const bbox = visibleBounds ?? {
    x: 0,
    y: 0,
    width: cellWidth,
    height: cellHeight,
  };

  switch (config.mode) {
    case 'ORIGINAL':
      return { x: cellWidth / 2, y: cellHeight / 2 };

    case 'CANVAS_CENTER':
      return { x: cellWidth / 2, y: cellHeight / 2 };

    case 'BBOX_CENTER':
      return {
        x: bbox.x + bbox.width / 2,
        y: bbox.y + bbox.height / 2,
      };

    case 'BOTTOM_CENTER':
      return {
        x: bbox.x + bbox.width / 2,
        y: bbox.y + bbox.height,
      };

    case 'GROUND_ANCHOR': {
      const groundY = config.groundBaselineY ?? bbox.y + bbox.height;
      return {
        x: bbox.x + bbox.width / 2,
        y: groundY,
      };
    }

    case 'REFERENCE_ANCHOR':
      return referenceAnchor ?? {
        x: bbox.x + bbox.width / 2,
        y: bbox.y + bbox.height,
      };

    case 'CUSTOM':
      return {
        x: config.customAnchor.x * cellWidth,
        y: config.customAnchor.y * cellHeight,
      };
  }
}

/**
 * Computes the destination top-left offset (dx, dy) on the output canvas of size
 * (outputW, outputH) so that the scaled frame anchor aligns with the target anchor.
 * Respects preserveVerticalMotion / xAxisOnly for airborne animations (Jump/Fall/Run).
 */
export function computePlacementOffset(
  visibleBounds: Rect | null,
  cellWidth: number,
  cellHeight: number,
  outputW: number,
  outputH: number,
  padding: number,
  scale: number,
  alignmentConfig: AlignmentConfig,
  frameTransform: FrameTransform,
  referenceAnchor: Point | null = null,
): { dx: number; dy: number; outputAnchor: Point } {
  const scaledCellW = cellWidth * scale;
  const scaledCellH = cellHeight * scale;

  if (alignmentConfig.mode === 'ORIGINAL') {
    const dx = (outputW - scaledCellW) / 2 + frameTransform.offsetX;
    const dy = (outputH - scaledCellH) / 2 + frameTransform.offsetY;
    return {
      dx,
      dy,
      outputAnchor: { x: outputW / 2, y: outputH / 2 },
    };
  }

  const srcAnchor = computeFrameAnchor(
    visibleBounds,
    cellWidth,
    cellHeight,
    alignmentConfig,
    frameTransform,
    referenceAnchor,
  );

  let targetX = outputW / 2;
  let targetY = outputH / 2;

  if (alignmentConfig.mode === 'BOTTOM_CENTER' || alignmentConfig.mode === 'GROUND_ANCHOR') {
    targetX = outputW / 2;
    targetY = outputH - padding;
  } else if (alignmentConfig.mode === 'REFERENCE_ANCHOR' && referenceAnchor) {
    targetX = outputW / 2;
    targetY = outputH - padding;
  }

  const dx = targetX - srcAnchor.x * scale + frameTransform.offsetX;

  let dy: number;
  if (alignmentConfig.xAxisOnly || alignmentConfig.preserveVerticalMotion) {
    // Preserve original vertical position relative to output canvas (do not pin feet to ground)
    dy = (outputH - scaledCellH) / 2 + frameTransform.offsetY;
  } else {
    dy = targetY - srcAnchor.y * scale + frameTransform.offsetY;
  }

  return {
    dx,
    dy,
    outputAnchor: {
      x: Math.round(targetX),
      y: Math.round(
        alignmentConfig.xAxisOnly || alignmentConfig.preserveVerticalMotion
          ? dy + srcAnchor.y * scale
          : targetY,
      ),
    },
  };
}
