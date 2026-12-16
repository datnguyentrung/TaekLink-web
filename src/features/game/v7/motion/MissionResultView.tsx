import type { MissionResult, StatAxis } from '../contracts/v7-mission.contracts';

export interface MissionResultViewProps {
  missionTitle: string;
  validCount: number;
  targetCount: number;
  elapsedMs: number;
  maxCombo: number;
  qualityFactor: number;
  verifying: boolean;
  /** Backend-confirmed result. Rewards/stats are ONLY shown from this object. */
  result?: MissionResult | null;
  remainingQuota?: number;
  maxQuota?: number;
  errorMsg?: string | null;
  allowRetry?: boolean;
  onRetry?: () => void;
  onResubmit?: () => void;
  onClose: () => void;
  onFallbackQuiz?: () => void;
}

const STAT_LABELS: Record<StatAxis, string> = {
  STR: 'Sức mạnh',
  END: 'Sức bền',
  SPD: 'Tốc độ',
  REF: 'Phản xạ',
  ACC: 'Chính xác',
  INT: 'Trí tuệ',
};

export function MissionResultView({
  missionTitle,
  validCount,
  targetCount,
  elapsedMs,
  maxCombo,
  qualityFactor,
  verifying,
  result,
  remainingQuota,
  maxQuota,
  errorMsg,
  allowRetry = false,
  onRetry,
  onResubmit,
  onClose,
  onFallbackQuiz,
}: MissionResultViewProps) {
  const displayValid = result ? result.validCount : validCount;
  const displayCombo = result ? result.maxCombo : maxCombo;
  const displayQualityPct = Math.round(
    Math.max(0, Math.min(1, result ? result.qualityFactor : qualityFactor)) * 100
  );
  const elapsedSec = Math.max(1, Math.round(elapsedMs / 1000));
  const passed = Boolean(result?.passed);

  const statEntries = result
    ? (Object.entries(result.rewards.statDeltas) as [StatAxis, number | undefined][]).filter(
        ([, val]) => typeof val === 'number' && val > 0
      )
    : [];

  return (
    <section
      data-testid="mission-result-view"
      className="min-w-0 w-full max-w-full space-y-3 rounded-2xl border border-slate-800 bg-slate-950/95 p-3.5 text-slate-100 shadow-xl"
    >
      {/* Header Banner */}
      <div
        className={`min-w-0 rounded-2xl border p-3.5 text-center ${
          verifying
            ? 'border-cyan-400/50 bg-cyan-950/35'
            : errorMsg
              ? 'border-rose-400/60 bg-rose-950/40'
              : passed
                ? 'border-emerald-400/60 bg-emerald-950/40 shadow-[0_0_24px_rgba(52,211,153,0.2)]'
                : 'border-amber-400/55 bg-amber-950/35'
        }`}
      >
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
          {missionTitle}
        </div>
        <h2
          data-testid="mission-result-status"
          className={`mt-1 text-2xl font-black tracking-tight ${
            verifying
              ? 'text-cyan-200'
              : errorMsg
                ? 'text-rose-200'
                : passed
                  ? 'text-emerald-300'
                  : 'text-amber-300'
          }`}
        >
          {verifying
            ? 'Đang xác nhận...'
            : errorMsg
              ? 'Chưa gửi được kết quả'
              : passed
                ? 'HOÀN THÀNH!'
                : 'CHƯA ĐẠT MỤC TIÊU'}
        </h2>
        <p data-testid="mission-result-feedback" className="mt-1 break-words text-xs text-slate-200">
          {verifying
            ? 'Hệ thống đang kiểm tra và ghi nhận kết quả của em...'
            : errorMsg
              ? errorMsg
              : result?.verificationReason || 'Phiên tập đã kết thúc.'}
        </p>
      </div>

      {/* Performance Summary Grid */}
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
          <div className="text-[11px] font-semibold text-slate-400">Số lần đạt</div>
          <div data-testid="result-valid-count" className="mt-0.5 text-lg font-black text-white">
            {displayValid}/{targetCount}
          </div>
        </div>
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
          <div className="text-[11px] font-semibold text-slate-400">Thời gian</div>
          <div data-testid="result-elapsed-sec" className="mt-0.5 text-lg font-black text-cyan-300">
            {elapsedSec}s
          </div>
        </div>
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
          <div className="text-[11px] font-semibold text-slate-400">Độ chuẩn động tác</div>
          <div data-testid="result-quality-pct" className="mt-0.5 text-lg font-black text-emerald-300">
            {displayQualityPct}%
          </div>
        </div>
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
          <div className="text-[11px] font-semibold text-slate-400">Combo cao nhất</div>
          <div data-testid="result-max-combo" className="mt-0.5 text-lg font-black text-amber-300">
            x{displayCombo}
          </div>
        </div>
      </div>

      {/* Backend-Confirmed Rewards & Stat Growth (NEVER self-credited) */}
      {!verifying && result && (
        <div
          data-testid="result-backend-rewards"
          className="min-w-0 space-y-2 rounded-2xl border border-slate-800 bg-slate-900/85 p-3"
        >
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
            Phần thưởng đã xác nhận
          </div>

          {passed ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm font-black text-white">
                <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-amber-200">
                  +{result.rewards.coins} Vàng
                </span>
                <span className="rounded-lg bg-cyan-500/20 px-2.5 py-1 text-cyan-200">
                  +{result.rewards.exp} EXP
                </span>
                {result.rewards.formDelta > 0 && (
                  <span className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-emerald-200">
                    +{result.rewards.formDelta} Phong độ
                  </span>
                )}
              </div>

              {statEntries.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {statEntries.map(([axis, delta]) => (
                    <span
                      key={axis}
                      className="rounded-full border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200"
                    >
                      {STAT_LABELS[axis]} +{delta}
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-slate-300">
              Chưa cộng thưởng ở lượt này. Lượt thưởng của em vẫn được giữ nguyên nếu chưa hoàn thành.
            </p>
          )}

          {typeof remainingQuota === 'number' && (
            <div className="pt-1 text-[11px] font-semibold text-slate-400">
              Lượt thưởng còn lại:{' '}
              <span className="text-slate-200">
                {typeof maxQuota === 'number' ? `${remainingQuota}/${maxQuota}` : remainingQuota}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex min-w-0 flex-col gap-2 pt-1">
        {errorMsg && onResubmit && (
          <button
            type="button"
            data-testid="result-resubmit-btn"
            onClick={onResubmit}
            className="min-h-[48px] w-full rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-black text-slate-950"
          >
            Gửi lại kết quả
          </button>
        )}

        {allowRetry && onRetry && !verifying && (
          <button
            type="button"
            data-testid="result-retry-btn"
            onClick={onRetry}
            className="min-h-[48px] w-full rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2.5 text-sm font-black text-slate-950"
          >
            Thử lại ngay
          </button>
        )}

        <div className="flex min-w-0 flex-wrap gap-2">
          <button
            type="button"
            data-testid="result-close-btn"
            disabled={verifying}
            onClick={onClose}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-100 disabled:opacity-50"
          >
            {passed ? 'Tiếp tục' : 'Quay lại'}
          </button>
          {onFallbackQuiz && !passed && !verifying && (
            <button
              type="button"
              data-testid="result-quiz-btn"
              onClick={onFallbackQuiz}
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-3 py-2 text-xs font-bold text-cyan-200"
            >
              Làm Quiz thay thế
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
