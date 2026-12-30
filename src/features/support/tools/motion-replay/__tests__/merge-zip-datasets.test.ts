import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { parseMotionDataset } from '../core/csv-parser';
import { mergeDatasetZipsToCsvFiles } from '../core/merge-zip-datasets';

function makeSegmentZip(name: string, videoId: string, seqId: string, frameCount: number): File {
  const framesHeader =
    'frame_id,video_id,sequence_id,subject_id,frame_index,timestamp_ms,pose_detected,stance_label,stance_side,stance_phase,stance_event_id,arm_label,arm_side,arm_phase,arm_event_id,kick_label,kick_side,kick_phase,kick_event_id';
  const poseHeader = 'frame_id,landmark_index,x,y,z,world_x,world_y,world_z,visibility';

  const frameLines = [framesHeader];
  const poseLines = [poseHeader];

  for (let f = 0; f < frameCount; f++) {
    const fid = `${videoId}_${String(f).padStart(4, '0')}`;
    const ts = ((f * 1000) / 30).toFixed(3);
    frameLines.push(`${fid},${videoId},${seqId},SUBJ_01,${f},${ts},true,,,,,,,,,,,,`);
    for (let i = 0; i < 33; i++) {
      poseLines.push(`${fid},${i},0.5,0.5,0,0,0,0,0.95`);
    }
  }

  const zipped = zipSync({
    'dataset_frames.csv': strToU8(frameLines.join('\n')),
    'pose_landmarks.csv': strToU8(poseLines.join('\n')),
  });
  return new File([new Uint8Array(zipped)], name, { type: 'application/zip' });
}

describe('mergeDatasetZipsToCsvFiles', () => {
  it('returns single ZIP unchanged', async () => {
    const single = makeSegmentZip('seg1.zip', 'V1', 'S1', 5);
    const out = await mergeDatasetZipsToCsvFiles([single]);
    expect(out).toHaveLength(1);
    expect(out[0]).toBe(single);
  });

  it('merges multiple segment ZIPs into multi-sequence CSV files', async () => {
    const zip1 = makeSegmentZip('seg1.zip', 'SEG_01', 'SEQ_01', 4);
    const zip2 = makeSegmentZip('seg2.zip', 'SEG_02', 'SEQ_02', 6);

    const mergedFiles = await mergeDatasetZipsToCsvFiles([zip1, zip2]);
    expect(mergedFiles.map((f) => f.name)).toEqual(['dataset_frames.csv', 'pose_landmarks.csv']);

    const framesCsv = await mergedFiles[0].text();
    const poseCsv = await mergedFiles[1].text();
    const parsed = parseMotionDataset({ framesCsv, poseCsv });

    expect(parsed.sequences).toHaveLength(2);
    expect(parsed.sequences[0].frameCount).toBe(4);
    expect(parsed.sequences[1].frameCount).toBe(6);
    expect(parsed.stats.totalFrames).toBe(10);
    expect(parsed.stats.poseRows).toBe(10 * 33);
  });
});
