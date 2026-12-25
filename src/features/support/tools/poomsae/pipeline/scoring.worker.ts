import { scorePoomsae } from '../core/scoring';
import type { PoseSample, ScoreReport } from '../core/scoring';

export type ScorePoomsaeOptions = NonNullable<Parameters<typeof scorePoomsae>[1]>;

export type ScoringWorkerRequest = {
  type: 'score';
  id: number;
  samples: readonly PoseSample[];
  opts?: ScorePoomsaeOptions;
};

export type ScoringWorkerResponse =
  | {
      type: 'result';
      id: number;
      report: ScoreReport;
      durationMs: number;
    }
  | {
      type: 'error';
      id: number;
      message: string;
    };

if (typeof self !== 'undefined') {
  const workerCtx = self as unknown as {
    onmessage: ((ev: MessageEvent<ScoringWorkerRequest>) => void) | null;
    postMessage: (message: ScoringWorkerResponse) => void;
  };

  workerCtx.onmessage = (ev: MessageEvent<ScoringWorkerRequest>) => {
    const msg = ev.data;
    if (!msg || msg.type !== 'score') return;
    const start = performance.now();
    try {
      const report = scorePoomsae(msg.samples, msg.opts);
      const durationMs = performance.now() - start;
      workerCtx.postMessage({
        type: 'result',
        id: msg.id,
        report,
        durationMs,
      });
    } catch (err) {
      workerCtx.postMessage({
        type: 'error',
        id: msg.id,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };
}
