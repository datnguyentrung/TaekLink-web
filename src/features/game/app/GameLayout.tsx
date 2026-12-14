import { useEffect, type ReactNode } from 'react';
import { getSceneConfig, getScreenLayoutMode } from '../assets/scene-registry';
import { gameAudio } from '../audio/GameAudioDirector';
import { GameImmersiveProvider, useGameImmersive } from '../immersive/useGameImmersive';
import { useGameStore } from '../state/useGameStore';
import { GameDock } from '../ui/GameDock';
import { PlayerHUD } from '../ui/PlayerHUD';

function GameLayoutInner({ children }: { children: ReactNode }) {
  const { screen, screenParams, lastRewardBanner, inlineError, goBack } = useGameStore();
  const { scrollAssistActive } = useGameImmersive();
  const replaying = useGameStore(s => Boolean(s.tutorialReplayBackup));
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
        {replaying && <button type="button" data-tutorial-control className="tutorial-replay-badge" onClick={() => useGameStore.getState().exitTutorialReplay()}>Đang tập lại · Thoát</button>}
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
