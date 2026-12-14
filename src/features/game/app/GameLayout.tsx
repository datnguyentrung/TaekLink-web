import { useEffect, type ReactNode } from 'react';
import { getSceneConfig, getScreenLayoutMode } from '../assets/scene-registry';
import { gameAudio } from '../audio/GameAudioDirector';
import { GameImmersiveProvider, useGameImmersive } from '../immersive/useGameImmersive';
import { useGameStore } from '../state/useGameStore';
import { GameDock } from '../ui/GameDock';
import { PlayerHUD } from '../ui/PlayerHUD';

function GameLayoutInner({ children }: { children: ReactNode }) {
  const { screen, screenParams, lastRewardBanner, inlineError, goBack } = useGameStore();
  const { scrollAssistActive, showSwipeCue, immersiveToast, dismissImmersiveToast } = useGameImmersive();
  const mode = getScreenLayoutMode(screen);
  const scene = getSceneConfig(screen, screenParams);

  const showHud = mode === 'LOBBY' || screen === 'U05_MISSIONS' || screen === 'U12_COMMANDER';
  const showDock = mode === 'LOBBY' || mode === 'PRIMARY_SCENE';
  const isSceneNoScroll =
    mode === 'LOBBY' || mode === 'BATTLE' || screen === 'U14_FORMATION' || screen === 'U25_CHAPTER_MAP';
  const rootModeClass = [
    scrollAssistActive ? 'tk-game-root--scroll-assist' : '',
    mode === 'BATTLE' ? 'tk-game-root--battle' : '',
  ]
    .filter(Boolean)
    .join(' ');

  useEffect(() => {
    const onPopState = () => {
      const state = useGameStore.getState();
      if (state.navHistory.length > 0) {
        state.goBack('U04_HUB');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [goBack]);

  return (
    <div
      className={`tk-game-root w-full bg-slate-950 text-slate-100 ${rootModeClass}`}
      onPointerDown={() => gameAudio.unlockOnGesture()}
      onTouchStart={() => gameAudio.unlockOnGesture()}
      onClick={() => gameAudio.unlockOnGesture()}
    >
      {/* Portrait-first mobile game shell (320-430px centered on desktop/landscape) */}
      <div
        className="game-shell relative flex w-full max-w-[430px] flex-col overflow-hidden bg-slate-950 shadow-2xl sm:border-x sm:border-slate-800"
        style={{
          height: 'var(--game-vh, 100dvh)',
          paddingTop: 'max(12px, env(safe-area-inset-top, 0px))',
        }}
      >
        {/* Layer 1 & 2: Full-bleed Scene Background + Readability Overlay (non-battle) */}
        {mode !== 'BATTLE' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 bg-cover bg-center"
            style={{ backgroundImage: `${scene.overlayGradient}, url('${scene.bgUri}')` }}
          />
        )}

        {/* Layer 6 Top: Compact Player HUD (Lobby & HUD-enabled Primary Scenes) */}
        {showHud && <PlayerHUD showPlaytimePill={mode === 'LOBBY'} />}

        {/* Toast / Error Banners */}
        {inlineError && (
          <div role="alert" className="z-20 mx-2.5 mt-1.5 shrink-0 rounded-xl border border-rose-500/50 bg-rose-950/90 px-3 py-1.5 text-center text-xs font-medium text-rose-200">
            {inlineError}
          </div>
        )}
        {lastRewardBanner && !inlineError && (
          <div className="z-20 mx-2.5 mt-1.5 shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-950/85 px-3 py-1 text-center text-xs font-semibold text-emerald-300">
            {lastRewardBanner}
          </div>
        )}

        {/* Layer 3-5: Scene / Scrollable Content */}
        <main
          className={
            isSceneNoScroll
              ? 'relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden'
              : 'game-scroll-region relative z-10 min-h-0 flex-1 overflow-y-auto px-3 py-2.5'
          }
        >
          {children}
        </main>

        {/* Layer 6 Bottom: Floating Game Dock (Lobby & Primary Scenes only) */}
        {showDock && <GameDock />}

        {/* Continuous Centered Swipe Cue until browser toolbar collapses */}
        {showSwipeCue && mode !== 'BATTLE' && (
          <div className="rpg-edge-swipe-cue pointer-events-none" aria-hidden="true">
            <span className="rpg-edge-swipe-icon">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 11l-5-5-5 5" />
                <path d="M17 18l-5-5-5 5" />
              </svg>
            </span>
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
              VUỐT LÊN ĐỂ ẨN THANH ĐỊA CHỈ
            </span>
            <span className="text-[11px] font-semibold text-slate-300">
              Giữ thao tác vuốt tự nhiên của trình duyệt
            </span>
          </div>
        )}

        {/* Collapsed / Immersive Toast with restore instructions */}
        {immersiveToast && (
          <div
            role="status"
            aria-live="polite"
            className="rpg-immersive-toast flex items-center justify-between gap-2.5 px-3 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="rpg-immersive-toast-icon shrink-0" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </span>
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                  {immersiveToast.title}
                </div>
                <div className="mt-0.5 text-[11px] font-medium leading-snug text-slate-100">
                  {immersiveToast.subtitle}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissImmersiveToast}
              aria-label="Đóng thông báo"
              className="shrink-0 rounded-lg bg-slate-950/50 px-2 py-1 text-xs font-extrabold text-emerald-200"
            >
              ✕
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function GameLayout({ children }: { children: ReactNode }) {
  return (
    <GameImmersiveProvider>
      <GameLayoutInner>{children}</GameLayoutInner>
    </GameImmersiveProvider>
  );
}
