import { useState } from 'react';
import { createIdempotencyKey } from '../api/v7-mission.api';
import type {
  FinishMissionAttemptRequest,
  MotionEventsSummary,
  MotionSessionLauncherProps,
} from '../contracts/v7-mission.contracts';

export type MockMotionOutcome = 'PASS' | 'FAIL' | 'UNSCORABLE';

export interface MotionRunnerAdapter {
  readonly id: string;
  readonly isMock: boolean;
  buildSubmission(
    props: Pick<MotionSessionLauncherProps, 'attempt' | 'challengeConfig'>,
    outcome: MockMotionOutcome,
    elapsedMs?: number
  ): FinishMissionAttemptRequest;
}

/**
 * Strictly gates mock motion execution to non-production dev/test environments.
 * In production builds, this always returns false so the mock adapter can never
 * be used as a production reward path.
 */
export function isMockMotionRunnerAllowed(): boolean {
  if (import.meta.env.PROD && import.meta.env.MODE !== 'test') {
    return false;
  }
  return Boolean(import.meta.env.DEV || import.meta.env.MODE === 'test');
}

export const mockMotionRunnerAdapter: MotionRunnerAdapter = {
  id: 'mock-motion-runner-v1',
  isMock: true,
  buildSubmission({ attempt, challengeConfig }, outcome, elapsedMs = 16000) {
    const target = Math.max(1, challengeConfig.targetCount);
    const validCount =
      outcome === 'PASS' ? target : outcome === 'FAIL' ? Math.max(0, target - 2) : 0;
    const missCount = outcome === 'PASS' ? 0 : outcome === 'FAIL' ? 3 : 0;
    const unscorableCount = outcome === 'UNSCORABLE' ? Math.max(2, target) : 0;
    const qualityFactor = outcome === 'PASS' ? 0.88 : outcome === 'FAIL' ? 0.35 : 0;

    const eventsSummary: MotionEventsSummary = {
      totalEvents: validCount + missCount + unscorableCount,
      hitCount: validCount,
      missCount,
      invalidCount: 0,
      unscorableCount,
      avgQualityScore: qualityFactor,
      avgLatencyMs: outcome === 'PASS' ? 320 : undefined,
    };

    return {
      leaseToken: attempt.lease.leaseToken,
      deviceId: attempt.lease.deviceId,
      algorithmVersion: attempt.algorithmVersion,
      validCount,
      missCount,
      maxCombo: outcome === 'PASS' ? validCount : outcome === 'FAIL' ? 1 : 0,
      qualityFactor,
      clientElapsedMs: Math.max(1000, elapsedMs),
      eventsSummary,
      idempotencyKey: createIdempotencyKey(`mock-finish:${attempt.attemptId}:${outcome}`),
    };
  },
};

export function MockMotionRunnerLauncher(props: MotionSessionLauncherProps) {
  const { attempt, challengeConfig, onComplete, onRetry, onCancel, onHeartbeat, onFallbackQuiz } =
    props;
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  if (!isMockMotionRunnerAllowed()) {
    return (
      <div
        role="alert"
        data-testid="mock-motion-blocked"
        className="rounded-2xl border border-rose-500/50 bg-rose-950/80 p-4 text-xs text-rose-200"
      >
        Mock MotionRunnerAdapter bị khóa trong môi trường production. Vui lòng sử dụng Camera AI
        thực tế.
      </div>
    );
  }

  const runOutcome = async (outcome: MockMotionOutcome) => {
    setBusy(true);
    setStatusNote(null);
    try {
      const payload = mockMotionRunnerAdapter.buildSubmission(
        { attempt, challengeConfig },
        outcome
      );
      await onComplete(payload);
    } finally {
      setBusy(false);
    }
  };

  const handleRetry = async () => {
    setBusy(true);
    try {
      const res = await onRetry({
        leaseToken: attempt.lease.leaseToken,
        deviceId: attempt.lease.deviceId,
        reason: 'TRACKING_LOST',
        clientElapsedMs: 4500,
      });
      setStatusNote(`Đã ghi nhận retry #${res.attempt.retryCount} (chưa trừ lượt).`);
    } finally {
      setBusy(false);
    }
  };

  const handleHeartbeat = async () => {
    setBusy(true);
    try {
      const res = await onHeartbeat({
        leaseToken: attempt.lease.leaseToken,
        deviceId: attempt.lease.deviceId,
        clientElapsedMs: 5000,
      });
      setStatusNote(`Lease OK · ${Math.round(res.accountedElapsedMs / 1000)}s`);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      await onCancel({
        leaseToken: attempt.lease.leaseToken,
        deviceId: attempt.lease.deviceId,
        reason: 'USER_EXIT',
        clientElapsedMs: 3000,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="mock-motion-runner"
      className="min-w-0 space-y-3 rounded-2xl border border-amber-500/40 bg-slate-900/90 p-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
          DEV/TEST · Mock MotionRunnerAdapter
        </span>
        <span className="text-[11px] font-semibold text-slate-300">
          {challengeConfig.motionId} · {challengeConfig.mode} ({attempt.difficulty})
        </span>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] text-slate-300 space-y-1">
        <div className="break-all">Attempt: {attempt.attemptId}</div>
        <div>
          Mục tiêu: <strong className="text-white">{challengeConfig.targetCount}</strong> · Tối đa{' '}
          <strong className="text-white">{challengeConfig.maxDurationSec}s</strong> · Thuật toán{' '}
          {attempt.algorithmVersion}
        </div>
      </div>

      {statusNote && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/50 px-3 py-2 text-[11px] text-cyan-200">
          {statusNote}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          disabled={busy}
          data-testid="mock-motion-pass"
          onClick={() => void runOutcome('PASS')}
          className="min-h-[44px] w-full rounded-xl bg-emerald-500 px-3 py-2 font-extrabold text-slate-950 disabled:opacity-50"
        >
          Giả lập PASS
        </button>
        <button
          type="button"
          disabled={busy}
          data-testid="mock-motion-fail"
          onClick={() => void runOutcome('FAIL')}
          className="min-h-[44px] w-full rounded-xl border border-rose-500/60 bg-rose-950/70 px-3 py-2 font-bold text-rose-200 disabled:opacity-50"
        >
          Giả lập FAIL
        </button>
        <button
          type="button"
          disabled={busy}
          data-testid="mock-motion-unscorable"
          onClick={() => void runOutcome('UNSCORABLE')}
          className="min-h-[44px] w-full rounded-xl border border-amber-500/60 bg-amber-950/70 px-3 py-2 font-bold text-amber-200 disabled:opacity-50"
        >
          Giả lập UNSCORABLE
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          data-testid="mock-motion-heartbeat"
          onClick={() => void handleHeartbeat()}
          className="min-h-[40px] flex-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-200 disabled:opacity-50"
        >
          Heartbeat
        </button>
        <button
          type="button"
          disabled={busy}
          data-testid="mock-motion-retry"
          onClick={() => void handleRetry()}
          className="min-h-[40px] flex-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-200 disabled:opacity-50"
        >
          Retry (Tracking lost)
        </button>
        <button
          type="button"
          disabled={busy}
          data-testid="mock-motion-cancel"
          onClick={() => void handleCancel()}
          className="min-h-[40px] flex-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-200 disabled:opacity-50"
        >
          Hủy lượt
        </button>
      </div>

      {onFallbackQuiz && (
        <button
          type="button"
          disabled={busy}
          onClick={onFallbackQuiz}
          className="min-h-[40px] w-full rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-3 text-[11px] font-bold text-cyan-200 disabled:opacity-50"
        >
          Chuyển sang Quiz kiến thức
        </button>
      )}
    </div>
  );
}
