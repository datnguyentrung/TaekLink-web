import type { ReactNode } from 'react';
import {
  computeProgressRatio,
  getMotionProgressBarColor,
  getTargetVisualClasses,
  type MotionFeedbackPopup,
  type TargetVisualState,
} from './motion-vfx-sfx';

export type PlayQualityStatus = 'GOOD' | 'UNSTABLE' | 'LOST';

export interface MissionPlayHudProps {
  missionTitle: string;
  validCount: number;
  targetCount: number;
  timeLeftSec: number;
  combo: number;
  missCount: number;
  missLimit?: number;
  activeCueSide?: 'LEFT' | 'RIGHT' | 'BOTH' | null;
  qualityStatus: PlayQualityStatus;
  feedbackText?: string | null;
  targetVisualState?: TargetVisualState;
  popups?: MotionFeedbackPopup[];
  muted: boolean;
  reducedMotion: boolean;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onCancel: () => void;
  cameraSlot?: ReactNode;
}

function getCueLabel(side: 'LEFT' | 'RIGHT' | 'BOTH' | null | undefined): string | null {
  if (side === 'LEFT') return 'BÊN TRÁI';
  if (side === 'RIGHT') return 'BÊN PHẢI';
  if (side === 'BOTH') return 'HAI BÊN';
  return null;
}

function getQualityBadge(status: PlayQualityStatus): { label: string; cls: string } {
  switch (status) {
    case 'GOOD':
      return {
        label: 'Rõ nét',
        cls: 'border-emerald-400/60 bg-emerald-950/85 text-emerald-200',
      };
    case 'UNSTABLE':
      return {
        label: 'Hơi mờ · Giữ khung hình',
        cls: 'border-amber-400/70 bg-amber-950/90 text-amber-200',
      };
    case 'LOST':
      return {
        label: 'Mất dấu · Bước vào khung',
        cls: 'border-rose-400/80 bg-rose-950/90 text-rose-200',
      };
  }
}

export function MissionPlayHud({
  missionTitle,
  validCount,
  targetCount,
  timeLeftSec,
  combo,
  missCount,
  missLimit,
  activeCueSide,
  qualityStatus,
  feedbackText,
  targetVisualState = 'IDLE',
  popups = [],
  muted,
  reducedMotion,
  onToggleMute,
  onToggleReducedMotion,
  onCancel,
  cameraSlot,
}: MissionPlayHudProps) {
  const ratio = computeProgressRatio(validCount, targetCount);
  const barGradient = getMotionProgressBarColor(ratio);
  const cueLabel = getCueLabel(activeCueSide);
  const qualityBadge = getQualityBadge(qualityStatus);
  const livesRemaining =
    typeof missLimit === 'number' ? Math.max(0, missLimit - missCount) : null;

  return (
    <section
      data-testid="mission-play-hud"
      className="min-w-0 w-full max-w-full space-y-2.5 rounded-2xl border border-slate-800 bg-slate-950/95 p-3 text-slate-100 shadow-xl"
    >
      {/* Top Controls Row (wraps cleanly on 320px) */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1" style={{ flexBasis: '7rem' }}>
          <h2 className="break-words text-xs font-extrabold uppercase tracking-wider text-amber-300">
            {missionTitle}
          </h2>
        </div>
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="hud-mute-toggle"
            onClick={onToggleMute}
            aria-pressed={muted}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-bold text-slate-200"
          >
            {muted ? 'Tắt tiếng' : 'Âm thanh'}
          </button>
          <button
            type="button"
            data-testid="hud-reduced-motion-toggle"
            onClick={onToggleReducedMotion}
            aria-pressed={reducedMotion}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-bold text-slate-200"
          >
            {reducedMotion ? 'Giảm hiệu ứng' : 'Hiệu ứng'}
          </button>
          <button
            type="button"
            data-testid="hud-cancel-btn"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl border border-rose-500/50 bg-rose-950/60 px-3 text-[11px] font-bold text-rose-200"
          >
            Dừng
          </button>
        </div>
      </div>

      {/* Distance-Readable Primary Counters */}
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <div
          className={`min-w-0 rounded-2xl border p-2.5 text-center ${getTargetVisualClasses(
            targetVisualState,
            reducedMotion
          )}`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Số lần đạt
          </div>
          <div
            data-testid="hud-valid-count"
            className="mt-0.5 text-3xl font-black leading-none tracking-tight text-white"
          >
            {validCount}
            <span className="text-lg font-bold text-slate-400">/{targetCount}</span>
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-slate-700/80 bg-slate-900/80 p-2.5 text-center">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Thời gian
          </div>
          <div
            data-testid="hud-time-left"
            className={`mt-0.5 text-3xl font-black leading-none tracking-tight ${
              timeLeftSec <= 5 ? 'text-rose-400' : 'text-cyan-300'
            }`}
          >
            {Math.max(0, Math.ceil(timeLeftSec))}s
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="min-w-0 space-y-1">
        <div className="h-3 w-full overflow-hidden rounded-full border border-slate-800 bg-slate-900">
          <div
            data-testid="hud-progress-bar"
            className={`h-full rounded-full bg-gradient-to-r ${barGradient} ${
              reducedMotion ? '' : 'transition-all duration-200'
            }`}
            style={{ width: `${Math.round(ratio * 100)}%` }}
          />
        </div>
      </div>

      {/* Camera-Centric Arena */}
      <div className="motion-camera-viewport relative min-w-0 w-full overflow-hidden rounded-2xl border-2 border-slate-700/80 bg-slate-900 aspect-[3/4] max-h-[58vh]">
        {cameraSlot ? (
          <div className="relative h-full w-full">{cameraSlot}</div>
        ) : (
          <div className="flex h-full w-full items-center justify-center p-4 text-xs text-slate-400">
            Đang theo dõi động tác...
          </div>
        )}

        {/* Top-Left Quality Status & Top-Right Combo / Lives */}
        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex flex-wrap items-start justify-between gap-2">
          <span
            data-testid="hud-quality-status"
            className={`rounded-full border px-2.5 py-1 text-[11px] font-extrabold shadow ${qualityBadge.cls}`}
          >
            {qualityBadge.label}
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            {combo >= 2 && (
              <span
                data-testid="hud-combo-badge"
                className="rounded-full border border-amber-300/80 bg-amber-500/90 px-2.5 py-1 text-xs font-black text-slate-950 shadow"
              >
                COMBO x{combo}
              </span>
            )}
            <span
              data-testid="hud-miss-badge"
              className="rounded-full border border-slate-700 bg-slate-950/85 px-2.5 py-1 text-[11px] font-bold text-slate-200 shadow"
            >
              {livesRemaining !== null
                ? `Mạng: ${livesRemaining}/${missLimit}`
                : `Hụt: ${missCount}`}
            </span>
          </div>
        </div>

        {/* L/R Cue Banner */}
        {cueLabel && (
          <div className="pointer-events-none absolute inset-x-3 top-14 flex justify-center">
            <div
              data-testid="hud-lr-cue"
              className={`rounded-2xl border-2 border-amber-300 bg-slate-950/90 px-4 py-1.5 text-lg font-black tracking-wider text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.45)] ${
                reducedMotion ? '' : 'animate-bounce'
              }`}
            >
              {cueLabel}
            </div>
          </div>
        )}

        {/* Floating VFX Popups (+1 / CHUẨN ĐẸP / COMBO / HỤT) */}
        {popups.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 bottom-14 flex flex-col items-center gap-1"
          >
            {popups.slice(-2).map((p) => (
              <div
                key={p.id}
                className={`rounded-full border px-3 py-1 text-sm font-black shadow-lg ${
                  p.kind === 'MISS'
                    ? 'border-rose-400 bg-rose-950/90 text-rose-200'
                    : p.kind === 'PERFECT'
                      ? 'border-amber-300 bg-amber-500 text-slate-950'
                      : p.kind === 'COMBO'
                        ? 'border-cyan-300 bg-cyan-500 text-slate-950'
                        : 'border-emerald-300 bg-emerald-500 text-slate-950'
                }`}
              >
                {p.label}
                {p.subLabel ? ` · ${p.subLabel}` : ''}
              </div>
            ))}
          </div>
        )}

        {/* Bottom Feedback Pill */}
        {feedbackText && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
            <div className="max-w-full rounded-xl border border-white/15 bg-slate-950/85 px-3 py-1.5 text-center text-xs font-bold text-white shadow">
              <span className="break-words">{feedbackText}</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
