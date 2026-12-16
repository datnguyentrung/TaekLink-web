import { useState } from 'react';
import type { BossSkillInfo, SkillStatusTone } from '../catalog/skill-info';
import { V7TechniqueIcon } from './V7TechniqueIcon';

export interface V7SkillInfoModalProps {
  info: BossSkillInfo;
  onClose: () => void;
}

function getStatusBadgeClass(tone: SkillStatusTone): string {
  switch (tone) {
    case 'ready':
      return 'border-emerald-400/50 bg-emerald-950/75 text-emerald-200';
    case 'cooldown':
      return 'border-sky-400/50 bg-sky-950/75 text-sky-200';
    case 'warn':
      return 'border-amber-400/50 bg-amber-950/75 text-amber-200';
    case 'danger':
      return 'border-rose-400/50 bg-rose-950/75 text-rose-200';
  }
}

export function V7SkillInfoModal({ info, onClose }: V7SkillInfoModalProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showFallbackIcon = !info.artworkPath || imgFailed;

  return (
    <div
      className="v7-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="v7-skill-info-title"
      data-testid="v7-skill-info-modal"
      onClick={onClose}
    >
      <div
        className="v7-modal-panel min-w-0 overflow-x-hidden space-y-2.5 p-3.5 text-left"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: Icon, Name, Tier/Level, Close */}
        <div className="flex min-w-0 items-start gap-2.5">
          <div
            className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-slate-950"
            style={{
              width: 56,
              height: 56,
              minWidth: 56,
              maxWidth: 56,
              borderColor: `${info.themeColor}88`,
              boxShadow: `0 0 14px ${info.themeColor}33`,
            }}
          >
            {showFallbackIcon ? (
              <V7TechniqueIcon id={info.id} size={28} color={info.themeColor} />
            ) : (
              <img
                src={info.artworkPath}
                alt={info.name}
                onError={() => setImgFailed(true)}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: 'center 20%',
                  display: 'block',
                }}
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              THÔNG TIN KỸ THUẬT · TẠM DỪNG
            </div>
            <h2
              id="v7-skill-info-title"
              className="mt-0.5 break-words text-base font-extrabold leading-tight text-white"
            >
              {info.name}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                {info.tierLabel}
              </span>
              <span className="rounded-md bg-indigo-950/90 px-1.5 py-0.5 text-[10px] font-bold text-indigo-200">
                Cấp {info.level}
              </span>
              <span
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${getStatusBadgeClass(info.statusTone)}`}
              >
                {info.statusLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            data-testid="v7-skill-info-close"
            aria-label="Đóng thông tin kỹ thuật"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900/90 text-sm font-extrabold text-slate-200 transition hover:border-amber-300 hover:text-white active:scale-95"
          >
            ✕
          </button>
        </div>

        {/* Stats Grid (2 columns, strictly min-w-0) */}
        <div className="grid grid-cols-2 gap-1.5">
          <div className="min-w-0 rounded-xl border border-slate-700/75 bg-slate-900/85 px-2.5 py-1.5">
            <div className="text-[10px] font-semibold text-slate-400">Sát thương</div>
            <div className="mt-0.5 text-sm font-extrabold text-rose-300">
              {info.effectiveDamage} DMG
            </div>
            {info.effectiveDamage !== info.baseDamage && (
              <div className="text-[10px] text-slate-400">Gốc: {info.baseDamage}</div>
            )}
          </div>

          <div className="min-w-0 rounded-xl border border-slate-700/75 bg-slate-900/85 px-2.5 py-1.5">
            <div className="text-[10px] font-semibold text-slate-400">Hồi chiêu</div>
            <div className="mt-0.5 text-sm font-extrabold text-amber-200">
              {info.cooldownSec > 0 ? `${info.cooldownSec}s` : 'Không hồi'}
            </div>
            {info.cooldownRemainingSec > 0 && (
              <div className="text-[10px] text-sky-300">
                Còn lại: {info.cooldownRemainingSec}s
              </div>
            )}
          </div>

          <div className="min-w-0 rounded-xl border border-slate-700/75 bg-slate-900/85 px-2.5 py-1.5">
            <div className="text-[10px] font-semibold text-slate-400">Tầm đánh</div>
            <div className="mt-0.5 text-sm font-extrabold text-sky-300">
              {info.activationMin}–{info.activationMax}px
            </div>
            <div className="text-[10px] text-slate-400">
              {info.rangeLabel}
              {info.stepPx > 0 ? ` · Áp sát ${info.stepPx}px` : ''}
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-slate-700/75 bg-slate-900/85 px-2.5 py-1.5">
            <div className="text-[10px] font-semibold text-slate-400">Nội năng &amp; Nhịp</div>
            <div className="mt-0.5 text-sm font-extrabold text-emerald-300">
              +{info.effectiveKiGain} KI
            </div>
            <div className="text-[10px] text-slate-400">
              Chu kỳ: {info.effectiveRateSec}s
            </div>
          </div>
        </div>

        {/* Effect & Description */}
        <div className="min-w-0 space-y-1.5 rounded-xl border border-slate-700/75 bg-slate-950/75 px-2.5 py-2">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
            Hiệu ứng &amp; Mô tả
          </div>
          <p className="break-words text-xs leading-relaxed text-slate-100">
            {info.shortBenefit}
          </p>
          {info.description !== info.shortBenefit && (
            <p className="break-words text-[11px] leading-relaxed text-slate-300">
              {info.description}
            </p>
          )}

          {info.modifiers.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {info.modifiers.map((mod) => (
                <span
                  key={mod.id}
                  className="max-w-full break-words rounded-md border border-emerald-500/35 bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200"
                >
                  {mod.label}
                </span>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="v7-skill-info-confirm"
          onClick={onClose}
          className="rpg-btn-primary min-h-[44px] w-full text-sm font-extrabold"
        >
          Đóng &amp; Tiếp tục
        </button>
      </div>
    </div>
  );
}
