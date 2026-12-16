import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID_CONFIG } from '../constants/studio.constants';
import {
  buildGridRegions,
  computeFixedSizeRegions,
  computeGridCutLines,
  validateManualRegions,
} from '../core/slicing/grid-slicer';
import {
  analyzeCutLineCollisions,
  suggestSmartCutLines,
} from '../core/slicing/smart-cut-lines';

function createRgba(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(width * height * 4);
}

function fillRectRgba(
  rgba: Uint8ClampedArray,
  imgW: number,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 255,
  g = 0,
  b = 0,
  a = 255,
) {
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      const idx = (py * imgW + px) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }
}

describe('Grid Slicing & Non-Divisible Dimensions', () => {
  it('slices 4096x4096 into 9x9 (81 frames) without cumulative drift and within bounds', () => {
    const res = computeGridCutLines(4096, 4096, {
      ...DEFAULT_GRID_CONFIG,
      preset: '9x9',
      columns: 9,
      rows: 9,
    });

    expect(res.valid).toBe(true);
    expect(res.verticalLines).toHaveLength(10);
    expect(res.horizontalLines).toHaveLength(10);
    expect(res.verticalLines[0]).toBe(0);
    expect(res.verticalLines[9]).toBe(4096);
    expect(res.horizontalLines[9]).toBe(4096);

    const regions = buildGridRegions(res.verticalLines, res.horizontalLines, 0, 0, 4096, 4096);
    expect(regions).toHaveLength(81);
    expect(regions[0].sourceIndex).toBe(0);
    expect(regions[80].sourceIndex).toBe(80);
    expect(regions[80].x + regions[80].width).toBe(4096);
    expect(regions[80].y + regions[80].height).toBe(4096);
  });

  it('handles margin, offset, and spacing accurately', () => {
    const res = computeGridCutLines(200, 100, {
      ...DEFAULT_GRID_CONFIG,
      columns: 2,
      rows: 1,
      margin: 10,
      offsetX: 5,
      offsetY: 0,
      spacingX: 10,
      spacingY: 0,
    });
    expect(res.valid).toBe(true);
    const regions = buildGridRegions(res.verticalLines, res.horizontalLines, 10, 0, 200, 100);
    expect(regions).toHaveLength(2);
    expect(regions[0].x).toBe(15);
    expect(regions[1].x).toBe(regions[0].x + regions[0].width + 10);
  });

  it('reports remainder warnings in Fixed Size mode without silently dropping', () => {
    const res = computeFixedSizeRegions(300, 250, {
      cellWidth: 128,
      cellHeight: 128,
      margin: 0,
      spacingX: 0,
      spacingY: 0,
      offsetX: 0,
      offsetY: 0,
    });
    expect(res.columns).toBe(2);
    expect(res.rows).toBe(1);
    expect(res.remainderX).toBe(44);
    expect(res.remainderY).toBe(122);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('validates manual regions for out-of-bounds and overlaps', () => {
    const validation = validateManualRegions(
      [
        { id: 'm1', sourceIndex: 0, row: 0, column: 0, x: 0, y: 0, width: 50, height: 50 },
        { id: 'm2', sourceIndex: 1, row: 0, column: 1, x: 40, y: 10, width: 70, height: 50 },
      ],
      100,
      100,
    );
    expect(validation.valid).toBe(false);
    expect(validation.outOfBoundsIds).toContain('m2');
    expect(validation.overlappingPairs).toHaveLength(1);
  });
});

describe('Smart Cut Lines & Boundary Collision Detection', () => {
  it('detects boundary collision and suggests a safe transparent gutter', () => {
    const w = 100;
    const h = 50;
    const rgba = createRgba(w, h);
    // Sprite 1 extends from x=10 to x=52 (crosses default cut line at x=50)
    fillRectRgba(rgba, w, 10, 10, 43, 30);
    // Transparent gutter at x=53..55
    // Sprite 2 starts at x=56
    fillRectRgba(rgba, w, 56, 10, 30, 30);

    const collisions = analyzeCutLineCollisions(rgba, w, h, [0, 50, 100], [0, 50], 16);
    expect(collisions).toHaveLength(1);
    expect(collisions[0].severity).toBe('ERROR');
    expect(collisions[0].impactedPixels).toBeGreaterThan(0);

    const smart = suggestSmartCutLines(rgba, w, h, [0, 50, 100], [0, 50], {
      alphaThreshold: 16,
      minCellSize: 10,
    });
    expect(smart.allSafe).toBe(true);
    expect(smart.suggestedVerticalLines[1]).toBe(53);
    expect(smart.suggestions[0].safe).toBe(true);
  });

  it('never fakes success when sprites genuinely overlap with no transparent gutter', () => {
    const w = 100;
    const h = 50;
    const rgba = createRgba(w, h);
    // Continuous opaque band from x=10 to x=90
    fillRectRgba(rgba, w, 10, 10, 80, 30);

    const smart = suggestSmartCutLines(rgba, w, h, [0, 50, 100], [0, 50], {
      alphaThreshold: 16,
      minCellSize: 10,
    });
    expect(smart.allSafe).toBe(false);
    expect(smart.unresolvableCount).toBe(1);
    expect(smart.suggestions[0].safe).toBe(false);
  });
});
