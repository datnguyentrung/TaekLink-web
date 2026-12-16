import type { ChallengeConfig, MissionAttempt, MotionId } from '../contracts/v7-mission.contracts';

export interface MotionDisplayMeta {
  title: string;
  shortRule: string;
  badgeText: string;
  accentClass: string;
}

export const MOTION_DISPLAY_META: Record<MotionId, MotionDisplayMeta> = {
  HIGH_KNEE_RUN: {
    title: 'Chạy nâng cao đùi',
    shortRule: 'Nâng luân phiên từng gối ngang hông theo nhịp.',
    badgeText: 'TỐC ĐỘ · SỨC BỀN',
    accentClass: 'from-amber-500/25 via-orange-500/15 to-slate-950 border-amber-400/50',
  },
  HIGH_KNEE_RAISE: {
    title: 'Nâng cao gối chuẩn',
    shortRule: 'Đưa gối chạm vùng mục tiêu rồi hạ chân xuống hẳn.',
    badgeText: 'CHÍNH XÁC · THĂNG BẰNG',
    accentClass: 'from-emerald-500/25 via-teal-500/15 to-slate-950 border-emerald-400/50',
  },
  HIGH_LEG_SWING: {
    title: 'Đá vung chân thẳng',
    shortRule: 'Vung thẳng chân lên cao ngang mục tiêu trước mặt.',
    badgeText: 'LINH HOẠT · SỨC MẠNH',
    accentClass: 'from-cyan-500/25 via-sky-500/15 to-slate-950 border-cyan-400/50',
  },
  LEG_FLICK: {
    title: 'Đá hất gối nhanh',
    shortRule: 'Bật gối nhanh và thu chân gọn về vị trí chuẩn bị.',
    badgeText: 'PHẢN XẠ · TỐC ĐỘ',
    accentClass: 'from-violet-500/25 via-fuchsia-500/15 to-slate-950 border-violet-400/50',
  },
  PUNCH_TARGET: {
    title: 'Đấm trúng mục tiêu',
    shortRule: 'Tung đòn tay thẳng trúng vòng sáng bên trái hoặc phải.',
    badgeText: 'CHÍNH XÁC · PHẢN XẠ',
    accentClass: 'from-rose-500/25 via-orange-500/15 to-slate-950 border-rose-400/50',
  },
  SQUAT: {
    title: 'Tấn xuống đứng lên',
    shortRule: 'Hạ hông vững vàng rồi đứng thẳng người hoàn toàn.',
    badgeText: 'SỨC MẠNH · TRỤ VỮNG',
    accentClass: 'from-amber-500/25 via-yellow-500/15 to-slate-950 border-amber-400/50',
  },
  TWO_FOOT_JUMP: {
    title: 'Bật nhảy hai chân',
    shortRule: 'Nhún gối bật nhảy đều hai chân và tiếp đất êm.',
    badgeText: 'BẬT NHẢY · SỨC BỀN',
    accentClass: 'from-sky-500/25 via-indigo-500/15 to-slate-950 border-sky-400/50',
  },
  JUMPING_JACK: {
    title: 'Bật tách tay chân',
    shortRule: 'Bật mở tay chân rộng nhịp nhàng rồi khép gọn.',
    badgeText: 'TOÀN THÂN · NHỊP ĐIỆU',
    accentClass: 'from-emerald-500/25 via-cyan-500/15 to-slate-950 border-emerald-400/50',
  },
  FAST_STEPS: {
    title: 'Chạy bước nhỏ tại chỗ',
    shortRule: 'Di chuyển mũi chân thật nhanh liên tục tại chỗ.',
    badgeText: 'TỐC ĐỘ · BỨT PHÁ',
    accentClass: 'from-orange-500/25 via-amber-500/15 to-slate-950 border-orange-400/50',
  },
};

export function getChallengeModeLabel(mode: ChallengeConfig['mode']): string {
  switch (mode) {
    case 'REP':
      return 'Đủ số lần';
    case 'TIME':
      return 'Chạy đua thời gian';
    case 'SURVIVAL':
      return 'Sinh tồn';
    case 'SPEED_UP':
      return 'Tăng tốc dần';
    case 'COMBO':
      return 'Chuỗi Combo';
    case 'RHYTHM':
      return 'Theo nhịp';
    case 'RANDOM_REFLEX':
      return 'Phản xạ trái/phải';
    case 'PRECISION':
      return 'Chuẩn mục tiêu';
    default:
      return mode;
  }
}

export interface MissionIntroViewProps {
  attempt: MissionAttempt;
  challengeConfig: ChallengeConfig;
  missionName?: string;
  rewardPreview?: {
    coins?: number;
    exp?: number;
  };
  remainingQuota?: number;
  maxQuota?: number;
  onStart: () => void;
  onBack: () => void;
  onFallbackQuiz?: () => void;
}

export function MissionIntroView({
  attempt,
  challengeConfig,
  missionName,
  rewardPreview,
  remainingQuota,
  maxQuota,
  onStart,
  onBack,
  onFallbackQuiz,
}: MissionIntroViewProps) {
  const meta = MOTION_DISPLAY_META[challengeConfig.motionId];
  const displayTitle = missionName || meta.title;
  const modeLabel = getChallengeModeLabel(challengeConfig.mode);

  return (
    <section
      data-testid="mission-intro-view"
      className="min-w-0 w-full max-w-full space-y-3 rounded-2xl border border-amber-400/35 bg-slate-950/95 p-3.5 text-slate-100 shadow-xl"
    >
      {/* Hero Banner */}
      <div
        className={`relative min-w-0 overflow-hidden rounded-2xl border bg-gradient-to-br p-3.5 ${meta.accentClass}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full border border-white/20 bg-slate-950/70 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            {meta.badgeText}
          </span>
          <span className="rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200">
            {attempt.difficulty} · {modeLabel}
          </span>
        </div>

        <div className="mt-3 flex items-center gap-3 min-w-0">
          {/* Stylized Martial Arts Emblem */}
          <div
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-amber-300/60 bg-slate-950/80 shadow-[0_0_20px_rgba(251,191,36,0.25)]"
          >
            <svg viewBox="0 0 48 48" className="h-9 w-9 text-amber-300" fill="none">
              <circle cx="24" cy="11" r="4.5" stroke="currentColor" strokeWidth="2.5" />
              <path
                d="M15 24l9-5 9 4M24 19v11l-7 10M24 30l8 8"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-lg font-black leading-tight tracking-tight text-white">
              {displayTitle}
            </h2>
            <p className="mt-1 break-words text-xs leading-snug text-slate-200">
              {meta.shortRule}
            </p>
          </div>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
          <div className="text-[11px] font-semibold text-slate-400">Mục tiêu</div>
          <div className="mt-0.5 text-lg font-black text-amber-300">
            {challengeConfig.targetCount} lần
          </div>
        </div>
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
          <div className="text-[11px] font-semibold text-slate-400">Thời gian</div>
          <div className="mt-0.5 text-lg font-black text-cyan-300">
            {challengeConfig.maxDurationSec} giây
          </div>
        </div>
      </div>

      {/* Reward Preview & Quota */}
      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-2.5">
          <div className="text-[11px] font-semibold text-emerald-300">Phần thưởng dự kiến</div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-white">
            <span>+{rewardPreview?.coins ?? 40} Vàng</span>
            <span className="text-slate-500">•</span>
            <span>+{rewardPreview?.exp ?? 60} EXP</span>
          </div>
        </div>
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
          <div className="text-[11px] font-semibold text-slate-400">Lượt thưởng còn lại</div>
          <div className="mt-1 text-xs font-bold text-slate-100">
            {typeof remainingQuota === 'number'
              ? typeof maxQuota === 'number'
                ? `${remainingQuota}/${maxQuota} lượt hôm nay`
                : `${remainingQuota} lượt hôm nay`
              : 'Đang mở lượt tập'}
          </div>
        </div>
      </div>

      {/* Front-Camera Requirement Notice */}
      <div className="min-w-0 rounded-xl border border-cyan-500/35 bg-cyan-950/30 p-2.5 text-xs text-cyan-100">
        <div className="font-bold text-cyan-300">Yêu cầu Camera trước</div>
        <p className="mt-0.5 break-words text-[11px] leading-relaxed text-cyan-100/90">
          Đứng cách máy khoảng 1.5–2.5m để thấy rõ toàn thân. Hình ảnh chỉ xử lý trực tiếp trên máy,
          không ghi hình hay tải lên máy chủ.
        </p>
      </div>

      {/* Action Buttons */}
      <div className="flex min-w-0 flex-col gap-2 pt-1">
        <button
          type="button"
          data-testid="mission-intro-start-btn"
          onClick={onStart}
          className="min-h-[48px] w-full rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-3 text-sm font-black uppercase tracking-wide text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.35)] active:scale-[0.99]"
        >
          Bắt đầu tập ngay
        </button>

        <div className="flex min-w-0 flex-wrap gap-2">
          <button
            type="button"
            data-testid="mission-intro-back-btn"
            onClick={onBack}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200"
          >
            Quay lại
          </button>
          {onFallbackQuiz && (
            <button
              type="button"
              data-testid="mission-intro-quiz-btn"
              onClick={onFallbackQuiz}
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-3 py-2 text-xs font-bold text-cyan-200"
            >
              Đổi sang Quiz
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
