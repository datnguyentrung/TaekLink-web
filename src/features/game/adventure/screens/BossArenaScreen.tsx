import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '../../state/useGameStore';
import { GameFullscreenButton } from '../../ui/GameFullscreenButton';
import { BossEngine } from '../boss/BossEngine';
import type { BossHudSnapshot, UltimateCastRecord } from '../boss/BossSimulation';
import { useBossPauseController } from '../boss/useBossPauseController';
import { getChapterDefinition } from '../catalog/chapters';
import { getBossSkillInfo } from '../catalog/skill-info';
import { TECHNIQUE_CATALOG, normalizeTechniqueId } from '../catalog/skills';
import { getUltimateSpec } from '../catalog/ultimates';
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
    adventureSyncing,
    autoBasicEnabled,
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
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyPointerIdRef = useRef<number | null>(null);

  const practiceQueue = useMemo<TechniqueId[]>(() => {
    const techs = (activeRun?.climbingBuild.techniques ?? ['tolo']).map(normalizeTechniqueId);
    const specials = techs.filter((id) => id !== 'tolo');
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

  useEffect(() => {
    engineRef.current?.setAutoBasicEnabled(autoBasicEnabled);
  }, [autoBasicEnabled]);

  // Mount BossEngine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const state = useGameStore.getState();
    const run = state.adventureProgress.activeRun;
    if (!run) return;

    const engine = new BossEngine({
      canvas,
      boss: chapter.boss,
      build: run.activeBuild,
      stats: run.statSnapshot,
      ultimateId: run.equippedUltimateId,
      loadout: state.adventureProgress.equippedLoadout ?? ['tolo'],
      autoBasicEnabled: state.autoBasicEnabled,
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
        onOutcome: (res, snap) => {
          setOutcome(res);
          const telemetry = {
            clockSec: snap.clockSec,
            damageDone: snap.damageDone,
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
            {/* Boss Guard Break Track */}
            <div className="mt-1 flex items-center gap-2">
              <span className="shrink-0 text-[9px] font-bold text-amber-300">
                {(hud?.bossBrokenSec ?? 0) > 0 ? 'CHOÁNG' : 'PHÁ THẾ'}
              </span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all duration-100 ${
                    (hud?.bossBrokenSec ?? 0) > 0
                      ? 'bg-cyan-300'
                      : 'bg-gradient-to-r from-amber-500 to-yellow-300'
                  }`}
                  style={{
                    width: `${
                      (hud?.bossBrokenSec ?? 0) > 0
                        ? Math.min(100, Math.round(((hud?.bossBrokenSec ?? 0) / 1.5) * 100))
                        : Math.min(100, Math.round(hud?.bossGuard ?? 0))
                    }%`,
                  }}
                />
              </div>
              <span className="shrink-0 text-[9px] font-bold text-amber-200">
                {(hud?.bossBrokenSec ?? 0) > 0
                  ? `${(hud?.bossBrokenSec ?? 0).toFixed(1)}s`
                  : `${Math.round(hud?.bossGuard ?? 0)}/100`}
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

      {/* Row 3 (shrink-0): Hybrid Combat V2 Controls — Left 360° Joystick + Right Quick-Switch & Attack */}
      {showArenaHud && hud && (
        <div
          className="arena-hud-bar min-w-0 justify-between gap-2 px-2 py-1.5"
          data-testid="hybrid-combat-hud"
        >
          {/* Left: 360° Movement Joystick */}
          <div
            data-testid="combat-joystick"
            className="relative flex h-20 w-20 shrink-0 touch-none select-none items-center justify-center rounded-full border border-slate-700/90 bg-slate-900/85 shadow-inner sm:h-24 sm:w-24"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => {
              if (Boolean(pendingOffer) || pauseBlockedByOverlay) return;
              joyPointerIdRef.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              const cx = rect.left + rect.width / 2;
              const cy = rect.top + rect.height / 2;
              const maxR = rect.width * 0.36;
              const dx = e.clientX - cx;
              const dy = e.clientY - cy;
              const dist = Math.hypot(dx, dy);
              const clamped = dist > maxR && dist > 0 ? maxR / dist : 1;
              const kx = dx * clamped;
              const ky = dy * clamped;
              setJoyKnob({ x: kx, y: ky });
              const mag = Math.min(1, dist / maxR);
              if (mag < 0.12 || dist < 1) {
                engineRef.current?.setJoystickVector(0, 0);
              } else {
                engineRef.current?.setJoystickVector((dx / dist) * mag, (dy / dist) * mag);
              }
            }}
            onPointerMove={(e) => {
              if (joyPointerIdRef.current !== e.pointerId) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const cx = rect.left + rect.width / 2;
              const cy = rect.top + rect.height / 2;
              const maxR = rect.width * 0.36;
              const dx = e.clientX - cx;
              const dy = e.clientY - cy;
              const dist = Math.hypot(dx, dy);
              const clamped = dist > maxR && dist > 0 ? maxR / dist : 1;
              const kx = dx * clamped;
              const ky = dy * clamped;
              setJoyKnob({ x: kx, y: ky });
              const mag = Math.min(1, dist / maxR);
              if (mag < 0.12 || dist < 1) {
                engineRef.current?.setJoystickVector(0, 0);
              } else {
                engineRef.current?.setJoystickVector((dx / dist) * mag, (dy / dist) * mag);
              }
            }}
            onPointerUp={(e) => {
              if (joyPointerIdRef.current === e.pointerId) {
                joyPointerIdRef.current = null;
                setJoyKnob({ x: 0, y: 0 });
                engineRef.current?.setJoystickVector(0, 0);
              }
            }}
            onPointerCancel={() => {
              joyPointerIdRef.current = null;
              setJoyKnob({ x: 0, y: 0 });
              engineRef.current?.setJoystickVector(0, 0);
            }}
            onLostPointerCapture={() => {
              joyPointerIdRef.current = null;
              setJoyKnob({ x: 0, y: 0 });
              engineRef.current?.setJoystickVector(0, 0);
            }}
          >
            <div className="pointer-events-none h-10 w-10 rounded-full border border-slate-700/60" />
            <div
              className="pointer-events-none absolute h-8 w-8 rounded-full border border-sky-300/70 bg-sky-500/40 shadow"
              style={{
                transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
              }}
            />
          </div>

          {/* Right: Quick-Switch Slots (1-3) + Attack Button + Ultimate */}
          <div className="flex min-w-0 flex-1 flex-col items-end gap-1.5">
            {/* Quick-Switch Technique Slots */}
            <div className="flex max-w-full flex-wrap items-center justify-end gap-1">
              {hud.loadout.map((tid, idx) => {
                const tech = TECHNIQUE_CATALOG[tid];
                const isActive = hud.activeSkillId === tid;
                return (
                  <button
                    key={tid}
                    type="button"
                    data-testid={`quick-switch-${tid}`}
                    disabled={Boolean(pendingOffer) || pauseBlockedByOverlay || hud.chargeHeld}
                    onClick={() => engineRef.current?.switchTechnique(tid)}
                    className={`min-h-[30px] rounded-lg border px-2 py-0.5 text-[10px] font-extrabold transition ${
                      isActive
                        ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                        : 'border-slate-700 bg-slate-800/90 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span className="mr-1 text-slate-400">{idx + 1}.</span>
                    {tech?.shortName ?? tid}
                  </button>
                );
              })}
              <button
                type="button"
                aria-label="Thông tin kỹ thuật"
                disabled={Boolean(pendingOffer) || pauseBlockedByOverlay}
                onClick={() => pauseFlow.inspectSkill(hud.activeSkillId)}
                className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-xs font-bold text-slate-300"
              >
                ⓘ
              </button>
            </div>

            {/* Ultimate + Single Touch/Hold/Release Attack Button */}
            <div className="flex items-center justify-end gap-2">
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
              <button
                type="button"
                data-testid="hybrid-attack-btn"
                disabled={Boolean(pendingOffer) || pauseBlockedByOverlay}
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => {
                  if (Boolean(pendingOffer) || pauseBlockedByOverlay) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.beginCharge();
                }}
                onPointerUp={() => {
                  engineRef.current?.releaseCharge();
                }}
                onPointerCancel={() => {
                  engineRef.current?.cancelCharge();
                }}
                onLostPointerCapture={() => {
                  engineRef.current?.cancelCharge();
                }}
                className={`flex min-h-[54px] min-w-[96px] select-none flex-col items-center justify-center rounded-2xl border-2 px-3 py-1 text-center transition sm:min-w-[112px] ${
                  hud.chargeHeld
                    ? hud.chargeQuality === 'perfect'
                      ? 'border-amber-300 bg-amber-500/35 text-amber-50 shadow-lg shadow-amber-500/25'
                      : hud.chargeQuality === 'good'
                        ? 'border-sky-300 bg-sky-500/30 text-sky-50'
                        : 'border-slate-300 bg-slate-700/80 text-white'
                    : hud.isCounterWindow
                      ? 'border-emerald-400 bg-emerald-600/30 text-emerald-100'
                      : hud.globalCooldown > 0
                        ? 'border-slate-700 bg-slate-900/90 text-slate-400'
                        : 'border-rose-500/80 bg-rose-600/25 text-white'
                }`}
              >
                <span className="text-xs font-black leading-tight">
                  {hud.chargeHeld
                    ? hud.chargeQuality === 'perfect'
                      ? 'PERFECT!'
                      : hud.chargeQuality === 'good'
                        ? 'GOOD!'
                        : 'ĐANG TỤ...'
                    : hud.isCounterWindow
                      ? 'PHẢN ĐÒN!'
                      : TECHNIQUE_CATALOG[hud.activeSkillId]?.shortName ?? 'Tấn công'}
                </span>
                <span className="mt-0.5 text-[9px] font-semibold opacity-85">
                  {hud.globalCooldown > 0
                    ? `Hồi ${hud.globalCooldown.toFixed(1)}s`
                    : hud.chargeHeld
                      ? 'Thả để tung'
                      : hud.inRange
                        ? 'Chạm / Giữ'
                        : 'Ngoài tầm'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Hint (desktop keyboard only) */}
      <div className="hidden sm:block shrink-0 bg-slate-950 py-1 text-center text-[10px] text-slate-400">
        WASD / Mũi tên: Di chuyển · 1/2/3: Đổi kỹ thuật · Space: Giữ/thả kỹ thuật · Phím khác: Tuyệt kỹ bằng nút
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
      {outcome === 'victory' && adventureVictoryInfo && (
        <VictorySequence
          chapterName={chapter.name}
          bossName={chapter.boss.name}
          coins={adventureVictoryInfo.coins}
          exp={adventureVictoryInfo.exp}
          accountXp={profile.accountXp}
          leveledUp={adventureVictoryInfo.leveledUp}
          nextChapterId={adventureVictoryInfo.nextChapterId}
          onNextChapter={(nextId) => {
            void adventureStartOrContinueRun(nextId, true);
          }}
          onExitToLobby={() => {
            void adventureAbandonRunToLobby();
          }}
        />
      )}

      {outcome === 'victory' && !adventureVictoryInfo && (
        <div className="modal-backdrop">
          <div className="modal-panel min-w-0 space-y-3 text-center" role="status">
            <p className="break-words text-sm font-bold text-slate-100">
              {adventureSyncing ? 'Đang xác nhận kết quả trận đấu…' : 'Chưa xác nhận được kết quả trận đấu.'}
            </p>
            {!adventureSyncing && (
              <button type="button" className="rpg-btn-secondary min-h-[44px] w-full whitespace-normal px-3 py-2"
                onClick={() => navigate('U04_HUB')}>
                Về Võ Đường
              </button>
            )}
          </div>
        </div>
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
