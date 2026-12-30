import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { extractCsvTextsFromZip, parseMotionDataset } from '../core/csv-parser';
import {
  HAND_LANDMARK_COUNT,
  HAND_WORLD_STRIDE,
  POSE_IMAGE_STRIDE,
  POSE_LANDMARK_COUNT,
} from '../types';

function makeSampleFrames(count: number, videoId = 'V1', seqId = 'S1'): string {
  const lines = [
    'frame_id,video_id,sequence_id,subject_id,frame_index,timestamp_ms,pose_detected,stance_label,stance_side,stance_phase,stance_event_id,arm_label,arm_side,arm_phase,arm_event_id,kick_label,kick_side,kick_phase,kick_event_id',
  ];
  for (let i = 0; i < count; i++) {
    lines.push(
      `${videoId}_${String(i).padStart(6, '0')},${videoId},${seqId},P01,${i},${(i * 1000) / 30},true,AP_KUBI,LEFT,END,S001,MOMTONG_JIREUGI,RIGHT,EXECUTING,A001,NONE,NONE,NONE,`,
    );
  }
  return lines.join('\n');
}

function makeSamplePose(count: number, videoId = 'V1'): string {
  const lines = ['frame_id,landmark_index,x,y,z,world_x,world_y,world_z,visibility'];
  for (let f = 0; f < count; f++) {
    const fid = `${videoId}_${String(f).padStart(6, '0')}`;
    for (let i = 0; i < POSE_LANDMARK_COUNT; i++) {
      lines.push(
        `${fid},${i},${(0.4 + i * 0.005).toFixed(4)},${(0.3 + i * 0.01).toFixed(4)},-0.1,${(i * 0.01).toFixed(4)},${(i * 0.02).toFixed(4)},-0.05,0.95`,
      );
    }
  }
  return lines.join('\n');
}

function makeSampleHands(count: number, videoId = 'V1'): string {
  const lines = ['frame_id,hand,landmark_index,world_x,world_y,world_z'];
  for (let f = 0; f < count; f++) {
    const fid = `${videoId}_${String(f).padStart(6, '0')}`;
    for (const side of ['LEFT', 'RIGHT']) {
      for (let i = 0; i < HAND_LANDMARK_COUNT; i++) {
        lines.push(`${fid},${side},${i},${(0.01 * i).toFixed(4)},${(0.005 * i).toFixed(4)},-0.02`);
      }
    }
  }
  return lines.join('\n');
}

describe('extractCsvTextsFromZip', () => {
  it('extracts and classifies all 3 CSVs from a nested ZIP ignoring __MACOSX', () => {
    const zipped = zipSync({
      'folder/dataset_frames.csv': strToU8(makeSampleFrames(3)),
      'folder/pose_landmarks.csv': strToU8(makeSamplePose(3)),
      'folder/hand_landmarks.csv': strToU8(makeSampleHands(3)),
      '__MACOSX/._dataset_frames.csv': strToU8('garbage'),
      'folder/notes.csv': strToU8('foo,bar\n1,2'),
    });

    const result = extractCsvTextsFromZip(zipped);
    expect(result.files.dataset_frames?.fileName).toBe('dataset_frames.csv');
    expect(result.files.pose_landmarks?.fileName).toBe('pose_landmarks.csv');
    expect(result.files.hand_landmarks?.fileName).toBe('hand_landmarks.csv');
    expect(result.ignoredCsvNames).toEqual(['notes.csv']);
  });
});

describe('parseMotionDataset', () => {
  it('parses synced frames, pose, and world-only hand landmarks without normalizing coordinates', () => {
    const parsed = parseMotionDataset({
      framesCsv: makeSampleFrames(5),
      poseCsv: makeSamplePose(5),
      handCsv: makeSampleHands(5),
    });

    expect(parsed.sequences).toHaveLength(1);
    const seq = parsed.sequences[0];
    expect(seq.frameCount).toBe(5);
    expect(seq.fps).toBeCloseTo(30, 0);
    expect(seq.hasPoseImage).toBe(true);
    expect(seq.hasPoseWorld).toBe(true);
    expect(seq.hasPoseVisibility).toBe(true);
    expect(seq.hasHandWorld).toBe(true);
    expect(seq.hasHandImage).toBe(false);
    expect(seq.leftHandFrameCount).toBe(5);
    expect(seq.rightHandFrameCount).toBe(5);

    // Check raw unnormalized landmark value
    const lm0Base = 0;
    expect(seq.poseImage[lm0Base]).toBeCloseTo(0.4, 4);
    expect(seq.poseImage[lm0Base + 1]).toBeCloseTo(0.3, 4);
    expect(seq.poseImage[lm0Base + 3]).toBeCloseTo(0.95, 4);

    // Check hand world landmark 5
    const h5Base = 5 * HAND_WORLD_STRIDE;
    expect(seq.leftHandWorld[h5Base]).toBeCloseTo(0.05, 4);
    expect(seq.rightHandWorld[h5Base + 1]).toBeCloseTo(0.025, 4);
    expect(seq.frames[0].stanceLabel).toBe('AP_KUBI');
    expect(seq.frames[0].armLabel).toBe('MOMTONG_JIREUGI');
    expect(parsed.warnings).toHaveLength(0);
  });

  it('handles missing hand_landmarks.csv and missing landmark rows safely', () => {
    const frames = makeSampleFrames(3);
    const pose = [
      'frame_id,landmark_index,x,y,z,world_x,world_y,world_z,visibility',
      'V1_000000,11,0.5,0.4,0,0.1,-0.4,0,0.9',
      'V1_UNKNOWN,11,0.5,0.4,0,0.1,-0.4,0,0.9',
      'V1_000000,99,0.5,0.4,0,0.1,-0.4,0,0.9',
    ].join('\n');

    const parsed = parseMotionDataset({ framesCsv: frames, poseCsv: pose });
    const seq = parsed.sequences[0];
    expect(seq.frameCount).toBe(3);
    expect(seq.leftHandFrameCount).toBe(0);
    // Missing landmark 0 remains NaN
    expect(Number.isNaN(seq.poseImage[0])).toBe(true);
    // Present landmark 11 is exact
    expect(seq.poseImage[11 * POSE_IMAGE_STRIDE]).toBeCloseTo(0.5, 4);
    expect(parsed.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('parses a large dataset (3,000 frames / 99,000 pose rows) quickly', () => {
    const frames = makeSampleFrames(3000);
    const pose = makeSamplePose(3000);
    const t0 = performance.now();
    const parsed = parseMotionDataset({ framesCsv: frames, poseCsv: pose });
    const elapsedMs = performance.now() - t0;

    expect(parsed.stats.totalFrames).toBe(3000);
    expect(parsed.stats.poseRows).toBe(3000 * 33);
    expect(elapsedMs).toBeLessThan(5000);
  });
});
