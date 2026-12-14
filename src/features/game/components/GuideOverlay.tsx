import { useEffect, useState } from 'react';
import { FTUE_STEPS_BY_ID } from '../guide/GuideDirector';
import { useGameStore } from '../state/useGameStore';

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function GuideOverlay() {
  const screen = useGameStore((s) => s.screen);
  const guide = useGameStore((s) => s.guide);
  const skipCoreTutorial = useGameStore((s) => s.skipCoreTutorial);
  const deferCoreTutorial = useGameStore((s) => s.deferCoreTutorial);
  const [rect, setRect] = useState<RectBox | null>(null);

  const step = guide.coreState === 'ACTIVE' ? FTUE_STEPS_BY_ID.get(guide.coreStepId) : undefined;
  const shouldRender = Boolean(
    step &&
      step.screenId === screen &&
      step.id !== 'F62.01' &&
      step.id !== 'F62.02' &&
      step.id !== 'F62.13',
  );

  useEffect(() => {
    if (!shouldRender || !step) {
      setRect(null);
      return;
    }
    const measure = () => {
      const el = document.querySelector(`[data-tutorial-anchor="${step.anchorKey}"]`);
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
          return;
        }
      }
      setRect(null);
    };
    measure();
    const timer = window.setInterval(measure, 300);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [shouldRender, step]);

  if (!shouldRender || !step) return null;

  const isBottomScreen = screen === 'U28_BATTLE' || screen === 'U20_DECK_BUILDER';

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-x-clip overflow-y-hidden" aria-live="polite" data-testid="guide-overlay">
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl border-2 border-amber-400 transition-all duration-150"
          style={{
            top: Math.max(4, rect.top),
            left: Math.max(4, rect.left),
            width: Math.max(0, rect.width - 2),
            height: rect.height,
          }}
        />
      )}

      <div
        className={`pointer-events-auto fixed left-1/2 w-[calc(100%-24px)] max-w-[400px] -translate-x-1/2 rounded-2xl border border-amber-400/70 bg-slate-950/95 p-3 shadow-2xl ${
          isBottomScreen ? 'top-14' : 'bottom-20'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-400/60 bg-amber-500/20 text-xs font-extrabold text-amber-300">
            TBot
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-amber-300">{step.title}</span>
              <span className="text-[10px] font-semibold text-slate-400">{step.id}</span>
            </div>
            <p className="mt-0.5 text-xs leading-snug text-slate-100">{step.tbot}</p>
            {step.subtext && <p className="mt-0.5 text-[10px] text-slate-400">{step.subtext}</p>}
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={deferCoreTutorial}
                className="min-h-[32px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-300"
              >
                Để sau
              </button>
              <button
                type="button"
                onClick={skipCoreTutorial}
                data-testid="guide-skip-btn"
                className="min-h-[32px] rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 text-[11px] font-bold text-amber-200"
              >
                Bỏ qua hướng dẫn
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
