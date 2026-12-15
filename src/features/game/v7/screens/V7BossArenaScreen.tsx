import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '../../state/useGameStore';
import { BossEngine } from '../boss/BossEngine';
import type { BossHudSnapshot, UltimateCastRecord } from '../boss/BossSimulation';
import { getChapterDefinition } from '../catalog/chapters';
import { TECHNIQUE_CATALOG } from '../catalog/skills';
import { getUltimateSpec } from '../catalog/ultimates';
import { V7PauseOverlay } from '../components/V7PauseOverlay';
import { V7UpgradeModal } from '../components/V7UpgradeModal';
import type { TechniqueId } from '../contracts/v7.types';

export function V7BossArenaScreen() {
  const {
    v7Progress,
    v7SelectedChapterId,
    v7BossPracticeReplay,
    v7VictoryInfo,
    v7CompleteBossPractice,
    v7ReplayBossPractice,
    v7TriggerBossLoot,
    v7SelectUpgradeOption,
    v7ResolveBossDefeat,
    v7ResolveBossVictory,
    v7StartBossAttempt,
    v7StartOrContinueRun,
    v7AbandonRunToLobby,
    navigate,
  } = useGameStore();

  const activeRun = v7Progress.activeRun;
  const chapterId = activeRun?.chapterId ?? v7VictoryInfo?.chapterId ?? v7SelectedChapterId;
  const chapter = useMemo(() => getChapterDefinition(chapterId), [chapterId]);
  const ultSpec = useMemo(
    () => getUltimateSpec(v7Progress.equippedUltimateId),
    [v7Progress.equippedUltimateId]
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BossEngine | null>(null);
  const cgTimerRef = useRef<number | null>(null);
  const resolvedCastIdRef = useRef<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [hud, setHud] = useState<BossHudSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  const [outcome, setOutcome] = useState<'victory' | 'defeat' | null>(null);
  const [activeCast, setActiveCast] = useState<UltimateCastRecord | null>(null);
  const [showRanges, setShowRanges] = useState(true);

  const practiceQueue = useMemo<TechniqueId[]>(() => {
    const techs = activeRun?.climbingBuild.techniques ?? ['tolo'];
    const specials = techs.filter((id) => id !== 'tolo' && id !== 'shot');
    return specials.length > 0 ? specials : ['tolo'];
  }, [activeRun?.climbingBuild.techniques]);

  const shouldPractice = Boolean(
    activeRun && (!activeRun.tutorialFlags.bossPracticeDone || v7BossPracticeReplay)
  );
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [inPractice, setInPractice] = useState(shouldPractice);

  const pendingOffer = activeRun?.pendingOffer ?? null;

  const clearCgTimer = useCallback(() => {
    if (cgTimerRef.current !== null) {
      window.clearTimeout(cgTimerRef.current);
      cgTimerRef.current = null;
    }
  }, []);

  const resolveCgIdempotent = useCallback(
    (castId: string) => {
      if (resolvedCastIdRef.current === castId) return;
      resolvedCastIdRef.current = castId;
      clearCgTimer();
      if (videoRef.current) {
        try {
          videoRef.current.pause();
        } catch {
          // Ignore
        }
      }
      setActiveCast(null);
      engineRef.current?.resolveUltimate(castId);
    },
    [clearCgTimer]
  );

  // Sync pendingOffer pause
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (pendingOffer || paused || activeCast || outcome) {
      engine.pause();
    } else {
      engine.resume();
    }
  }, [pendingOffer, paused, activeCast, outcome]);

  // Sync activeBuild when Boss Loot upgrade is applied
  useEffect(() => {
    if (activeRun?.activeBuild && engineRef.current) {
      engineRef.current.syncBuild(activeRun.activeBuild);
    }
  }, [activeRun?.activeBuild]);

  // Mount BossEngine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const run = useGameStore.getState().v7Progress.activeRun;
    if (!run) return;

    const engine = new BossEngine({
      canvas,
      boss: chapter.boss,
      build: run.activeBuild,
      stats: run.statSnapshot,
      ultimateId: run.equippedUltimateId,
      seed: run.seed,
      claimedLootThresholds: run.bossLootClaimedThresholds,
      spriteUrl: '/game/v7/tbot.webp',
      callbacks: {
        onHudSnapshot: (snap) => {
          setHud(snap);
        },
        onLootPicked: (threshold) => {
          v7TriggerBossLoot(threshold);
        },
        onPracticeSkillComplete: () => {
          setPracticeIdx((prev) => {
            const next = prev + 1;
            if (next < practiceQueue.length) {
              engine.startPractice(practiceQueue[next], next, practiceQueue.length);
              return next;
            }
            v7CompleteBossPractice();
            setInPractice(false);
            engine.beginCombat();
            return prev;
          });
        },
        onUltimateCast: (cast) => {
          resolvedCastIdRef.current = null;
          setActiveCast(cast);
        },
        onOutcome: (res) => {
          setOutcome(res);
          if (res === 'victory') {
            v7ResolveBossVictory();
          } else {
            v7ResolveBossDefeat();
          }
        },
        onAutoPause: () => {
          setPaused(true);
        },
      },
    });

    engineRef.current = engine;
    if (shouldPractice) {
      setInPractice(true);
      setPracticeIdx(0);
      engine.startPractice(practiceQueue[0], 0, practiceQueue.length);
    } else {
      setInPractice(false);
      engine.beginCombat();
    }

    return () => {
      clearCgTimer();
      engine.destroy();
      engineRef.current = null;
    };
    // Only remount when chapter or attemptId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter.id, activeRun?.bossAttemptId]);

  // Start CG timeout & video playback whenever activeCast becomes non-null
  useEffect(() => {
    if (!activeCast) return;
    const castId = activeCast.castId;
    clearCgTimer();
    cgTimerRef.current = window.setTimeout(
      () => resolveCgIdempotent(castId),
      Math.max(ultSpec.durationMs + 700, 3000)
    );
    const vid = videoRef.current;
    if (vid) {
      vid.currentTime = 0;
      const playPromise = vid.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay blocked or media unavailable; fallback timer will resolve
        });
      }
    }
    return () => clearCgTimer();
  }, [activeCast, ultSpec.durationMs, clearCgTimer, resolveCgIdempotent]);

  const handleSkipPractice = () => {
    v7CompleteBossPractice();
    setInPractice(false);
    engineRef.current?.beginCombat();
  };

  const handleRetry = () => {
    setOutcome(null);
    setPaused(false);
    v7StartBossAttempt();
    const freshRun = useGameStore.getState().v7Progress.activeRun;
    if (freshRun && engineRef.current) {
      engineRef.current.resetForRetry(freshRun.climbingBuild, freshRun.seed);
      engineRef.current.beginCombat();
    }
  };

  const handleToggleRanges = () => {
    const next = !showRanges;
    setShowRanges(next);
    engineRef.current?.setShowRangeNumbers(next);
  };

  const showUltButton = Boolean(
    hud && hud.mode === 'combat' && hud.ki >= ultSpec.kiCost && !activeCast && !outcome
  );

  return (
    <div className="v7-stage-wrap" data-testid="v7-boss-arena-screen">
      {/* Compact Top Arena Bar */}
      <div className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/90 px-3 py-1.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs font-extrabold text-amber-200">
            <span className="truncate">{chapter.boss.name}</span>
            {inPractice && (
              <span className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                Tập kỹ thuật
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleRanges}
            className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 px-2 text-[10px] font-bold text-slate-300"
          >
            {showRanges ? 'Ẩn tầm' : 'Hiện tầm'}
          </button>
          <button
            type="button"
            aria-label="Tạm dừng"
            data-testid="v7-boss-pause-btn"
            onClick={() => setPaused(true)}
            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-xs font-extrabold text-slate-100"
          >
            Ⅱ
          </button>
        </div>
      </div>

      {/* Arena Canvas Container */}
      <div className="v7-canvas-area flex items-center justify-center bg-slate-950">
        <canvas
          ref={canvasRef}
          className="v7-canvas"
          style={{ maxWidth: 420, maxHeight: '100%', objectFit: 'contain' }}
          aria-label="Phòng đấu Boss TaekLink"
        />

        {/* Practice FTUE Banner */}
        {inPractice && !paused && !outcome && (
          <div
            className="pointer-events-none absolute inset-x-3 top-2 z-20 flex items-center justify-between gap-2 rounded-xl border border-sky-400/60 bg-slate-950/90 px-3 py-2"
            data-testid="v7-boss-practice-banner"
          >
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-extrabold text-sky-300">
                THỰC HÀNH ({practiceIdx + 1}/{practiceQueue.length})
              </div>
              <div className="truncate text-xs font-bold text-white">
                Kéo vào vòng sáng rồi thả tay: {TECHNIQUE_CATALOG[practiceQueue[practiceIdx]]?.name}
              </div>
            </div>
            <button
              type="button"
              data-testid="v7-boss-practice-skip"
              onClick={handleSkipPractice}
              className="pointer-events-auto min-h-[34px] shrink-0 rounded-lg bg-slate-800 px-2.5 text-[11px] font-bold text-slate-200"
            >
              Bỏ qua
            </button>
          </div>
        )}

        {/* Ultimate Button (hidden until KI >= 100) */}
        {showUltButton && (
          <button
            type="button"
            data-testid="v7-ultimate-btn"
            onClick={() => {
              if (hud?.ultimateReady) {
                engineRef.current?.castUltimate();
              }
            }}
            className={`v7-ult-btn ${hud?.ultimateReady ? '' : 'v7-ult-btn--blocked'}`}
            title={hud?.ultimateReason ?? ultSpec.name}
          >
            <span>✦</span>
            <span>{ultSpec.name}</span>
            {!hud?.ultimateReady && hud?.ultimateReason && (
              <span className="mt-0.5 text-[8px] font-semibold text-amber-200">
                {hud.ultimateReason}
              </span>
            )}
          </button>
        )}

        {/* Ultimate CG Video Overlay */}
        {activeCast && (
          <div className="v7-cg-overlay" data-testid="v7-cg-overlay">
            <video
              ref={videoRef}
              src={ultSpec.videoUrl}
              playsInline
              muted
              autoPlay
              preload="auto"
              onEnded={() => resolveCgIdempotent(activeCast.castId)}
              onError={() => resolveCgIdempotent(activeCast.castId)}
              className="h-full w-full object-contain"
            />
            <button
              type="button"
              data-testid="v7-cg-skip-btn"
              onClick={() => resolveCgIdempotent(activeCast.castId)}
              className="absolute right-3 top-3 min-h-[36px] rounded-xl border border-slate-600 bg-slate-900/85 px-3 text-xs font-bold text-amber-200"
            >
              Bỏ qua ›
            </button>
          </div>
        )}

        {/* Boss Loot Upgrade Modal */}
        {pendingOffer && activeRun && (
          <V7UpgradeModal
            offer={pendingOffer}
            build={activeRun.activeBuild}
            onSelect={v7SelectUpgradeOption}
          />
        )}

        {/* Pause Overlay */}
        {paused && !pendingOffer && !outcome && !activeCast && (
          <V7PauseOverlay
            title={chapter.boss.name}
            subtitle={`HP Boss: ${hud?.bossHp ?? 0}/${hud?.bossMaxHp ?? chapter.boss.maxHp}`}
            onResume={() => setPaused(false)}
            onReplayTutorial={() => {
              setPaused(false);
              v7ReplayBossPractice();
              setInPractice(true);
              setPracticeIdx(0);
              engineRef.current?.startPractice(practiceQueue[0], 0, practiceQueue.length);
            }}
            replayLabel="Tập lại kỹ thuật"
            onReturnToGate={() => {
              setPaused(false);
              navigate('V7_BOSS_GATE');
            }}
            onExitToLobby={v7AbandonRunToLobby}
          />
        )}

        {/* Victory / Defeat Result Modal */}
        {outcome && (
          <div className="v7-modal-backdrop" role="dialog" aria-modal="true">
            <div
              className="v7-modal-panel space-y-3 text-center"
              data-testid={outcome === 'victory' ? 'v7-victory-modal' : 'v7-defeat-modal'}
            >
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                {outcome === 'victory' ? 'HOÀN THÀNH CHƯƠNG' : 'CHƯA VƯỢT QUA'}
              </div>
              <h2 className="text-xl font-extrabold text-white">
                {outcome === 'victory' ? 'CHIẾN THẮNG!' : 'THẤT BẠI'}
              </h2>
              <p className="text-xs text-slate-300">
                {outcome === 'victory'
                  ? `Bạn đã đánh bại ${chapter.boss.name}!`
                  : `${chapter.boss.name} vẫn còn ${hud?.bossHp ?? 0} HP. Bộ kỹ năng leo tháp của bạn vẫn được giữ nguyên.`}
              </p>

              {outcome === 'victory' && v7VictoryInfo && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/50 p-2.5 text-xs font-bold text-emerald-200">
                  Phần thưởng: +{v7VictoryInfo.coins} Xu · +{v7VictoryInfo.exp} EXP
                </div>
              )}

              <div className="space-y-2 pt-1">
                {outcome === 'victory' ? (
                  <>
                    {v7VictoryInfo?.nextChapterId && (
                      <button
                        type="button"
                        data-testid="v7-next-chapter-btn"
                        onClick={() => v7StartOrContinueRun(v7VictoryInfo.nextChapterId!, true)}
                        className="rpg-btn-primary min-h-[44px] w-full text-sm font-extrabold"
                      >
                        Tiếp tục Chương kế
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="v7-victory-lobby-btn"
                      onClick={v7AbandonRunToLobby}
                      className="rpg-btn-secondary min-h-[44px] w-full text-xs font-bold text-slate-100"
                    >
                      Về Võ Đường
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="v7-retry-boss-btn"
                      onClick={handleRetry}
                      className="rpg-btn-primary min-h-[44px] w-full text-sm font-extrabold"
                    >
                      Thử lại ngay
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('V7_BOSS_GATE')}
                      className="rpg-btn-secondary min-h-[44px] w-full text-xs font-bold text-amber-200"
                    >
                      Đổi Tuyệt kỹ tại Cổng
                    </button>
                    <button
                      type="button"
                      onClick={v7AbandonRunToLobby}
                      className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-300"
                    >
                      Về Võ Đường
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Hint */}
      <div className="shrink-0 bg-slate-950 py-1 text-center text-[10px] text-slate-400">
        Kéo vùng trống để di chuyển · Thả tay đứng yên tự ra đòn · WASD / Phím mũi tên · Space: Tuyệt kỹ
      </div>
    </div>
  );
}
