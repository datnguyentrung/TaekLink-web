import { describe, expect, it } from 'vitest';
import { computeMotionEnergy, extractTechniqueSpans } from '../core/motion-timeline';
import {
  HAND_IMAGE_STRIDE,
  HAND_LANDMARK_COUNT,
  HAND_WORLD_STRIDE,
  POSE_IMAGE_STRIDE,
  POSE_LANDMARK_COUNT,
  POSE_WORLD_STRIDE,
  type FrameMeta,
  type MotionSequence,
} from '../types';

function makeFrame(idx: number, patch: Partial<FrameMeta> = {}): FrameMeta {
  return {
    frameId: `F_${idx}`,
    videoId: 'V1',
    sequenceId: 'S1',
    subjectId: 'P1',
    frameIndex: idx,
    timestampMs: idx * 33.333,
    poseDetected: true,
    stanceLabel: null,
    stanceSide: null,
    stancePhase: null,
    stanceEventId: null,
    armLabel: null,
    armSide: null,
    armPhase: null,
    armEventId: null,
    kickLabel: null,
    kickSide: null,
    kickPhase: null,
    kickEventId: null,
    ...patch,
  };
}

describe('extractTechniqueSpans', () => {
  it('groups consecutive frames by (eventId, label, side) and skips NONE', () => {
    const frames: FrameMeta[] = [
      makeFrame(0, { stanceLabel: 'AP_KUBI', stanceSide: 'LEFT', stanceEventId: 'S001' }),
      makeFrame(1, { stanceLabel: 'AP_KUBI', stanceSide: 'LEFT', stanceEventId: 'S001' }),
      makeFrame(2, {
        stanceLabel: 'AP_KUBI',
        stanceSide: 'LEFT',
        stanceEventId: 'S002',
        armLabel: 'MOMTONG_JIREUGI',
        armSide: 'RIGHT',
        armEventId: 'A001',
      }),
      makeFrame(3, {
        stanceLabel: 'NONE',
        armLabel: 'MOMTONG_JIREUGI',
        armSide: 'RIGHT',
        armEventId: 'A001',
      }),
    ];

    const spans = extractTechniqueSpans(frames);
    expect(spans.STANCE).toHaveLength(2);
    expect(spans.STANCE[0]).toMatchObject({ label: 'AP_KUBI', eventId: 'S001', startFrame: 0, endFrame: 1 });
    expect(spans.STANCE[1]).toMatchObject({ label: 'AP_KUBI', eventId: 'S002', startFrame: 2, endFrame: 2 });
    expect(spans.ARM).toHaveLength(1);
    expect(spans.ARM[0]).toMatchObject({ label: 'MOMTONG_JIREUGI', startFrame: 2, endFrame: 3 });
    expect(spans.KICK).toHaveLength(0);
  });
});

describe('computeMotionEnergy', () => {
  it('computes finite energy curves reflecting upper-body motion', () => {
    const count = 10;
    const poseWorld = new Float32Array(count * POSE_LANDMARK_COUNT * POSE_WORLD_STRIDE);
    poseWorld.fill(Number.NaN);
    for (let f = 0; f < count; f++) {
      // Move left wrist (15) rapidly each frame
      const base = (f * POSE_LANDMARK_COUNT + 15) * POSE_WORLD_STRIDE;
      poseWorld[base] = f * 0.05;
      poseWorld[base + 1] = -0.2;
      poseWorld[base + 2] = 0;
    }

    const seq: MotionSequence = {
      id: 's1',
      label: 's1',
      videoId: 'v1',
      subjectId: 'p1',
      frameCount: count,
      fps: 30,
      durationMs: (count - 1) * 33.333,
      startTimestampMs: 0,
      timestampsMs: Float64Array.from({ length: count }, (_, i) => i * 33.333),
      frames: Array.from({ length: count }, (_, i) => makeFrame(i)),
      poseImage: new Float32Array(count * POSE_LANDMARK_COUNT * POSE_IMAGE_STRIDE),
      poseWorld,
      leftHandImage: new Float32Array(count * HAND_LANDMARK_COUNT * HAND_IMAGE_STRIDE),
      rightHandImage: new Float32Array(count * HAND_LANDMARK_COUNT * HAND_IMAGE_STRIDE),
      leftHandWorld: new Float32Array(count * HAND_LANDMARK_COUNT * HAND_WORLD_STRIDE),
      rightHandWorld: new Float32Array(count * HAND_LANDMARK_COUNT * HAND_WORLD_STRIDE),
      hasLeftHand: new Uint8Array(count),
      hasRightHand: new Uint8Array(count),
      hasPoseImage: false,
      hasPoseWorld: true,
      hasPoseVisibility: false,
      hasHandImage: false,
      hasHandWorld: false,
      leftHandFrameCount: 0,
      rightHandFrameCount: 0,
    };

    const { points, maxValue } = computeMotionEnergy(seq);
    expect(points.length).toBe(count);
    expect(maxValue).toBeGreaterThan(0);
    expect(points[5].upper).toBeGreaterThan(points[5].lower);
    expect(points[5].upper).toBeGreaterThan(points[5].root);
  });
});
