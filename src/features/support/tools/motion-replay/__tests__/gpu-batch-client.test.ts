import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadGpuBatchZipAsFile,
  getExtensionForMime,
  getGpuBatchDownloadUrl,
  startGpuBatchJob,
  uploadGpuBatchVideo,
} from '../../shared/gpu-batch-client';

describe('gpu-batch-client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps recorder MIME types to expected file extensions', () => {
    expect(getExtensionForMime('video/mp4;codecs=avc1.42E01E')).toBe('mp4');
    expect(getExtensionForMime('video/webm;codecs=vp8')).toBe('webm');
    expect(getExtensionForMime('video/quicktime')).toBe('mov');
    expect(getExtensionForMime(null)).toBe('webm');
  });

  it('encodes download URLs safely', () => {
    expect(getGpuBatchDownloadUrl('job_1', 'seg 01.zip')).toBe(
      '/__gpu-pose-batch/jobs/job_1/download/seg%2001.zip',
    );
  });

  it('uploads video blob and starts job with segments payload', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, savedName: 'clip.webm', sizeBytes: 12 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            jobId: 'job_123',
            state: 'running',
            message: 'running',
            gpuName: 'RTX 4090',
            gpuUtilPercent: 10,
            vramUsedMb: 512,
            vramTotalMb: 24576,
            decoderMode: null,
            currentVideoIndex: 0,
            totalVideos: 2,
            completedVideosCount: 0,
            currentFileName: null,
            currentPercent: 0,
            currentProcessedFrames: 0,
            currentEstimatedFrames: 0,
            currentDetectedFrames: 0,
            fpsThroughput: 0,
            completedZips: [],
            error: null,
            startedAt: '2026-12-30T00:00:00.000Z',
            finishedAt: null,
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );

    const blob = new Blob(['video-bytes'], { type: 'video/webm' });
    const uploaded = await uploadGpuBatchVideo('job_123', blob, 'clip.webm');
    expect(uploaded.savedName).toBe('clip.webm');

    const started = await startGpuBatchJob({
      jobId: 'job_123',
      files: ['clip.webm'],
      subjectId: 'SUBJ_01',
      fps: 30,
      model: 'blazepose-full-cuda',
      roiModel: 'yolo11l-pose.pt',
      maxPeople: 1,
      enableSmoothing: true,
      includeVideo: false,
      segments: [
        { startSec: 1.2, endSec: 4.5, label: 'doan_1' },
        { startSec: 6.0, endSec: 9.2, label: 'doan_2' },
      ],
    });
    expect(started.state).toBe('running');
    expect(started.totalVideos).toBe(2);

    const startCallBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(startCallBody.segments).toEqual([
      { startSec: 1.2, endSec: 4.5, label: 'doan_1' },
      { startSec: 6.0, endSec: 9.2, label: 'doan_2' },
    ]);
    expect(startCallBody.includeVideo).toBe(false);
  });

  it('downloads completed ZIP as a File object', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array([80, 75, 3, 4]), {
        status: 200,
        headers: { 'Content-Type': 'application/zip' },
      }),
    );

    const file = await downloadGpuBatchZipAsFile('job_123', 'seg_01_pose_dataset.zip');
    expect(file.name).toBe('seg_01_pose_dataset.zip');
    expect(file.type).toBe('application/zip');
    expect(file.size).toBe(4);
  });
});
