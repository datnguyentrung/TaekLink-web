import { describe, expect, it } from 'vitest';
import { readMp4VideoInfo } from './mp4-info';

interface NodeFs {
  existsSync(path: string): boolean;
  readFileSync(path: string): Uint8Array;
}
const fsMod = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const { existsSync, readFileSync } = fsMod;
const SAMPLE = 'public/video_test_task/FDown.vn_Tai_video_Facebook_720p (HD)_da41.mp4';

describe('readMp4VideoInfo', () => {
  it('returns null for non-MP4 data', async () => {
    expect(await readMp4VideoInfo(new Blob([new Uint8Array(64)]))).toBeNull();
    expect(await readMp4VideoInfo(new Blob([]))).toBeNull();
  });

  it.skipIf(!existsSync(SAMPLE))('reads the exact frame count and rate (ffprobe: 1801 frames @ 29.987 fps)', async () => {
    const info = await readMp4VideoInfo(new Blob([readFileSync(SAMPLE) as BlobPart]));
    expect(info?.frameCount).toBe(1801);
    expect(info?.fps).toBeCloseTo(29.987, 3);
    expect(info?.durationSec).toBeCloseTo(60.059, 2);
  });
});
