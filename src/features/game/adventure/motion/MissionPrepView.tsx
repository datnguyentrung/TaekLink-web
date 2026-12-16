import type { ReactNode } from 'react';

export type PrepFramingStatus =
  | 'SEARCHING'
  | 'TOO_CLOSE'
  | 'TOO_FAR'
  | 'UNCLEAR'
  | 'FACE_FRONT'
  | 'READY'
  | 'COUNTDOWN';

export interface MissionPrepViewProps {
  missionTitle: string;
  framingStatus: PrepFramingStatus;
  guidanceText?: string;
  countdownValue?: number | null;
  /** 0..1 progress while holding steady in the ready gate. */
  readyProgress?: number;
  reducedMotion?: boolean;
  cameraSlot?: ReactNode;
  onCancel: () => void;
  onFallbackQuiz?: () => void;
}

const FRAMING_STATUS_CONFIG: Record<
  PrepFramingStatus,
  { badge: string; defaultHint: string; borderClass: string; badgeClass: string }
> = {
  SEARCHING: {
    badge: 'Đang tìm dáng đứng...',
    defaultHint: 'Đứng vào giữa khung hình để camera nhận diện toàn thân.',
    borderClass: 'border-slate-600/80',
    badgeClass: 'bg-slate-900/90 text-slate-200 border-slate-600',
  },
  TOO_CLOSE: {
    badge: 'Lùi lại một chút',
    defaultHint: 'Em đang đứng hơi gần. Hãy bước lùi 1–2 bước để thấy đủ từ đầu đến chân.',
    borderClass: 'border-amber-400/80',
    badgeClass: 'bg-amber-950/90 text-amber-200 border-amber-400/70',
  },
  TOO_FAR: {
    badge: 'Bước tới gần hơn',
    defaultHint: 'Em đang đứng hơi xa. Hãy tiến lên trước 1–2 bước.',
    borderClass: 'border-amber-400/80',
    badgeClass: 'bg-amber-950/90 text-amber-200 border-amber-400/70',
  },
  UNCLEAR: {
    badge: 'Hình chưa rõ',
    defaultHint: 'Kiểm tra ánh sáng và giữ toàn thân nằm trọn trong khung hình.',
    borderClass: 'border-rose-400/80',
    badgeClass: 'bg-rose-950/90 text-rose-200 border-rose-400/70',
  },
  FACE_FRONT: {
    badge: 'Xoay mặt về phía trước',
    defaultHint: 'Hướng mặt và vai thẳng về camera trước để bắt đầu.',
    borderClass: 'border-cyan-400/80',
    badgeClass: 'bg-cyan-950/90 text-cyan-200 border-cyan-400/70',
  },
  READY: {
    badge: 'ĐÃ SẴN SÀNG!',
    defaultHint: 'Giữ nguyên tư thế trong giây lát...',
    borderClass: 'border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.45)]',
    badgeClass: 'bg-emerald-950/90 text-emerald-200 border-emerald-400',
  },
  COUNTDOWN: {
    badge: 'CHUẨN BỊ!',
    defaultHint: 'Sẵn sàng thực hiện động tác!',
    borderClass: 'border-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.5)]',
    badgeClass: 'bg-amber-500 text-slate-950 border-amber-200',
  },
};

export function MissionPrepView({
  missionTitle,
  framingStatus,
  guidanceText,
  countdownValue,
  readyProgress = 0,
  reducedMotion = false,
  cameraSlot,
  onCancel,
  onFallbackQuiz,
}: MissionPrepViewProps) {
  const cfg = FRAMING_STATUS_CONFIG[framingStatus];
  const hint = guidanceText || cfg.defaultHint;
  const clampedReady = Math.max(0, Math.min(1, readyProgress));

  return (
    <section
      data-testid="mission-prep-view"
      className="min-w-0 w-full max-w-full space-y-2.5 rounded-2xl border border-slate-800 bg-slate-950/95 p-3 text-slate-100 shadow-xl"
    >
      {/* Top Bar */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            Chuẩn bị tư thế
          </div>
          <h2 className="truncate text-sm font-black text-white">{missionTitle}</h2>
        </div>
        <button
          type="button"
          data-testid="mission-prep-cancel-btn"
          onClick={onCancel}
          className="min-h-[44px] shrink-0 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200"
        >
          Hủy
        </button>
      </div>

      {/* Large Camera Preview + Framing Guide */}
      <div
        className={`relative min-w-0 w-full overflow-hidden rounded-2xl border-2 bg-slate-900 aspect-[3/4] max-h-[62vh] ${cfg.borderClass}`}
      >
        {cameraSlot ? (
          <div className="relative h-full w-full">{cameraSlot}</div>
        ) : (
          <div className="flex h-full w-full items-center justify-center p-4 text-center text-xs text-slate-400">
            Đang mở camera trước...
          </div>
        )}

        {/* Body Framing Silhouette Guide */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-4 flex items-center justify-center"
        >
          <div
            className={`h-full w-full max-w-[220px] rounded-3xl border-2 border-dashed ${
              framingStatus === 'READY' || framingStatus === 'COUNTDOWN'
                ? 'border-emerald-300/80'
                : 'border-white/35'
            }`}
          />
        </div>

        {/* Status Pill at Top of Camera */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex justify-center">
          <span
            data-testid="mission-prep-status-badge"
            className={`rounded-full border px-3 py-1 text-xs font-black tracking-wide shadow-md ${cfg.badgeClass}`}
          >
            {cfg.badge}
          </span>
        </div>

        {/* Ready Gate Progress Bar */}
        {framingStatus === 'READY' && (
          <div className="pointer-events-none absolute inset-x-4 bottom-4 space-y-1">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-950/80">
              <div
                className={`h-full rounded-full bg-emerald-400 ${
                  reducedMotion ? '' : 'transition-all duration-150'
                }`}
                style={{ width: `${Math.round(clampedReady * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* 3-2-1 Countdown Overlay */}
        {framingStatus === 'COUNTDOWN' && typeof countdownValue === 'number' && countdownValue > 0 && (
          <div
            data-testid="mission-prep-countdown"
            role="status"
            aria-live="assertive"
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-slate-950/55 px-4 text-center"
          >
            <span className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
              Bắt đầu sau
            </span>
            <div
              key={countdownValue}
              className={`mt-2 flex h-24 w-24 items-center justify-center rounded-full border-2 border-amber-300 bg-slate-950/90 text-5xl font-black text-amber-200 shadow-[0_0_28px_rgba(251,191,36,0.55)] ${
                reducedMotion ? '' : 'animate-pulse'
              }`}
            >
              {countdownValue}
            </div>
          </div>
        )}
      </div>

      {/* Distance-readable Guidance Box */}
      <div
        data-testid="mission-prep-guidance"
        className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/85 p-3 text-center"
      >
        <p className="break-words text-sm font-bold leading-snug text-white">{hint}</p>
        <p className="mt-1 break-words text-[11px] text-slate-400">
          Xoay mặt về phía trước · Đủ ánh sáng · Thấy rõ từ đầu đến chân
        </p>
      </div>

      {onFallbackQuiz && (
        <button
          type="button"
          onClick={onFallbackQuiz}
          className="min-h-[44px] w-full rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-3 text-xs font-bold text-cyan-200"
        >
          Chuyển sang Quiz thay thế
        </button>
      )}
    </section>
  );
}
