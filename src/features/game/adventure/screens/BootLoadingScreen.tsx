import React from 'react';

export interface BootLoadingScreenProps {
  percent: number;
  statusText: string;
  error?: string | null;
  onRetry?: () => void;
}

export const BootLoadingScreen: React.FC<BootLoadingScreenProps> = ({
  percent,
  statusText,
  error,
  onRetry,
}) => {
  const clampedPercent = Math.max(0, Math.min(100, Math.round(percent)));

  return (
    <div className="flex min-h-[100dvh] w-full max-w-full flex-col items-center justify-center overflow-x-hidden bg-slate-950 px-4 py-6 text-slate-100">
      <div className="flex w-full max-w-[360px] min-w-0 flex-col items-center gap-5 rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-red-600/20 ring-1 ring-red-500/40">
          <span className="text-2xl font-black tracking-tight text-red-400">TKD</span>
        </div>

        <div className="flex w-full min-w-0 flex-col items-center gap-1 text-center">
          <h1 className="w-full break-words text-lg font-bold tracking-tight text-white">
            TaekLink Võ Đạo
          </h1>
          <p className="w-full break-words text-xs text-slate-400">
            Đang chuẩn bị hành trình leo tháp...
          </p>
        </div>

        <div className="flex w-full min-w-0 flex-col gap-2">
          <div
            className="h-3 w-full overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700"
            role="progressbar"
            aria-valuenow={clampedPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Tiến độ tải tài nguyên"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-red-600 to-amber-500 transition-all duration-200"
              style={{ width: `${clampedPercent}%` }}
            />
          </div>

          <div className="flex w-full min-w-0 items-center justify-between gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate text-slate-300">{statusText}</span>
            <span className="shrink-0 font-mono font-semibold text-amber-400">
              {clampedPercent}%
            </span>
          </div>
        </div>

        {error ? (
          <div className="flex w-full min-w-0 flex-col items-center gap-3 rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-center">
            <p className="w-full break-words text-xs text-red-200">{error}</p>
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="min-h-[44px] w-full rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 active:scale-[0.98]"
              >
                Thử lại
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
