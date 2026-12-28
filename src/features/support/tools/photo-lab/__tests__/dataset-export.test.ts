import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  DATASET_FRAMES_HEADER,
  POSE_LANDMARKS_HEADER,
  buildDatasetZip,
  serializeDatasetFramesCsv,
  serializePoseLandmarksCsv,
} from '../core/csv-builder';
import {
  formatFrameId,
  generateSequenceId,
  generateSubjectId,
  generateVideoId,
} from '../core/id-generator';
import {
  addCutMarker,
  buildSegmentsFromMarkers,
  moveCutMarker,
  removeCutMarker,
} from '../core/segments';
import type { DatasetFrameRow, PoseLandmarkRow } from '../types';

describe('id-generator', () => {
  it('generates 10,000 compact globally unique IDs with zero collisions', () => {
    const videoIds = new Set<string>();
    const sequenceIds = new Set<string>();
    const subjectIds = new Set<string>();
    const frameIds = new Set<string>();

    for (let i = 0; i < 10_000; i++) {
      const v = generateVideoId();
      const sq = generateSequenceId();
      const p = generateSubjectId();
      const f = formatFrameId(v, i);

      expect(v.length).toBeLessThanOrEqual(13);
      expect(sq.length).toBeLessThanOrEqual(14);
      expect(p.length).toBeLessThanOrEqual(13);
      expect(f.length).toBeLessThanOrEqual(20);

      videoIds.add(v);
      sequenceIds.add(sq);
      subjectIds.add(p);
      frameIds.add(f);
    }

    expect(videoIds.size).toBe(10_000);
    expect(sequenceIds.size).toBe(10_000);
    expect(subjectIds.size).toBe(10_000);
    expect(frameIds.size).toBe(10_000);
  });
});

describe('segments', () => {
  it('builds 1 full segment when 0 markers exist and splits when markers are added/moved/removed', () => {
    const initial = buildSegmentsFromMarkers([], 10);
    expect(initial).toHaveLength(1);
    expect(initial[0].startSec).toBe(0);
    expect(initial[0].endSec).toBe(10);

    let markers = addCutMarker([], 3.5, 10);
    markers = addCutMarker(markers, 7.0, 10);
    // Reject marker too close to existing 3.5
    markers = addCutMarker(markers, 3.54, 10);
    expect(markers).toEqual([3.5, 7]);

    const split = buildSegmentsFromMarkers(markers, 10);
    expect(split).toHaveLength(3);
    expect(split.map((s) => [s.startSec, s.endSec])).toEqual([
      [0, 3.5],
      [3.5, 7],
      [7, 10],
    ]);

    // Preserves IDs for unchanged boundaries
    const preserved = buildSegmentsFromMarkers(markers, 10, split);
    expect(preserved[0].videoId).toBe(split[0].videoId);

    const moved = moveCutMarker(markers, 0, 8.5, 10);
    expect(moved[0]).toBeLessThan(7);

    const removed = removeCutMarker(markers, 0);
    expect(removed).toEqual([7]);
  });
});

describe('csv-builder & zip export', () => {
  it('exports dataset_frames.csv (19 cols, blank stance/arm/kick) and pose_landmarks.csv (9 cols, null on undetected)', () => {
    const videoId = generateVideoId();
    const sequenceId = generateSequenceId();
    const subjectId = generateSubjectId();
    const frameId = formatFrameId(videoId, 0);

    const frames: DatasetFrameRow[] = [
      {
        frame_id: frameId,
        video_id: videoId,
        sequence_id: sequenceId,
        subject_id: subjectId,
        frame_index: 0,
        timestamp_ms: 0,
        pose_detected: false,
      },
    ];

    const landmarks: PoseLandmarkRow[] = Array.from({ length: 33 }, (_, idx) => ({
      frame_id: frameId,
      landmark_index: idx,
      x: null,
      y: null,
      z: null,
      world_x: null,
      world_y: null,
      world_z: null,
      visibility: null,
    }));

    const framesCsv = serializeDatasetFramesCsv(frames);
    const frameLines = framesCsv.split('\n');
    expect(frameLines[0]).toBe(DATASET_FRAMES_HEADER);
    expect(frameLines[0].split(',')).toHaveLength(19);
    const rowCols = frameLines[1].split(',');
    expect(rowCols).toHaveLength(19);
    // Columns 8..19 (indices 7..18) must be completely empty
    for (let c = 7; c < 19; c++) {
      expect(rowCols[c]).toBe('');
    }

    const landmarksCsv = serializePoseLandmarksCsv(landmarks);
    const landmarkLines = landmarksCsv.split('\n');
    expect(landmarkLines[0]).toBe(POSE_LANDMARKS_HEADER);
    expect(landmarkLines[0].split(',')).toHaveLength(9);
    expect(landmarkLines).toHaveLength(34); // header + 33 landmarks
    expect(landmarkLines[1].split(',')).toEqual([
      frameId,
      '0',
      'null',
      'null',
      'null',
      'null',
      'null',
      'null',
      'null',
    ]);

    const { blob, filename, byteLength } = buildDatasetZip(frames, landmarks);
    expect(filename).toMatch(/^pose-dataset-[0-9A-HJKMNP-TV-Z]+\.zip$/);
    expect(byteLength).toBeGreaterThan(0);
    expect(blob.type).toBe('application/zip');
  });

  it('packages strictly dataset_frames.csv and pose_landmarks.csv into a valid ZIP', async () => {
    const frameId = formatFrameId(generateVideoId(), 1);
    const frames: DatasetFrameRow[] = [
      {
        frame_id: frameId,
        video_id: generateVideoId(),
        sequence_id: generateSequenceId(),
        subject_id: generateSubjectId(),
        frame_index: 1,
        timestamp_ms: 33.333,
        pose_detected: true,
      },
    ];
    const landmarks: PoseLandmarkRow[] = Array.from({ length: 33 }, (_, idx) => ({
      frame_id: frameId,
      landmark_index: idx,
      x: 0.5,
      y: 0.4,
      z: -0.1,
      world_x: 0.1,
      world_y: -0.2,
      world_z: -0.3,
      visibility: 0.99,
    }));

    const { blob } = buildDatasetZip(frames, landmarks);
    const buffer = await blob.arrayBuffer();
    const entries = unzipSync(new Uint8Array(buffer));
    expect(Object.keys(entries).sort()).toEqual(['dataset_frames.csv', 'pose_landmarks.csv']);
    expect(strFromU8(entries['dataset_frames.csv']).split('\n')[0]).toBe(DATASET_FRAMES_HEADER);
    expect(strFromU8(entries['pose_landmarks.csv']).split('\n')).toHaveLength(34);
  });

  it('includes the uploaded source video file inside the ZIP without re-compressing bytes', async () => {
    const frameId = formatFrameId(generateVideoId(), 0);
    const frames: DatasetFrameRow[] = [
      {
        frame_id: frameId,
        video_id: generateVideoId(),
        sequence_id: generateSequenceId(),
        subject_id: generateSubjectId(),
        frame_index: 0,
        timestamp_ms: 0,
        pose_detected: true,
      },
    ];
    const landmarks: PoseLandmarkRow[] = Array.from({ length: 33 }, (_, idx) => ({
      frame_id: frameId,
      landmark_index: idx,
      x: 0.5,
      y: 0.4,
      z: -0.1,
      world_x: 0.1,
      world_y: -0.2,
      world_z: -0.3,
      visibility: 0.99,
    }));
    const videoBytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]);

    const { blob } = buildDatasetZip(frames, landmarks, {
      filename: 'folder/sample-video.mp4',
      data: videoBytes,
    });
    const buffer = await blob.arrayBuffer();
    const entries = unzipSync(new Uint8Array(buffer));

    expect(Object.keys(entries).sort()).toEqual([
      'dataset_frames.csv',
      'pose_landmarks.csv',
      'sample-video.mp4',
    ]);
    expect(entries['sample-video.mp4']).toEqual(videoBytes);
  });
});
