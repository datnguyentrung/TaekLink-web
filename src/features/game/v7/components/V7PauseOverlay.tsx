interface V7PauseOverlayProps {
  title: string;
  subtitle?: string;
  onResume: () => void;
  onReplayTutorial?: () => void;
  replayLabel?: string;
  onReturnToGate?: () => void;
  onExitToLobby: () => void;
}

export function V7PauseOverlay({
  title,
  subtitle,
  onResume,
  onReplayTutorial,
  replayLabel = 'Xem lại hướng dẫn',
  onReturnToGate,
  onExitToLobby,
}: V7PauseOverlayProps) {
  return (
    <div className="v7-modal-backdrop" role="dialog" aria-modal="true" aria-label="Tạm dừng">
      <div
        className="v7-modal-panel min-w-0 overflow-x-hidden space-y-3 text-center"
        data-testid="v7-pause-overlay"
      >
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
          TẠM DỪNG
        </div>
        <h2 className="break-words text-lg font-extrabold text-white">{title}</h2>
        {subtitle && <p className="break-words text-xs text-slate-300">{subtitle}</p>}

        <div className="space-y-2 pt-1">
          <button
            type="button"
            data-testid="v7-pause-resume"
            onClick={onResume}
            className="rpg-btn-primary min-h-[44px] w-full text-sm font-extrabold"
          >
            Tiếp tục
          </button>

          {onReplayTutorial && (
            <button
              type="button"
              onClick={onReplayTutorial}
              className="rpg-btn-secondary min-h-[44px] w-full text-xs font-bold text-sky-200"
            >
              {replayLabel}
            </button>
          )}

          {onReturnToGate && (
            <button
              type="button"
              onClick={onReturnToGate}
              className="rpg-btn-secondary min-h-[44px] w-full text-xs font-bold text-amber-200"
            >
              Về Cổng Boss
            </button>
          )}

          <button
            type="button"
            data-testid="v7-pause-exit"
            onClick={onExitToLobby}
            className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900/90 text-xs font-bold text-slate-300"
          >
            Lưu &amp; Về Võ Đường
          </button>
        </div>
      </div>
    </div>
  );
}
