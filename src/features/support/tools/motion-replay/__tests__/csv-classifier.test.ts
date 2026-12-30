import { describe, expect, it } from 'vitest';
import { classifyCsvByHeaderAndName, countCsvDataRows } from '../core/csv-classifier';

describe('classifyCsvByHeaderAndName', () => {
  it('classifies dataset_frames by header regardless of filename', () => {
    const header =
      '\uFEFFframe_id,video_id,sequence_id,subject_id,frame_index,timestamp_ms,pose_detected';
    expect(classifyCsvByHeaderAndName('renamed_a.csv', header)).toBe('dataset_frames');
  });

  it('classifies pose_landmarks by header regardless of filename', () => {
    const header = 'frame_id,landmark_index,x,y,z,world_x,world_y,world_z,visibility';
    expect(classifyCsvByHeaderAndName('random_file.csv', header)).toBe('pose_landmarks');
  });

  it('classifies hand_landmarks by header (real repo world-only schema)', () => {
    const header = 'frame_id,hand,landmark_index,world_x,world_y,world_z';
    expect(classifyCsvByHeaderAndName('xyz.csv', header)).toBe('hand_landmarks');
  });

  it('falls back to filename when header is incomplete', () => {
    expect(classifyCsvByHeaderAndName('hand_landmarks.csv', 'bad,header')).toBe('hand_landmarks');
    expect(classifyCsvByHeaderAndName('pose_landmarks.csv', 'bad,header')).toBe('pose_landmarks');
    expect(classifyCsvByHeaderAndName('dataset_frames.csv', 'bad,header')).toBe('dataset_frames');
  });

  it('returns null for unrecognized files', () => {
    expect(classifyCsvByHeaderAndName('notes.csv', 'col_a,col_b')).toBeNull();
    expect(classifyCsvByHeaderAndName('readme.txt', 'hello')).toBeNull();
  });
});

describe('countCsvDataRows', () => {
  it('counts non-empty data rows ignoring header, BOM, and blank trailing lines', () => {
    const csv = '\uFEFFa,b\n1,2\r\n3,4\n\n   \n';
    expect(countCsvDataRows(csv)).toBe(2);
  });
});
