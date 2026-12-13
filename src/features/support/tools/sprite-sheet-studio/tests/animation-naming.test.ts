import { describe, expect, it } from 'vitest';
import {
  expandPlaybackSequence,
  resolvePlaybackAtTime,
} from '../core/animation/playback-engine';
import {
  applyMasterAtlasPreset,
  previewBatchRename,
  validateFilenames,
} from '../core/naming/frame-naming';
import type { AnimationTimelineItem, GeneratedFrame } from '../types/studio.types';

function makeDummyFrame(idx: number): GeneratedFrame {
  return {
    id: `frame_${String(idx).padStart(3, '0')}`,
    sourceIndex: idx,
    row: Math.floor(idx / 9),
    column: idx % 9,
    displayName: `frame_${idx}`,
    exportFilename: `frame_${idx}.png`,
    groupId: 'ungrouped',
    sourceRect: { x: 0, y: 0, width: 64, height: 64 },
    visibleBounds: null,
    transform: { offsetX: 0, offsetY: 0, scale: 1, anchorX: null, anchorY: null },
    thumbnailUrl: '',
    originalThumbnailUrl: '',
    hasForeground: true,
    alphaNoisePixels: 0,
  };
}

describe('Frame Naming & Master Atlas 9x9 Preset', () => {
  it('validates duplicate filenames and previews batch rename', () => {
    const frames = [makeDummyFrame(0), makeDummyFrame(1)];
    frames[1].exportFilename = 'frame_0.png';
    expect(validateFilenames(frames).valid).toBe(false);

    const preview = previewBatchRename(frames, new Set(), {
      prefix: 'walk',
      suffix: '',
      startIndex: 1,
      padDigits: 2,
    });
    expect(preview[0].newExportFilename).toBe('walk_01.png');
    expect(preview[1].newExportFilename).toBe('walk_02.png');
  });

  it('maps 81 frames to Master Atlas 9x9 groups without warning, and warns on mismatch', () => {
    const frames81 = Array.from({ length: 81 }, (_, i) => makeDummyFrame(i));
    const exact = applyMasterAtlasPreset(frames81);
    expect(exact.matchedExactCount).toBe(true);
    expect(exact.warning).toBeUndefined();
    expect(exact.frames[0].exportFilename).toBe('idle_01.png');
    expect(exact.frames[80].exportFilename).toBe('sleep_04.png');

    const mismatch = applyMasterAtlasPreset(frames81.slice(0, 16));
    expect(mismatch.matchedExactCount).toBe(false);
    expect(mismatch.warning).toBeDefined();
  });
});

describe('Animation Playback Engine & Duplicate Frame References', () => {
  const items: AnimationTimelineItem[] = [
    { id: 'tl_1', frameId: 'walk_01', durationMs: 100 },
    { id: 'tl_2', frameId: 'idle_01', durationMs: 50 },
    { id: 'tl_3', frameId: 'walk_02', durationMs: 100 },
    { id: 'tl_4', frameId: 'idle_01', durationMs: 150 },
  ];

  it('supports duplicate frame references with independent durations', () => {
    const r0 = resolvePlaybackAtTime(items, 12, 'FORWARD', 'INFINITE', 1, 10);
    expect(r0.activeItem?.id).toBe('tl_1');
    const r1 = resolvePlaybackAtTime(items, 12, 'FORWARD', 'INFINITE', 1, 120);
    expect(r1.activeItem?.id).toBe('tl_2');
    const r3 = resolvePlaybackAtTime(items, 12, 'FORWARD', 'INFINITE', 1, 300);
    expect(r3.activeItem?.id).toBe('tl_4');
    expect(r3.activeItem?.frameId).toBe('idle_01');
  });

  it('expands PING_PONG without duplicating endpoints (0 -> 1 -> 2 -> 3 -> 2 -> 1)', () => {
    const expanded = expandPlaybackSequence(items, 'PING_PONG');
    expect(expanded.map((it) => it.id)).toEqual([
      'tl_1',
      'tl_2',
      'tl_3',
      'tl_4',
      'tl_3',
      'tl_2',
    ]);
  });

  it('stops after loopCount in ONCE and CUSTOM loop modes', () => {
    const onceDone = resolvePlaybackAtTime(items, 12, 'FORWARD', 'ONCE', 1, 450);
    expect(onceDone.completed).toBe(true);

    const customMid = resolvePlaybackAtTime(items, 12, 'FORWARD', 'CUSTOM', 2, 500);
    expect(customMid.completed).toBe(false);
    expect(customMid.currentLoop).toBe(2);

    const customDone = resolvePlaybackAtTime(items, 12, 'FORWARD', 'CUSTOM', 2, 850);
    expect(customDone.completed).toBe(true);
  });
});
