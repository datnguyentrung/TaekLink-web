import { describe, expect, it } from 'vitest';
import {
  buildEditedHandCsv,
  buildEditedPoseCsv,
  editKey,
  resolveAffectedFrameWeights,
  unprojectWorldDelta,
  type SavedEditEntry,
} from '../core/landmark-editor';
import { DEFAULT_CAMERA_3D, projectWorldPoint } from '../core/skeleton-renderer';

describe('unprojectWorldDelta', () => {
  it('inverts screen pixel drag back into 3D world space at arbitrary yaw/pitch', () => {
    const cam = { ...DEFAULT_CAMERA_3D, yaw: 0.72, pitch: 0.24, zoom: 1.3 };
    const start = { x: 0.15, y: -0.2, z: -0.1 };
    const p0 = projectWorldPoint(start, 960, 540, cam);

    const dxPx = 42;
    const dyPx = -28;
    const delta = unprojectWorldDelta(dxPx, dyPx, p0.depth, 960, 540, cam);
    const moved = { x: start.x + delta.x, y: start.y + delta.y, z: start.z + delta.z };
    const p1 = projectWorldPoint(moved, 960, 540, cam);

    expect(p1.x - p0.x).toBeCloseTo(dxPx, 1);
    expect(p1.y - p0.y).toBeCloseTo(dyPx, 1);
  });
});

describe('buildEditedPoseCsv', () => {
  it('updates only world_x/y/z for edited rows while preserving all other columns and rows', () => {
    const csv = [
      'frame_id,landmark_index,x,y,z,world_x,world_y,world_z,visibility',
      'F0,0,0.500000,0.200000,-0.100000,0.010000,-0.600000,-0.150000,0.990000',
      'F0,29,0.520000,0.800000,0.050000,0.120000,0.850000,0.020000,0.950000',
    ].join('\n');

    const edits = new Map<string, SavedEditEntry>([
      [
        editKey('F0', 'pose', 29),
        { frameId: 'F0', group: 'pose', index: 29, x: 0.15, y: 0.91, z: -0.04 },
      ],
    ]);

    const out = buildEditedPoseCsv(csv, edits).split('\n');
    expect(out[1]).toBe('F0,0,0.500000,0.200000,-0.100000,0.010000,-0.600000,-0.150000,0.990000');
    expect(out[2]).toBe('F0,29,0.520000,0.800000,0.050000,0.150000,0.910000,-0.040000,0.950000');
  });
});

describe('buildEditedHandCsv', () => {
  it('updates only the matching hand side and landmark index', () => {
    const csv = [
      'frame_id,hand,landmark_index,world_x,world_y,world_z',
      'F0,LEFT,8,0.010000,0.020000,0.030000',
      'F0,RIGHT,8,0.040000,0.050000,0.060000',
    ].join('\n');

    const edits = new Map<string, SavedEditEntry>([
      [
        editKey('F0', 'leftHand', 8),
        { frameId: 'F0', group: 'leftHand', index: 8, x: 0.11, y: 0.22, z: 0.33 },
      ],
    ]);

    const out = buildEditedHandCsv(csv, edits).split('\n');
    expect(out[1]).toBe('F0,LEFT,8,0.110000,0.220000,0.330000');
    expect(out[2]).toBe('F0,RIGHT,8,0.040000,0.050000,0.060000');
  });
});

describe('resolveAffectedFrameWeights', () => {
  it('supports single, smooth cosine falloff, and whole-sequence scopes', () => {
    expect(resolveAffectedFrameWeights(10, 50, 'single')).toEqual([{ frameIdx: 10, weight: 1 }]);

    const smooth = resolveAffectedFrameWeights(10, 50, 'smooth5');
    expect(smooth.length).toBe(11);
    const center = smooth.find((s) => s.frameIdx === 10)!;
    const edge = smooth.find((s) => s.frameIdx === 5)!;
    expect(center.weight).toBeCloseTo(1, 5);
    expect(edge.weight).toBeGreaterThan(0);
    expect(edge.weight).toBeLessThan(0.15);

    const all = resolveAffectedFrameWeights(10, 20, 'all');
    expect(all.length).toBe(20);
    expect(all.every((s) => s.weight === 1)).toBe(true);
  });
});
