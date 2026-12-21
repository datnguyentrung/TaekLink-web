export type ClimbTutorialStep = 'MOVE' | 'JUMP' | 'COMBO';

interface ClimbTutorialOverlayProps {
  step: ClimbTutorialStep;
  onComplete: () => void;
  onSkip: () => void;
}

const STEP_COPY: Record<ClimbTutorialStep, { title: string; body: string; hint: string }> = {
  MOVE: {
    title: 'Bước 1/3 · Di chuyển trên bệ',
    body: 'Chạm giữ nửa trái hoặc nửa phải màn hình (hoặc nghiêng máy / phím A-D) để đi bộ qua lại.',
    hint: 'Di chuyển một chút để qua bước tiếp theo',
  },
  JUMP: {
    title: 'Bước 2/3 · Kéo xuống hoặc Nhấn Nhảy',
    body: 'Kéo ngón tay xuống dưới hoặc giữ nút Nhảy ở giữa để tích lực nhảy (thanh bên trái), rồi thả tay để bật lên. Giữ càng lâu, nhảy càng cao!',
    hint: 'Thực hiện 1 cú nhảy thành công',
  },
  COMBO: {
    title: 'Bước 3/3 · Điều hướng trên không',
    body: 'Chạm nửa trái/phải hoặc nghiêng máy khi đang bay để lượn qua bệ cao. Đừng rơi xuống thanh gai đỏ bên dưới!',
    hint: 'Sẵn sàng chinh phục tháp!',
  },
};

export function ClimbTutorialOverlay({
  step,
  onComplete,
  onSkip,
}: ClimbTutorialOverlayProps) {
  const info = STEP_COPY[step];

  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-between bg-slate-950/35 px-3 pb-24 pt-3"
      data-testid="climb-tutorial"
    >
      <div className="pointer-events-auto w-full max-w-[340px] rounded-2xl border border-amber-400/80 bg-slate-950/95 p-3 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            {info.title}
          </span>
          <button
            type="button"
            data-testid="climb-tutorial-skip"
            onClick={onSkip}
            className="min-h-[40px] min-w-[68px] rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-bold text-slate-200"
          >
            Bỏ qua
          </button>
        </div>

        <p className="mt-1.5 text-xs leading-relaxed text-slate-100">{info.body}</p>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-emerald-300">✓ {info.hint}</span>
          {step === 'COMBO' && (
            <button
              type="button"
              data-testid="climb-tutorial-done"
              onClick={onComplete}
              className="min-h-[40px] rounded-xl bg-amber-500 px-3.5 text-xs font-extrabold text-slate-950"
            >
              Bắt đầu leo!
            </button>
          )}
        </div>
      </div>

      {/* Animated gesture indicator */}
      <div className="pointer-events-none mb-2 flex items-center gap-2 rounded-full border border-amber-400/50 bg-slate-950/85 px-3 py-1.5 text-[11px] font-bold text-amber-200 shadow-lg">
        <span>{step === 'MOVE' ? '◀  Chạm Trái / Phải  ▶' : step === 'JUMP' ? '⬇ Kéo xuống / Giữ ▲' : '✦ Chạm hướng khi bay'}</span>
      </div>
    </div>
  );
}
