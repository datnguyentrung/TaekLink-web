import type { FrameQueue, QueuedFrame } from './frame-queue';

export interface OrderedProcessorOptions<T, R> {
  queue: FrameQueue<T>;
  process: (item: QueuedFrame<T>) => Promise<R>;
  /** Results are delivered strictly in `seq` order, one at a time. */
  onResult: (item: QueuedFrame<T>, result: R) => void;
  onError?: (item: QueuedFrame<T>, error: unknown) => void;
  /** Extra attempts for a frame whose processing throws, before it is counted as failed. */
  retries?: number;
}

/**
 * Single sequential consumer for a FrameQueue. Exactly one frame is in flight; results are emitted in capture order.
 * `drain()` resolves only when the queue is empty AND nothing is in flight, so final scoring can wait for every frame.
 */
export class OrderedProcessor<T, R> {
  private running = false;
  private inFlight = false;
  private stopped = false;
  private idleWaiters: Array<() => void> = [];
  private lastSeq = -1;
  private readonly retries: number;
  private readonly o: OrderedProcessorOptions<T, R>;

  constructor(o: OrderedProcessorOptions<T, R>) {
    this.o = o;
    this.retries = o.retries ?? 1;
  }

  /** Wake the pump after enqueue. Safe to call any number of times. */
  kick(): void {
    if (this.running || this.stopped) return;
    this.running = true;
    void this.pump();
  }

  private async pump(): Promise<void> {
    try {
      for (;;) {
        if (this.stopped) break;
        const item = this.o.queue.dequeue();
        if (!item) break;
        this.inFlight = true;
        let attempt = 0;
        let outcome: { ok: true; result: R } | { ok: false; error: unknown } | null = null;
        while (!outcome) {
          try {
            outcome = { ok: true, result: await this.o.process(item) };
          } catch (error) {
            attempt += 1;
            if (this.stopped || attempt > this.retries) outcome = { ok: false, error };
          }
        }
        if (this.stopped) {
          this.o.queue.fail(item);
        } else if (!outcome.ok) {
          this.o.queue.fail(item);
          this.o.onError?.(item, outcome.error);
        } else if (item.seq <= this.lastSeq) {
          // Sequential pump: this indicates a bug, never expected. Surface as failure so it is not hidden.
          this.o.queue.fail(item);
          this.o.onError?.(item, new Error(`Out-of-order result seq=${item.seq} after ${this.lastSeq}`));
        } else {
          this.lastSeq = item.seq;
          this.o.onResult(item, outcome.result);
          this.o.queue.complete(item);
        }
        this.inFlight = false;
      }
    } finally {
      this.running = false;
      this.inFlight = false;
      this.flushIdle();
    }
  }

  private flushIdle(): void {
    const waiters = this.idleWaiters;
    this.idleWaiters = [];
    for (const w of waiters) w();
  }

  /** Resolves when every queued frame has been processed (or the processor was stopped). */
  drain(): Promise<void> {
    if (!this.running && !this.inFlight && this.o.queue.size === 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.idleWaiters.push(resolve);
      this.kick();
    });
  }

  /** Abort: stop pumping; the in-flight frame is counted as failed when it settles. */
  stop(): void {
    this.stopped = true;
    this.o.queue.abort();
    if (!this.running) this.flushIdle();
  }
}
