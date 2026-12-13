import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ALIGNMENT_CONFIG,
  DEFAULT_ALPHA_CONFIG,
  DEFAULT_BG_REMOVAL_CONFIG,
  DEFAULT_OUTPUT_CONFIG,
} from '../constants/studio.constants';
import {
  cleanupAlpha,
  removeBackgroundColor,
} from '../core/alpha/alpha-processing';
import { computePlacementOffset } from '../core/alignment/anchor-alignment';
import {
  detectSpriteRegions,
  mergeCutRegions,
  splitCutRegion,
} from '../core/detection/auto-detect';
import { renderProcessedFrame } from '../core/normalization/frame-pipeline';
import { runQualityValidation } from '../core/validation/quality-validator';

function makeBuffer(w: number, h: number): Uint8ClampedArray {
  return new Uint8ClampedArray(w * h * 4);
}

function setPixel(
  buf: Uint8ClampedArray,
  w: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number,
) {
  const i = (y * w + x) * 4;
  buf[i] = r;
  buf[i + 1] = g;
  buf[i + 2] = b;
  buf[i + 3] = a;
}

describe('Alpha Cleanup & Edge-Connected Background Removal', () => {
  it('removes stray small components while preserving anti-aliased edges on main sprite', () => {
    const w = 20;
    const h = 20;
    const rgba = makeBuffer(w, h);
    // Main sprite 5x5 (area = 25) + anti-aliased pixel alpha=100
    for (let y = 5; y < 10; y++) {
      for (let x = 5; x < 10; x++) {
        setPixel(rgba, w, x, y, 200, 50, 50, 255);
      }
    }
    setPixel(rgba, w, 10, 7, 200, 50, 50, 100);
    // Stray 2px component
    setPixel(rgba, w, 1, 1, 255, 255, 255, 255);
    setPixel(rgba, w, 2, 1, 255, 255, 255, 255);

    const res = cleanupAlpha(rgba, w, h, {
      ...DEFAULT_ALPHA_CONFIG,
      enabled: true,
      alphaThreshold: 10,
      minComponentArea: 10,
      removeStrayPixels: true,
    });

    // Stray pixels removed
    expect(res.rgba[(1 * w + 1) * 4 + 3]).toBe(0);
    // Main sprite + anti-aliased edge preserved
    expect(res.rgba[(7 * w + 7) * 4 + 3]).toBe(255);
    expect(res.rgba[(7 * w + 10) * 4 + 3]).toBe(100);
  });

  it('removes edge-connected white background without destroying interior white uniform', () => {
    const w = 10;
    const h = 10;
    const rgba = makeBuffer(w, h);
    // Fill entire canvas white
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        setPixel(rgba, w, x, y, 255, 255, 255, 255);
      }
    }
    // Draw dark outline box at x=2..7, y=2..7 enclosing white interior at x=3..6, y=3..6
    for (let x = 2; x <= 7; x++) {
      setPixel(rgba, w, x, 2, 20, 20, 20, 255);
      setPixel(rgba, w, x, 7, 20, 20, 20, 255);
    }
    for (let y = 2; y <= 7; y++) {
      setPixel(rgba, w, 2, y, 20, 20, 20, 255);
      setPixel(rgba, w, 7, y, 20, 20, 20, 255);
    }

    const res = removeBackgroundColor(rgba, w, h, {
      ...DEFAULT_BG_REMOVAL_CONFIG,
      enabled: true,
      targetColor: { r: 255, g: 255, b: 255 },
      colorTolerance: 10,
      edgeConnectedOnly: true,
    });

    // Exterior corner is transparent
    expect(res.rgba[3]).toBe(0);
    // Interior white pixel at (4,4) is preserved!
    expect(res.rgba[(4 * w + 4) * 4 + 3]).toBe(255);
  });
});

describe('Auto Detect, Merge & Split', () => {
  it('merges nearby components (e.g. detached hair/effect) and supports manual split', () => {
    const w = 40;
    const h = 20;
    const rgba = makeBuffer(w, h);
    // Body 6x6
    for (let y = 5; y < 11; y++) {
      for (let x = 4; x < 10; x++) {
        setPixel(rgba, w, x, y, 100, 100, 255, 255);
      }
    }
    // Detached hair 2px away
    for (let y = 3; y < 5; y++) {
      for (let x = 5; x < 9; x++) {
        setPixel(rgba, w, x, y, 100, 100, 255, 255);
      }
    }
    // Second distant sprite
    for (let y = 5; y < 11; y++) {
      for (let x = 28; x < 34; x++) {
        setPixel(rgba, w, x, y, 255, 100, 100, 255);
      }
    }

    const detected = detectSpriteRegions(rgba, w, h, {
      alphaThreshold: 10,
      minComponentArea: 4,
      mergeDistancePx: 3,
      padding: 0,
    });

    expect(detected.regions).toHaveLength(2);
    const merged = mergeCutRegions(detected.regions, [
      detected.regions[0].id,
      detected.regions[1].id,
    ]);
    expect(merged).toHaveLength(1);
    const split = splitCutRegion(merged, merged[0].id, 'VERTICAL', 0.5);
    expect(split).toHaveLength(2);
  });
});

describe('Anchor Alignment, Airborne Motion & Anatomy Preservation', () => {
  it('preserves vertical motion when preserveVerticalMotion is enabled', () => {
    const lowPlacement = computePlacementOffset(
      { x: 10, y: 80, width: 20, height: 30 },
      64,
      128,
      128,
      128,
      0,
      1,
      { ...DEFAULT_ALIGNMENT_CONFIG, mode: 'GROUND_ANCHOR', preserveVerticalMotion: true },
      { offsetX: 0, offsetY: 0, scale: 1, anchorX: null, anchorY: null },
    );

    const highJumpPlacement = computePlacementOffset(
      { x: 10, y: 10, width: 20, height: 30 },
      64,
      128,
      128,
      128,
      0,
      1,
      { ...DEFAULT_ALIGNMENT_CONFIG, mode: 'GROUND_ANCHOR', preserveVerticalMotion: true },
      { offsetX: 0, offsetY: 0, scale: 1, anchorX: null, anchorY: null },
    );

    // X aligns to center, Y is not forced to ground
    expect(lowPlacement.dy).toBe(highJumpPlacement.dy);
  });

  it('does not stretch crouch frames to match standing height during canvas normalization', () => {
    const w = 64;
    const h = 64;
    const rgba = makeBuffer(w, h);
    // Crouch sprite 20x16
    for (let y = 40; y < 56; y++) {
      for (let x = 22; x < 42; x++) {
        setPixel(rgba, w, x, y, 50, 200, 100, 255);
      }
    }

    const rendered = renderProcessedFrame(
      rgba,
      w,
      h,
      { x: 0, y: 0, width: 64, height: 64 },
      {
        mode: 'PROCESSED',
        alphaConfig: DEFAULT_ALPHA_CONFIG,
        bgRemovalConfig: DEFAULT_BG_REMOVAL_CONFIG,
        alignmentConfig: { ...DEFAULT_ALIGNMENT_CONFIG, mode: 'BOTTOM_CENTER' },
        outputConfig: { ...DEFAULT_OUTPUT_CONFIG, preset: '128', width: 128, height: 128 },
        transform: { offsetX: 0, offsetY: 0, scale: 1, anchorX: null, anchorY: null },
      },
    );

    expect(rendered.width).toBe(128);
    expect(rendered.height).toBe(128);
    // Character height remains 16px (not stretched to 128px)
    expect(rendered.visibleBounds?.height).toBe(16);
    expect(rendered.visibleBounds?.width).toBe(20);
  });

  it('flags bounding-box height difference as VISUAL_REVIEW rather than an algorithmic anatomy error', () => {
    const findings = runQualityValidation({
      frames: [
        {
          id: 'f0',
          sourceIndex: 0,
          row: 0,
          column: 0,
          displayName: 'idle_01',
          exportFilename: 'idle_01.png',
          groupId: 'idle',
          sourceRect: { x: 0, y: 0, width: 64, height: 64 },
          visibleBounds: { x: 16, y: 10, width: 32, height: 50 },
          transform: { offsetX: 0, offsetY: 0, scale: 1, anchorX: null, anchorY: null },
          thumbnailUrl: '',
          originalThumbnailUrl: '',
          hasForeground: true,
          alphaNoisePixels: 0,
        },
        {
          id: 'f1',
          sourceIndex: 1,
          row: 0,
          column: 1,
          displayName: 'idle_02',
          exportFilename: 'idle_02.png',
          groupId: 'idle',
          sourceRect: { x: 64, y: 0, width: 64, height: 64 },
          visibleBounds: { x: 16, y: 10, width: 32, height: 50 },
          transform: { offsetX: 0, offsetY: 0, scale: 1, anchorX: null, anchorY: null },
          thumbnailUrl: '',
          originalThumbnailUrl: '',
          hasForeground: true,
          alphaNoisePixels: 0,
        },
        {
          id: 'f2',
          sourceIndex: 2,
          row: 0,
          column: 2,
          displayName: 'idle_crouch',
          exportFilename: 'idle_crouch.png',
          groupId: 'idle',
          sourceRect: { x: 128, y: 0, width: 64, height: 64 },
          visibleBounds: { x: 16, y: 35, width: 32, height: 25 },
          transform: { offsetX: 0, offsetY: 0, scale: 1, anchorX: null, anchorY: null },
          thumbnailUrl: '',
          originalThumbnailUrl: '',
          hasForeground: true,
          alphaNoisePixels: 0,
        },
      ],
      collisions: [],
      imageWidth: 192,
      imageHeight: 64,
      transparentPadding: 0,
      gridValid: true,
    });

    const scaleDrift = findings.find((f) => f.code === 'SCALE_DRIFT');
    expect(scaleDrift).toBeDefined();
    expect(scaleDrift?.verificationType).toBe('VISUAL_REVIEW');
    expect(scaleDrift?.severity).toBe('INFO');
  });
});
