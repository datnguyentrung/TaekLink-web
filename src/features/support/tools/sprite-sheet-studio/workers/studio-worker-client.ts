import { analyzeAlphaChannel } from '../core/alpha/alpha-processing';
import { detectSpriteRegions, type AutoDetectResult } from '../core/detection/auto-detect';
import { extractRegionRgba } from '../core/normalization/frame-pipeline';
import type { AutoDetectConfig, CutRegion } from '../types/studio.types';
import type {
  SlicedFrameData,
  StudioWorkerRequest,
  StudioWorkerResponse,
} from './studio.worker';

export class StudioWorkerClient {
  private worker: Worker | null = null;
  private activeJobId: string | null = null;

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./studio.worker.ts', import.meta.url), {
          type: 'module',
        });
      } catch {
        this.worker = null;
      }
    }
    return this.worker;
  }

  public cancelActiveJob(): void {
    this.activeJobId = null;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  public dispose(): void {
    this.cancelActiveJob();
  }

  public async sliceRegions(
    jobId: string,
    sourceRgba: Uint8ClampedArray,
    width: number,
    height: number,
    regions: CutRegion[],
    alphaThreshold: number,
    onProgress?: (progress: number) => void,
  ): Promise<SlicedFrameData[] | null> {
    this.activeJobId = jobId;
    const worker = this.ensureWorker();

    if (!worker) {
      // Main-thread fallback
      const frames: SlicedFrameData[] = [];
      for (let i = 0; i < regions.length; i++) {
        if (this.activeJobId !== jobId) return null;
        const reg = regions[i];
        const extracted = extractRegionRgba(sourceRgba, width, height, reg);
        const strict = analyzeAlphaChannel(
          extracted.rgba,
          extracted.width,
          extracted.height,
          alphaThreshold,
        );
        const low = analyzeAlphaChannel(extracted.rgba, extracted.width, extracted.height, 1);
        frames.push({
          regionId: reg.id,
          sourceIndex: reg.sourceIndex,
          row: reg.row,
          column: reg.column,
          sourceRect: { x: reg.x, y: reg.y, width: reg.width, height: reg.height },
          visibleBounds: strict.visibleBounds,
          hasForeground: strict.foregroundPixelCount > 0,
          alphaNoisePixels: Math.max(0, low.foregroundPixelCount - strict.foregroundPixelCount),
        });
        onProgress?.(Math.round(((i + 1) / Math.max(1, regions.length)) * 100));
      }
      return this.activeJobId === jobId ? frames : null;
    }

    return new Promise<SlicedFrameData[] | null>((resolve, reject) => {
      const handleMessage = (e: MessageEvent<StudioWorkerResponse>) => {
        const data = e.data;
        if (data.jobId !== jobId || this.activeJobId !== jobId) {
          if (data.jobId !== jobId) return;
          cleanup();
          resolve(null);
          return;
        }
        if (data.type === 'PROGRESS') {
          onProgress?.(data.progress);
        } else if (data.type === 'SLICE_DONE') {
          cleanup();
          resolve(data.frames);
        } else if (data.type === 'ERROR') {
          cleanup();
          reject(new Error(data.message));
        }
      };

      const handleError = (err: ErrorEvent) => {
        cleanup();
        reject(new Error(err.message || 'Worker execution failed.'));
      };

      const cleanup = () => {
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
      };

      worker.addEventListener('message', handleMessage);
      worker.addEventListener('error', handleError);

      const req: StudioWorkerRequest = {
        type: 'SLICE_REGIONS',
        jobId,
        sourceRgba,
        width,
        height,
        regions,
        alphaThreshold,
      };
      worker.postMessage(req);
    });
  }

  public async autoDetect(
    jobId: string,
    sourceRgba: Uint8ClampedArray,
    width: number,
    height: number,
    config: AutoDetectConfig,
  ): Promise<AutoDetectResult | null> {
    this.activeJobId = jobId;
    const worker = this.ensureWorker();
    if (!worker) {
      return detectSpriteRegions(sourceRgba, width, height, config);
    }

    return new Promise<AutoDetectResult | null>((resolve, reject) => {
      const handleMessage = (e: MessageEvent<StudioWorkerResponse>) => {
        const data = e.data;
        if (data.jobId !== jobId) return;
        if (this.activeJobId !== jobId) {
          cleanup();
          resolve(null);
          return;
        }
        if (data.type === 'AUTO_DETECT_DONE') {
          cleanup();
          resolve(data.result);
        } else if (data.type === 'ERROR') {
          cleanup();
          reject(new Error(data.message));
        }
      };
      const handleError = (err: ErrorEvent) => {
        cleanup();
        reject(new Error(err.message || 'Auto-detect worker failed.'));
      };
      const cleanup = () => {
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
      };

      worker.addEventListener('message', handleMessage);
      worker.addEventListener('error', handleError);

      const req: StudioWorkerRequest = {
        type: 'AUTO_DETECT',
        jobId,
        sourceRgba,
        width,
        height,
        config,
      };
      worker.postMessage(req);
    });
  }
}

export const studioWorkerClient = new StudioWorkerClient();
