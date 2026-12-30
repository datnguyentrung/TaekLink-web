import { describe, expect, it } from 'vitest';
import {
  attachHandWorldToPoseWrist,
  DEFAULT_CAMERA_3D,
  filterValidConnections,
  MEDIAPIPE_HAND_CONNECTIONS,
  MEDIAPIPE_POSE_CONNECTIONS,
  projectWorldPoint,
} from '../core/skeleton-renderer';
import { HAND_LANDMARK_COUNT, HAND_WORLD_STRIDE } from '../types';

describe('MediaPipe official connections', () => {
  it('reuses non-empty official PoseLandmarker and HandLandmarker connection lists', () => {
    expect(MEDIAPIPE_POSE_CONNECTIONS.length).toBeGreaterThan(20);
    expect(MEDIAPIPE_HAND_CONNECTIONS.length).toBe(21);
  });
});

describe('filterValidConnections', () => {
  it('drops edges with missing coordinates or low visibility', () => {
    const lms = [
      { x: 0.1, y: 0.2, z: 0, visibility: 0.9 },
      { x: Number.NaN, y: 0.2, z: 0, visibility: 0.9 },
      { x: 0.3, y: 0.4, z: 0, visibility: 0.1 },
      { x: 0.5, y: 0.6, z: 0, visibility: 0.95 },
    ];
    const edges = [
      { start: 0, end: 1 },
      { start: 0, end: 2 },
      { start: 0, end: 3 },
    ];
    const valid = filterValidConnections(lms, edges, 0.5);
    expect(valid).toEqual([{ start: 0, end: 3 }]);
  });
});

describe('attachHandWorldToPoseWrist', () => {
  it('rigidly translates hand[0] to coincide with pose wrist without altering finger lengths', () => {
    const handWorld = new Float32Array(HAND_LANDMARK_COUNT * HAND_WORLD_STRIDE);
    handWorld.fill(Number.NaN);
    // Wrist at (0.01, 0.02, -0.01)
    handWorld[0] = 0.01;
    handWorld[1] = 0.02;
    handWorld[2] = -0.01;
    // Tip at (0.01, 0.12, -0.01) -> distance 0.10m from wrist
    handWorld[8 * HAND_WORLD_STRIDE] = 0.01;
    handWorld[8 * HAND_WORLD_STRIDE + 1] = 0.12;
    handWorld[8 * HAND_WORLD_STRIDE + 2] = -0.01;

    const poseWrist = { x: 0.25, y: -0.3, z: -0.15 };
    const attached = attachHandWorldToPoseWrist(handWorld, 0, poseWrist);

    expect(attached[0]?.x).toBeCloseTo(poseWrist.x, 5);
    expect(attached[0]?.y).toBeCloseTo(poseWrist.y, 5);
    expect(attached[0]?.z).toBeCloseTo(poseWrist.z, 5);

    const dx = (attached[8]!.x - attached[0]!.x);
    const dy = (attached[8]!.y - attached[0]!.y);
    const dz = (attached[8]!.z - attached[0]!.z);
    expect(Math.hypot(dx, dy, dz)).toBeCloseTo(0.1, 5);
  });
});

describe('projectWorldPoint', () => {
  it('projects origin near canvas center', () => {
    const p = projectWorldPoint({ x: 0, y: 0, z: 0 }, 800, 600, {
      ...DEFAULT_CAMERA_3D,
      yaw: 0,
      pitch: 0,
    });
    expect(p.x).toBeCloseTo(400, 1);
    expect(p.y).toBeCloseTo(288, 1);
    expect(p.normX).toBeCloseTo(0.5, 2);
  });
});
