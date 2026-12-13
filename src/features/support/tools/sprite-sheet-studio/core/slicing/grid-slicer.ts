import type {
  CutRegion,
  FixedSizeSliceConfig,
  GridSliceConfig,
} from '../../types/studio.types';

export interface GridLinesResult {
  verticalLines: number[]; // length = columns + 1
  horizontalLines: number[]; // length = rows + 1
  valid: boolean;
  error?: string;
}

/**
 * Computes exact non-cumulative grid cut lines using proportional floor distribution:
 * x_i = origin + floor(i * usableWidth / columns)
 * This prevents rounding drift on non-divisible dimensions such as 4096 / 9.
 */
export function computeGridCutLines(
  imageWidth: number,
  imageHeight: number,
  config: GridSliceConfig,
): GridLinesResult {
  const cols = Math.floor(config.columns);
  const rows = Math.floor(config.rows);

  if (cols < 1 || rows < 1) {
    return {
      verticalLines: [],
      horizontalLines: [],
      valid: false,
      error: 'Columns and rows must be at least 1.',
    };
  }

  const originX = config.margin + config.offsetX;
  const originY = config.margin + config.offsetY;
  const totalSpacingX = Math.max(0, cols - 1) * config.spacingX;
  const totalSpacingY = Math.max(0, rows - 1) * config.spacingY;
  const usableWidth = imageWidth - config.margin * 2 - config.offsetX - totalSpacingX;
  const usableHeight = imageHeight - config.margin * 2 - config.offsetY - totalSpacingY;

  if (usableWidth < cols || usableHeight < rows) {
    return {
      verticalLines: [],
      horizontalLines: [],
      valid: false,
      error: 'Usable image area is smaller than the requested grid dimensions.',
    };
  }

  const verticalLines: number[] = [];
  for (let c = 0; c <= cols; c++) {
    const base = originX + Math.floor((c * usableWidth) / cols);
    const spacingOffset = c > 0 ? c * config.spacingX : 0;
    const pos = Math.min(imageWidth, Math.max(0, base + spacingOffset));
    verticalLines.push(pos);
  }
  // Last boundary should not include trailing spacing after the final column
  verticalLines[cols] = Math.min(
    imageWidth,
    Math.max(verticalLines[cols - 1] + 1, originX + usableWidth + Math.max(0, cols - 1) * config.spacingX),
  );

  const horizontalLines: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const base = originY + Math.floor((r * usableHeight) / rows);
    const spacingOffset = r > 0 ? r * config.spacingY : 0;
    const pos = Math.min(imageHeight, Math.max(0, base + spacingOffset));
    horizontalLines.push(pos);
  }
  horizontalLines[rows] = Math.min(
    imageHeight,
    Math.max(horizontalLines[rows - 1] + 1, originY + usableHeight + Math.max(0, rows - 1) * config.spacingY),
  );

  return { verticalLines, horizontalLines, valid: true };
}

/**
 * Builds row-major CutRegions from vertical and horizontal cut lines.
 * sourceIndex = row * columns + column.
 */
export function buildGridRegions(
  verticalLines: number[],
  horizontalLines: number[],
  spacingX = 0,
  spacingY = 0,
  imageWidth = Infinity,
  imageHeight = Infinity,
): CutRegion[] {
  const cols = verticalLines.length - 1;
  const rows = horizontalLines.length - 1;
  if (cols < 1 || rows < 1) return [];

  const regions: CutRegion[] = [];
  for (let r = 0; r < rows; r++) {
    const y0 = Math.max(0, horizontalLines[r]);
    const y1Raw = r < rows - 1 ? horizontalLines[r + 1] - spacingY : horizontalLines[r + 1];
    const y1 = Math.min(imageHeight, Math.max(y0 + 1, y1Raw));

    for (let c = 0; c < cols; c++) {
      const x0 = Math.max(0, verticalLines[c]);
      const x1Raw = c < cols - 1 ? verticalLines[c + 1] - spacingX : verticalLines[c + 1];
      const x1 = Math.min(imageWidth, Math.max(x0 + 1, x1Raw));

      const sourceIndex = r * cols + c;
      regions.push({
        id: `cell_${r}_${c}`,
        sourceIndex,
        row: r,
        column: c,
        x: x0,
        y: y0,
        width: x1 - x0,
        height: y1 - y0,
      });
    }
  }
  return regions;
}

export interface FixedSizeSliceResult {
  regions: CutRegion[];
  columns: number;
  rows: number;
  remainderX: number;
  remainderY: number;
  warnings: string[];
}

export function computeFixedSizeRegions(
  imageWidth: number,
  imageHeight: number,
  config: FixedSizeSliceConfig,
): FixedSizeSliceResult {
  const warnings: string[] = [];
  const cw = Math.floor(config.cellWidth);
  const ch = Math.floor(config.cellHeight);

  if (cw < 1 || ch < 1) {
    return {
      regions: [],
      columns: 0,
      rows: 0,
      remainderX: imageWidth,
      remainderY: imageHeight,
      warnings: ['Cell width and height must be at least 1px.'],
    };
  }

  const startX = config.margin + config.offsetX;
  const startY = config.margin + config.offsetY;
  const usableW = Math.max(0, imageWidth - startX - config.margin);
  const usableH = Math.max(0, imageHeight - startY - config.margin);

  const stepX = cw + Math.max(0, config.spacingX);
  const stepY = ch + Math.max(0, config.spacingY);

  const columns = usableW >= cw ? Math.floor((usableW + Math.max(0, config.spacingX)) / stepX) : 0;
  const rows = usableH >= ch ? Math.floor((usableH + Math.max(0, config.spacingY)) / stepY) : 0;

  const consumedW = columns > 0 ? columns * cw + (columns - 1) * Math.max(0, config.spacingX) : 0;
  const consumedH = rows > 0 ? rows * ch + (rows - 1) * Math.max(0, config.spacingY) : 0;
  const remainderX = Math.max(0, usableW - consumedW);
  const remainderY = Math.max(0, usableH - consumedH);

  if (columns === 0 || rows === 0) {
    warnings.push('Cell size exceeds available image dimensions.');
  } else if (remainderX > 0 || remainderY > 0) {
    warnings.push(
      `Image has unused remainder: ${remainderX}px horizontal, ${remainderY}px vertical.`,
    );
  }

  const regions: CutRegion[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      regions.push({
        id: `fixed_${r}_${c}`,
        sourceIndex: r * columns + c,
        row: r,
        column: c,
        x: startX + c * stepX,
        y: startY + r * stepY,
        width: cw,
        height: ch,
      });
    }
  }

  return { regions, columns, rows, remainderX, remainderY, warnings };
}

export interface ManualValidationResult {
  valid: boolean;
  outOfBoundsIds: string[];
  invalidSizeIds: string[];
  overlappingPairs: Array<[string, string]>;
  warnings: string[];
}

export function validateManualRegions(
  regions: CutRegion[],
  imageWidth: number,
  imageHeight: number,
): ManualValidationResult {
  const outOfBoundsIds: string[] = [];
  const invalidSizeIds: string[] = [];
  const overlappingPairs: Array<[string, string]> = [];
  const warnings: string[] = [];

  for (const r of regions) {
    if (r.width <= 0 || r.height <= 0) {
      invalidSizeIds.push(r.id);
    }
    if (r.x < 0 || r.y < 0 || r.x + r.width > imageWidth || r.y + r.height > imageHeight) {
      outOfBoundsIds.push(r.id);
    }
  }

  for (let i = 0; i < regions.length; i++) {
    for (let j = i + 1; j < regions.length; j++) {
      const a = regions[i];
      const b = regions[j];
      const overlaps =
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y;
      if (overlaps) {
        overlappingPairs.push([a.id, b.id]);
      }
    }
  }

  if (invalidSizeIds.length > 0) {
    warnings.push(`${invalidSizeIds.length} region(s) have zero or negative size.`);
  }
  if (outOfBoundsIds.length > 0) {
    warnings.push(`${outOfBoundsIds.length} region(s) extend outside image boundaries.`);
  }
  if (overlappingPairs.length > 0) {
    warnings.push(`${overlappingPairs.length} overlapping region pair(s) detected.`);
  }

  return {
    valid: invalidSizeIds.length === 0 && outOfBoundsIds.length === 0,
    outOfBoundsIds,
    invalidSizeIds,
    overlappingPairs,
    warnings,
  };
}
