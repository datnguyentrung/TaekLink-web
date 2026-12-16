import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gameAudio } from '../../audio/GameAudioDirector';
import { ULTIMATE_VISUALS } from '../catalog/technique-visuals';
import { getUltimateSpec } from '../catalog/ultimates';
import { prefersReducedMotion } from '../runtime/lifecycle';

export interface V7UltimateCutInProps {
  castId: string;
  ultimateId: string;
  ultimateName: string;
  onComplete: (castId: string) => void;
}

type CutInPhase = 'ACTIVATE' | 'CUTIN' | 'VORTEX';

/**
 * Ultimate Cut-in overlay:
 * - Plays the Ultimate's CG video (`spec.videoUrl`, e.g. `/game/v7/cuon360.mp4`)
 *   when `!reducedMotion` and a video URL is configured.
 * - Handles browser autoplay restrictions (unmuted first, muted retry) and falls
 *   back cleanly to the 1.8s 2D cut-in animation if video playback errors.
 * - Resolves idempotently via `finishOnce` on `ended`, `Bỏ qua`, or safety timeout.
 */
export function V7UltimateCutIn(props: V7UltimateCutInProps) {
  return <UltimateCutInSession key={props.castId} {...props} />;
}

function UltimateCutInSession({
  castId,
  ultimateId,
  ultimateName,
  onComplete,
}: V7UltimateCutInProps) {
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const spec = useMemo(() => getUltimateSpec(ultimateId), [ultimateId]);
  const videoUrl = !reducedMotion && spec.videoUrl ? spec.videoUrl : null;

  const [useVideo, setUseVideo] = useState<boolean>(() => Boolean(videoUrl));
  const [videoReady, setVideoReady] = useState(false);
  const [phase, setPhase] = useState<CutInPhase>(() =>
    reducedMotion ? 'VORTEX' : 'ACTIVATE'
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const resolvedRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const safetyTimerRef = useRef<number | null>(null);

  const visual = ULTIMATE_VISUALS[ultimateId] ?? ULTIMATE_VISUALS.cuon360;

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const finishOnce = useCallback(() => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    clearAllTimers();
    const videoEl = videoRef.current;
    if (videoEl) {
      try {
        videoEl.pause();
      } catch {
        // Ignore media pause errors during teardown
      }
    }
    onComplete(castId);
  }, [castId, clearAllTimers, onComplete]);

  const scheduleSafetyTimeout = useCallback(
    (timeoutMs: number) => {
      if (safetyTimerRef.current !== null) {
        window.clearTimeout(safetyTimerRef.current);
      }
      safetyTimerRef.current = window.setTimeout(finishOnce, timeoutMs);
    },
    [finishOnce]
  );

  const triggerFallback2D = useCallback(() => {
    if (resolvedRef.current) return;
    setUseVideo(false);
    setVideoReady(false);
  }, []);

  // Audio cue on activation
  useEffect(() => {
    gameAudio.playCue('CRITICAL');
    return clearAllTimers;
  }, [clearAllTimers]);

  // Video playback + autoplay policy handling + safety timeout
  useEffect(() => {
    if (!useVideo || !videoUrl) return;

    const initialSafetyMs = Math.max(spec.durationMs + 2500, 6000);
    scheduleSafetyTimeout(initialSafetyMs);

    const videoEl = videoRef.current;
    if (!videoEl) return;

    let cancelled = false;
    const startPlayback = async () => {
      try {
        videoEl.muted = false;
        await videoEl.play();
      } catch {
        if (cancelled || resolvedRef.current) return;
        try {
          videoEl.muted = true;
          await videoEl.play();
        } catch {
          if (!cancelled && !resolvedRef.current) {
            triggerFallback2D();
          }
        }
      }
    };

    void startPlayback();

    return () => {
      cancelled = true;
      if (safetyTimerRef.current !== null) {
        window.clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = null;
      }
    };
  }, [useVideo, videoUrl, spec.durationMs, scheduleSafetyTimeout, triggerFallback2D]);

  // 2D Cut-in fallback (and reducedMotion fast resolve)
  useEffect(() => {
    if (useVideo) return;

    clearAllTimers();
    if (reducedMotion) {
      timersRef.current.push(window.setTimeout(finishOnce, 350));
      return clearAllTimers;
    }

    timersRef.current.push(window.setTimeout(() => setPhase('CUTIN'), 240));
    timersRef.current.push(window.setTimeout(() => setPhase('VORTEX'), 950));
    timersRef.current.push(window.setTimeout(finishOnce, 1800));

    return clearAllTimers;
  }, [useVideo, reducedMotion, clearAllTimers, finishOnce]);

  const handleLoadedMetadata = () => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
      const durationMs = Math.ceil(videoEl.duration * 1000);
      scheduleSafetyTimeout(Math.max(durationMs + 2500, 6000));
    }
  };

  return (
    <div
      className="v7-cutin-overlay min-w-0 max-w-full overflow-hidden"
      data-testid="v7-cg-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Tuyệt kỹ ${ultimateName}`}
    >
      {/* CG Video Player (when enabled and not failed) */}
      {useVideo && videoUrl && (
        <video
          ref={videoRef}
          src={videoUrl}
          data-testid="v7-cg-video"
          autoPlay
          playsInline
          preload="auto"
          onLoadedMetadata={handleLoadedMetadata}
          onPlaying={() => setVideoReady(true)}
          onCanPlay={() => setVideoReady(true)}
          onEnded={finishOnce}
          onError={triggerFallback2D}
          className={`absolute inset-0 z-10 h-full w-full max-w-full overflow-hidden bg-[#090714] object-contain transition-opacity duration-150 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* 2D Cut-in Banner (shown on fallback, reducedMotion, or briefly while video buffers) */}
      {(!useVideo || !videoReady) && (
        <>
          {phase === 'VORTEX' && !reducedMotion && (
            <div className="v7-cutin-vortex pointer-events-none" aria-hidden="true" />
          )}

          <div className="v7-cutin-slash relative z-10 flex min-w-0 items-center justify-between gap-3">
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
              <div className="mt-1 break-words text-2xl font-black uppercase tracking-wide text-white drop-shadow-[0_2px_10px_rgba(251,191,36,0.8)]">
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
        </>
      )}

      <button
        type="button"
        data-testid="v7-cg-skip-btn"
        onClick={finishOnce}
        style={{ position: 'absolute', top: 12, right: 12 }}
        className="z-20 min-h-[44px] rounded-xl border border-slate-600 bg-slate-900/85 px-3.5 text-xs font-bold text-amber-200"
      >
        Bỏ qua ›
      </button>
    </div>
  );
}
