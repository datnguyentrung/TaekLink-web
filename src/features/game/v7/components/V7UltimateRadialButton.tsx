import { useEffect, useRef, useState } from 'react';
import { gameAudio } from '../../audio/GameAudioDirector.ts';
import type { UltimateHudStatus } from '../boss/BossSimulation.ts';
import { ULTIMATE_VISUALS } from '../catalog/technique-visuals.ts';

export interface V7UltimateRadialButtonProps {
  ki: number;
  status: UltimateHudStatus;
  ultimateId?: string;
  ultimateName: string;
  reason?: string | null;
  onCast: () => void;
}

const SIZE = 68;
const STROKE = 4;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * 68x68 circular RPG Ultimate button with artwork, metallic rim,
 * SVG radial KI progress ring (0-100%), ready glow/audio cue,
 * and distinct out-of-range/blocked amber state.
 */
export function V7UltimateRadialButton({
  ki,
  status,
  ultimateId = 'cuon360',
  ultimateName,
  reason,
  onCast,
}: V7UltimateRadialButtonProps) {
  const pct = Math.max(0, Math.min(100, Math.floor(ki)));
  const dashOffset = CIRCUMFERENCE * (1 - pct / 100);
  const prevStatusRef = useRef<UltimateHudStatus>(status);
  const [imgFailed, setImgFailed] = useState(false);

  const artwork =
    ULTIMATE_VISUALS[ultimateId]?.thumbnailPath ?? '/cards/C31_phuong_vu.png';

  useEffect(() => {
    if (status === 'READY' && prevStatusRef.current !== 'READY') {
      gameAudio.playCue('BUFF');
    }
    prevStatusRef.current = status;
  }, [status]);

  const isReady = status === 'READY';
  const isAmber = status === 'OUT_OF_RANGE' || status === 'BLOCKED';
  const isCharging = status === 'CHARGING';

  const ringColor = isReady
    ? '#ffe082'
    : isAmber
      ? '#f59e0b'
      : '#38bdf8';

  const bgClass = isReady
    ? 'border-[#ffe09a] shadow-[0_0_20px_rgba(246,185,77,0.75)] animate-pulse'
    : isAmber
      ? 'border-amber-400/80 shadow-[0_0_12px_rgba(245,158,11,0.35)]'
      : 'border-slate-500/60 opacity-80';

  return (
    <button
      type="button"
      data-testid="v7-boss-ult-btn"
      onClick={onCast}
      disabled={isCharging}
      aria-label={`${ultimateName} (${pct}%)`}
      title={reason ?? ultimateName}
      style={{ width: SIZE, height: SIZE }}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-slate-950 text-center shadow-inner transition-transform active:scale-95 ${bgClass}`}
    >
      {!imgFailed && (
        <img
          src={artwork}
          alt=""
          aria-hidden="true"
          onError={() => setImgFailed(true)}
          style={{
            position: 'absolute',
            top: 4,
            left: 4,
            width: SIZE - 8,
            height: SIZE - 8,
            borderRadius: '9999px',
          }}
          className={`pointer-events-none object-cover ${
            isReady ? 'opacity-90' : isAmber ? 'opacity-55' : 'opacity-35 grayscale'
          }`}
        />
      )}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{
          background: isReady
            ? 'radial-gradient(circle, rgba(251,191,36,0.12) 45%, rgba(15,23,42,0.72) 100%)'
            : 'radial-gradient(circle, rgba(2,6,23,0.45) 30%, rgba(2,6,23,0.82) 100%)',
        }}
      />

      <svg
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="pointer-events-none absolute inset-0 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth={STROKE}
        />
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke={ringColor}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 120ms linear' }}
        />
      </svg>

      <div className="relative z-10 flex flex-col items-center justify-center px-1 leading-tight drop-shadow">
        {isReady ? (
          <>
            <span className="text-[11px] font-black text-[#fff3c4]">✦</span>
            <span className="text-[9px] font-black uppercase tracking-tight text-white">
              {ultimateName}
            </span>
          </>
        ) : isAmber ? (
          <>
            <span className="text-[10px] font-black text-amber-300">
              {status === 'BLOCKED' ? 'BỊ CHẮN' : 'SAI TẦM'}
            </span>
            <span className="text-[8px] font-bold text-amber-100">100%</span>
          </>
        ) : (
          <span className="text-xs font-black text-sky-100">{pct}%</span>
        )}
      </div>
    </button>
  );
}
