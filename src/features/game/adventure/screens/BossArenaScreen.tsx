import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useGameStore } from '../../state/useGameStore';
import { getChapterDefinition } from '../catalog/chapters';
import {
  ENHANCEMENT_CATALOG,
  TECHNIQUE_CATALOG,
  normalizeTechniqueId,
  resolveTechniqueStats,
} from '../catalog/skills';
import { getUltimateSpec } from '../catalog/ultimates';
import { BossEngine } from '../boss/BossEngine';
import { ARENA_VIEW_SCALE_Y, ARENA_VIEW_TOP } from '../boss/BossRenderer';
import { ARENA_BOUNDS, ARENA_HEIGHT, ARENA_WIDTH, type BossHudSnapshot, type UltimateCastRecord } from '../boss/BossSimulation';
import { useBossPauseController } from '../boss/useBossPauseController';
import { CountdownOverlay } from '../components/CountdownOverlay';
import { PauseOverlay } from '../components/PauseOverlay';
import { TechniqueIcon } from '../components/TechniqueIcon';
import { UltimateCutIn } from '../components/UltimateCutIn';
import { UltimateRadialButton } from '../components/UltimateRadialButton';
import { UpgradeModal } from '../components/UpgradeModal';
import { VictorySequence } from '../components/VictorySequence';
import type { TechniqueId } from '../contracts/adventure.types';

interface SkillAimDrag {
  slot: 1 | 2;
  techId: TechniqueId;
  pointerId: number;
  startX: number;
  startY: number;
  dirX: number;
  dirY: number;
  targetX: number;
  targetY: number;
  valid: boolean;
  cancelled: boolean;
}

function isLandscapeViewport(): boolean {
  if (typeof window === 'undefined') return true;
  return window.innerWidth >= window.innerHeight;
}

export function BossArenaScreen() {
  const {
    adventureProgress,
    adventureSelectedChapterId,
    adventureVictoryInfo,
    adventureSyncing,
    profile,
    adventureTriggerBossLoot,
    adventureSelectUpgradeOption,
    adventureResolveBossVictory,
    adventureResolveBossDefeat,
    adventureStartBossAttempt,
    adventureAbandonRunToLobby,
    adventureSelectChapter,
    adventureStartOrContinueRun,
    navigate,
  } = useGameStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const actionControlsRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BossEngine | null>(null);
  const cancelZoneRef = useRef<HTMLDivElement | null>(null);

  const [hud, setHud] = useState<BossHudSnapshot | null>(null);
  const [cutIn, setCutIn] = useState<UltimateCastRecord | null>(null);
  const [defeated, setDefeated] = useState(false);
  const [isLandscape, setIsLandscape] = useState<boolean>(isLandscapeViewport);
  const rotated = !isLandscape;
  const ultimateCasts = useRef<Array<UltimateCastRecord & { clockSec: number }>>([]);

  // Multi-touch independent pointer states
  const joyPointerIdRef = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyVisual, setJoyVisual] = useState<{ active: boolean; dx: number; dy: number }>({
    active: false,
    dx: 0,
    dy: 0,
  });

  const basicPointerIdRef = useRef<number | null>(null);
  const [basicHeld, setBasicHeld] = useState(false);

  const skillDragRef = useRef<SkillAimDrag | null>(null);
  const [skillDragUi, setSkillDragUi] = useState<{
    slot: 1 | 2;
    cancelled: boolean;
    valid: boolean;
  } | null>(null);

  const activeRun = adventureProgress.activeRun;
  const chapter = getChapterDefinition(activeRun?.chapterId ?? adventureSelectedChapterId);
  const build = activeRun?.activeBuild ?? activeRun?.climbingBuild;
  const hasBuild = Boolean(build);
  const pendingOffer = activeRun?.pendingOffer ?? null;
  const ultimateSpec = getUltimateSpec('cuon360');

  const equippedLoadout: TechniqueId[] = useMemo(() => {
    const raw = adventureProgress.equippedLoadout?.length
      ? adventureProgress.equippedLoadout
      : (['tolo', 'bande'] as TechniqueId[]);
    const dedup = Array.from(new Set(raw.map(normalizeTechniqueId)));
    if (dedup.length < 2) {
      for (const fallback of ['tolo', 'bande'] as TechniqueId[]) {
        if (!dedup.includes(fallback)) dedup.push(fallback);
        if (dedup.length >= 2) break;
      }
    }
    return dedup.slice(0, 2);
  }, [adventureProgress.equippedLoadout]);

  const activeEnhancements = useMemo(() => {
    if (!build?.enhancements) return [];
    return (Object.entries(build.enhancements) as Array<[keyof typeof ENHANCEMENT_CATALOG, number]>).filter(
      ([, count]) => count > 0
    );
  }, [build]);

  const combatStats = activeRun?.statSnapshot ?? {
    sourceVersion: 1,
    maxHp: 100,
    damageMult: 1,
    cadenceMult: 1,
    speedMult: 1,
    kiGainMult: 1,
    climbRecoverMult: 1,
  };

  const {
    phase, isPaused, openPauseMenu, resumeFromPauseMenu, handleAutoPause, reset: resetPause,
  } = useBossPauseController({
    engineRef,
    hasPendingOffer: Boolean(pendingOffer),
    hasActiveCast: Boolean(cutIn),
    hasOutcome: Boolean(defeated || adventureVictoryInfo),
  });

  useEffect(() => {
    const onBlur = () => {
      if (engineRef.current) {
        engineRef.current.clearAimPreview();
        engineRef.current.setJoystickVector(0, 0);
        engineRef.current.setBasicFireHeld(false);
      }
      joyPointerIdRef.current = null;
      basicPointerIdRef.current = null;
      skillDragRef.current = null;
      setSkillDragUi(null);
      setBasicHeld(false);
      setJoyVisual({ active: false, dx: 0, dy: 0 });
    };
    const onResizeOrRotate = () => {
      const next = isLandscapeViewport();
      if (next !== isLandscape) onBlur();
      setIsLandscape(next);
    };
    window.addEventListener('resize', onResizeOrRotate);
    window.addEventListener('orientationchange', onResizeOrRotate);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('resize', onResizeOrRotate);
      window.removeEventListener('orientationchange', onResizeOrRotate);
      window.removeEventListener('blur', onBlur);
    };
  }, [isLandscape]);

  // Mount BossEngine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !build) return;

    const engine = new BossEngine({
      canvas,
      boss: chapter.boss,
      build,
      stats: combatStats,
      ultimateId: ultimateSpec?.id,
      seed: activeRun?.seed ?? 1337,
      loadout: equippedLoadout,
      autoBasicEnabled: false,
      claimedLootThresholds: activeRun?.bossLootClaimedThresholds,
      callbacks: {
        onHudSnapshot: (snap) => {
          setHud(snap);
          const controls = actionControlsRef.current;
          const currentEngine = engineRef.current;
          if (!controls || !currentEngine) return;
          const sx = canvas.clientWidth / ARENA_WIDTH;
          const sy = canvas.clientHeight / ARENA_HEIGHT;
          const obscuresFighter = [currentEngine.getPlayerPos(), currentEngine.getBossPos()].some(({ x, y }) => {
            const px = x * sx;
            const py = (ARENA_VIEW_TOP + y * ARENA_VIEW_SCALE_Y) * sy;
            return px + 24 > controls.offsetLeft &&
              px - 24 < controls.offsetLeft + controls.offsetWidth &&
              py + 12 > controls.offsetTop &&
              py - 65 * sy < controls.offsetTop + controls.offsetHeight;
          });
          controls.toggleAttribute('data-over-fighter', obscuresFighter);
        },
        onAutoPause: handleAutoPause,
        onUltimateCast: (rec) => {
          ultimateCasts.current.push({ ...rec, clockSec: engine.getSnapshot().clockSec });
          setCutIn(rec);
        },
        onLootPicked: (threshold) => {
          void adventureTriggerBossLoot(threshold);
        },
        onOutcome: (outcome, snapshot) => {
          const telemetry = {
            clockSec: snapshot.clockSec,
            damageDone: snapshot.damageDone,
            ultimateCasts: [...ultimateCasts.current],
          };
          if (outcome === 'victory') {
            void adventureResolveBossVictory(telemetry);
          } else {
            setDefeated(true);
            void adventureResolveBossDefeat(telemetry);
          }
        },
      },
    });

    engineRef.current = engine;
    ultimateCasts.current = [];
    if (isPaused) engine.pause();
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter.id, activeRun?.bossAttemptId, hasBuild]);

  // Sync updated build (when player picks up a Skill Card in Boss Arena)
  useEffect(() => {
    if (engineRef.current && build) {
      engineRef.current.syncBuild(build);
    }
  }, [build]);

  // ---- Multi-touch Joystick Handlers (Left zone) ----
  const handleJoyPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerIdRef.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOriginRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    const screenDx = e.clientX - joyOriginRef.current.x;
    const screenDy = e.clientY - joyOriginRef.current.y;
    const dx = rotated ? screenDy : screenDx;
    const dy = rotated ? -screenDx : screenDy;
    const maxR = Math.max(36, (rotated ? rect.height : rect.width) * 0.42);
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const nx = dist > 6 ? (dx / dist) * (clamped / maxR) : 0;
    const ny = dist > 6 ? (dy / dist) * (clamped / maxR) : 0;
    engineRef.current?.setJoystickVector(nx, ny);
    setJoyVisual({ active: true, dx: nx * maxR * 0.7, dy: ny * maxR * 0.7 });
  }, [rotated]);

  const handleJoyPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const maxR = Math.max(36, (rotated ? rect.height : rect.width) * 0.42);
    const screenDx = e.clientX - joyOriginRef.current.x;
    const screenDy = e.clientY - joyOriginRef.current.y;
    const dx = rotated ? screenDy : screenDx;
    const dy = rotated ? -screenDx : screenDy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const nx = dist > 6 ? (dx / dist) * (clamped / maxR) : 0;
    const ny = dist > 6 ? (dy / dist) * (clamped / maxR) : 0;
    engineRef.current?.setJoystickVector(nx, ny);
    setJoyVisual({ active: true, dx: nx * maxR * 0.7, dy: ny * maxR * 0.7 });
  }, [rotated]);

  const handleJoyPointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    joyPointerIdRef.current = null;
    engineRef.current?.setJoystickVector(0, 0);
    setJoyVisual({ active: false, dx: 0, dy: 0 });
  }, []);

  // ---- Basic Attack Handlers (Hold to auto-fire, release to stop) ----
  const handleBasicPointerDown = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (basicPointerIdRef.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    basicPointerIdRef.current = e.pointerId;
    setBasicHeld(true);
    engineRef.current?.setBasicFireHeld(true);
  }, []);

  const handleBasicPointerEnd = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (basicPointerIdRef.current !== e.pointerId) return;
    basicPointerIdRef.current = null;
    setBasicHeld(false);
    engineRef.current?.setBasicFireHeld(false);
  }, []);

  // ---- Skill 1 & Skill 2 Multi-touch Casting (AUTO_TARGET / DIRECTIONAL / GROUND_TARGET + Cancel) ----
  const isInsideCancelZone = (clientX: number, clientY: number): boolean => {
    const el = cancelZoneRef.current;
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return clientX >= r.left - 12 && clientX <= r.right + 12 && clientY >= r.top - 12 && clientY <= r.bottom + 12;
  };

  const computeSkillAim = (
    slot: 1 | 2,
    techId: TechniqueId,
    startX: number,
    startY: number,
    curX: number,
    curY: number
  ): Omit<SkillAimDrag, 'pointerId'> => {
    const spec = TECHNIQUE_CATALOG[techId] ?? TECHNIQUE_CATALOG.tolo;
    const resolved = build
      ? resolveTechniqueStats(techId, build, combatStats.damageMult, combatStats.cadenceMult)
      : { range: spec.range, aoeRadius: spec.size };
    const p = engineRef.current?.getPlayerPos() ?? { x: 200, y: 210 };
    const b = engineRef.current?.getBossPos() ?? { x: 520, y: 200 };
    const cancelled = isInsideCancelZone(curX, curY);

    if (spec.castMode === 'AUTO_TARGET') {
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      const ang = Math.atan2(b.y - p.y, b.x - p.x);
      return {
        slot,
        techId,
        startX,
        startY,
        dirX: Math.cos(ang),
        dirY: Math.sin(ang),
        targetX: b.x,
        targetY: b.y,
        valid: d <= resolved.range,
        cancelled,
      };
    }

    const dragDx = rotated ? curY - startY : curX - startX;
    const dragDy = rotated ? startX - curX : curY - startY;
    const dragDist = Math.hypot(dragDx, dragDy);
    const defaultAng = Math.atan2(b.y - p.y, b.x - p.x);
    const dirX = dragDist > 10 ? dragDx / dragDist : Math.cos(defaultAng);
    const dirY = dragDist > 10 ? dragDy / dragDist : Math.sin(defaultAng);

    if (spec.castMode === 'DIRECTIONAL') {
      return {
        slot,
        techId,
        startX,
        startY,
        dirX,
        dirY,
        targetX: p.x + dirX * resolved.range,
        targetY: p.y + dirY * resolved.range,
        valid: true,
        cancelled,
      };
    }

    // GROUND_TARGET (e.g. Lướt Chẻ): map drag offset relative to button onto world target around player/boss
    const maxDragPx = 85;
    const ratio = Math.min(1, dragDist / maxDragPx);
    const rawTargetX = dragDist > 10 ? p.x + dirX * (resolved.range * ratio) : b.x;
    const rawTargetY = dragDist > 10 ? p.y + dirY * (resolved.range * ratio) : b.y;
    const targetX = Math.max(ARENA_BOUNDS.minPlayerX, Math.min(ARENA_BOUNDS.maxPlayerX, rawTargetX));
    const targetY = Math.max(ARENA_BOUNDS.minPlayerY, Math.min(ARENA_BOUNDS.maxPlayerY, rawTargetY));
    const valid = Math.hypot(targetX - p.x, targetY - p.y) <= resolved.range + 4;

    return {
      slot,
      techId,
      startX,
      startY,
      dirX,
      dirY,
      targetX,
      targetY,
      valid,
      cancelled,
    };
  };

  const handleSkillPointerDown = (
    slot: 1 | 2,
    techId: TechniqueId,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (skillDragRef.current !== null) return;
    const cd = hud?.cooldowns[techId] ?? 0;
    if (cd > 0) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    const spec = TECHNIQUE_CATALOG[techId] ?? TECHNIQUE_CATALOG.tolo;
    const computed = computeSkillAim(slot, techId, e.clientX, e.clientY, e.clientX, e.clientY);
    skillDragRef.current = { ...computed, pointerId: e.pointerId };

    if (spec.castMode !== 'AUTO_TARGET') {
      const resolved = build
        ? resolveTechniqueStats(techId, build, combatStats.damageMult, combatStats.cadenceMult)
        : { range: spec.range, aoeRadius: spec.size };
      engineRef.current?.setAimPreview({
        slot,
        techId,
        mode: spec.castMode,
        dirX: computed.dirX,
        dirY: computed.dirY,
        targetX: computed.targetX,
        targetY: computed.targetY,
        range: resolved.range,
        areaRadius: resolved.aoeRadius,
        valid: computed.valid,
        cancelled: computed.cancelled,
      });
      setSkillDragUi({ slot, cancelled: computed.cancelled, valid: computed.valid });
    }
  };

  const handleSkillPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = skillDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const spec = TECHNIQUE_CATALOG[drag.techId] ?? TECHNIQUE_CATALOG.tolo;
    const computed = computeSkillAim(
      drag.slot,
      drag.techId,
      drag.startX,
      drag.startY,
      e.clientX,
      e.clientY
    );
    skillDragRef.current = { ...computed, pointerId: e.pointerId };

    if (spec.castMode !== 'AUTO_TARGET') {
      const resolved = build
        ? resolveTechniqueStats(drag.techId, build, combatStats.damageMult, combatStats.cadenceMult)
        : { range: spec.range, aoeRadius: spec.size };
      engineRef.current?.setAimPreview({
        slot: drag.slot,
        techId: drag.techId,
        mode: spec.castMode,
        dirX: computed.dirX,
        dirY: computed.dirY,
        targetX: computed.targetX,
        targetY: computed.targetY,
        range: resolved.range,
        areaRadius: resolved.aoeRadius,
        valid: computed.valid,
        cancelled: computed.cancelled,
      });
      setSkillDragUi({ slot: drag.slot, cancelled: computed.cancelled, valid: computed.valid });
    }
  };

  const handleSkillPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = skillDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    skillDragRef.current = null;
    setSkillDragUi(null);
    engineRef.current?.clearAimPreview();

    if (!drag.cancelled) {
      engineRef.current?.castTechnique(drag.techId, {
        dirX: drag.dirX,
        dirY: drag.dirY,
        targetX: drag.targetX,
        targetY: drag.targetY,
      });
    }
  };

  const handleSkillPointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = skillDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    skillDragRef.current = null;
    setSkillDragUi(null);
    engineRef.current?.clearAimPreview();
  };

  const handleRetryBoss = async () => {
    setDefeated(false);
    resetPause();
    await adventureStartBossAttempt();
  };

  const bossHpPct = hud ? Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100)) : 100;
  const bossBreakPct = hud ? Math.max(0, Math.min(100, hud.bossGuard)) : 0;
  const playerHpPct = hud ? Math.max(0, Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100)) : 100;

  const slot1Id = equippedLoadout[0] ?? 'tolo';
  const slot2Id = equippedLoadout[1] ?? 'bande';
  const slot1State = hud?.skillStates.find((s) => s.id === slot1Id);
  const slot2State = hud?.skillStates.find((s) => s.id === slot2Id);

  return (
    <div className="boss-playfield-frame">
    <div
      className="boss-playfield"
      data-rotated={rotated}
      data-testid="boss-arena-screen"
    >
      {/* Layer 1–4: Full-screen Landscape Canvas (no black/blue letterboxing) */}
      <canvas
        ref={canvasRef}
        className="boss-playfield-canvas"
        data-testid="boss-arena-canvas"
      />

      {/* Layer 5 Top HUD: Compact, floating directly over environment background */}
      <div
        className="pointer-events-none absolute boss-hud top-0 z-20 flex items-start justify-between gap-2 px-3 pt-2"
        style={{
          paddingTop: 'max(8px, var(--boss-safe-top))',
          paddingLeft: 'max(12px, var(--boss-safe-left))',
          paddingRight: 'max(12px, var(--boss-safe-right))',
        }}
      >
        {/* Top-Left: TBot HP + Active Skill Buffs */}
        <div className="flex min-w-0 boss-hud-player flex-col gap-1">
          <div className="flex items-center gap-2 rounded-xl bg-slate-950/60 px-2.5 py-1.5 backdrop-blur-sm border border-white/10">
            <img
              src="/game/adventure/tbot.webp"
              alt="TBot"
              className="boss-hud-avatar shrink-0 rounded-lg object-cover border border-emerald-400/50"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1 text-[10px] font-extrabold text-white">
                <span>TBOT</span>
                <span className="text-emerald-300">
                  {Math.ceil(hud?.playerHp ?? 100)}/{hud?.playerMaxHp ?? 100}
                </span>
              </div>
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all"
                  style={{ width: `${playerHpPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Active Roguelite Skill Buffs */}
          {activeEnhancements.length > 0 && (
            <div className="flex flex-wrap gap-1" data-testid="boss-active-buffs">
              {activeEnhancements.slice(0, 6).map(([eid, stacks]) => (
                <span
                  key={eid}
                  className="rounded-md border border-emerald-400/40 bg-slate-950/70 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200"
                >
                  {ENHANCEMENT_CATALOG[eid]?.name ?? eid} ×{stacks}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Top-Center: Boss Name, Phase, HP & Break Bar */}
        <div className="flex min-w-0 flex-1 boss-hud-boss flex-col items-center rounded-xl bg-slate-950/60 px-3 py-1.5 backdrop-blur-sm border border-white/10">
          <div className="flex w-full items-center justify-between gap-2 text-[11px] font-black text-amber-200">
            <span className="truncate">{chapter.boss.name}</span>
            <span className="shrink-0 text-[10px] text-rose-300">
              P{hud?.bossPhase ?? 1} · {Math.ceil(hud?.bossHp ?? chapter.boss.maxHp)}/{hud?.bossMaxHp ?? chapter.boss.maxHp}
            </span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-500 to-orange-400 transition-all"
              style={{ width: `${bossHpPct}%` }}
            />
          </div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800/80">
            <div
              className="h-full rounded-full bg-amber-300 transition-all"
              style={{ width: `${bossBreakPct}%` }}
            />
          </div>
        </div>

        {/* Top-Right: Pause Button */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            data-testid="boss-pause-btn"
            onClick={openPauseMenu}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-slate-950/65 text-sm font-black text-white backdrop-blur-sm active:scale-95"
            aria-label="Tạm dừng"
          >
            II
          </button>
        </div>
      </div>

      {/* Cancel Cast Drop Zone (visible while aiming DIRECTIONAL / GROUND_TARGET skill) */}
      {skillDragUi && (
        <div
          ref={cancelZoneRef}
          data-testid="skill-cancel-zone"
          className={`pointer-events-none absolute right-16 top-16 z-30 flex h-12 items-center gap-1.5 rounded-full border px-4 text-xs font-extrabold backdrop-blur-sm transition ${
            skillDragUi.cancelled
              ? 'border-rose-400 bg-rose-600/85 text-white scale-105'
              : 'border-white/25 bg-slate-950/75 text-slate-200'
          }`}
        >
          <span>✕ Kéo vào đây để hủy</span>
        </div>
      )}

      {/* Layer 5 Bottom Controls: Floating directly over background (NO solid bar) */}
      {/* Bottom-Left: Multi-touch Floating Joystick */}
      <div
        data-testid="boss-joystick"
        onPointerDown={handleJoyPointerDown}
        onPointerMove={handleJoyPointerMove}
        onPointerUp={handleJoyPointerEnd}
        onPointerCancel={handleJoyPointerEnd}
        onLostPointerCapture={handleJoyPointerEnd}
        className="absolute bottom-4 left-4 z-20 flex boss-joystick items-center justify-center rounded-full border border-white/25 bg-slate-950/25 backdrop-blur-[2px]"
        style={{
          bottom: 'calc(18px + var(--boss-safe-bottom))',
          left: 'calc(22px + var(--boss-safe-left))',
          touchAction: 'none',
        }}
      >
        <div
          className="h-12 w-12 rounded-full border border-white/40 bg-white/30 shadow-md transition-transform duration-75"
          style={{
            transform: `translate(${joyVisual.dx}px, ${joyVisual.dy}px)`,
            opacity: joyVisual.active ? 0.95 : 0.65,
          }}
        />
      </div>

      {/* Bottom-Right: Basic Attack + Skill 1 + Skill 2 + Ultimate Cuốn 360 */}
      <div
        ref={actionControlsRef}
        className="boss-action-controls absolute z-20 flex items-end"
        style={{
          bottom: 'calc(18px + var(--boss-safe-bottom))',
          right: 'calc(22px + var(--boss-safe-right))',
          touchAction: 'none',
        }}
      >
        <div className="boss-skill-stack">
          {([
            { slot: 2, id: slot2Id, state: slot2State },
            { slot: 1, id: slot1Id, state: slot1State },
          ] as const).map(({ slot, id, state }) => {
            const name = TECHNIQUE_CATALOG[id].shortName;
            const cooldown = state?.cooldownRemaining ?? 0;
            const remaining = cooldown / Math.max(cooldown, state?.cooldownTotal ?? 0, 0.01);
            return (
              <button
                key={slot}
                type="button"
                data-testid={'boss-skill-' + slot + '-btn'}
                className="boss-skill"
                data-slot={slot}
                data-aiming={skillDragUi?.slot === slot}
                data-cooling={cooldown > 0}
                aria-label={name}
                aria-disabled={cooldown > 0}
                style={{ '--boss-cooldown': remaining + 'turn' } as CSSProperties}
                onPointerDown={(e) => handleSkillPointerDown(slot, id, e)}
                onPointerMove={handleSkillPointerMove}
                onPointerUp={handleSkillPointerUp}
                onPointerCancel={handleSkillPointerCancel}
                onLostPointerCapture={handleSkillPointerCancel}
              >
                <span className="boss-skill-number" aria-hidden="true">{slot}</span>
                {cooldown > 0 ? <strong>{cooldown.toFixed(1)}</strong> : <TechniqueIcon id={id} size={30} />}
                <span className="boss-control-label">{name}</span>
              </button>
            );
          })}
        </div>

        {/* Right column: Ultimate (top) + Basic Attack (bottom-right) */}
        <div className="flex flex-col items-center gap-2.5">
          <div data-testid="boss-ultimate-btn">
            <UltimateRadialButton
              ki={hud?.ki ?? 0}
              status={hud?.ultimateStatus ?? 'CHARGING'}
              reason={hud?.ultimateReason}
              ultimateName={ultimateSpec.name}
              onCast={() => engineRef.current?.castUltimate()}
            />
          </div>

          <button
            type="button"
            data-testid="boss-basic-attack-btn"
            onPointerDown={handleBasicPointerDown}
            onPointerUp={handleBasicPointerEnd}
            onPointerCancel={handleBasicPointerEnd}
            onLostPointerCapture={handleBasicPointerEnd}
            className="boss-basic-attack"
            data-held={basicHeld}
          >
            <span className="text-[11px] font-black uppercase tracking-tight text-white">
              ĐÁNH
            </span>
            <span className="text-[9px] font-bold text-amber-200">THƯỜNG</span>
          </button>
        </div>
      </div>

      {/* Boss Skill Pickup Modal (only Skill Cards / Buffs) */}
      {pendingOffer && build && (
        <UpgradeModal
          offer={pendingOffer}
          build={build}
          onSelect={(optId) => void adventureSelectUpgradeOption(optId)}
        />
      )}

      {/* Ultimate Cuốn 360 CG Cut-in */}
      {cutIn && (
        <UltimateCutIn
          castId={cutIn.castId}
          ultimateId={cutIn.ultimateId}
          ultimateName={ultimateSpec.name}
          onComplete={() => {
            engineRef.current?.resolveUltimate(cutIn.castId);
            setCutIn(null);
          }}
        />
      )}

      {/* Pause & Countdown */}
      {phase.kind === 'pause_menu' && (
        <PauseOverlay
          title={`Tạm dừng · ${chapter.boss.name}`}
          onResume={resumeFromPauseMenu}
          onExitToLobby={() => void adventureAbandonRunToLobby()}
        />
      )}
      {phase.kind === 'countdown' && (
        <CountdownOverlay step={phase.step} />
      )}

      {/* Victory Overlay */}
      {adventureVictoryInfo && (
        <VictorySequence
          bossName={chapter.boss.name}
          chapterName={chapter.name}
          coins={adventureVictoryInfo.coins}
          exp={adventureVictoryInfo.exp}
          accountXp={profile.accountXp}
          leveledUp={adventureVictoryInfo.leveledUp}
          nextChapterId={adventureVictoryInfo.nextChapterId}
          onNextChapter={(nextId) => {
            adventureSelectChapter(nextId);
            void adventureStartOrContinueRun(nextId, true);
          }}
          onExitToLobby={() => navigate('U04_HUB')}
        />
      )}

      {/* Defeat Overlay */}
      {defeated && !adventureVictoryInfo && (
        <div
          className="boss-defeat absolute flex flex-col items-center justify-center px-6 text-center backdrop-blur-md"
          data-testid="boss-defeat-overlay"
        >
          <div className="text-xl font-black uppercase tracking-wider text-rose-400">
            THẤT BẠI
          </div>
          <p className="mt-1 max-w-xs text-xs text-slate-300">
            Buff từ giai đoạn leo tháp vẫn được giữ nguyên để bạn thử lại!
          </p>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              disabled={adventureSyncing}
              onClick={() => void handleRetryBoss()}
              className="rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-black text-slate-950"
            >
              THỬ LẠI
            </button>
            <button
              type="button"
              onClick={() => void adventureAbandonRunToLobby()}
              className="rounded-xl border border-slate-600 bg-slate-900 px-5 py-2.5 text-xs font-bold text-slate-200"
            >
              VỀ TRANG CHỦ
            </button>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}
