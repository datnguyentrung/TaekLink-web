import type { ClimbResult } from '../../state/useGameStore';
import { getClimbModeSpec, pxToMeters } from '../catalog/climb-modes';

interface ClimbResultOverlayProps {
  result: ClimbResult;
  busy?: boolean;
  onRetry: () => void;
  onExitToLobby: () => void;
}

function formatTime(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ClimbResultOverlay({ result, busy = false, onRetry, onExitToLobby }: ClimbResultOverlayProps) {
  const mode = getClimbModeSpec(result.mode);
  const title = result.reachedSummit ? 'ĐÃ CHINH PHỤC ĐỈNH THÁP!' : 'CHẠM GAI!';
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Kết quả leo tháp">
      <div className="modal-panel min-w-0 space-y-3 text-center" data-testid="climb-result">
        <div
          className={`text-[10px] font-extrabold uppercase tracking-wider ${
            result.reachedSummit ? 'text-emerald-300' : 'text-rose-300'
          }`}
        >
          {mode.name}
        </div>
        <h2 className="break-words text-lg font-extrabold text-white">{title}</h2>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-900/90 py-2">
            <div className="text-[10px] text-slate-400">Độ cao</div>
            <div className="text-base font-extrabold text-amber-200" data-testid="climb-result-height">
              {pxToMeters(result.heightPx)} m
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 py-2">
            <div className="text-[10px] text-slate-400">Kỷ lục</div>
            <div className="text-base font-extrabold text-emerald-300">
              {pxToMeters(result.bestHeightPx)} m
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 py-2">
            <div className="text-[10px] text-slate-400">Thời gian</div>
            <div className="text-base font-extrabold text-sky-300">{formatTime(result.timeMs)}</div>
          </div>
        </div>

        {result.localRank != null && (
          <p className="text-[11px] font-bold text-indigo-200" data-testid="climb-result-rank">
            Hạng #{result.localRank} trong 5 lần leo tốt nhất của bạn
          </p>
        )}

        {result.newRecord && (
          <p className="text-xs font-extrabold text-amber-300" data-testid="climb-result-record">
            Kỷ lục mới!
          </p>
        )}

        <div className="space-y-2 pt-1">
          <button
            type="button"
            data-testid="climb-retry"
            disabled={busy}
            onClick={onRetry}
            className="rpg-btn-primary min-h-[44px] w-full text-sm font-extrabold disabled:opacity-60"
          >
            Thử lại
          </button>
          <button
            type="button"
            data-testid="climb-exit"
            onClick={onExitToLobby}
            className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900/90 text-xs font-bold text-slate-300"
          >
            Về Võ Đường
          </button>
        </div>
      </div>
    </div>
  );
}
