/**
 * ClimbingEngine — Canvas 2D renderer, multi-touch + keyboard input manager,
 * fixed 120Hz simulation driver, and 12Hz HUD snapshot emitter for TaekLink .
 */

import { GhostRecorder, sampleGhost, type GhostTrack } from './ghost.ts';
import { regionAtProgress } from '../catalog/tower-regions.ts';
import { ENV_CONFIG, environmentAt } from './environment.ts';
import { rockStateAt } from './hazards.ts';
import type { ChapterDefinition } from '../contracts/adventure.types';
import { gameAudio } from '../../audio/GameAudioDirector';
import { getClimbModeSpec, type ClimbMode } from '../catalog/climb-modes';
import { SPIKE_TEETH_HEIGHT } from './camera-strategy';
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
  resizeClimbViewport,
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
  regionIndex: number;
  regionName: string;
  chargePower: number;
  chargeBand: 'green' | 'yellow' | 'orange' | 'red' | 'max';
  animState: ClimbAnimState;
  grounded: boolean;
  atSummit: boolean;
  mode: ClimbMode;
  spikeY: number;
  spikeGapPx: number;
  nearSpikes: boolean;
  elapsedMs: number;
  visitedCount: number;
  totalPlatforms: number;
  lastSafePos: { x: number; y: number };
}

export interface ClimbingEngineCallbacks {
  onHudSnapshot?: (snapshot: ClimbingHudSnapshot) => void;
  onCoinsEarned?: (amount: number, newlyVisitedPlatformIds: string[]) => void;
  onSummitReached?: () => void;
  onDeath?: (snapshot: ClimbingHudSnapshot) => void;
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
  mode?: ClimbMode;
  riseSpeedMult?: number;
  coinMult?: number;
  /** Personal-best ghost to race against (rendered translucent). */
  ghost?: GhostTrack | null;
  restorePos?: { x: number; y: number } | null;
  tbotSpriteUrl?: string;
  tbotClimbSheetUrl?: string;
}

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
  if (chapterId.includes('dragon') || chapterId.includes('ch6')) {
    return {
      skyTop: '#1b0d14',
      skyBottom: '#3b1520',
      distantSilhouette: '#2a1019',
      midSilhouette: '#4a1b28',
      platformFill: '#6d3540',
      platformTop: '#fb7185',
      platformBorder: '#3b1820',
      floorFill: '#32141c',
      accent: '#fda4af',
      bgLayers: {
        far: '/backgrounds/ch03/BG_CH03_FAR.png',
        mid: '/backgrounds/ch03/BG_CH03_MID.png',
        ground: '/backgrounds/ch03/BG_CH03_GROUND.png',
      },
    };
  }
  if (chapterId.includes('tempest') || chapterId.includes('ch5')) {
    return {
      skyTop: '#111629',
      skyBottom: '#232c4f',
      distantSilhouette: '#19203b',
      midSilhouette: '#2b3661',
      platformFill: '#4b557a',
      platformTop: '#facc15',
      platformBorder: '#262d47',
      floorFill: '#212740',
      accent: '#fde047',
      bgLayers: {
        far: '/backgrounds/ch03/BG_CH03_FAR.png',
        mid: '/backgrounds/ch03/BG_CH03_MID.png',
        ground: '/backgrounds/ch03/BG_CH03_GROUND.png',
      },
    };
  }
  if (chapterId.includes('glacier') || chapterId.includes('ch4')) {
    return {
      skyTop: '#0b1c2c',
      skyBottom: '#1a3a52',
      distantSilhouette: '#11293d',
      midSilhouette: '#1e4663',
      platformFill: '#3b6d8c',
      platformTop: '#67e8f9',
      platformBorder: '#1f4157',
      floorFill: '#173347',
      accent: '#a5f3fc',
      bgLayers: {
        far: '/backgrounds/ch02/BG_CH02_FAR.png',
        mid: '/backgrounds/ch02/BG_CH02_MID.png',
        ground: '/backgrounds/ch02/BG_CH02_GROUND.png',
      },
    };
  }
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
  private ghost: GhostTrack | null = null;
  private readonly recorder = new GhostRecorder();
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

    this.ghost = options.ghost ?? null;
    this.world = createInitialClimbState(resolvedLevel, {
      viewportHeight: this.logicalHeight,
      climbRecoverMult: options.climbRecoverMult,
      visitedPlatformIds: options.visitedPlatformIds,
      mode: options.mode,
      riseSpeedMult: options.riseSpeedMult,
      coinMult: options.coinMult,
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
    resizeClimbViewport(this.world, this.logicalHeight);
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

  /** Finishes the position recording of this run (for saving as a ghost). */
  public getGhostRecording(
    chapterId: string,
    summit: boolean,
  ): GhostTrack {
    const snap = this.getSnapshot();
    return this.recorder.finish({
      chapterId,
      mode: this.world.rise.mode,
      heightPx: snap.bestHeightPx,
      timeMs: Math.round(snap.elapsedMs),
      summit,
    });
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
      regionIndex: regionAtProgress(heightPx / gateHeightPx).index,
      regionName: regionAtProgress(heightPx / gateHeightPx).name,
      chargePower: power,
      chargeBand: bandInfo.band,
      animState: p.animState,
      grounded: p.grounded,
      atSummit: this.prevAtGate,
      mode: this.world.rise.mode,
      spikeY: this.world.rise.spikeY,
      spikeGapPx: Math.round(this.world.rise.spikeY - p.y),
      nearSpikes: this.world.rise.spikeY - p.y < getClimbModeSpec(this.world.rise.mode).warnGapPx,
      elapsedMs: Math.round(this.world.rise.elapsedMs),
      visitedCount: this.world.visitedPlatformIds.size,
      totalPlatforms: this.level.platforms.length,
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

        this.recorder.sample(this.world.rise.elapsedMs, this.world.player.x, this.world.player.y);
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
        if (events.hazardHit) {
          this.spawnHardLandVfx(this.world.player.x, this.world.player.y);
          gameAudio.playCue('HIT_HEAVY');
        }
        if (events.coinsEarned > 0) {
          this.spawnCoinVfx(this.world.player.x, this.world.player.y - 36, events.coinsEarned);
          gameAudio.playCue('COIN');
          this.callbacks.onCoinsEarned?.(
            events.coinsEarned,
            events.newlyVisitedPlatformIds,
          );
        }
        const atGateChanged = events.atSummit !== this.prevAtGate;
        if (atGateChanged) {
          this.prevAtGate = events.atSummit;
          if (events.atSummit) this.callbacks.onSummitReached?.();
        }
        if (events.diedOnSpikes) {
          this.spawnHardLandVfx(this.world.player.x, this.world.player.y);
          gameAudio.playCue('HIT_HEAVY');
          this.paused = true;
          this.cancelAllInputs();
          this.callbacks.onDeath?.(this.getSnapshot());
        }

        const shouldEmitImmediate =
          events.landed ||
          events.hardLanded ||
          events.hazardHit ||
          events.coinsEarned > 0 ||
          events.diedOnSpikes ||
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
    this.renderHazards(ctx);

    // Summit gate
    this.renderGate(ctx);

    // Personal-best ghost (under the live player)
    this.renderGhost(ctx);

    // Player (TBot + fallback)
    this.renderPlayer(ctx);

    // Rising spike bar + death zone (drawn over the player so falling in reads clearly)
    this.renderSpikes(ctx);

    // World-space VFX particles & floating text
    this.renderVfx(ctx);

    ctx.restore();

    // 3b. Environment (fog / darkness) over the world, under the HUD
    this.renderEnvironment(ctx);

    // 4. Screen-space danger vignette when approaching spikes
    this.renderSpikeWarningOverlay(ctx);

    // 5. Vertical jump-charge bar (left edge HUD)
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
    const drawH = Math.max(this.logicalHeight, Math.round(drawW * aspect));
    const scrollPx = -camY * parallaxFactor;
    const firstTileIndex = Math.floor(-scrollPx / drawH);
    const startY = Math.floor(scrollPx + firstTileIndex * drawH);

    ctx.save();
    ctx.globalAlpha = alpha;
    let tileIndex = firstTileIndex;
    for (let y = startY; y < this.logicalHeight; y += drawH) {
      const mirrored = Math.abs(tileIndex) % 2 === 1;
      if (mirrored) {
        ctx.save();
        ctx.translate(0, y + drawH);
        ctx.scale(1, -1);
        ctx.drawImage(img, 0, 0, drawW, drawH + 1);
        ctx.restore();
      } else {
        ctx.drawImage(img, 0, y, drawW, drawH + 1);
      }
      tileIndex += 1;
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
      // Subtle atmospheric scrim so platforms, coins & TBot stay high-contrast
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

    for (const plat of this.world.live) {
      const h = plat.height ?? 14;
      if (plat.y + h < camTop || plat.y > camBottom) continue;

      // Platform body
      const shake = plat.crumbling && !this.reducedMotion ? Math.sin(this.visualTimeSec * 60) * 1.5 : 0;
      ctx.save();
      ctx.translate(shake, 0);
      ctx.fillStyle =
        plat.risky ? '#c2410c' : plat.type === 'ice' ? '#7dd3fc' : plat.type === 'moving' ? '#0e7490' : plat.type === 'crumble' ? '#a16207' : plat.type === 'bounce' ? '#be185d' : plat.solid ? '#475569' : this.palette.platformFill;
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
      if (plat.type === 'bounce') {
        ctx.fillStyle = '#fbcfe8';
        ctx.fillRect(plat.x + plat.width * 0.5 - 12, plat.y - 4, 24, 4);
      } else if (plat.type === 'crumble') {
        ctx.strokeStyle = '#fde68a';
        ctx.beginPath();
        ctx.moveTo(plat.x + plat.width * 0.35, plat.y);
        ctx.lineTo(plat.x + plat.width * 0.45, plat.y + h);
        ctx.moveTo(plat.x + plat.width * 0.7, plat.y);
        ctx.lineTo(plat.x + plat.width * 0.62, plat.y + h);
        ctx.stroke();
      }
      ctx.restore();
      if (plat.risky) {
        ctx.strokeStyle = '#fdba74';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(plat.x - 2, plat.y - 2, plat.width + 4, h + 4);
        ctx.setLineDash([]);
      }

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
    ctx.fillText('ĐỈNH THÁP', g.x + g.width / 2, g.y - 6);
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

  private renderEnvironment(ctx: CanvasRenderingContext2D): void {
    const zones = this.level.zones;
    if (!zones || zones.length === 0) return;
    const camY = this.world.cameraY;

    // Fog: translucent bands in world space, mapped to the screen
    for (const z of zones) {
      if (z.type !== 'fog') continue;
      const top = z.y - camY;
      const bottom = top + z.height;
      if (bottom < 0 || top > this.logicalHeight) continue;
      const f = ENV_CONFIG.featherPx;
      const g = ctx.createLinearGradient(0, top - f, 0, bottom + f);
      const a = ENV_CONFIG.maxFogAlpha;
      const edge = f / (z.height + 2 * f);
      g.addColorStop(0, 'rgba(226,232,240,0)');
      g.addColorStop(edge, `rgba(226,232,240,${a})`);
      g.addColorStop(1 - edge, `rgba(226,232,240,${a})`);
      g.addColorStop(1, 'rgba(226,232,240,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, top - f, this.logicalWidth, z.height + 2 * f);
    }

    // Darkness: vignette with a spotlight around the player
    const env = environmentAt(zones, this.world.player.y);
    if (env.dark > 0) {
      const px = this.world.player.x;
      const py = this.world.player.y - 22 - camY;
      const r = ENV_CONFIG.spotlightRadius;
      const alpha = ENV_CONFIG.maxDarkAlpha * env.dark;
      const g = ctx.createRadialGradient(px, py, r * 0.45, px, py, r);
      g.addColorStop(0, 'rgba(2,6,23,0)');
      g.addColorStop(1, `rgba(2,6,23,${alpha})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
    }
  }

  private renderGhost(ctx: CanvasRenderingContext2D): void {
    const pt = sampleGhost(this.ghost, this.world.rise.elapsedMs);
    if (!pt) return;
    ctx.save();
    ctx.globalAlpha = pt.done ? 0.25 : 0.5;
    ctx.fillStyle = '#a5b4fc';
    ctx.strokeStyle = '#e0e7ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pt.x - 13, pt.y - 44, 26, 44, 8);
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#e0e7ff';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KỶ LỤC', pt.x, pt.y - 49);
    ctx.restore();
  }

  private renderHazards(ctx: CanvasRenderingContext2D): void {
    const hazards = this.level.hazards;
    if (!hazards) return;
    const camTop = this.world.cameraY - 60;
    const camBottom = this.world.cameraY + this.logicalHeight + 60;
    const t = this.world.timeMs;
    const blink = this.reducedMotion ? 1 : 0.55 + 0.45 * Math.sin(this.visualTimeSec * 14);
    const immune = this.world.hazardImmuneMs > 0;
    if (immune) {
      // flicker handled by the player sprite alpha elsewhere; keep traps readable
    }

    for (const h of hazards) {
      if (h.type === 'wall_spike') {
        if (h.y + h.height < camTop || h.y > camBottom) continue;
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(h.x, h.y, h.width, h.height);
        ctx.fillStyle = '#ef4444';
        const teeth = Math.max(2, Math.floor(h.height / 12));
        const toothH = h.height / teeth;
        const fromLeft = h.x < JUMP_CONFIG.worldWidth / 2;
        for (let i = 0; i < teeth; i++) {
          const y0 = h.y + i * toothH;
          ctx.beginPath();
          if (fromLeft) {
            ctx.moveTo(h.x + h.width, y0);
            ctx.lineTo(h.x + h.width + 10, y0 + toothH / 2);
            ctx.lineTo(h.x + h.width, y0 + toothH);
          } else {
            ctx.moveTo(h.x, y0);
            ctx.lineTo(h.x - 10, y0 + toothH / 2);
            ctx.lineTo(h.x, y0 + toothH);
          }
          ctx.closePath();
          ctx.fill();
        }
      } else if (h.type === 'falling_rock') {
        if (h.groundY < camTop || h.topY > camBottom) continue;
        const rock = rockStateAt(h, t);
        if (rock.phase === 'warn') {
          // Telegraph: pulsing marker at the top of the column and a faint drop line
          ctx.save();
          ctx.globalAlpha = 0.25 + 0.5 * rock.warnProgress * blink;
          ctx.fillStyle = '#facc15';
          ctx.fillRect(h.x - h.size / 2, h.topY, h.size, 6);
          ctx.fillRect(h.x - 1, h.topY, 2, Math.min(80, h.groundY - h.topY));
          ctx.restore();
        } else if (rock.rect) {
          ctx.fillStyle = '#64748b';
          ctx.beginPath();
          ctx.roundRect(rock.rect.x, rock.rect.y, rock.rect.w, rock.rect.h, 6);
          ctx.fill();
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      } else {
        if (h.y + h.height < camTop || h.y > camBottom) continue;
        // Wind band: animated streaks in the blowing direction
        ctx.save();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(0, h.y, JUMP_CONFIG.worldWidth, h.height);
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.5;
        const dir = h.force >= 0 ? 1 : -1;
        const drift = this.reducedMotion ? 0 : (this.visualTimeSec * 90 * dir) % 80;
        for (let row = 0; row < 4; row++) {
          const yy = h.y + ((row + 0.5) * h.height) / 4;
          for (let k = -1; k < 5; k++) {
            const xx = k * 80 + drift + row * 23;
            ctx.beginPath();
            ctx.moveTo(xx, yy);
            ctx.lineTo(xx + 26 * dir, yy);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }
  }

  private renderSpikes(ctx: CanvasRenderingContext2D): void {
    const spikeY = this.world.rise.spikeY;
    const camTop = this.world.cameraY;
    const camBottom = camTop + this.logicalHeight;
    if (spikeY > camBottom) return;

    const baseY = spikeY + SPIKE_TEETH_HEIGHT;

    // Death zone block below the spike teeth
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(0, baseY - 1, this.logicalWidth, Math.max(0, camBottom - baseY) + 48);

    // Spike teeth (tips at `spikeY`, base at `spikeY + SPIKE_TEETH_HEIGHT`)
    const toothW = 30;
    ctx.fillStyle = '#f87171';
    ctx.beginPath();
    for (let x = 0; x < this.logicalWidth + toothW; x += toothW) {
      ctx.moveTo(x, baseY);
      ctx.lineTo(x + toothW / 2, spikeY);
      ctx.lineTo(x + toothW, baseY);
    }
    ctx.closePath();
    ctx.fill();

    // Crisp highlight edge on teeth
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let x = 0; x < this.logicalWidth + toothW; x += toothW) {
      ctx.moveTo(x, baseY);
      ctx.lineTo(x + toothW / 2, spikeY);
      ctx.lineTo(x + toothW, baseY);
    }
    ctx.stroke();

    // Warning line when the spikes are close
    const gap = spikeY - this.world.player.y;
    const warnGap = getClimbModeSpec(this.world.rise.mode).warnGapPx;
    if (gap < warnGap && !this.world.rise.dead) {
      const proximity = clamp(1 - gap / warnGap, 0, 1);
      const pulse = this.reducedMotion
        ? 0.75
        : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.visualTimeSec * (8 + proximity * 8)));
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(0, spikeY - 6);
      ctx.lineTo(this.logicalWidth, spikeY - 6);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderSpikeWarningOverlay(ctx: CanvasRenderingContext2D): void {
    if (this.world.rise.dead) return;
    const gap = this.world.rise.spikeY - this.world.player.y;
    const warnGap = getClimbModeSpec(this.world.rise.mode).warnGapPx;
    if (gap >= warnGap) return;

    const proximity = clamp(1 - gap / warnGap, 0, 1);
    const pulse = this.reducedMotion
      ? 0.65
      : 0.5 + 0.5 * Math.sin(this.visualTimeSec * (7 + proximity * 7));
    const alpha = (0.14 + 0.24 * proximity) * pulse;

    const grad = ctx.createLinearGradient(0, this.logicalHeight - 130, 0, this.logicalHeight);
    grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
    grad.addColorStop(1, `rgba(220, 38, 38, ${alpha.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, this.logicalHeight - 130, this.logicalWidth, 130);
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
    ctx.fillText('LỰC', barX + barW / 2, barY - 5);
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
