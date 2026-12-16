import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '../../state/useGameStore';
import { GameFullscreenButton } from '../../ui/GameFullscreenButton';
import { BossEngine } from '../boss/BossEngine';
import type { BossHudSnapshot, UltimateCastRecord } from '../boss/BossSimulation';
import { useBossPauseController } from '../boss/useBossPauseController';
import { getChapterDefinition } from '../catalog/chapters';
import { getBossSkillInfo } from '../catalog/skill-info';
import { TECHNIQUE_CATALOG } from '../catalog/skills';
import { getUltimateSpec } from '../catalog/ultimates';
import { CombatSkillHud } from '../components/CombatSkillHud';
import { CountdownOverlay } from '../components/CountdownOverlay';
import { PauseOverlay } from '../components/PauseOverlay';
import { SkillInfoModal } from '../components/SkillInfoModal';
import { UltimateCutIn } from '../components/UltimateCutIn';
import { UltimateRadialButton } from '../components/UltimateRadialButton';
import { UpgradeModal } from '../components/UpgradeModal';
import { VictorySequence } from '../components/VictorySequence';
import type { TechniqueId } from '../contracts/adventure.types';
import { loadCachedImage } from '../runtime/lifecycle';

export function BossArenaScreen() {
  const {
    profile,
    adventureProgress,
    adventureSelectedChapterId,
    adventureBossPracticeReplay,
    adventureVictoryInfo,
    adventureCompleteBossPractice,
    adventureReplayBossPractice,
    adventureTriggerBossLoot,
    adventureSelectUpgradeOption,
    adventureResolveBossDefeat,
    adventureResolveBossVictory,
    adventureStartBossAttempt,
    adventureStartOrContinueRun,
    adventureAbandonRunToLobby,
    navigate,
  } = useGameStore();

  const activeRun = adventureProgress.activeRun;
  const chapterId = activeRun?.chapterId ?? adventureVictoryInfo?.chapterId ?? adventureSelectedChapterId;
  const chapter = useMemo(() => getChapterDefinition(chapterId), [chapterId]);
  const ultSpec = useMemo(
    () => getUltimateSpec(adventureProgress.equippedUltimateId),
    [adventureProgress.equippedUltimateId]
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BossEngine | null>(null);
  const resolvedCastIdRef = useRef<string | null>(null);
  const ultimateCastsRef = useRef<Array<{ castId: string; ultimateId: string; damage: number; clockSec: number }>>([]);
  const latestHudRef = useRef<BossHudSnapshot | null>(null);

  const [hud, setHud] = useState<BossHudSnapshot | null>(null);
  const [outcome, setOutcome] = useState<'victory' | 'defeat' | null>(null);
  const [activeCast, setActiveCast] = useState<UltimateCastRecord | null>(null);
  const [showRanges, setShowRanges] = useState(true);

  const practiceQueue = useMemo<TechniqueId[]>(() => {
    const techs = activeRun?.climbingBuild.techniques ?? ['tolo'];
    const specials = techs.filter((id) => id !== 'tolo' && id !== 'shot');
    return specials.length > 0 ? specials : ['tolo'];
  }, [activeRun?.climbingBuild.techniques]);

  const shouldPractice = Boolean(
    activeRun && (!activeRun.tutorialFlags.bossPracticeDone || adventureBossPracticeReplay)
  );
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [inPractice, setInPractice] = useState(shouldPractice);

  const pendingOffer = activeRun?.pendingOffer ?? null;

  const pauseFlow = useBossPauseController({
    engineRef,
    hasPendingOffer: Boolean(pendingOffer),
    hasActiveCast: Boolean(activeCast),
    hasOutcome: Boolean(outcome),
  });
  const pauseBlockedByOverlay = pauseFlow.phase.kind !== 'running';

  const inspectedSkillInfo = useMemo(() => {
    if (pauseFlow.phase.kind !== 'skill_info') return null;
    const skillId = pauseFlow.phase.skillId;
    const hudEntry = hud?.skillStates.find((entry) => entry.id === skillId) ?? null;
    return getBossSkillInfo(skillId, {
      build: activeRun?.activeBuild,
      stats: activeRun?.statSnapshot,
      hudEntry,
    });
  }, [pauseFlow.phase, hud?.skillStates, activeRun?.activeBuild, activeRun?.statSnapshot]);

  // Background preload for Victory rewards & next chapter so transitions are instant
  useEffect(() => {
    void loadCachedImage('/items/G_COIN.png');
    void loadCachedImage('/items/XP.png');
    void loadCachedImage('/game/adventure/tbot.webp');
    if (chapterId === 'ch1_dojo') {
      void loadCachedImage('/backgrounds/ch02/BG_CH02_FAR.png');
      void loadCachedImage('/backgrounds/ch02/BG_CH02_MID.png');
      void loadCachedImage('/backgrounds/ch02/BG_CH02_GROUND.png');
    } else if (chapterId === 'ch2_bamboo') {
      void loadCachedImage('/backgrounds/ch03/BG_CH03_FAR.png');
      void loadCachedImage('/backgrounds/ch03/BG_CH03_MID.png');
      void loadCachedImage('/backgrounds/ch03/BG_CH03_GROUND.png');
    }
  }, [chapterId]);

  const resolveCutInIdempotent = useCallback((castId: string) => {
    if (resolvedCastIdRef.current === castId) return;
    resolvedCastIdRef.current = castId;
    setActiveCast(null);
    engineRef.current?.resolveUltimate(castId);
  }, []);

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
    const run = useGameStore.getState().adventureProgress.activeRun;
    if (!run) return;

    const engine = new BossEngine({
      canvas,
      boss: chapter.boss,
      build: run.activeBuild,
      stats: run.statSnapshot,
      ultimateId: run.equippedUltimateId,
      seed: run.seed,
      claimedLootThresholds: run.bossLootClaimedThresholds,
      spriteUrl: '/game/adventure/tbot.webp',
      callbacks: {
        onHudSnapshot: (snap) => {
          latestHudRef.current = snap;
          setHud(snap);
        },
        onLootPicked: (threshold) => {
          adventureTriggerBossLoot(threshold);
        },
        onPracticeSkillComplete: () => {
          setPracticeIdx((prev) => {
            const next = prev + 1;
            if (next < practiceQueue.length) {
              engine.startPractice(practiceQueue[next], next, practiceQueue.length);
              return next;
            }
            adventureCompleteBossPractice();
            setInPractice(false);
            engine.beginCombat();
            return prev;
          });
        },
        onUltimateCast: (cast) => {
          resolvedCastIdRef.current = null;
          ultimateCastsRef.current.push({
            castId: cast.castId,
            ultimateId: cast.ultimateId,
            damage: cast.damage,
            clockSec: latestHudRef.current?.clockSec ?? 0,
          });
          setActiveCast(cast);
        },
        onOutcome: (res) => {
          setOutcome(res);
          const snap = latestHudRef.current;
          const telemetry = {
            clockSec: snap?.clockSec ?? 0,
            damageDone: snap?.damageDone ?? 0,
            ultimateCasts: [...ultimateCastsRef.current],
          };
          if (res === 'victory') {
            void adventureResolveBossVictory(telemetry);
          } else {
            void adventureResolveBossDefeat(telemetry);
          }
        },
        onAutoPause: () => {
          pauseFlow.handleAutoPause();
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
      engine.destroy();
      engineRef.current = null;
    };
    // Only remount when chapter or attemptId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter.id, activeRun?.bossAttemptId]);

  const handleSkipPractice = () => {
    adventureCompleteBossPractice();
    setInPractice(false);
    engineRef.current?.beginCombat();
  };

  const handleRetry = () => {
    setOutcome(null);
    ultimateCastsRef.current = [];
    pauseFlow.reset();
    void adventureStartBossAttempt().then(() => {
      const freshRun = useGameStore.getState().adventureProgress.activeRun;
      if (freshRun && engineRef.current) {
        engineRef.current.resetForRetry(freshRun.climbingBuild, freshRun.seed);
        engineRef.current.beginCombat();
      }
    });
  };

  const handleToggleRanges = () => {
    const next = !showRanges;
    setShowRanges(next);
    engineRef.current?.setShowRangeNumbers(next);
  };

  const showArenaHud = Boolean(
    hud &&
      !inPractice &&
      (hud.mode === 'combat' || (hud.mode === 'paused' && !pendingOffer)) &&
      !activeCast &&
      !outcome &&
      !hud.finishing
  );

  const bossHp = Math.max(0, Math.ceil(hud?.bossHp ?? chapter.boss.maxHp));
  const bossMaxHp = Math.max(1, Math.round(hud?.bossMaxHp ?? chapter.boss.maxHp));
  const bossHpPct = Math.max(0, Math.min(100, Math.round((bossHp / bossMaxHp) * 100)));

  const playerHp = Math.max(0, Math.ceil(hud?.playerHp ?? activeRun?.activeBuild.hp ?? 100));
  const playerMaxHp = Math.max(1, Math.round(hud?.playerMaxHp ?? activeRun?.activeBuild.maxHp ?? 100));
  const playerHpPct = Math.max(0, Math.min(100, Math.round((playerHp / playerMaxHp) * 100)));

  return (
    <div className="stage-wrap" data-testid="boss-arena-screen">
      {/* Row 1 (shrink-0): Unified Top Boss & Player HP Bar */}
      <div className="z-20 shrink-0 border-b border-slate-800 bg-slate-950/95 px-3 py-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-amber-200">
              <span className="truncate">{chapter.boss.name}</span>
              {hud?.bossPhase === 2 && (
                <span className="shrink-0 rounded bg-rose-500/25 px-1.5 py-0.5 text-[9px] font-black text-rose-300">
                  P2
                </span>
              )}
              {inPractice && (
                <span className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                  Tập kỹ thuật
                </span>
              )}
            </div>
            {/* Boss HP Track */}
            <div className="mt-1 flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all duration-150"
                  style={{ width: `${bossHpPct}%` }}
                />
              </div>
              <span className="shrink-0 text-[10px] font-bold text-rose-200">
                {bossHp}/{bossMaxHp}
              </span>
            </div>
            {/* Compact Player HP Track */}
            <div className="mt-1 flex items-center gap-2">
              <span className="shrink-0 text-[9px] font-bold text-emerald-300">HP</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-emerald-400 transition-all duration-150"
                  style={{ width: `${playerHpPct}%` }}
                />
              </div>
              <span className="shrink-0 text-[9px] font-bold text-emerald-200">
                {playerHp}/{playerMaxHp}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <GameFullscreenButton />
            <button
              type="button"
              onClick={handleToggleRanges}
              className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-bold text-slate-200"
            >
              {showRanges ? 'Ẩn tầm' : 'Hiện tầm'}
            </button>
            <button
              type="button"
              aria-label="Tạm dừng"
              data-testid="boss-pause-btn"
              onClick={pauseFlow.openPauseMenu}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-xs font-extrabold text-slate-100"
            >
              Ⅱ
            </button>
          </div>
        </div>
      </div>

      {/* Row 2 (flex-1 min-h-0): Arena Canvas Container */}
      <div className="canvas-area flex items-center justify-center bg-slate-950">
        <canvas
          ref={canvasRef}
          className="canvas"
          style={{ maxWidth: 420, maxHeight: '100%', objectFit: 'contain' }}
          aria-label="Phòng đấu Boss TaekLink"
        />

        {/* Practice FTUE Banner */}
        {inPractice && !pauseBlockedByOverlay && !outcome && (
          <div
            className="pointer-events-none absolute inset-x-3 top-2 z-20 flex items-center justify-between gap-2 rounded-xl border border-sky-400/60 bg-slate-950/90 px-3 py-2"
            data-testid="boss-practice-banner"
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
              data-testid="boss-practice-skip"
              onClick={handleSkipPractice}
              className="pointer-events-auto min-h-[40px] shrink-0 rounded-xl bg-slate-800 px-3 text-xs font-bold text-slate-200"
            >
              Bỏ qua
            </button>
          </div>
        )}

        {/* 2D In-Engine Ultimate Cut-in */}
        {activeCast && (
          <UltimateCutIn
            castId={activeCast.castId}
            ultimateId={activeCast.ultimateId}
            ultimateName={ultSpec.name}
            onComplete={resolveCutInIdempotent}
          />
        )}

        {/* Boss Loot Upgrade Modal */}
        {pendingOffer && activeRun && (
          <UpgradeModal
            offer={pendingOffer}
            build={activeRun.activeBuild}
            onSelect={adventureSelectUpgradeOption}
          />
        )}

        {/* Pause Overlay */}
        {pauseFlow.phase.kind === 'pause_menu' && !pendingOffer && !outcome && !activeCast && (
          <PauseOverlay
            title={chapter.boss.name}
            subtitle={`HP Boss: ${bossHp}/${bossMaxHp}`}
            onResume={pauseFlow.resumeFromPauseMenu}
            onReplayTutorial={() => {
              pauseFlow.reset();
              adventureReplayBossPractice();
              setInPractice(true);
              setPracticeIdx(0);
              engineRef.current?.startPractice(practiceQueue[0], 0, practiceQueue.length);
            }}
            replayLabel="Tập lại kỹ thuật"
            onReturnToGate={() => {
              pauseFlow.reset();
              navigate('_BOSS_GATE');
            }}
            onExitToLobby={adventureAbandonRunToLobby}
          />
        )}

      </div>

      {/* Row 3 (shrink-0): Dedicated Bottom Combat Skill Strip + Radial Ultimate Button */}
      {showArenaHud && hud && (
        <div className="arena-hud-bar min-w-0">
          <CombatSkillHud
            skillStates={hud.skillStates}
            nextSkillId={hud.nextSkillId}
            selectedSkillId={
              pauseFlow.phase.kind === 'skill_info' ? pauseFlow.phase.skillId : null
            }
            disabled={Boolean(pendingOffer) || pauseBlockedByOverlay}
            onSelectSkill={pauseFlow.inspectSkill}
            className="min-w-0 flex-1"
          />
          <div className="shrink-0">
            <UltimateRadialButton
              ki={hud.ki}
              status={hud.ultimateStatus}
              ultimateId={ultSpec.id}
              ultimateName={ultSpec.name}
              reason={hud.ultimateReason}
              onCast={() => {
                if (hud.ultimateReady && !pauseBlockedByOverlay && !pendingOffer) {
                  engineRef.current?.castUltimate();
                }
              }}
            />
          </div>
        </div>
      )}

      {/* Bottom Hint (desktop keyboard only) */}
      <div className="hidden sm:block shrink-0 bg-slate-950 py-1 text-center text-[10px] text-slate-400">
        Kéo để di chuyển · Nội lực tự bắn trong tầm khi di chuyển · Thả tay dùng kỹ thuật · WASD / Phím mũi tên · Space: Tuyệt kỹ
      </div>

      {/* Skill Info Modal (covers full stage and immediately pauses battle) */}
      {pauseFlow.phase.kind === 'skill_info' && inspectedSkillInfo && !pendingOffer && !outcome && !activeCast && (
        <SkillInfoModal
          info={inspectedSkillInfo}
          onClose={pauseFlow.closeSkillInfo}
        />
      )}

      {/* Fast 3-2-1 Countdown Overlay before resuming */}
      {pauseFlow.phase.kind === 'countdown' && !pendingOffer && !outcome && !activeCast && (
        <CountdownOverlay step={pauseFlow.phase.step} />
      )}

      {/* Victory Sequence (Stages 2-4, unified full-stage backdrop) */}
      {outcome === 'victory' && (
        <VictorySequence
          chapterName={chapter.name}
          bossName={chapter.boss.name}
          coins={adventureVictoryInfo?.coins ?? 0}
          exp={adventureVictoryInfo?.exp ?? 0}
          accountXp={profile.accountXp}
          leveledUp={adventureVictoryInfo?.leveledUp}
          nextChapterId={adventureVictoryInfo?.nextChapterId ?? null}
          onNextChapter={(nextId) => {
            void adventureStartOrContinueRun(nextId, true);
          }}
          onExitToLobby={() => {
            void adventureAbandonRunToLobby();
          }}
        />
      )}

      {/* Defeat Result Modal */}
      {outcome === 'defeat' && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div
            className="modal-panel space-y-3 text-center"
            data-testid="defeat-modal"
          >
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              CHƯA VƯỢT QUA
            </div>
            <h2 className="text-xl font-extrabold text-white">THẤT BẠI</h2>
            <p className="text-xs text-slate-300">
              {`${chapter.boss.name} vẫn còn ${bossHp} HP. Bộ kỹ năng leo tháp của bạn vẫn được giữ nguyên.`}
            </p>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                data-testid="retry-boss-btn"
                onClick={handleRetry}
                className="rpg-btn-primary min-h-[44px] w-full text-sm font-extrabold"
              >
                Thử lại ngay
              </button>
              <button
                type="button"
                onClick={() => navigate('_BOSS_GATE')}
                className="rpg-btn-secondary min-h-[44px] w-full text-xs font-bold text-amber-200"
              >
                Đổi Tuyệt kỹ tại Cổng
              </button>
              <button
                type="button"
                onClick={adventureAbandonRunToLobby}
                className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-300"
              >
                Về Võ Đường
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
