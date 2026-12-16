import {
  ATLAS_SCHEMA_VERSION,
  MAX_ATLAS_TEXTURE_LIMIT,
  MAX_ATLAS_TEXTURE_WARNING,
} from '../../constants/studio.constants';
import type {
  AnimationSequence,
  AtlasConfig,
  GeneratedFrame,
  Rect,
} from '../../types/studio.types';
import { getEffectiveItemDurationMs } from '../animation/playback-engine';

export interface AtlasPlacement {
  frameId: string;
  rect: Rect;
}

export interface AtlasLayoutResult {
  width: number;
  height: number;
  columns: number;
  rows: number;
  placements: AtlasPlacement[];
  warnings: string[];
}

export interface RenderedFrameForPack {
  frame: GeneratedFrame;
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  anchor: { x: number; y: number };
}

/**
 * Deterministic grid-based sprite atlas layout.
 * Uses uniform cell dimensions (max width × max height of input frames)
 * so every frame's rect aligns cleanly with game engine grid loaders.
 */
export function computeAtlasLayout(
  frames: Array<{ id: string; width: number; height: number }>,
  config: AtlasConfig,
): AtlasLayoutResult {
  const count = frames.length;
  if (count === 0) {
    return {
      width: 0,
      height: 0,
      columns: 0,
      rows: 0,
      placements: [],
      warnings: ['No frames available for atlas packing.'],
    };
  }

  let columns = Math.max(1, Math.floor(config.columns));
  let rows = Math.max(1, Math.floor(config.rows));

  if (config.autoLayout) {
    columns = Math.ceil(Math.sqrt(count));
    rows = Math.ceil(count / columns);
  } else if (columns * rows < count) {
    rows = Math.ceil(count / columns);
  }

  const cellW = Math.max(...frames.map((f) => f.width));
  const cellH = Math.max(...frames.map((f) => f.height));
  const pad = Math.max(0, Math.floor(config.padding));
  const spacing = Math.max(0, Math.floor(config.spacing));

  const width = pad * 2 + columns * cellW + Math.max(0, columns - 1) * spacing;
  const height = pad * 2 + rows * cellH + Math.max(0, rows - 1) * spacing;

  const placements: AtlasPlacement[] = frames.map((f, idx) => {
    const c = idx % columns;
    const r = Math.floor(idx / columns);
    return {
      frameId: f.id,
      rect: {
        x: pad + c * (cellW + spacing),
        y: pad + r * (cellH + spacing),
        width: f.width,
        height: f.height,
      },
    };
  });

  const warnings: string[] = [];
  if (width > MAX_ATLAS_TEXTURE_LIMIT || height > MAX_ATLAS_TEXTURE_LIMIT) {
    warnings.push(
      `Atlas dimensions (${width}×${height}) exceed ${MAX_ATLAS_TEXTURE_LIMIT}px GPU texture limit. Reduce frame resolution or split into multiple atlases.`,
    );
  } else if (width > MAX_ATLAS_TEXTURE_WARNING || height > MAX_ATLAS_TEXTURE_WARNING) {
    warnings.push(
      `Atlas dimensions (${width}×${height}) exceed ${MAX_ATLAS_TEXTURE_WARNING}px. Older mobile GPUs may require smaller textures.`,
    );
  }

  return { width, height, columns, rows, placements, warnings };
}

/**
 * Composites processed frames into a single transparent RGBA buffer with zero debug labels.
 */
export function packAtlasRgba(
  renderedFrames: RenderedFrameForPack[],
  layout: AtlasLayoutResult,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(layout.width * layout.height * 4);
  const frameMap = new Map(renderedFrames.map((r) => [r.frame.id, r]));

  for (const placement of layout.placements) {
    const item = frameMap.get(placement.frameId);
    if (!item) continue;

    const { x: dstX, y: dstY } = placement.rect;
    for (let y = 0; y < item.height; y++) {
      const ay = dstY + y;
      if (ay < 0 || ay >= layout.height) continue;
      for (let x = 0; x < item.width; x++) {
        const ax = dstX + x;
        if (ax < 0 || ax >= layout.width) continue;
        const srcIdx = (y * item.width + x) * 4;
        const dstIdx = (ay * layout.width + ax) * 4;
        out[dstIdx] = item.rgba[srcIdx];
        out[dstIdx + 1] = item.rgba[srcIdx + 1];
        out[dstIdx + 2] = item.rgba[srcIdx + 2];
        out[dstIdx + 3] = item.rgba[srcIdx + 3];
      }
    }
  }

  return out;
}

export interface AtlasJsonDocument {
  schemaVersion: string;
  conventions: {
    coordinateOrigin: 'TOP_LEFT';
    units: 'pixels';
    durationUnit: 'milliseconds';
    loopCountConvention: '0 = infinite when loopMode is INFINITE, else positive integer';
  };
  atlas: {
    image: string;
    width: number;
    height: number;
    columns: number;
    rows: number;
  };
  frames: Array<{
    id: string;
    sourceIndex: number;
    name: string;
    filename: string;
    groupId: string;
    rect: Rect;
    anchor: { x: number; y: number };
    sourceRect: Rect;
    transform: {
      offsetX: number;
      offsetY: number;
      scale: number;
    };
  }>;
  animations: Array<{
    id: string;
    name: string;
    fps: number;
    playbackMode: string;
    loopMode: string;
    loopCount: number;
    timeline: Array<{
      frameId: string;
      durationMs: number;
    }>;
  }>;
}

export function buildAtlasJson(
  renderedFrames: RenderedFrameForPack[],
  layout: AtlasLayoutResult,
  sequences: AnimationSequence[],
  imageFilename: string,
): AtlasJsonDocument {
  const placementMap = new Map(layout.placements.map((p) => [p.frameId, p.rect]));

  return {
    schemaVersion: ATLAS_SCHEMA_VERSION,
    conventions: {
      coordinateOrigin: 'TOP_LEFT',
      units: 'pixels',
      durationUnit: 'milliseconds',
      loopCountConvention: '0 = infinite when loopMode is INFINITE, else positive integer',
    },
    atlas: {
      image: imageFilename,
      width: layout.width,
      height: layout.height,
      columns: layout.columns,
      rows: layout.rows,
    },
    frames: renderedFrames.map(({ frame, anchor, width, height }) => ({
      id: frame.id,
      sourceIndex: frame.sourceIndex,
      name: frame.displayName,
      filename: frame.exportFilename,
      groupId: frame.groupId,
      rect: placementMap.get(frame.id) ?? { x: 0, y: 0, width, height },
      anchor,
      sourceRect: frame.sourceRect,
      transform: {
        offsetX: frame.transform.offsetX,
        offsetY: frame.transform.offsetY,
        scale: frame.transform.scale,
      },
    })),
    animations: sequences.map((seq) => ({
      id: seq.id,
      name: seq.name,
      fps: seq.fps,
      playbackMode: seq.playbackMode,
      loopMode: seq.loopMode,
      loopCount: seq.loopMode === 'INFINITE' ? 0 : seq.loopMode === 'ONCE' ? 1 : seq.loopCount,
      timeline: seq.items.map((item) => ({
        frameId: item.frameId,
        durationMs: getEffectiveItemDurationMs(item, seq.fps),
      })),
    })),
  };
}
