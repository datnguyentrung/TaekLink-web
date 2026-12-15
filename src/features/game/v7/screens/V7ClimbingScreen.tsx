import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gameAudio } from '../../audio/GameAudioDirector';
import { GameFullscreenButton } from '../../ui/GameFullscreenButton';
import { useGameStore } from '../../state/useGameStore';
import { getChapterDefinition } from '../catalog/chapters';
import { ClimbingEngine, type ClimbingHudSnapshot } from '../climbing/ClimbingEngine';
import { chapterToClimbLevel } from '../climbing/physics';
import {
  V7ClimbTutorialOverlay,
  type ClimbTutorialStep,
} from '../components/V7ClimbTutorialOverlay';
import { V7PauseOverlay } from '../components/V7PauseOverlay';
import { V7JumpControl } from '../components/V7JumpControl';
import { V7UpgradeModal } from '../components/V7UpgradeModal';

interface TrackedPointer {
  startY: number;
  mode: 'left' | 'right' | 'jump';
}

export function V7ClimbingScreen() {
  const {
    v7Progress,
    v7SelectedChapterId,
    v7ClimbTutorialReplay,
    v7CompleteClimbTutorial,
    v7RecordClimbCoins,
    v7TriggerClimbSeal,
    v7SelectUpgradeOption,
    v7EnterBossGate,
    v7AbandonRunToLobby,
    v7ReplayClimbTutorial,
  } = useGameStore();

  const activeRun = v7Progress.activeRun;
  const chapterId = activeRun?.chapterId ?? v7SelectedChapterId;
  const chapter = useMemo(() => getChapterDefinition(chapterId), [chapterId]);
  const level = useMemo(() => chapterToClimbLevel(chapter), [chapter]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ClimbingEngine | null>(null);
  const canvasPointersRef = useRef<Map<number, TrackedPointer>>(new Map());
  const jumpBtnHeldRef = useRef(false);

  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<ClimbingHudSnapshot | null>(null);

  const [steerActive, setSteerActive] = useState(false);
  const [muted, setMuted] = useState(() => gameAudio.getSettings().muted);

  const showTutorial = Boolean(
    activeRun && (!activeRun.tutorialFlags.climbDone || v7ClimbTutorialReplay)
  );
  const [tutStep, setTutStep] = useState<ClimbTutorialStep>('MOVE');

  const pendingOffer = activeRun?.pendingOffer ?? null;
  const shouldPauseEngine = paused || Boolean(pendingOffer);

  const syncPointerControls = useCallback(() => {
    const engine = engineRef.current;
    let left = false;
    let right = false;
    let jump = jumpBtnHeldRef.current;

    for (const entry of canvasPointersRef.current.values()) {
      if (entry.mode === 'left') left = true;
      else if (entry.mode === 'right') right = true;
      else if (entry.mode === 'jump') jump = true;
    }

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
      canvasPointersRef.current.clear();
      jumpBtnHeldRef.current = false;

      setSteerActive(false);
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

    const run = useGameStore.getState().v7Progress.activeRun;
    const engine = new ClimbingEngine({
      canvas,
      level,
      climbRecoverMult: run?.statSnapshot.climbRecoverMult ?? 1,
      visitedPlatformIds: run?.checkpoint.claimedPlatformIds ?? [],
      collectedSealIds: run?.checkpoint.collectedSealIds ?? [],
      restorePos: run ? { x: run.checkpoint.playerX, y: run.checkpoint.playerY } : null,
      tbotSpriteUrl: '/game/v7/tbot.webp',
      callbacks: {
        onHudSnapshot: (snap) => {
          setHud(snap);
        },
        onCoinsEarned: (_amount, newlyVisitedPlatformIds) => {
          const snap = engine.getSnapshot();
          const lastPid =
            newlyVisitedPlatformIds[newlyVisitedPlatformIds.length - 1] ??
            useGameStore.getState().v7Progress.activeRun?.checkpoint.lastSafePlatformId ??
            level.platforms[0]?.id ??
            'p0';
          v7RecordClimbCoins(newlyVisitedPlatformIds, {
            platformId: lastPid,
            x: snap.lastSafePos.x,
            y: snap.lastSafePos.y,
            height: snap.bestHeightPx,
          });
        },
        onSealCollected: (sealId) => {
          v7TriggerClimbSeal(sealId);
        },
        onBossGatePrompt: (atGate) => {
          if (atGate && !useGameStore.getState().v7Progress.activeRun?.pendingOffer) {
            v7EnterBossGate();
          }
        },
        onAutoPause: () => {
          setPaused(true);
        },
      },
    });

    engineRef.current = engine;
    setHud(engine.getSnapshot());

    return () => {
      canvasPointersRef.current.clear();
      jumpBtnHeldRef.current = false;
      engine.destroy();
      engineRef.current = null;
    };
  }, [level, v7RecordClimbCoins, v7TriggerClimbSeal]);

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

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (shouldPauseEngine) return;
    if (e.target !== canvasRef.current && e.target !== e.currentTarget) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const mode: 'left' | 'right' = relX < rect.width / 2 ? 'left' : 'right';

    canvasPointersRef.current.set(e.pointerId, { startY: e.clientY, mode });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture errors
    }
    syncPointerControls();
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const entry = canvasPointersRef.current.get(e.pointerId);
    if (!entry || entry.mode === 'jump') return;
    if (e.clientY - entry.startY > 18) {
      entry.mode = 'jump';
      syncPointerControls();
    }
  };

  const handleCanvasPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canvasPointersRef.current.has(e.pointerId)) return;
    canvasPointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    syncPointerControls();
  };

  const handleJumpHoldChange = useCallback((held: boolean) => {
    jumpBtnHeldRef.current = held;
    syncPointerControls();
  }, [syncPointerControls]);

  const handleCancelJump = useCallback(() => {
    jumpBtnHeldRef.current = false;
    engineRef.current?.cancelJumpCharge();
    syncPointerControls();
  }, [syncPointerControls]);

  const progressPct = hud ? Math.round(hud.progressRatio * 100) : 0;

  return (
    <div className="v7-stage-wrap" data-testid="v7-climbing-screen">
      {/* Compact Top Climbing HUD */}
      <div className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/90 px-3 py-1.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 text-xs font-extrabold text-amber-200">
              Chương {chapter.order} · {chapter.name}
            </span>
            <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
              {progressPct}%
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-amber-400 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <GameFullscreenButton />
          <button
            type="button"
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            data-testid="v7-climb-music-btn"
            onClick={handleToggleMusic}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-2 text-xs font-extrabold text-amber-200"
          >
            {muted ? '🔇' : '🔊'}
          </button>

          <button
            type="button"
            aria-label="Tạm dừng"
            data-testid="v7-climb-pause-btn"
            onClick={() => setPaused(true)}
            className="flex min-h-[40px] min-w-[52px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-extrabold text-slate-100"
          >
            Ⅱ
          </button>
        </div>
      </div>

      {/* Full-bleed Canvas 2D Climbing World */}
      <div
        className="v7-canvas-area touch-none select-none"
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerEnd}
        onPointerCancel={handleCanvasPointerEnd}
        onLostPointerCapture={handleCanvasPointerEnd}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas
          ref={canvasRef}
          className="v7-canvas"
          aria-label="Khu vực leo tháp TaekLink"
        />

        {/* Minimalist Floating Jump Icon Button */}
        {!pendingOffer && !paused && (
          <V7JumpControl
            highlighted={showTutorial && tutStep === 'JUMP'}
            onHoldChange={handleJumpHoldChange}
            onCancel={handleCancelJump}
          />
        )}

        {/* Boss Gate Prompt Banner */}
        {hud?.atBossGate && !pendingOffer && !paused && (
          <div className="absolute inset-x-3 bottom-20 z-20 rounded-2xl border border-amber-400 bg-slate-950/95 p-3 text-center shadow-2xl">
            <div className="text-xs font-extrabold text-amber-300">
              ĐÃ TỚI ĐỈNH THÁP!
            </div>
            <p className="mt-0.5 text-[11px] text-slate-200">
              Cổng Boss {chapter.boss.name} đang mở trước mặt.
            </p>
            <button
              type="button"
              data-testid="v7-enter-boss-gate-btn"
              onClick={v7EnterBossGate}
              className="rpg-btn-primary mt-2 min-h-[44px] w-full text-sm font-extrabold"
            >
              Vào Cổng Boss
            </button>
          </div>
        )}

        {/* Interactive Spotlight Climb Tutorial */}
        {showTutorial && !paused && !pendingOffer && (
          <V7ClimbTutorialOverlay
            step={tutStep}
            onComplete={v7CompleteClimbTutorial}
            onSkip={v7CompleteClimbTutorial}
          />
        )}

        {/* Upgrade Seal Modal */}
        {pendingOffer && activeRun && (
          <V7UpgradeModal
            offer={pendingOffer}
            build={activeRun.activeBuild}
            onSelect={v7SelectUpgradeOption}
          />
        )}

        {/* Pause Overlay */}
        {paused && !pendingOffer && (
          <V7PauseOverlay
            title={`Chương ${chapter.order} · ${chapter.name}`}
            subtitle={`Độ cao hiện tại: ${hud?.heightPx ?? 0} / ${hud?.gateHeightPx ?? 0} px`}
            onResume={() => setPaused(false)}
            onReplayTutorial={() => {
              setPaused(false);
              v7ReplayClimbTutorial();
            }}
            replayLabel="Xem lại hướng dẫn nhảy"
            onExitToLobby={v7AbandonRunToLobby}
          />
        )}
      </div>
    </div>
  );
}
