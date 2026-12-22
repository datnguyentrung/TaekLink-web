import type { DropReason } from './types'

export interface ScheduledItem<T> {
  payload: T
  tMs: number
  sourceTimeMs: number
  release?: () => void
}

export interface LatestFrameSchedulerOptions<T, R> {
  process: (item: ScheduledItem<T>) => Promise<R>
  onResult: (result: R, item: ScheduledItem<T>) => void
  onDrop?: (reason: DropReason) => void
  onError?: (error: unknown, item: ScheduledItem<T>) => void
}

/**
 * Latest-Frame Scheduler with strict backpressure:
 * - At most 1 frame in-flight and 1 pending latest frame.
 * - Replaces older pending frame when a newer frame arrives (LIFO slot), releasing replaced resources.
 * - Rejects duplicate or out-of-order timestamps.
 * - Ignores stale results after stop()/reset().
 */
export class LatestFrameScheduler<T, R> {
  private inFlight = false
  private pending: ScheduledItem<T> | null = null
  private lastAcceptedTs = -Infinity
  private lastEmittedTs = -Infinity
  private generation = 0
  private stopped = false

  private readonly options: LatestFrameSchedulerOptions<T, R>

  constructor(options: LatestFrameSchedulerOptions<T, R>) {
    this.options = options
  }

  get busy(): boolean {
    return this.inFlight
  }

  get hasPending(): boolean {
    return this.pending !== null
  }

  submit(item: ScheduledItem<T>): boolean {
    if (this.stopped) {
      item.release?.()
      return false
    }
    if (!Number.isFinite(item.tMs) || item.tMs <= this.lastAcceptedTs) {
      item.release?.()
      this.options.onDrop?.('duplicate_ts')
      return false
    }
    this.lastAcceptedTs = item.tMs

    if (this.inFlight) {
      if (this.pending) {
        this.pending.release?.()
        this.options.onDrop?.('scheduler_replaced')
      }
      this.pending = item
      return true
    }

    this.dispatch(item)
    return true
  }

  private dispatch(item: ScheduledItem<T>): void {
    this.inFlight = true
    const gen = this.generation
    void this.options
      .process(item)
      .then((result) => {
        if (this.stopped || gen !== this.generation) return
        if (item.tMs <= this.lastEmittedTs) {
          this.options.onDrop?.('duplicate_ts')
          return
        }
        this.lastEmittedTs = item.tMs
        this.options.onResult(result, item)
      })
      .catch((error) => {
        if (this.stopped || gen !== this.generation) return
        this.options.onDrop?.('inference_error')
        this.options.onError?.(error, item)
      })
      .finally(() => {
        item.release?.()
        if (this.stopped || gen !== this.generation) {
          this.inFlight = false
          return
        }
        this.inFlight = false
        if (this.pending) {
          const next = this.pending
          this.pending = null
          this.dispatch(next)
        }
      })
  }

  reset(): void {
    this.generation++
    if (this.pending) {
      this.pending.release?.()
      this.pending = null
    }
    this.lastAcceptedTs = -Infinity
    this.lastEmittedTs = -Infinity
    this.inFlight = false
  }

  stop(): void {
    this.stopped = true
    this.reset()
  }
}
