export interface V7CountdownOverlayProps {
  step: number;
}

export function V7CountdownOverlay({ step }: V7CountdownOverlayProps) {
  return (
    <div
      className="v7-modal-backdrop"
      role="status"
      aria-live="assertive"
      aria-label={`Tiếp tục trận đấu sau ${step} giây`}
      data-testid="v7-boss-countdown-overlay"
    >
      <div className="flex max-w-full flex-col items-center justify-center px-4 text-center">
        <div className="text-[11px] font-extrabold uppercase tracking-widest text-amber-300">
          CHUẨN BỊ CHIẾN ĐẤU
        </div>
        <div
          key={step}
          data-testid="v7-boss-countdown-value"
          className="v7-victory-title mt-2 flex h-24 w-24 items-center justify-center rounded-full border-2 border-amber-300/85 bg-slate-950/90 text-5xl font-black text-amber-200 shadow-[0_0_28px_rgba(251,191,36,0.45)]"
        >
          {step}
        </div>
        <p className="mt-2.5 text-xs font-semibold text-slate-200">
          Trận đấu sẽ tiếp tục ngay...
        </p>
      </div>
    </div>
  );
}
