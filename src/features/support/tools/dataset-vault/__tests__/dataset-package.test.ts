import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  FRAMES_FILENAME,
  LANDMARKS_FILENAME,
  extractAndValidateDatasetPackage,
  mergeDatasetsToZipBytes,
  sanitizeDatasetId,
} from '../core/dataset-package';

const FRAMES_HEADER =
  'frame_id,video_id,sequence_id,subject_id,frame_index,timestamp_ms,pose_detected,stance_label,stance_side,stance_phase,stance_event_id,arm_label,arm_side,arm_phase,arm_event_id,kick_label,kick_side,kick_phase,kick_event_id';
const LANDMARKS_HEADER =
  'frame_id,landmark_index,x,y,z,world_x,world_y,world_z,visibility';

function makeFramesCsv(videoId: string, count: number): string {
  const rows = [FRAMES_HEADER];
  for (let i = 0; i < count; i++) {
    rows.push(
      `${videoId}_${i},${videoId},S1,P1,${i},${i * 33},${i % 2 === 0 ? 'true' : 'false'},AP_SEOGI,LEFT,START,ST_${i},NONE,NONE,NONE,NONE,NONE,NONE,NONE,NONE`,
    );
  }
  return rows.join('\n');
}

function makeLandmarksCsv(frameId: string, rowsCount = 2): string {
  const rows = [LANDMARKS_HEADER];
  for (let i = 0; i < rowsCount; i++) {
    rows.push(`${frameId},${i},0.5,0.4,0.0,0.1,-0.2,0.0,0.95`);
  }
  return rows.join('\n');
}

describe('dataset-package', () => {
  it('unzips and validates a ZIP containing both required CSVs (even in subfolders)', () => {
    const zipped = zipSync({
      '__MACOSX/._dataset_frames.csv': strToU8('junk'),
      'nested/dataset_frames.csv': strToU8(makeFramesCsv('V1', 2)),
      'nested/pose_landmarks.csv': strToU8(makeLandmarksCsv('V1_0', 3)),
    });

    const pkg = extractAndValidateDatasetPackage({ zipBytes: new Uint8Array(zipped) });
    expect(pkg.sourceType).toBe('zip');
    expect(pkg.frameCount).toBe(2);
    expect(pkg.poseDetectedCount).toBe(1);
    expect(pkg.landmarkRowCount).toBe(3);
  });

  it('rejects a ZIP missing one of the two required CSV files', () => {
    const onlyFrames = zipSync({
      'dataset_frames.csv': strToU8(makeFramesCsv('V1', 1)),
    });
    expect(() =>
      extractAndValidateDatasetPackage({ zipBytes: new Uint8Array(onlyFrames) }),
    ).toThrow(/pose_landmarks\.csv/);
  });

  it('validates direct CSV pair input and rejects missing required columns', () => {
    const pkg = extractAndValidateDatasetPackage({
      framesCsv: makeFramesCsv('V2', 3),
      landmarksCsv: makeLandmarksCsv('V2_0', 2),
    });
    expect(pkg.sourceType).toBe('csv');
    expect(pkg.frameCount).toBe(3);
    expect(pkg.poseDetectedCount).toBe(2);

    expect(() =>
      extractAndValidateDatasetPackage({
        framesCsv: 'bad_header\n1',
        landmarksCsv: makeLandmarksCsv('V2_0', 1),
      }),
    ).toThrow(/thiếu cột bắt buộc/);
  });

  it('merges multiple datasets into 1 ZIP with strictly dataset_frames.csv and pose_landmarks.csv', () => {
    const merged = mergeDatasetsToZipBytes([
      {
        name: 'Set A',
        framesCsv: makeFramesCsv('VA', 2),
        landmarksCsv: makeLandmarksCsv('VA_0', 2),
      },
      {
        name: 'Set B',
        framesCsv: makeFramesCsv('VB', 3),
        landmarksCsv: makeLandmarksCsv('VB_0', 4),
      },
    ]);

    expect(merged.totalFrames).toBe(5);
    expect(merged.totalLandmarks).toBe(6);

    const unzipped = unzipSync(merged.bytes);
    expect(Object.keys(unzipped).sort()).toEqual([FRAMES_FILENAME, LANDMARKS_FILENAME]);

    const fLines = strFromU8(unzipped[FRAMES_FILENAME]).trim().split('\n');
    expect(fLines[0]).toBe(FRAMES_HEADER);
    expect(fLines).toHaveLength(6); // 1 header + 2 + 3

    const lLines = strFromU8(unzipped[LANDMARKS_FILENAME]).trim().split('\n');
    expect(lLines[0]).toBe(LANDMARKS_HEADER);
    expect(lLines).toHaveLength(7); // 1 header + 2 + 4
  });

  it('rejects merging datasets with mismatched headers', () => {
    expect(() =>
      mergeDatasetsToZipBytes([
        { name: 'A', framesCsv: makeFramesCsv('VA', 1), landmarksCsv: makeLandmarksCsv('VA_0', 1) },
        { name: 'B', framesCsv: 'other,header\n1,2', landmarksCsv: makeLandmarksCsv('VB_0', 1) },
      ]),
    ).toThrow(/Header/);
  });

  it('sanitizes Vietnamese dataset names into safe folder IDs', () => {
    const id = sanitizeDatasetId('Bài quyền Số 1 - Học viên Đạt');
    expect(id).toMatch(/^bai-quyen-so-1-hoc-vien-dat-[a-z0-9]+$/);
  });

  it('allows canonical enums, IDK, null, and empty values, and rejects invalid enums', () => {
    const validCsv = [
      FRAMES_HEADER,
      'F0,V1,S1,P1,0,0,true,AP_SEOGI,LEFT,PREPARING,ST_1,ARAE_MAKKI,RIGHT,CHAMBER,AR_1,AP_CHAGI,RIGHT,EXECUTING,KK_1',
      'F1,V1,S1,P1,1,33,true,IDK,IDK,IDK,ST_2,IDK,NONE,END,AR_2,NONE,NONE,HOLD,KK_2',
      'F2,V1,S1,P1,2,66,false,null,null,null,null,,,,,,,,,,,,',
    ].join('\n');

    expect(() =>
      extractAndValidateDatasetPackage({
        framesCsv: validCsv,
        landmarksCsv: makeLandmarksCsv('F0', 1),
      }),
    ).not.toThrow();

    const invalidLabelCsv = [
      FRAMES_HEADER,
      'F0,V1,S1,P1,0,0,true,AP_SEOGI,LEFT,START,ST_1,ARAE_MAKGI,CENTER,JUMPING,AR_1,NONE,NONE,NONE,NONE',
    ].join('\n');

    expect(() =>
      extractAndValidateDatasetPackage({
        framesCsv: invalidLabelCsv,
        landmarksCsv: makeLandmarksCsv('F0', 1),
      }),
    ).toThrow(/arm_label="ARAE_MAKGI".*arm_side="CENTER".*arm_phase="JUMPING"/);
  });
});
