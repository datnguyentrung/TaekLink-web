export type ClimbTutorialStep = 'MOVE' | 'JUMP' | 'COMBO';

interface V7ClimbTutorialOverlayProps {
  step: ClimbTutorialStep;
  onComplete: () => void;
  onSkip: () => void;
}

const STEP_COPY: Record<ClimbTutorialStep, { title: string; body: string; hint: string }> = {
  MOVE: {
    title: 'Bước 1/3 · Di chuyển trên bệ',
    body: 'Nhấn giữ nút Trái hoặc Phải ở phía dưới (hoặc phím A/D, ←/→) để đi bộ qua lại.',
    hint: 'Di chuyển một chút để qua bước tiếp theo',
  },
  JUMP: {
    title: 'Bước 2/3 · Tích lực & Nhảy',
    body: 'Giữ nút Nhảy ở giữa để tích thanh KI bên trái, sau đó thả tay để bật lên!',
    hint: 'Thực hiện 1 cú nhảy thành công',
  },
  COMBO: {
    title: 'Bước 3/3 · Nhảy chéo lên tháp',
    body: 'Giữ đồng thời Hướng + Nhảy để nhảy chéo lên bệ cao, nhặt Ấn Võ Đạo và lên Cổng Boss!',
    hint: 'Sẵn sàng chinh phục tháp!',
  },
};

export function V7ClimbTutorialOverlay({
  step,
  onComplete,
  onSkip,
}: V7ClimbTutorialOverlayProps) {
  const info = STEP_COPY[step];

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-12 z-20 flex flex-col items-center px-3"
      data-testid="v7-climb-tutorial"
    >
      <div className="pointer-events-auto w-full max-w-[340px] rounded-2xl border border-amber-400/70 bg-slate-950/92 p-3 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            {info.title}
          </span>
          <button
            type="button"
            data-testid="v7-climb-tutorial-skip"
            onClick={onSkip}
            className="min-h-[32px] rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-bold text-slate-300"
          >
            Bỏ qua
          </button>
        </div>

        <p className="mt-1.5 text-xs leading-relaxed text-slate-100">{info.body}</p>

        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-emerald-300">{info.hint}</span>
          {step === 'COMBO' && (
            <button
              type="button"
              data-testid="v7-climb-tutorial-done"
              onClick={onComplete}
              className="min-h-[36px] rounded-xl bg-amber-500 px-3 text-xs font-extrabold text-slate-950"
            >
              Bắt đầu leo!
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
