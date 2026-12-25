/**
 * Deep-module Seam for sequential offline frame decoding (PA7).
 *
 * Implementations yield sequential `{ bitmap, tMs, seq, ptsUs }` frames with
 * bounded-window backpressure so peak RAM/VRAM stays flat regardless of video length.
 */
import type { MediaSessionManifest, PersistentMediaStore } from '../storage/media-store';
import type { Mp4VideoInfo } from './mp4-info';

export interface DecodedFrame {
  /** Resized (or native) ImageBitmap ready for zero-copy transfer to PoseWorker. */
  bitmap: ImageBitmap;
  /** Presentation timestamp in milliseconds (strictly non-decreasing). */
  tMs: number;
  /** Sequential 0-based frame index. */
  seq: number;
  /** Presentation timestamp in microseconds. */
  ptsUs: number;
}

export type MediaDecoderSource =
  | {
      kind: 'webcodecs-store';
      store: PersistentMediaStore;
      manifest?: MediaSessionManifest;
    }
  | {
      kind: 'blob';
      blob: Blob;
      mp4Info?: Mp4VideoInfo | null;
    };

export interface DecodeFramesOptions {
  /** Longest output edge in pixels (preserves aspect ratio). Omit for native resolution. */
  maxEdge?: number;
  /** Bounded in-flight window size for backpressure (default: 6). */
  windowSize?: number;
  signal?: AbortSignal;
  onProgress?: (fraction: number, decodedCount: number, totalFrames: number | null) => void;
  onFrameDropped?: (count: number, reason: string) => void;
}

export interface MediaDecoder {
  readonly backend: 'webcodecs' | 'video-element';
  decodeFrames(source: MediaDecoderSource, opts?: DecodeFramesOptions): AsyncGenerator<DecodedFrame, void, void>;
}
