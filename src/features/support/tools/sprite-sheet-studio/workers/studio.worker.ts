import { analyzeAlphaChannel } from '../core/alpha/alpha-processing';
import { detectSpriteRegions } from '../core/detection/auto-detect';
import { extractRegionRgba } from '../core/normalization/frame-pipeline';
import type { AutoDetectConfig, CutRegion, Rect } from '../types/studio.types';

export type StudioWorkerRequest =
  | {
      type: 'SLICE_REGIONS';
      jobId: string;
      sourceRgba: Uint8ClampedArray;
      width: number;
      height: number;
      regions: CutRegion[];
      alphaThreshold: number;
    }
  | {
      type: 'AUTO_DETECT';
      jobId: string;
      sourceRgba: Uint8ClampedArray;
      width: number;
      height: number;
      config: AutoDetectConfig;
    };

export interface SlicedFrameData {
  regionId: string;
  sourceIndex: number;
  row: number;
  column: number;
  sourceRect: Rect;
  visibleBounds: Rect | null;
  hasForeground: boolean;
  alphaNoisePixels: number;
}

export type StudioWorkerResponse =
  | {
      type: 'PROGRESS';
      jobId: string;
      progress: number;
    }
  | {
      type: 'SLICE_DONE';
      jobId: string;
      frames: SlicedFrameData[];
    }
  | {
      type: 'AUTO_DETECT_DONE';
      jobId: string;
      result: ReturnType<typeof detectSpriteRegions>;
    }
  | {
      type: 'ERROR';
      jobId: string;
      message: string;
    };

self.onmessage = (event: MessageEvent<StudioWorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'AUTO_DETECT') {
      const result = detectSpriteRegions(msg.sourceRgba, msg.width, msg.height, msg.config);
      const resp: StudioWorkerResponse = {
        type: 'AUTO_DETECT_DONE',
        jobId: msg.jobId,
        result,
      };
      self.postMessage(resp);
      return;
    }

    if (msg.type === 'SLICE_REGIONS') {
      const total = msg.regions.length;
      const frames: SlicedFrameData[] = [];

      for (let i = 0; i < total; i++) {
        const reg = msg.regions[i];
        const extracted = extractRegionRgba(msg.sourceRgba, msg.width, msg.height, reg);
        const strictAnalysis = analyzeAlphaChannel(
          extracted.rgba,
          extracted.width,
          extracted.height,
          msg.alphaThreshold,
        );
        const lowAnalysis = analyzeAlphaChannel(
          extracted.rgba,
          extracted.width,
          extracted.height,
          1,
        );
        const alphaNoisePixels = Math.max(
          0,
          lowAnalysis.foregroundPixelCount - strictAnalysis.foregroundPixelCount,
        );

        frames.push({
          regionId: reg.id,
          sourceIndex: reg.sourceIndex,
          row: reg.row,
          column: reg.column,
          sourceRect: { x: reg.x, y: reg.y, width: reg.width, height: reg.height },
          visibleBounds: strictAnalysis.visibleBounds,
          hasForeground: strictAnalysis.foregroundPixelCount > 0,
          alphaNoisePixels,
        });

        if (i % 8 === 0 || i === total - 1) {
          const prog: StudioWorkerResponse = {
            type: 'PROGRESS',
            jobId: msg.jobId,
            progress: Math.round(((i + 1) / Math.max(1, total)) * 100),
          };
          self.postMessage(prog);
        }
      }

      const done: StudioWorkerResponse = {
        type: 'SLICE_DONE',
        jobId: msg.jobId,
        frames,
      };
      self.postMessage(done);
    }
  } catch (err) {
    const errorResp: StudioWorkerResponse = {
      type: 'ERROR',
      jobId: msg.jobId,
      message: err instanceof Error ? err.message : 'Worker processing failed.',
    };
    self.postMessage(errorResp);
  }
};
