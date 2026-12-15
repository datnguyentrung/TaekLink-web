import { useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '../../state/useGameStore';
import { getChapterDefinition } from '../catalog/chapters';
import { ClimbingEngine, type ClimbingHudSnapshot } from '../climbing/ClimbingEngine';
import { chapterToClimbLevel } from '../climbing/physics';
import {
  V7ClimbTutorialOverlay,
  type ClimbTutorialStep,
} from '../components/V7ClimbTutorialOverlay';
import { V7PauseOverlay } from '../components/V7PauseOverlay';
import { V7UpgradeModal } from '../components/V7UpgradeModal';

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

  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<ClimbingHudSnapshot | null>(null);
  const [heldBtns, setHeldBtns] = useState({ left: false, right: false, jump: false });

  const showTutorial = Boolean(
    activeRun && (!activeRun.tutorialFlags.climbDone || v7ClimbTutorialReplay)
  );
  const [tutStep, setTutStep] = useState<ClimbTutorialStep>('MOVE');

  const pendingOffer = activeRun?.pendingOffer ?? null;
  const shouldPauseEngine = paused || Boolean(pendingOffer);

  // Sync engine pause state
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (shouldPauseEngine) {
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
        onAutoPause: () => {
          setPaused(true);
        },
      },
    });

    engineRef.current = engine;
    setHud(engine.getSnapshot());

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [level, v7RecordClimbCoins, v7TriggerClimbSeal]);

  // Advance interactive Climb Tutorial based on actual player actions
  useEffect(() => {
    if (!showTutorial || !hud) return;
    if (tutStep === 'MOVE' && (hud.animState === 'WALK' || heldBtns.left || heldBtns.right)) {
      setTutStep('JUMP');
    } else if (tutStep === 'JUMP' && hud.animState === 'ASCEND') {
      setTutStep('COMBO');
    }
  }, [showTutorial, tutStep, hud, heldBtns.left, heldBtns.right]);

  const handleControlPointer = (
    control: 'left' | 'right' | 'jump',
    pressed: boolean,
    e?: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e) {
      if (pressed) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors on synthetic events
        }
      } else {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
      }
    }
    engineRef.current?.setControlInput(control, pressed);
    setHeldBtns((prev) => (prev[control] === pressed ? prev : { ...prev, [control]: pressed }));
  };

  const progressPct = hud ? Math.round(hud.progressRatio * 100) : 0;

  return (
    <div className="v7-stage-wrap" data-testid="v7-climbing-screen">
      {/* Compact Top Climbing HUD */}
      <div className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/90 px-3 py-1.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-xs font-extrabold text-amber-200">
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

        <button
          type="button"
          aria-label="Tạm dừng"
          data-testid="v7-climb-pause-btn"
          onClick={() => setPaused(true)}
          className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-xs font-extrabold text-slate-100"
        >
          Ⅱ
        </button>
      </div>

      {/* Canvas 2D Climbing World */}
      <div className="v7-canvas-area">
        <canvas
          ref={canvasRef}
          className="v7-canvas"
          aria-label="Khu vực leo tháp TaekLink"
        />

        {/* Boss Gate Prompt Banner */}
        {hud?.atBossGate && !pendingOffer && !paused && (
          <div className="absolute inset-x-3 bottom-3 z-20 rounded-2xl border border-amber-400 bg-slate-950/95 p-3 text-center shadow-2xl">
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

      {/* 3 Bottom Controls: Left / Jump / Right */}
      <div className="v7-climb-controls">
        <button
          type="button"
          data-testid="v7-ctrl-left"
          aria-label="Di chuyển trái"
          className={`v7-climb-btn ${heldBtns.left ? 'v7-climb-btn--active' : ''} ${
            showTutorial && tutStep === 'MOVE' ? 'v7-spotlight-ring' : ''
          }`}
          onPointerDown={(e) => handleControlPointer('left', true, e)}
          onPointerUp={(e) => handleControlPointer('left', false, e)}
          onPointerCancel={(e) => handleControlPointer('left', false, e)}
          onLostPointerCapture={(e) => handleControlPointer('left', false, e)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className="text-base">◀</span>
          <span className="text-[11px]">Trái</span>
        </button>

        <button
          type="button"
          data-testid="v7-ctrl-jump"
          aria-label="Giữ để tích lực và nhả để nhảy"
          className={`v7-climb-btn v7-climb-btn--jump ${heldBtns.jump ? 'v7-climb-btn--active' : ''} ${
            showTutorial && tutStep === 'JUMP' ? 'v7-spotlight-ring' : ''
          }`}
          onPointerDown={(e) => handleControlPointer('jump', true, e)}
          onPointerUp={(e) => handleControlPointer('jump', false, e)}
          onPointerCancel={(e) => handleControlPointer('jump', false, e)}
          onLostPointerCapture={(e) => handleControlPointer('jump', false, e)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className="text-base">▲</span>
          <span className="text-[11px]">
            {heldBtns.jump ? 'Đang tích KI...' : 'Giữ Nhảy'}
          </span>
        </button>

        <button
          type="button"
          data-testid="v7-ctrl-right"
          aria-label="Di chuyển phải"
          className={`v7-climb-btn ${heldBtns.right ? 'v7-climb-btn--active' : ''} ${
            showTutorial && tutStep === 'MOVE' ? 'v7-spotlight-ring' : ''
          }`}
          onPointerDown={(e) => handleControlPointer('right', true, e)}
          onPointerUp={(e) => handleControlPointer('right', false, e)}
          onPointerCancel={(e) => handleControlPointer('right', false, e)}
          onLostPointerCapture={(e) => handleControlPointer('right', false, e)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className="text-base">▶</span>
          <span className="text-[11px]">Phải</span>
        </button>
      </div>
    </div>
  );
}
