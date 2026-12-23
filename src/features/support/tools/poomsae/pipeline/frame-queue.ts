/**
 * Lossless, ordered frame queue for Poomsae capture.
 *
 * Unlike `LatestFrameScheduler` (motion-core), this queue NEVER replaces or silently discards a pending frame:
 * backlog is allowed to grow (latency) up to a hard cap. At the cap new frames are REFUSED and counted, and the
 * owner is told so it can stop recording and say so. "Latency" (queued, will be processed) and "loss" (refused,
 * failed, or reported missing by the source) are tracked separately.
 */

export interface QueuedFrame<T> {
  /** Capture order assigned by the source, strictly increasing from 0. */
  seq: number;
  /** Source timestamp in ms (media time or capture time), strictly increasing. */
  tMs: number;
  payload: T;
  /** performance.now() when the frame was accepted. */
  enqueuedAt: number;
}

export type EnqueueResult = 'accepted' | 'duplicate' | 'out_of_order' | 'overflow' | 'closed';

export interface QueueMetrics {
  /** Every frame the source offered, whether or not it was accepted. */
  captured: number;
  accepted: number;
  processed: number;
  /** Frames whose processing failed (after retry). Counts as loss. */
  failed: number;
  /** Same timestamp offered twice: second copy is refused and counted, never processed. */
  duplicates: number;
  outOfOrder: number;
  /** Refused because the backlog cap was reached. Counts as loss. */
  overflowRejected: number;
  /** Frames the source itself reports/gaps as missing (camera dropped them before us). Counts as loss. */
  sourceDropped: number;
  backlog: number;
  maxBacklog: number;
  /** Time from accept to result of the most recent frame (ms). */
  lastLatencyMs: number;
  maxLatencyMs: number;
  meanLatencyMs: number;
}

export interface FrameQueueOptions<T> {
  maxBacklog: number;
  /** Called for every payload the queue will not process (refused) or after it has been consumed, to free VideoFrame/ImageBitmap. */
  release?: (payload: T) => void;
  /** Called once when the cap is first hit. */
  onSaturated?: () => void;
  now?: () => number;
}

export class FrameQueue<T> {
  private readonly items: QueuedFrame<T>[] = [];
  private head = 0;
  private lastTMs = -Infinity;
  private closed = false;
  private saturatedNotified = false;
  private latencySum = 0;
  private readonly now: () => number;
  private readonly m: QueueMetrics = {
    captured: 0,
    accepted: 0,
    processed: 0,
    failed: 0,
    duplicates: 0,
    outOfOrder: 0,
    overflowRejected: 0,
    sourceDropped: 0,
    backlog: 0,
    maxBacklog: 0,
    lastLatencyMs: 0,
    maxLatencyMs: 0,
    meanLatencyMs: 0,
  };
  private nextSeq = 0;
  private readonly opts: FrameQueueOptions<T>;

  constructor(opts: FrameQueueOptions<T>) {
    this.opts = opts;
    this.now = opts.now ?? (() => performance.now());
  }

  get size(): number {
    return this.items.length - this.head;
  }

  get isSaturated(): boolean {
    return this.size >= this.opts.maxBacklog;
  }

  /** Offer a frame. Order is by timestamp: equal => duplicate, smaller => out_of_order; neither is queued. */
  enqueue(tMs: number, payload: T): EnqueueResult {
    this.m.captured += 1;
    if (this.closed) {
      this.opts.release?.(payload);
      return 'closed';
    }
    if (!Number.isFinite(tMs) || tMs < this.lastTMs) {
      this.m.outOfOrder += 1;
      this.opts.release?.(payload);
      return 'out_of_order';
    }
    if (tMs === this.lastTMs) {
      this.m.duplicates += 1;
      this.opts.release?.(payload);
      return 'duplicate';
    }
    if (this.size >= this.opts.maxBacklog) {
      this.m.overflowRejected += 1;
      this.opts.release?.(payload);
      this.notifySaturated();
      return 'overflow';
    }
    this.lastTMs = tMs;
    this.items.push({ seq: this.nextSeq++, tMs, payload, enqueuedAt: this.now() });
    this.m.accepted += 1;
    this.m.backlog = this.size;
    if (this.m.backlog > this.m.maxBacklog) this.m.maxBacklog = this.m.backlog;
    // Tell the owner as soon as the queue is FULL (not when the next frame is refused), so it can stop the source first.
    if (this.m.backlog >= this.opts.maxBacklog) this.notifySaturated();
    return 'accepted';
  }

  private notifySaturated(): void {
    if (this.saturatedNotified) return;
    this.saturatedNotified = true;
    this.opts.onSaturated?.();
  }

  /** The source reports (or we infer from a timestamp gap) that `n` frames never reached us. Never hidden. */
  noteSourceDropped(n: number): void {
    if (n > 0) this.m.sourceDropped += n;
  }

  /** Oldest frame first. The caller owns the payload until it calls `complete`/`fail`. */
  dequeue(): QueuedFrame<T> | undefined {
    if (this.head >= this.items.length) return undefined;
    const item = this.items[this.head];
    this.head += 1;
    if (this.head > 1024 && this.head * 2 > this.items.length) {
      this.items.splice(0, this.head);
      this.head = 0;
    }
    this.m.backlog = this.size;
    return item;
  }

  complete(item: QueuedFrame<T>): void {
    this.m.processed += 1;
    const latency = this.now() - item.enqueuedAt;
    this.m.lastLatencyMs = latency;
    if (latency > this.m.maxLatencyMs) this.m.maxLatencyMs = latency;
    this.latencySum += latency;
    this.m.meanLatencyMs = this.latencySum / this.m.processed;
    this.opts.release?.(item.payload);
  }

  fail(item: QueuedFrame<T>): void {
    this.m.failed += 1;
    this.opts.release?.(item.payload);
  }

  /** Stop accepting new frames. Already queued frames remain and must still be drained. */
  close(): void {
    this.closed = true;
  }

  /** Free every still-queued payload (abort path only; counts them as failed so loss is visible). */
  abort(): void {
    this.closed = true;
    while (this.head < this.items.length) {
      const item = this.items[this.head++];
      this.m.failed += 1;
      this.opts.release?.(item.payload);
    }
    this.items.length = 0;
    this.head = 0;
    this.m.backlog = 0;
  }

  metrics(): QueueMetrics {
    return { ...this.m, backlog: this.size };
  }
}
