/**
 * ClimbingEngine — Canvas 2D renderer, multi-touch + keyboard input manager,
 * fixed 120Hz simulation driver, and 12Hz HUD snapshot emitter for TaekLink .
 */

import type { ChapterDefinition } from '../contracts/adventure.types';
import { gameAudio } from '../../audio/GameAudioDirector';
import {
  createPerfSampler,
  getCachedImageSync,
  loadCachedImage,
  prefersReducedMotion,
  type PerfSampler,
} from '../runtime/lifecycle';
import { ClimbSpriteSheet } from './sprite-sheet';
import {
  JUMP_CONFIG,
  PLAYER_HITBOX,
  advanceClimbSimulation,
  cancelCharge,
  chapterToClimbLevel,
  clamp,
  createInitialClimbState,
  getChargeBandColor,
  jumpPower,
  type ClimbAnimState,
  type ClimbInputState,
  type ClimbLevelDef,
  type ClimbWorldState,
  type MoveDir,
} from './physics';

export interface ClimbingHudSnapshot {
  heightPx: number;
  bestHeightPx: number;
  gateHeightPx: number;
  progressRatio: number;
  chargePower: number;
  chargeBand: 'green' | 'yellow' | 'orange' | 'red' | 'max';
  animState: ClimbAnimState;
  grounded: boolean;
  atBossGate: boolean;
  visitedCount: number;
  totalPlatforms: number;
  collectedSealIds: string[];
  lastSafePos: { x: number; y: number };
}

export interface ClimbingEngineCallbacks {
  onHudSnapshot?: (snapshot: ClimbingHudSnapshot) => void;
  onCoinsEarned?: (amount: number, newlyVisitedPlatformIds: string[]) => void;
  onSealCollected?: (sealId: string, snapshot: ClimbingHudSnapshot) => void;
  onBossGatePrompt?: (atGate: boolean) => void;
  onAutoPause?: () => void;
  onHardLand?: () => void;
}

export interface ClimbingEngineOptions {
  canvas: HTMLCanvasElement;
  level?: ClimbLevelDef;
  chapter?: ChapterDefinition;
  callbacks?: ClimbingEngineCallbacks;
  climbRecoverMult?: number;
  visitedPlatformIds?: Iterable<string>;
  collectedSealIds?: Iterable<string>;
  restorePos?: { x: number; y: number } | null;
  tbotSpriteUrl?: string;
  tbotClimbSheetUrl?: string;
}

const SEAL_ORB_URL = '/game/adventure/pickups/seal-vodao-orb.png';

interface ChapterPalette {
  skyTop: string;
  skyBottom: string;
  distantSilhouette: string;
  midSilhouette: string;
  platformFill: string;
  platformTop: string;
  platformBorder: string;
  floorFill: string;
  accent: string;
  bgLayers: {
    far: string;
    mid: string;
    ground: string;
  };
}

interface ClimbParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'dust' | 'spark' | 'ring';
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
}

function getChapterPalette(chapterId: string): ChapterPalette {
  if (chapterId.includes('bamboo') || chapterId.includes('ch2')) {
    return {
      skyTop: '#0d2621',
      skyBottom: '#1a4236',
      distantSilhouette: '#133329',
      midSilhouette: '#1f4d3f',
      platformFill: '#3b5e3c',
      platformTop: '#7cc973',
      platformBorder: '#243d25',
      floorFill: '#213b27',
      accent: '#8be884',
      bgLayers: {
        far: '/backgrounds/ch02/BG_CH02_FAR.png',
        mid: '/backgrounds/ch02/BG_CH02_MID.png',
        ground: '/backgrounds/ch02/BG_CH02_GROUND.png',
      },
    };
  }
  if (chapterId.includes('cliff') || chapterId.includes('ch3')) {
    return {
      skyTop: '#16142c',
      skyBottom: '#2d254c',
      distantSilhouette: '#211c3d',
      midSilhouette: '#352d5c',
      platformFill: '#4a4763',
      platformTop: '#a7a4d6',
      platformBorder: '#29263b',
      floorFill: '#2c2842',
      accent: '#c4b5fd',
      bgLayers: {
        far: '/backgrounds/ch03/BG_CH03_FAR.png',
        mid: '/backgrounds/ch03/BG_CH03_MID.png',
        ground: '/backgrounds/ch03/BG_CH03_GROUND.png',
      },
    };
  }
  // Default: ch1_dojo
  return {
    skyTop: '#1d1619',
    skyBottom: '#3c2420',
    distantSilhouette: '#2b1b1d',
    midSilhouette: '#4a2c25',
    platformFill: '#6b4226',
    platformTop: '#e09f5a',
    platformBorder: '#3b2110',
    floorFill: '#3b2418',
    accent: '#fbbf24',
    bgLayers: {
      far: '/backgrounds/ch01/BG_CH01_FAR.png',
      mid: '/backgrounds/ch01/BG_CH01_MID.png',
      ground: '/backgrounds/ch01/BG_CH01_GROUND.png',
    },
  };
}

export class ClimbingEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly level: ClimbLevelDef;
  private readonly callbacks: ClimbingEngineCallbacks;
  private readonly world: ClimbWorldState;
  private readonly palette: ChapterPalette;

  private readonly keysHeld = new Set<string>();
  private readonly buttonHeld = { left: false, right: false, jump: false };
  private tiltDir: MoveDir = 0;

  private readonly spriteSheet: ClimbSpriteSheet;
  private spriteImg: HTMLImageElement | null = null;
  private spriteLoaded = false;
  private bgFarImg: HTMLImageElement | null = null;
  private bgMidImg: HTMLImageElement | null = null;
  private bgGroundImg: HTMLImageElement | null = null;
  private splatAudioCtx: AudioContext | null = null;
  private readonly perfSampler: PerfSampler;
  private readonly reducedMotion: boolean;
  private readonly particles: ClimbParticle[] = [];
  private readonly floatingTexts: FloatingText[] = [];
  private chargeSparkAccum = 0;

  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private paused = false;
  private destroyed = false;
  private lastFrameTimeMs = 0;
  private lastHudEmitMs = 0;
  private prevAtGate = false;
  private visualTimeSec = 0;
  private logicalWidth = JUMP_CONFIG.worldWidth;
  private logicalHeight = 570;

  private readonly handleKeyDownBound: (e: KeyboardEvent) => void;
  private readonly handleKeyUpBound: (e: KeyboardEvent) => void;
  private readonly handleBlurBound: () => void;
  private readonly handleVisibilityBound: () => void;

  constructor(options: ClimbingEngineOptions) {
    this.canvas = options.canvas;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('ClimbingEngine: 2D canvas context unavailable.');
    }
    if (!options.level && !options.chapter) {
      throw new Error('ClimbingEngine: either level or chapter must be provided.');
    }
    const resolvedLevel = options.level ?? chapterToClimbLevel(options.chapter!);

    this.ctx = ctx;
    this.level = resolvedLevel;
    this.callbacks = options.callbacks ?? {};
    this.palette = getChapterPalette(resolvedLevel.id);

    this.world = createInitialClimbState(resolvedLevel, {
      viewportHeight: this.logicalHeight,
      climbRecoverMult: options.climbRecoverMult,
      visitedPlatformIds: options.visitedPlatformIds,
      collectedSealIds: options.collectedSealIds,
      restorePos: options.restorePos,
    });

    // Load 4x3 climb spritesheet + static TBot fallback via deduplicated lifecycle cache
    this.reducedMotion = prefersReducedMotion();
    this.perfSampler = createPerfSampler('climbing');
    this.spriteSheet = new ClimbSpriteSheet(
      options.tbotClimbSheetUrl ?? '/game/adventure/tbot-climb-sheet.png',
    );
    const spriteUrl = options.tbotSpriteUrl ?? '/game/adventure/tbot.webp';
    const cachedSprite = getCachedImageSync(spriteUrl);
    if (cachedSprite && cachedSprite.naturalWidth > 0) {
      this.spriteImg = cachedSprite;
      this.spriteLoaded = true;
    } else if (typeof Image !== 'undefined') {
      void loadCachedImage(spriteUrl).then((img) => {
        if (!this.destroyed && img && img.naturalWidth > 0) {
          this.spriteImg = img;
          this.spriteLoaded = true;
        }
      });
    }

    // Load 3-layer chapter parallax backgrounds via deduplicated cache
    const { far, mid, ground } = this.palette.bgLayers;
    this.bgFarImg = getCachedImageSync(far);
    this.bgMidImg = getCachedImageSync(mid);
    this.bgGroundImg = getCachedImageSync(ground);
    if (!this.bgFarImg && typeof Image !== 'undefined') {
      void loadCachedImage(far).then((img) => {
        if (!this.destroyed && img && img.naturalWidth > 0) this.bgFarImg = img;
      });
    }
    if (!this.bgMidImg && typeof Image !== 'undefined') {
      void loadCachedImage(mid).then((img) => {
        if (!this.destroyed && img && img.naturalWidth > 0) this.bgMidImg = img;
      });
    }
    if (!this.bgGroundImg && typeof Image !== 'undefined') {
      void loadCachedImage(ground).then((img) => {
        if (!this.destroyed && img && img.naturalWidth > 0) this.bgGroundImg = img;
      });
    }
    if (typeof Image !== 'undefined') {
      void loadCachedImage(SEAL_ORB_URL);
    }

    this.handleKeyDownBound = this.onKeyDown.bind(this);
    this.handleKeyUpBound = this.onKeyUp.bind(this);
    this.handleBlurBound = this.onWindowBlurOrHide.bind(this);
    this.handleVisibilityBound = () => {
      if (document.hidden) {
        this.onWindowBlurOrHide();
      }
    };

    this.bindEvents();
    this.syncCanvasSize();
    this.emitHudSnapshot(true);
    this.startLoop();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    window.addEventListener('blur', this.handleBlurBound);
    document.addEventListener('visibilitychange', this.handleVisibilityBound);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.syncCanvasSize();
      });
      this.resizeObserver.observe(this.canvas);
    }
  }

  private syncCanvasSize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = rect.width > 0 ? rect.width : 360;
    const cssH = rect.height > 0 ? rect.height : 570;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);

    // Keep logical worldWidth = 360, derive logicalHeight from aspect ratio
    this.logicalWidth = JUMP_CONFIG.worldWidth;
    this.logicalHeight = clamp((cssH / cssW) * JUMP_CONFIG.worldWidth, 420, 800);
    this.world.viewportHeight = this.logicalHeight;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.destroyed || this.paused) return;
    if (
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'ArrowUp' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }
    this.keysHeld.add(e.code);
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keysHeld.delete(e.code);
  }

  private onWindowBlurOrHide(): void {
    this.cancelAllInputs();
    if (!this.paused && !this.destroyed) {
      this.pause();
      this.callbacks.onAutoPause?.();
    }
  }

  /**
   * Called by React multi-touch buttons (Left, Jump, Right).
   */
  public setControlInput(control: 'left' | 'right' | 'jump', pressed: boolean): void {
    if (this.destroyed) return;
    this.buttonHeld[control] = pressed;
  }

  /** Discard the jump charge without launching or clearing left/right steering. */
  public cancelJumpCharge(): void {
    if (this.destroyed) return;
    this.buttonHeld.jump = false;
    cancelCharge(this.world);
    this.emitHudSnapshot(true);
  }

  /**
   * Called by DeviceOrientation tilt listener for mid-air / ground steering.
   */
  public setTiltInput(dir: MoveDir): void {
    if (this.destroyed) return;
    this.tiltDir = dir;
  }

  /**
   * Clears all keyboard/pointer inputs and cancels any active jump charge without launching.
   */
  public cancelAllInputs(): void {
    this.keysHeld.clear();
    this.buttonHeld.left = false;
    this.buttonHeld.right = false;
    this.buttonHeld.jump = false;
    this.tiltDir = 0;
    cancelCharge(this.world);
  }

  public pause(): void {
    this.paused = true;
    this.cancelAllInputs();
  }

  public resume(): void {
    if (this.destroyed) return;
    this.paused = false;
    // Reset frame clock so background time is never caught up
    this.lastFrameTimeMs = performance.now();
  }

  public getSnapshot(): ClimbingHudSnapshot {
    const p = this.world.player;
    const gateHeightPx = Math.max(1, this.level.floorY - this.level.gate.y);
    const heightPx = Math.max(0, this.level.floorY - p.y);
    const power = p.charging ? jumpPower(p.chargeMs) : 0;
    const bandInfo = getChargeBandColor(power);

    return {
      heightPx: Math.round(heightPx),
      bestHeightPx: Math.round(this.world.bestHeightPx),
      gateHeightPx: Math.round(gateHeightPx),
      progressRatio: clamp(heightPx / gateHeightPx, 0, 1),
      chargePower: power,
      chargeBand: bandInfo.band,
      animState: p.animState,
      grounded: p.grounded,
      atBossGate: this.prevAtGate,
      visitedCount: this.world.visitedPlatformIds.size,
      totalPlatforms: this.level.platforms.length,
      collectedSealIds: Array.from(this.world.collectedSealIds),
      lastSafePos: { x: this.world.lastSafeX, y: this.world.lastSafeY },
    };
  }

  private getCombinedInput(): ClimbInputState {
    const left =
      this.buttonHeld.left ||
      this.keysHeld.has('ArrowLeft') ||
      this.keysHeld.has('KeyA');
    const right =
      this.buttonHeld.right ||
      this.keysHeld.has('ArrowRight') ||
      this.keysHeld.has('KeyD');
    const jumpHeld =
      this.buttonHeld.jump ||
      this.keysHeld.has('Space') ||
      this.keysHeld.has('ArrowUp') ||
      this.keysHeld.has('KeyW');

    return { left, right, jumpHeld, tiltDir: this.tiltDir };
  }

  private startLoop(): void {
    this.lastFrameTimeMs = performance.now();
    const tick = (nowMs: number) => {
      if (this.destroyed) return;
      const rawDt = Math.max(0, (nowMs - this.lastFrameTimeMs) / 1000);
      this.lastFrameTimeMs = nowMs;

      if (!this.paused) {
        const clampedVisualDt = Math.min(rawDt, 0.1);
        this.visualTimeSec += clampedVisualDt;
        const events = advanceClimbSimulation(
          this.world,
          this.level,
          this.getCombinedInput(),
          rawDt,
        );

        this.updateVfx(clampedVisualDt);

        if (events.jumped) {
          gameAudio.playCue('DASH');
        }
        if (events.hardLanded) {
          this.spawnHardLandVfx(this.world.player.x, this.world.player.y);
          gameAudio.playCue('HIT_HEAVY');
          this.playSplatSfx();
          this.callbacks.onHardLand?.();
        } else if (events.landed) {
          this.spawnSoftLandVfx(this.world.player.x, this.world.player.y);
          gameAudio.playCue('UI_TAP');
        }
        if (events.coinsEarned > 0) {
          this.spawnCoinVfx(this.world.player.x, this.world.player.y - 36, events.coinsEarned);
          gameAudio.playCue('COIN');
          this.callbacks.onCoinsEarned?.(
            events.coinsEarned,
            events.newlyVisitedPlatformIds,
          );
        }
        const atGateChanged = events.atBossGate !== this.prevAtGate;
        if (atGateChanged) {
          this.prevAtGate = events.atBossGate;
          this.callbacks.onBossGatePrompt?.(events.atBossGate);
        }
        if (events.triggeredSealId) {
          this.spawnSealVfx(this.world.player.x, this.world.player.y - 26);
          gameAudio.playCue('UPGRADE');
          const snap = this.getSnapshot();
          this.callbacks.onSealCollected?.(events.triggeredSealId, snap);
        }

        const shouldEmitImmediate =
          events.landed ||
          events.hardLanded ||
          events.coinsEarned > 0 ||
          events.triggeredSealId !== null ||
          atGateChanged;

        if (shouldEmitImmediate || nowMs - this.lastHudEmitMs >= 80) {
          this.emitHudSnapshot(true, nowMs);
        }
      }

      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private emitHudSnapshot(force = false, nowMs = performance.now()): void {
    if (!force && nowMs - this.lastHudEmitMs < 80) return;
    this.lastHudEmitMs = nowMs;
    this.callbacks.onHudSnapshot?.(this.getSnapshot());
  }

  private render(): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (cw === 0 || ch === 0) return;

    const scaleX = cw / this.logicalWidth;
    const scaleY = ch / this.logicalHeight;

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    // 1. Sky / Chapter Background
    const grad = ctx.createLinearGradient(0, 0, 0, this.logicalHeight);
    grad.addColorStop(0, this.palette.skyTop);
    grad.addColorStop(1, this.palette.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);

    // 2. Parallax Silhouettes
    this.renderParallax(ctx);

    // 3. World Space Transform (Camera Y-only)
    ctx.save();
    ctx.translate(0, -this.world.cameraY);

    // Safe bottom floor
    ctx.fillStyle = this.palette.floorFill;
    ctx.fillRect(0, this.level.floorY, this.logicalWidth, 240);
    ctx.fillStyle = this.palette.platformTop;
    ctx.fillRect(0, this.level.floorY, this.logicalWidth, 4);

    // Platforms + first-time coins
    this.renderPlatforms(ctx);

    // Boss Gate
    this.renderGate(ctx);

    // Seals
    this.renderSeals(ctx);

    // Player (TBot + fallback)
    this.renderPlayer(ctx);

    // World-space VFX particles & floating text
    this.renderVfx(ctx);

    ctx.restore();

    // 4. Vertical KI Charge Bar (left edge HUD inside canvas)
    this.renderKiBar(ctx);

    ctx.restore();
  }

  private drawParallaxImageLayer(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    parallaxFactor: number,
    alpha: number,
  ): void {
    const camY = this.world.cameraY;
    const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
    const drawW = this.logicalWidth;
    const drawH = Math.max(this.logicalHeight, drawW * aspect);
    const shift = ((-camY * parallaxFactor) % drawH + drawH) % drawH;

    ctx.save();
    ctx.globalAlpha = alpha;
    for (let y = shift - drawH; y < this.logicalHeight; y += drawH) {
      ctx.drawImage(img, 0, y, drawW, drawH);
    }
    ctx.restore();
  }

  private renderParallax(ctx: CanvasRenderingContext2D): void {
    const hasImages = Boolean(this.bgFarImg || this.bgMidImg || this.bgGroundImg);

    if (this.bgFarImg) {
      this.drawParallaxImageLayer(ctx, this.bgFarImg, 0.14, 0.88);
    }
    if (this.bgMidImg) {
      this.drawParallaxImageLayer(ctx, this.bgMidImg, 0.32, 0.58);
    }
    if (this.bgGroundImg) {
      this.drawParallaxImageLayer(ctx, this.bgGroundImg, 0.52, 0.35);
    }

    if (hasImages) {
      // Subtle atmospheric scrim so platforms, coins, seals & TBot stay high-contrast
      ctx.fillStyle = 'rgba(10, 14, 24, 0.32)';
      ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
      return;
    }

    const camY = this.world.cameraY;
    // Fallback silhouettes when background images are still loading
    ctx.fillStyle = this.palette.distantSilhouette;
    const step = 140;
    const offset = ((-camY * 0.2) % step + step) % step;
    for (let y = offset - step; y < this.logicalHeight + step; y += step) {
      ctx.fillRect(24, y, 22, 95);
      ctx.fillRect(312, y + 35, 24, 105);
    }

    ctx.fillStyle = this.palette.midSilhouette;
    const midStep = 200;
    const midOffset = ((-camY * 0.45) % midStep + midStep) % midStep;
    for (let y = midOffset - midStep; y < this.logicalHeight + midStep; y += midStep) {
      ctx.fillRect(0, y, 10, 120);
      ctx.fillRect(this.logicalWidth - 10, y + 50, 10, 120);
    }
  }

  private spawnSoftLandVfx(x: number, y: number): void {
    if (this.reducedMotion) return;
    for (let i = 0; i < 6; i++) {
      const dir = i % 2 === 0 ? -1 : 1;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y - 2,
        vx: dir * (22 + Math.random() * 38),
        vy: -(8 + Math.random() * 24),
        life: 0,
        maxLife: 0.28 + Math.random() * 0.14,
        size: 3 + Math.random() * 2.5,
        color: 'rgba(226, 232, 240, 0.75)',
        kind: 'dust',
      });
    }
  }

  private spawnHardLandVfx(x: number, y: number): void {
    if (this.reducedMotion) return;
    this.particles.push({
      x,
      y: y - 2,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.36,
      size: 10,
      color: '#fbbf24',
      kind: 'ring',
    });
    for (let i = 0; i < 14; i++) {
      const dir = i < 7 ? -1 : 1;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 20,
        y: y - 2,
        vx: dir * (40 + Math.random() * 75),
        vy: -(16 + Math.random() * 42),
        life: 0,
        maxLife: 0.42 + Math.random() * 0.18,
        size: 4 + Math.random() * 3.5,
        color: 'rgba(248, 250, 252, 0.85)',
        kind: 'dust',
      });
    }
  }

  private spawnCoinVfx(x: number, y: number, amount: number): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -36,
      life: 0,
      maxLife: 0.85,
      text: `+${amount}`,
      color: '#fde047',
    });
    if (this.reducedMotion) return;
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * (45 + Math.random() * 25),
        vy: Math.sin(angle) * (45 + Math.random() * 25) - 10,
        life: 0,
        maxLife: 0.35,
        size: 3,
        color: '#fbbf24',
        kind: 'spark',
      });
    }
  }

  private spawnSealVfx(x: number, y: number): void {
    if (this.reducedMotion) return;
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.45,
      size: 14,
      color: '#f59e0b',
      kind: 'ring',
    });
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * (60 + Math.random() * 35),
        vy: Math.sin(angle) * (60 + Math.random() * 35),
        life: 0,
        maxLife: 0.45,
        size: 3.5,
        color: '#fef08a',
        kind: 'spark',
      });
    }
  }

  private updateVfx(dt: number): void {
    const p = this.world.player;
    if (!this.reducedMotion && p.charging) {
      this.chargeSparkAccum += dt;
      if (this.chargeSparkAccum >= 0.055) {
        this.chargeSparkAccum = 0;
        const power = jumpPower(p.chargeMs);
        const band = getChargeBandColor(power);
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 26,
          y: p.y - 6 - Math.random() * 14,
          vx: (Math.random() - 0.5) * 16,
          vy: -(32 + power * 48),
          life: 0,
          maxLife: 0.32,
          size: 2.2 + power * 1.6,
          color: band.hex,
          kind: 'spark',
        });
      }
    } else {
      this.chargeSparkAccum = 0;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === 'dust') {
        pt.vy += 120 * dt;
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
    }
  }

  private renderVfx(ctx: CanvasRenderingContext2D): void {
    for (const pt of this.particles) {
      const t = pt.life / pt.maxLife;
      const alpha = Math.max(0, 1 - t);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (pt.kind === 'ring') {
        const rx = pt.size + t * 38;
        const ry = Math.max(4, (pt.size + t * 18) * 0.36);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 2.5 * (1 - t * 0.5);
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const ft of this.floatingTexts) {
      const t = ft.life / ft.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 3;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  private renderPlatforms(ctx: CanvasRenderingContext2D): void {
    const camTop = this.world.cameraY - 40;
    const camBottom = this.world.cameraY + this.logicalHeight + 40;

    for (const plat of this.level.platforms) {
      const h = plat.height ?? 14;
      if (plat.y + h < camTop || plat.y > camBottom) continue;

      // Platform body
      ctx.fillStyle = plat.solid ? '#475569' : this.palette.platformFill;
      ctx.beginPath();
      ctx.roundRect(plat.x, plat.y, plat.width, h, 4);
      ctx.fill();

      // Top highlight lip
      ctx.fillStyle = plat.solid ? '#94a3b8' : this.palette.platformTop;
      ctx.fillRect(plat.x + 2, plat.y, Math.max(0, plat.width - 4), 3);

      // Border
      ctx.strokeStyle = this.palette.platformBorder;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(plat.x, plat.y, plat.width, h);

      // First-time coin indicator if unvisited
      if (!this.world.visitedPlatformIds.has(plat.id)) {
        const cx = plat.x + plat.width * 0.5;
        const bobAmp = this.reducedMotion ? 0 : 2.5;
        const cy = plat.y - 14 + Math.sin(this.visualTimeSec * 4 + plat.x) * bobAmp;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  private renderSeals(ctx: CanvasRenderingContext2D): void {
    const camTop = this.world.cameraY - 40;
    const camBottom = this.world.cameraY + this.logicalHeight + 40;
    const orb = getCachedImageSync(SEAL_ORB_URL);

    for (const seal of this.level.seals) {
      if (this.world.collectedSealIds.has(seal.id)) continue;
      if (seal.y < camTop || seal.y > camBottom) continue;

      const t = this.visualTimeSec;
      const bob = this.reducedMotion ? 0 : Math.sin(t * 3.4 + seal.x) * 3.5;
      const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4.8 + seal.y);
      const sy = seal.y + bob;

      // Dynamic ground shadow
      ctx.save();
      const shadowScale = this.reducedMotion ? 1 : 1 - (bob + 3.5) * 0.025;
      ctx.fillStyle = 'rgba(8, 15, 24, 0.45)';
      ctx.beginPath();
      ctx.ellipse(seal.x, seal.y + 17, 13 * shadowScale, 4.5 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Pulsing golden glow
      ctx.fillStyle = `rgba(251, 191, 36, ${0.18 + pulse * 0.14})`;
      ctx.beginPath();
      ctx.arc(seal.x, sy, 21 + pulse * 4, 0, Math.PI * 2);
      ctx.fill();

      // Orbiting golden particles
      if (!this.reducedMotion) {
        ctx.fillStyle = '#fef08a';
        for (let i = 0; i < 3; i++) {
          const ang = t * 2.6 + (i * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(seal.x + Math.cos(ang) * 16, sy + Math.sin(ang) * 9, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (orb && orb.naturalWidth > 0 && orb.naturalHeight > 0) {
        const size = 34;
        ctx.translate(seal.x, sy);
        if (!this.reducedMotion) {
          ctx.rotate(Math.sin(t * 2 + seal.x) * 0.08);
        }
        ctx.drawImage(orb, -size / 2, -size / 2, size, size);
      } else {
        // Fallback diamond seal core
        ctx.translate(seal.x, sy);
        if (!this.reducedMotion) {
          ctx.rotate(t * 1.2);
        }
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(11, 0);
        ctx.lineTo(0, 11);
        ctx.lineTo(-11, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private renderGate(ctx: CanvasRenderingContext2D): void {
    const g = this.level.gate;
    const camTop = this.world.cameraY - 80;
    const camBottom = this.world.cameraY + this.logicalHeight + 80;
    if (g.y + g.height < camTop || g.y > camBottom) return;

    ctx.save();
    // Gate arch
    ctx.fillStyle = 'rgba(215, 17, 19, 0.28)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(g.x, g.y, g.width, g.height, [20, 20, 4, 4]);
    ctx.fill();
    ctx.stroke();

    // Inner portal swirl
    const pulse = 0.65 + 0.35 * Math.sin(this.visualTimeSec * 3.5);
    ctx.fillStyle = `rgba(251, 191, 36, ${0.22 * pulse})`;
    ctx.beginPath();
    ctx.roundRect(g.x + 6, g.y + 8, g.width - 12, g.height - 12, [14, 14, 2, 2]);
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CỔNG BOSS', g.x + g.width / 2, g.y - 6);
    ctx.restore();
  }

  private renderPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.world.player;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.facing, 1);

    // Visual squash/stretch per Animation FSM frame
    let scaleX = 1;
    let scaleY = 1;
    let offsetY = 0;
    let rot = 0;

    switch (p.animState) {
      case 'CHARGE':
        scaleX = p.animFrame === 5 ? 1.08 : 1.18;
        scaleY = p.animFrame === 5 ? 0.88 : 0.76;
        break;
      case 'WALK':
        offsetY = p.animFrame === 2 || p.animFrame === 3 ? -2 : 0;
        rot = p.animFrame === 2 ? -0.05 : p.animFrame === 3 ? 0.05 : 0;
        break;
      case 'ASCEND':
        scaleX = 0.92;
        scaleY = 1.08;
        break;
      case 'FALL_PANIC':
        rot = (p.animFrame - 8) * 0.14;
        break;
      case 'HARD_LAND':
        scaleX = 1.25;
        scaleY = 0.68;
        break;
      case 'RECOVER':
        scaleX = 1.06;
        scaleY = 0.92;
        break;
      case 'SOFT_LAND':
        scaleX = 1.1;
        scaleY = 0.88;
        break;
      default:
        break;
    }

    ctx.translate(0, offsetY);
    ctx.rotate(rot);
    ctx.scale(scaleX, scaleY);

    const drawW = 42;
    const drawH = PLAYER_HITBOX.height;

    if (this.spriteSheet.drawFrame(ctx, p.animFrame, 0, 0, drawH, 1)) {
      // Drawn via 4x3 spritesheet with foot-anchor & squash/stretch
    } else if (this.spriteLoaded && this.spriteImg) {
      ctx.drawImage(this.spriteImg, -drawW / 2, -drawH, drawW, drawH);
    } else {
      // Procedural TBot fallback
      // Dobok body
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(-11, -36, 22, 24, 5);
      ctx.fill();
      // Black belt
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-11, -22, 22, 4);
      // Head
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(0, -43, 9, 0, Math.PI * 2);
      ctx.fill();
      // Red headband
      ctx.fillStyle = '#d71113';
      ctx.fillRect(-9, -47, 18, 4);
      // Legs
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-9, -12, 7, 12);
      ctx.fillRect(2, -12, 7, 12);
    }

    ctx.restore();
  }

  private renderKiBar(ctx: CanvasRenderingContext2D): void {
    const p = this.world.player;
    const power = p.charging ? jumpPower(p.chargeMs) : 0;
    const band = getChargeBandColor(power);

    const barX = 10;
    const barW = 12;
    const barH = 140;
    const barY = this.logicalHeight * 0.5 - barH * 0.5;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 6);
    ctx.fill();
    ctx.stroke();

    if (power > 0) {
      const fillH = Math.max(4, (barH - 4) * power);
      ctx.fillStyle = band.hex;
      ctx.beginPath();
      ctx.roundRect(barX + 2, barY + barH - 2 - fillH, barW - 4, fillH, 4);
      ctx.fill();
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KI', barX + barW / 2, barY - 5);
    if (band.band === 'max') {
      ctx.fillStyle = '#fda4af';
      ctx.fillText('MAX', barX + barW / 2, barY + barH + 11);
    }
    ctx.restore();
  }

  private playSplatSfx(): void {
    try {
      const audioSettings = gameAudio.getSettings();
      if (audioSettings.muted) return;
      if (typeof window === 'undefined' || !window.AudioContext) return;

      if (!this.splatAudioCtx) {
        this.splatAudioCtx = new window.AudioContext();
      }
      const ctx = this.splatAudioCtx;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const now = ctx.currentTime;
      const vol = clamp(audioSettings.masterVolume * audioSettings.sfxVolume * 0.32, 0.02, 0.5);

      // Low "bẹt" thud oscillator
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.13);
      oscGain.gain.setValueAtTime(vol, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);

      // Short filtered noise slap
      const bufSize = Math.floor(ctx.sampleRate * 0.09);
      const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.09);
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(vol * 0.7, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(now);
    } catch {
      // AudioContext may be blocked before user gesture
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cancelAllInputs();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.perfSampler.destroy();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.splatAudioCtx) {
      void this.splatAudioCtx.close().catch(() => undefined);
      this.splatAudioCtx = null;
    }
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    window.removeEventListener('blur', this.handleBlurBound);
    document.removeEventListener('visibilitychange', this.handleVisibilityBound);
  }
}
