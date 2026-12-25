import { scorePoomsae } from '../core/scoring';
import type { PoseSample, ScoreReport } from '../core/scoring';
import type { ScorePoomsaeOptions, ScoringWorkerRequest, ScoringWorkerResponse } from './scoring.worker';

export type { ScorePoomsaeOptions };

export interface CreateScoringClientOptions {
  /** Set to false to force synchronous main-thread scoring. Defaults to true. */
  useWorker?: boolean;
  /** Optional custom Worker factory (primarily for testing). */
  workerFactory?: () => Worker;
}

export interface ScoringClient {
  readonly mode: 'worker' | 'sync';
  score(samples: readonly PoseSample[], opts?: ScorePoomsaeOptions): Promise<ScoreReport>;
  close(): void;
}

function tryCreateWorker(options?: CreateScoringClientOptions): Worker | null {
  if (options?.useWorker === false) return null;
  if (options?.workerFactory) {
    try {
      return options.workerFactory();
    } catch {
      return null;
    }
  }
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./scoring.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

/**
 * Offloads `scorePoomsae()` to a dedicated Web Worker when available, and falls back
 * cleanly to synchronous execution when `useWorker === false`, in Node/Vitest, or if
 * Worker creation fails.
 */
export function createScoringClient(options?: CreateScoringClientOptions): ScoringClient {
  let worker = tryCreateWorker(options);
  let closed = false;
  let nextId = 1;

  const pending = new Map<
    number,
    { resolve: (report: ScoreReport) => void; reject: (err: Error) => void }
  >();

  const rejectAll = (err: Error) => {
    for (const entry of pending.values()) entry.reject(err);
    pending.clear();
  };

  if (worker) {
    worker.onmessage = (ev: MessageEvent<ScoringWorkerResponse>) => {
      const msg = ev.data;
      if (!msg) return;
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.type === 'result') {
        entry.resolve(msg.report);
      } else if (msg.type === 'error') {
        entry.reject(new Error(msg.message));
      }
    };

    worker.onerror = (ev: ErrorEvent) => {
      const err = new Error(ev.message || 'Scoring worker crashed.');
      rejectAll(err);
      try {
        worker?.terminate();
      } catch {
        // Ignore teardown errors.
      }
      worker = null;
    };

    worker.onmessageerror = () => {
      rejectAll(new Error('Scoring worker message deserialization failed.'));
    };
  }

  return {
    get mode() {
      return worker ? 'worker' : 'sync';
    },
    score(samples: readonly PoseSample[], opts?: ScorePoomsaeOptions): Promise<ScoreReport> {
      if (closed) {
        return Promise.reject(new Error('Scoring client is closed.'));
      }
      if (!worker) {
        try {
          return Promise.resolve(scorePoomsae(samples, opts));
        } catch (err) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
      const activeWorker = worker;
      const id = nextId++;
      return new Promise<ScoreReport>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        const req: ScoringWorkerRequest = { type: 'score', id, samples, opts };
        try {
          activeWorker.postMessage(req);
        } catch (err) {
          pending.delete(id);
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    },
    close() {
      if (closed) return;
      closed = true;
      rejectAll(new Error('Scoring client closed.'));
      if (worker) {
        try {
          worker.terminate();
        } catch {
          // Ignore teardown errors.
        }
        worker = null;
      }
    },
  };
}
