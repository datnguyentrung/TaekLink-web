import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gameAudio } from '../../audio/GameAudioDirector';
import { ULTIMATE_VISUALS } from '../catalog/technique-visuals';
import { prefersReducedMotion } from '../runtime/lifecycle';

export interface V7UltimateCutInProps {
  castId: string;
  ultimateId: string;
  ultimateName: string;
  onComplete: (castId: string) => void;
}

type CutInPhase = 'ACTIVATE' | 'CUTIN' | 'VORTEX';

/**
 * 1.8s 4-stage 2D in-engine Ultimate Cut-in (Activation -> Diagonal Cut-in ->
 * Energy Vortex Release -> Idempotent single-resolve return to combat).
 */
export function V7UltimateCutIn({
  castId,
  ultimateId,
  ultimateName,
  onComplete,
}: V7UltimateCutInProps) {
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const [phase, setPhase] = useState<CutInPhase>(() =>
    reducedMotion ? 'VORTEX' : 'ACTIVATE'
  );
  const resolvedRef = useRef(false);
  const t1Ref = useRef<number | null>(null);
  const t2Ref = useRef<number | null>(null);
  const t3Ref = useRef<number | null>(null);

  const visual = ULTIMATE_VISUALS[ultimateId] ?? ULTIMATE_VISUALS.cuon360;

  const finishOnce = useCallback(() => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    if (t1Ref.current !== null) window.clearTimeout(t1Ref.current);
    if (t2Ref.current !== null) window.clearTimeout(t2Ref.current);
    if (t3Ref.current !== null) window.clearTimeout(t3Ref.current);
    onComplete(castId);
  }, [castId, onComplete]);

  useEffect(() => {
    resolvedRef.current = false;
    gameAudio.playCue('CRITICAL');

    if (reducedMotion) {
      t3Ref.current = window.setTimeout(finishOnce, 350);
      return () => {
        if (t3Ref.current !== null) window.clearTimeout(t3Ref.current);
      };
    }

    t1Ref.current = window.setTimeout(() => setPhase('CUTIN'), 240);
    t2Ref.current = window.setTimeout(() => setPhase('VORTEX'), 950);
    t3Ref.current = window.setTimeout(finishOnce, 1800);

    return () => {
      if (t1Ref.current !== null) window.clearTimeout(t1Ref.current);
      if (t2Ref.current !== null) window.clearTimeout(t2Ref.current);
      if (t3Ref.current !== null) window.clearTimeout(t3Ref.current);
    };
  }, [castId, reducedMotion, finishOnce]);

  return (
    <div
      className="v7-cutin-overlay"
      data-testid="v7-cg-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Tuyệt kỹ ${ultimateName}`}
    >
      {/* Stage 3 Energy Vortex */}
      {phase === 'VORTEX' && !reducedMotion && (
        <div className="v7-cutin-vortex pointer-events-none" aria-hidden="true" />
      )}

      {/* Stage 2-3 Diagonal Cut-in Banner */}
      <div className="v7-cutin-slash relative z-10 flex items-center justify-between gap-3">
        <img
          src="/game/v7/tbot.webp"
          alt="TBot"
          onError={(e) => {
            e.currentTarget.src = '/images/chibi/goat-chatbot.png';
          }}
          className="h-24 w-24 shrink-0 object-contain drop-shadow-[0_0_16px_rgba(251,191,36,0.85)]"
        />

        <div className="min-w-0 flex-1 text-center">
          <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
            TUYỆT KỸ VÕ ĐẠO
          </div>
          <div className="mt-1 text-2xl font-black uppercase tracking-wide text-white drop-shadow-[0_2px_10px_rgba(251,191,36,0.8)]">
            {ultimateName}
          </div>
          <div className="mt-1 text-[11px] font-bold text-sky-200">
            {phase === 'ACTIVATE'
              ? 'Tụ Khí Tối Thượng...'
              : phase === 'CUTIN'
                ? 'Phát Động!'
                : 'Bùng Nổ Năng Lượng!'}
          </div>
        </div>

        <img
          src={visual.artworkPath}
          alt={ultimateName}
          className="h-24 w-20 shrink-0 rounded-xl border-2 border-amber-300/80 object-cover shadow-2xl"
        />
      </div>

      <button
        type="button"
        data-testid="v7-cg-skip-btn"
        onClick={finishOnce}
        style={{ position: 'absolute', top: 12, right: 12 }}
        className="z-20 min-h-[40px] rounded-xl border border-slate-600 bg-slate-900/85 px-3.5 text-xs font-bold text-amber-200"
      >
        Bỏ qua ›
      </button>
    </div>
  );
}
