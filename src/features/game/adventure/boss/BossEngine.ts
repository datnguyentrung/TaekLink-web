import type {
  BossConfig,
  CombatStats,
  RunBuild,
  TechniqueId,
} from '../contracts/adventure.types.ts';
import { gameAudio } from '../../audio/GameAudioDirector.ts';
import { SPECIAL_TECHNIQUE_IDS } from '../catalog/skills.ts';
import {
  createPerfSampler,
  prefersReducedMotion,
  type PerfSampler,
} from '../runtime/lifecycle.ts';
import {
  ARENA_VIEW_SCALE_Y,
  ARENA_VIEW_TOP,
  BossRenderer,
  type JoystickVisualState,
} from './BossRenderer.ts';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BossSimulation,
  type BossArenaMode,
  type BossHudSnapshot,
  type UltimateCastRecord,
} from './BossSimulation.ts';

export interface BossEngineCallbacks {
  onHudSnapshot?: (snapshot: BossHudSnapshot) => void;
  onLootPicked?: (threshold: number) => void;
  onPracticeSkillComplete?: (skillId: TechniqueId) => void;
  onUltimateCast?: (cast: UltimateCastRecord) => void;
  onOutcome?: (outcome: 'victory' | 'defeat', snapshot: BossHudSnapshot) => void;
  onAutoPause?: () => void;
}

export interface BossEngineOptions {
  canvas: HTMLCanvasElement;
  boss: BossConfig;
  build: RunBuild;
  loadout?: TechniqueId[];
  stats?: CombatStats;
  ultimateId?: string;
  seed?: number;
  claimedLootThresholds?: number[];
  callbacks?: BossEngineCallbacks;
  spriteUrl?: string;
  autoBasicEnabled?: boolean;
}

interface ActivePointerJoy extends JoystickVisualState {
  id: number;
}

/**
 * Browser lifecycle controller for Boss Arena V2.1:
 * owns Canvas 2D RAF loop, pointer-captured floating joystick, keyboard input,
 * blur/visibility auto-pause, and throttled HUD snapshots.
 */
export class BossEngine {
  readonly sim: BossSimulation;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: BossRenderer;
  private readonly callbacks: BossEngineCallbacks;

  private rafId: number | null = null;
  private lastTime = 0;
  private hudAccumulator = 0;
  private hitStopTimer = 0;
  private destroyed = false;
  private readonly perfSampler: PerfSampler;

  private joy: ActivePointerJoy | null = null;
  private keys = new Set<string>();
  private modeBeforePause: BossArenaMode = 'combat';
  private showRangeNumbers = true;
  private practiceIndex = 0;
  private practiceTotal = 1;
  private autoBasicEnabled: boolean;

  constructor(options: BossEngineOptions) {
    this.autoBasicEnabled = Boolean(options.autoBasicEnabled);
    this.canvas = options.canvas;
    const pixelRatio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    this.canvas.width = Math.round(ARENA_WIDTH * pixelRatio);
    this.canvas.height = Math.round(ARENA_HEIGHT * pixelRatio);

    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('BossEngine requires a 2D canvas context');
    }
    ctx.scale(this.canvas.width / ARENA_WIDTH, this.canvas.height / ARENA_HEIGHT);

    this.sim = new BossSimulation({
      boss: options.boss,
      build: options.build,
      loadout: options.loadout,
      stats: options.stats,
      ultimateId: options.ultimateId,
      seed: options.seed,
      claimedLootThresholds: options.claimedLootThresholds,
      finisherDurationSec: prefersReducedMotion() ? 0 : 0.85,
      autoBasicEnabled: options.autoBasicEnabled,
    });
    this.renderer = new BossRenderer(ctx, options.spriteUrl);
    this.callbacks = options.callbacks ?? {};
    this.perfSampler = createPerfSampler('boss');

    this.bindEvents();
    this.emitHud();
    this.startLoop();
  }

  startPractice(skillId: TechniqueId, index = 0, total = 1): void {
    this.practiceIndex = index;
    this.practiceTotal = total;
    this.clearInput();
    this.sim.startPractice(skillId);
    this.emitHud();
  }

  beginCombat(): void {
    this.clearInput();
    this.sim.beginCombat();
    this.emitHud();
  }

  pause(): void {
    if (this.sim.mode !== 'combat' && this.sim.mode !== 'practice') {
      return;
    }
    this.modeBeforePause = this.sim.mode;
    this.sim.mode = 'paused';
    this.clearInput();
    this.emitHud();
  }

  resume(): void {
    if (this.sim.mode !== 'paused') {
      return;
    }
    this.sim.mode = this.modeBeforePause;
    this.lastTime = performance.now();
    this.clearInput();
    this.emitHud();
  }

  syncBuild(build: RunBuild): void {
    this.sim.syncBuild(build);
    this.emitHud();
  }

  resetForRetry(climbingBuild: RunBuild, seed?: number): void {
    this.clearInput();
    this.sim.resetForRetry(climbingBuild, seed);
    this.lastTime = performance.now();
    this.emitHud();
  }

  setShowRangeNumbers(show: boolean): void {
    this.showRangeNumbers = show;
  }

  setAutoBasicEnabled(enabled: boolean): void {
    this.autoBasicEnabled = enabled;
    this.sim.setAutoBasicEnabled(enabled);
  }

  setJoystickVector(dx: number, dy: number): void {
    if (dx === 0 && dy === 0) {
      this.joy = null;
    } else {
      this.joy = { id: -1, x: 0, y: 0, dx, dy };
    }
  }

  setBasicFireHeld(held: boolean): void {
    this.sim.setAutoBasicEnabled(held || this.autoBasicEnabled);
    if (held) {
      gameAudio.unlockOnGesture();
      this.sim.fireBasicShot();
      this.emitHud();
    }
  }

  castTechnique(
    techId: TechniqueId,
    aim?: { dirX?: number; dirY?: number; targetX?: number; targetY?: number }
  ) {
    gameAudio.unlockOnGesture();
    const res = this.sim.castTechnique(techId, aim);
    if (res) {
      gameAudio.playCue('UI_TAP');
    }
    this.emitHud();
    return res;
  }

  setAimPreview(preview: import('./BossSimulation').AimPreviewState | null): void {
    this.sim.setAimPreview(preview);
  }

  clearAimPreview(): void {
    this.sim.clearAimPreview();
  }

  getPlayerPos(): { x: number; y: number } {
    return { x: this.sim.player.x, y: this.sim.player.y };
  }

  getBossPos(): { x: number; y: number } {
    return { x: this.sim.boss.x, y: this.sim.boss.y };
  }

  beginCharge(): void {
    gameAudio.unlockOnGesture();
    this.sim.beginCharge();
    this.emitHud();
  }

  releaseCharge(): void {
    const res = this.sim.releaseCharge();
    if (res) {
      gameAudio.playCue(res.quality === 'perfect' ? 'CRITICAL' : 'UI_TAP');
      if (res.quality === 'perfect' && !prefersReducedMotion() && typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(22);
        } catch {
          // Ignore unsupported vibrate
        }
      }
    }
    this.emitHud();
  }

  cancelCharge(): void {
    this.sim.cancelCharge();
    this.emitHud();
  }

  switchTechnique(techId: TechniqueId): boolean {
    const ok = this.sim.switchTechnique(techId);
    if (ok) {
      gameAudio.playCue('UI_TAP');
      this.emitHud();
    }
    return ok;
  }

  castUltimate(): UltimateCastRecord | null {
    const record = this.sim.castUltimate();
    if (record) {
      this.clearInput();
      this.emitHud();
      this.callbacks.onUltimateCast?.(record);
    } else {
      this.emitHud();
    }
    return record;
  }

  resolveUltimate(castId: string): boolean {
    const resolved = this.sim.resolveUltimate(castId);
    if (resolved) {
      this.lastTime = performance.now();
      gameAudio.playCue('CRITICAL');
      if (!prefersReducedMotion()) {
        this.hitStopTimer = 0.04;
      }
      this.emitHud();
      if (this.sim.finishing) {
        gameAudio.playCue('WIN');
      } else if (this.sim.mode === 'victory' || this.sim.mode === 'defeat') {
        gameAudio.playCue(this.sim.mode === 'victory' ? 'WIN' : 'DEFEAT');
        this.callbacks.onOutcome?.(this.sim.mode, this.sim.getHudSnapshot());
      }
    }
    return resolved;
  }

  getSnapshot(): BossHudSnapshot {
    return this.sim.getHudSnapshot();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.perfSampler.destroy();
    this.unbindEvents();
    this.clearInput();
  }

  private clearInput(): void {
    this.joy = null;
    this.keys.clear();
    this.sim.cancelCharge();
    this.sim.setAutoBasicEnabled(this.autoBasicEnabled);
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      if (this.destroyed) return;
      const dt = Math.min(0.035, Math.max(0, (now - this.lastTime) / 1000));
      this.lastTime = now;
      const { x: previousX, y: previousY } = this.sim.player;

      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      } else if (this.sim.mode === 'combat' || this.sim.mode === 'practice') {
        const wasFinishing = this.sim.finishing;
        const input = this.readInputVector();
        const events = this.sim.step(dt, input);

        if (!wasFinishing && this.sim.finishing) {
          gameAudio.playCue('WIN');
          if (!prefersReducedMotion()) {
            this.hitStopTimer = 0.04;
          }
        }

        if (events.telegraphStarted) {
          gameAudio.playCue('BOSS_WARNING');
        }
        if (events.phaseTransition) {
          gameAudio.playCue('SHIELD_BREAK');
        }
        if (events.guardBroken) {
          gameAudio.playCue('SHIELD_BREAK');
        }
        if (events.hitSkill) {
          const isSpecial = (SPECIAL_TECHNIQUE_IDS as readonly string[]).includes(
            events.hitSkill
          );
          gameAudio.playCue(isSpecial ? 'CRITICAL' : 'HIT');
        }
        if (events.hitstopSec > 0 && !prefersReducedMotion()) {
          this.hitStopTimer = Math.max(this.hitStopTimer, events.hitstopSec);
        }

        if (events.practiceCompletedSkill) {
          this.clearInput();
          this.emitHud();
          this.callbacks.onPracticeSkillComplete?.(events.practiceCompletedSkill);
        } else if (events.lootPickedThreshold !== null) {
          gameAudio.playCue('BUFF');
          this.pause();
          this.callbacks.onLootPicked?.(events.lootPickedThreshold);
        } else if (events.outcome) {
          gameAudio.playCue(events.outcome === 'victory' ? 'WIN' : 'DEFEAT');
          this.clearInput();
          this.emitHud();
          this.callbacks.onOutcome?.(events.outcome, this.sim.getHudSnapshot());
        }
      }

      this.renderer.render(this.sim, {
        movement: this.readInputVector(),
        showRangeNumbers: this.showRangeNumbers,
        practiceIndex: this.practiceIndex,
        practiceTotal: this.practiceTotal,
        isMoving: this.sim.mode === 'paused'
          ? false
          : Math.hypot(this.sim.player.x - previousX, this.sim.player.y - previousY) > 0.05,
      });

      this.hudAccumulator += dt;
      if (this.hudAccumulator >= 0.08) {
        this.hudAccumulator = 0;
        this.emitHud();
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private emitHud(): void {
    this.callbacks.onHudSnapshot?.(this.sim.getHudSnapshot());
  }

  private readInputVector(): { moveX: number; moveY: number } {
    const keyX =
      (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) -
      (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0);
    const keyY =
      (this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0) -
      (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0);

    return {
      moveX: (this.joy?.dx ?? 0) + keyX,
      moveY: (this.joy?.dy ?? 0) + keyY,
    };
  }

  private toArenaPoint(e: PointerEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    const rotated = this.canvas.parentElement?.dataset.rotated === 'true';
    const width = rotated ? r.height : r.width;
    const height = rotated ? r.width : r.height;
    const x = rotated ? e.clientY - r.top : e.clientX - r.left;
    const y = rotated ? r.right - e.clientX : e.clientY - r.top;
    return {
      x: x * ARENA_WIDTH / Math.max(1, width),
      y: (y * ARENA_HEIGHT / Math.max(1, height) - ARENA_VIEW_TOP) / ARENA_VIEW_SCALE_Y,
    };
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    gameAudio.unlockOnGesture();
    if (
      (this.sim.mode !== 'combat' && this.sim.mode !== 'practice') ||
      this.joy
    ) {
      return;
    }
    const p = this.toArenaPoint(e);
    this.joy = { id: e.pointerId, x: p.x, y: p.y, dx: 0, dy: 0 };
    if (typeof this.canvas.setPointerCapture === 'function') {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events without active capture
      }
    }
    e.preventDefault();
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.joy || e.pointerId !== this.joy.id) return;
    const p = this.toArenaPoint(e);
    const dx = p.x - this.joy.x;
    const dy = p.y - this.joy.y;
    const len = Math.hypot(dx, dy);
    this.joy.dx = dx / Math.max(38, len);
    this.joy.dy = dy / Math.max(38, len);
  };

  private readonly onPointerEnd = (e: PointerEvent): void => {
    if (this.joy?.id === e.pointerId) {
      this.joy = null;
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    gameAudio.unlockOnGesture();
    if (this.sim.mode !== 'combat' && this.sim.mode !== 'practice') return;
    const k = e.key.toLowerCase();
    if (k === '1' || k === '2' || k === '3') {
      const idx = Number(k) - 1;
      const techId = this.sim.player.loadout[idx];
      if (techId) {
        this.switchTechnique(techId);
      }
      return;
    }
    if (
      [
        'arrowup',
        'arrowdown',
        'arrowleft',
        'arrowright',
        'w',
        'a',
        's',
        'd',
        ' ',
      ].includes(k)
    ) {
      e.preventDefault();
      if (k === ' ') {
        if (!e.repeat) {
          this.beginCharge();
        }
      } else {
        this.keys.add(k);
      }
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (k === ' ') {
      e.preventDefault();
      this.releaseCharge();
    } else {
      this.keys.delete(k);
    }
  };

  private readonly onWindowBlur = (): void => {
    this.clearInput();
  };

  private readonly onVisibilityChange = (): void => {
    if (
      document.hidden &&
      (this.sim.mode === 'combat' || this.sim.mode === 'practice')
    ) {
      this.pause();
      this.callbacks.onAutoPause?.();
    }
  };

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerEnd);
    this.canvas.addEventListener('pointercancel', this.onPointerEnd);
    this.canvas.addEventListener('lostpointercapture', this.onPointerEnd);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private unbindEvents(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerEnd);
    this.canvas.removeEventListener('pointercancel', this.onPointerEnd);
    this.canvas.removeEventListener('lostpointercapture', this.onPointerEnd);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }
}
