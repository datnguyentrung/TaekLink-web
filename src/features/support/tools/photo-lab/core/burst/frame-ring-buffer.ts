import type { Point } from '@/features/motion-core';

export interface BufferedFrame<TBlob extends { size: number } = Blob> {
  tMs: number;
  blob: TBlob;
  width: number;
  height: number;
  landmarks: Point[] | null;
  worldLandmarks: Point[] | null;
  aspect: number;
}

export interface RingBufferOptions {
  /** Maximum number of frames retained at any time. */
  maxFrames: number;
  /** Maximum approximate byte budget across retained frames. */
  maxBytes: number;
  /** Optional disposal hook (e.g., ImageBitmap.close). */
  onEvict?: (frame: BufferedFrame<never>) => void;
}

/**
 * Bounded, memory-safe pre-trigger / post-trigger ring buffer for Best Shot Capture.
 * Stores compressed Blobs (NOT raw uncompressed ImageBitmaps) and evicts oldest frames
 * as soon as either frame count or byte budget is exceeded.
 */
export class FrameRingBuffer<TBlob extends { size: number } = Blob> {
  private readonly items: BufferedFrame<TBlob>[] = [];
  private totalBytes = 0;
  private readonly maxFrames: number;
  private readonly maxBytes: number;
  private readonly onEvict?: (frame: BufferedFrame<TBlob>) => void;

  constructor(options: {
    maxFrames: number;
    maxBytes: number;
    onEvict?: (frame: BufferedFrame<TBlob>) => void;
  }) {
    this.maxFrames = Math.max(1, options.maxFrames);
    this.maxBytes = Math.max(1, options.maxBytes);
    this.onEvict = options.onEvict;
  }

  get length(): number {
    return this.items.length;
  }

  get bytes(): number {
    return this.totalBytes;
  }

  push(frame: BufferedFrame<TBlob>): void {
    this.items.push(frame);
    this.totalBytes += frame.blob.size;
    while (this.items.length > this.maxFrames || this.totalBytes > this.maxBytes) {
      const oldest = this.items.shift();
      if (!oldest) break;
      this.totalBytes -= oldest.blob.size;
      this.onEvict?.(oldest);
    }
  }

  /** Return shallow copy of frames inside [startMs, endMs], ordered ascending by time. */
  sliceWindow(startMs: number, endMs: number): BufferedFrame<TBlob>[] {
    return this.items.filter((f) => f.tMs >= startMs && f.tMs <= endMs);
  }

  getAll(): BufferedFrame<TBlob>[] {
    return [...this.items];
  }

  clear(): void {
    while (this.items.length > 0) {
      const f = this.items.pop();
      if (f) this.onEvict?.(f);
    }
    this.totalBytes = 0;
  }
}
