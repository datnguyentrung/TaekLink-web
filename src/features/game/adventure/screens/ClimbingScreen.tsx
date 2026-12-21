import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gameAudio } from '../../audio/GameAudioDirector';
import { GameFullscreenButton } from '../../ui/GameFullscreenButton';
import { useGameStore } from '../../state/useGameStore';
import { getChapterDefinition } from '../catalog/chapters';
import { ClimbingEngine, type ClimbingHudSnapshot } from '../climbing/ClimbingEngine';
import { chapterToClimbLevel } from '../climbing/physics';
import { applyLevelModifiers } from '../climbing/modifiers';
import { modifierEffects } from '../catalog/climb-modifiers';
import {
  ClimbTutorialOverlay,
  type ClimbTutorialStep,
} from '../components/ClimbTutorialOverlay';
import { PauseOverlay } from '../components/PauseOverlay';
import { JumpControl } from '../components/JumpControl';
import { ClimbResultOverlay } from '../components/ClimbResultOverlay';
import { getClimbModeSpec, pxToMeters } from '../catalog/climb-modes';

export function ClimbingScreen() {
  const {
    adventureProgress,
    adventureSelectedChapterId,
    adventureClimbTutorialReplay,
    adventureCompleteClimbTutorial,
    adventureRecordClimbCoins,
    adventureClimbMode,
    adventureBestHeightByMode,
    adventureClimbResult,
    adventureFinishClimb,
    adventureStartOrContinueRun,
    adventureSyncing,
    adventureAbandonRunToLobby,
    adventureReplayClimbTutorial,
  } = useGameStore();

  const activeRun = adventureProgress.activeRun;
  const chapterId = activeRun?.chapterId ?? adventureSelectedChapterId;
  const chapter = useMemo(() => getChapterDefinition(chapterId), [chapterId]);
  const adventureModifiers = useGameStore((s) => s.adventureModifiers);
  const level = useMemo(
    () => applyLevelModifiers(chapterToClimbLevel(chapter), adventureModifiers),
    [chapter, adventureModifiers],
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ClimbingEngine | null>(null);
  const steerDirRef = useRef<-1 | 0 | 1>(0);
  const jumpBtnHeldRef = useRef(false);

  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<ClimbingHudSnapshot | null>(null);
  const [regionBanner, setRegionBanner] = useState<string | null>(null);
  const lastRegionRef = useRef(0);

  const [steerActive, setSteerActive] = useState(false);
  const [muted, setMuted] = useState(() => gameAudio.getSettings().muted);

  const showTutorial = Boolean(
    activeRun && (!activeRun.tutorialFlags.climbDone || adventureClimbTutorialReplay)
  );
  const [tutStep, setTutStep] = useState<ClimbTutorialStep>('MOVE');

  const modeSpec = getClimbModeSpec(adventureClimbMode);
  const finished = Boolean(adventureClimbResult);
  const runId = activeRun?.runId ?? null;
  const shouldPauseEngine = paused || finished;

  const syncPointerControls = useCallback(() => {
    const engine = engineRef.current;
    const dir = steerDirRef.current;
    const left = dir === -1;
    const right = dir === 1;
    const jump = jumpBtnHeldRef.current;

    engine?.setControlInput('left', left);
    engine?.setControlInput('right', right);
    engine?.setControlInput('jump', jump);

    setSteerActive(left || right);
  }, []);

  // Sync engine pause state
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (shouldPauseEngine) {
      steerDirRef.current = 0;
      jumpBtnHeldRef.current = false;

      setSteerActive(false);
      engine.setControlInput('left', false);
      engine.setControlInput('right', false);
      engine.setControlInput('jump', false);
      engine.setTiltInput(0);
      engine.pause();
    } else {
      engine.resume();
    }
  }, [shouldPauseEngine]);

  // Reset tutorial step when tutorial starts/replays
  useEffect(() => {
    if (showTutorial) {
      setTutStep('MOVE');
    }
  }, [showTutorial]);

  // Mount ClimbingEngine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const run = useGameStore.getState().adventureProgress.activeRun;
    const engine = new ClimbingEngine({
      canvas,
      level,
      mode: useGameStore.getState().adventureClimbMode,
      ghost: useGameStore.getState().adventureLoadGhost(chapterId),
      riseSpeedMult: modifierEffects(useGameStore.getState().adventureModifiers).riseSpeedMult,
      coinMult: modifierEffects(useGameStore.getState().adventureModifiers).coinMult,
      visitedPlatformIds: run?.checkpoint.claimedPlatformIds ?? [],
      restorePos: run ? { x: run.checkpoint.playerX, y: run.checkpoint.playerY } : null,
      tbotSpriteUrl: '/game/adventure/tbot.webp',
      callbacks: {
        onHudSnapshot: (snap) => {
          setHud(snap);
          if (snap.regionIndex > lastRegionRef.current) {
            lastRegionRef.current = snap.regionIndex;
            setRegionBanner(snap.regionName);
            window.setTimeout(() => setRegionBanner(null), 2200);
          }
        },
        onCoinsEarned: (_amount, newlyVisitedPlatformIds) => {
          const snap = engine.getSnapshot();
          const lastPid =
            newlyVisitedPlatformIds[newlyVisitedPlatformIds.length - 1] ??
            useGameStore.getState().adventureProgress.activeRun?.checkpoint.lastSafePlatformId ??
            level.platforms[0]?.id ??
            'p0';
          adventureRecordClimbCoins(newlyVisitedPlatformIds, {
            platformId: lastPid,
            x: snap.lastSafePos.x,
            y: snap.lastSafePos.y,
            height: snap.bestHeightPx,
          });
        },
        onSummitReached: () => {
          const snap = engine.getSnapshot();
          engine.pause();
          void adventureFinishClimb({
            heightPx: snap.bestHeightPx,
            timeMs: snap.elapsedMs,
            reachedSummit: true,
            ghost: engine.getGhostRecording(chapterId, true),
          });
        },
        onDeath: (snap) => {
          void adventureFinishClimb({
            heightPx: snap.bestHeightPx,
            timeMs: snap.elapsedMs,
            reachedSummit: false,
            ghost: engine.getGhostRecording(chapterId, false),
          });
        },
        onAutoPause: () => {
          setPaused(true);
        },
      },
    });

    engineRef.current = engine;
    setHud(engine.getSnapshot());

    return () => {
      steerDirRef.current = 0;
      jumpBtnHeldRef.current = false;
      engine.destroy();
      engineRef.current = null;
    };
  }, [level, runId, adventureRecordClimbCoins, adventureFinishClimb]);

  // DeviceOrientation tilt steering (guarded for desktop / unsupported browsers)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      return;
    }
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (shouldPauseEngine) {
        engineRef.current?.setTiltInput(0);
        return;
      }
      const gamma = e.gamma;
      if (typeof gamma !== 'number' || Number.isNaN(gamma)) return;
      const dir: -1 | 0 | 1 = gamma < -8 ? -1 : gamma > 8 ? 1 : 0;
      engineRef.current?.setTiltInput(dir);
    };
    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      engineRef.current?.setTiltInput(0);
    };
  }, [shouldPauseEngine]);

  // Advance interactive Climb Tutorial based on actual player actions
  useEffect(() => {
    if (!showTutorial || !hud) return;
    if (tutStep === 'MOVE' && (hud.animState === 'WALK' || steerActive)) {
      setTutStep('JUMP');
    } else if (tutStep === 'JUMP' && hud.animState === 'ASCEND') {
      setTutStep('COMBO');
    }
  }, [showTutorial, tutStep, hud, steerActive]);

  const handleToggleMusic = () => {
    gameAudio.unlockOnGesture();
    const nextMuted = !gameAudio.getSettings().muted;
    gameAudio.updateSettings({ muted: nextMuted });
    setMuted(nextMuted);
  };

  const handleJumpHoldChange = useCallback((held: boolean) => {
    jumpBtnHeldRef.current = held;
    syncPointerControls();
  }, [syncPointerControls]);

  const handleSteerChange = useCallback((dir: -1 | 0 | 1) => {
    steerDirRef.current = dir;
    syncPointerControls();
  }, [syncPointerControls]);

  const handleCancelJump = useCallback(() => {
    jumpBtnHeldRef.current = false;
    engineRef.current?.cancelJumpCharge();
    syncPointerControls();
  }, [syncPointerControls]);

  const progressPct = hud ? Math.round(hud.progressRatio * 100) : 0;

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-slate-950" data-testid="climbing-screen">
      {/* Compact top HUD strip */}
      <div className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/95 px-3 py-1.5" data-testid="climb-hud-bar">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-extrabold text-white sm:text-base" data-testid="climb-height">
              ↑ {pxToMeters(hud?.heightPx ?? 0)} m
            </span>
            <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
              Kỷ lục {pxToMeters(Math.max(adventureBestHeightByMode[adventureClimbMode] ?? 0, hud?.bestHeightPx ?? 0))} m
            </span>
            <span
              className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200"
              data-testid="climb-mode-chip"
            >
              {modeSpec.name}
            </span>
            {hud?.nearSpikes && !finished && !paused && (
              <span
                role="status"
                data-testid="climb-spike-warning"
                className="shrink-0 animate-pulse rounded bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-extrabold text-white"
              >
                ⚠ Gai gần!
              </span>
            )}
          </div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-amber-400 transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <GameFullscreenButton />
          <button
            type="button"
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            data-testid="climb-music-btn"
            onClick={handleToggleMusic}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-2 text-xs font-extrabold text-amber-200"
          >
            {muted ? '🔇' : '🔊'}
          </button>

          <button
            type="button"
            aria-label="Tạm dừng"
            data-testid="climb-pause-btn"
            onClick={() => setPaused(true)}
            className="flex min-h-[40px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-xs font-extrabold text-slate-100"
          >
            Ⅱ
          </button>
        </div>
      </div>

      {/* Full-bleed Canvas 2D Climbing World */}
      <div
        className="relative min-h-0 w-full flex-1 overflow-hidden touch-none select-none"
        data-testid="climb-viewport"
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          aria-label="Khu vực leo tháp TaekLink"
        />

        {/* Single-thumb center Jump + Swipe-to-Aim/Move Control */}
        {!finished && !paused && (
          <JumpControl
            highlighted={showTutorial && tutStep === 'JUMP'}
            onHoldChange={handleJumpHoldChange}
            onSteerChange={handleSteerChange}
            onCancel={handleCancelJump}
          />
        )}

        {regionBanner && !finished && !paused && (
          <div
            role="status"
            data-testid="climb-region-banner"
            className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border border-amber-300/60 bg-slate-950/85 px-4 py-1 text-xs font-extrabold tracking-wide text-amber-200"
          >
            Khu vực: {regionBanner}
          </div>
        )}

        {/* Interactive Spotlight Climb Tutorial */}
        {showTutorial && !paused && !finished && (
          <ClimbTutorialOverlay
            step={tutStep}
            onComplete={adventureCompleteClimbTutorial}
            onSkip={adventureCompleteClimbTutorial}
          />
        )}

        {/* Result overlay (death on spikes or summit reached) */}
        {adventureClimbResult && (
          <ClimbResultOverlay
            result={adventureClimbResult}
            busy={adventureSyncing}
            onRetry={() => void adventureStartOrContinueRun(adventureClimbResult.chapterId, true)}
            onExitToLobby={adventureAbandonRunToLobby}
          />
        )}

        {/* Pause Overlay */}
        {paused && !finished && (
          <PauseOverlay
            title={`Chương ${chapter.order} · ${chapter.name}`}
            subtitle={`Độ cao hiện tại: ${pxToMeters(hud?.heightPx ?? 0)} / ${pxToMeters(hud?.gateHeightPx ?? 0)} m`}
            onResume={() => setPaused(false)}
            onReplayTutorial={() => {
              setPaused(false);
              adventureReplayClimbTutorial();
            }}
            replayLabel="Xem lại hướng dẫn nhảy"
            onExitToLobby={adventureAbandonRunToLobby}
          />
        )}
      </div>
    </div>
  );
}
