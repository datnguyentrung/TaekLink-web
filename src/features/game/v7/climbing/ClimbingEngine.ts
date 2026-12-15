/**
 * ClimbingEngine — Canvas 2D renderer, multi-touch + keyboard input manager,
 * fixed 120Hz simulation driver, and 12Hz HUD snapshot emitter for TaekLink V7.
 */

import type { ChapterDefinition } from '../contracts/v7.types';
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

  private spriteImg: HTMLImageElement | null = null;
  private spriteLoaded = false;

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

    // Load TBot sprite
    if (typeof Image !== 'undefined') {
      const img = new Image();
      img.onload = () => {
        this.spriteLoaded = img.naturalWidth > 0;
      };
      img.onerror = () => {
        this.spriteLoaded = false;
      };
      img.src = options.tbotSpriteUrl ?? '/game/v7/tbot.webp';
      this.spriteImg = img;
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

  /**
   * Clears all keyboard/pointer inputs and cancels any active jump charge without launching.
   */
  public cancelAllInputs(): void {
    this.keysHeld.clear();
    this.buttonHeld.left = false;
    this.buttonHeld.right = false;
    this.buttonHeld.jump = false;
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

    return { left, right, jumpHeld };
  }

  private startLoop(): void {
    this.lastFrameTimeMs = performance.now();
    const tick = (nowMs: number) => {
      if (this.destroyed) return;
      const rawDt = Math.max(0, (nowMs - this.lastFrameTimeMs) / 1000);
      this.lastFrameTimeMs = nowMs;

      if (!this.paused) {
        this.visualTimeSec += Math.min(rawDt, 0.1);
        const events = advanceClimbSimulation(
          this.world,
          this.level,
          this.getCombinedInput(),
          rawDt,
        );

        if (events.hardLanded) {
          this.callbacks.onHardLand?.();
        }
        if (events.coinsEarned > 0) {
          this.callbacks.onCoinsEarned?.(
            events.coinsEarned,
            events.newlyVisitedPlatformIds,
          );
        }
        if (events.atBossGate !== this.prevAtGate) {
          this.prevAtGate = events.atBossGate;
          this.callbacks.onBossGatePrompt?.(events.atBossGate);
        }
        if (events.triggeredSealId) {
          const snap = this.getSnapshot();
          this.callbacks.onSealCollected?.(events.triggeredSealId, snap);
        }

        const shouldEmitImmediate =
          events.landed ||
          events.hardLanded ||
          events.coinsEarned > 0 ||
          events.triggeredSealId !== null;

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

    ctx.restore();

    // 4. Vertical KI Charge Bar (left edge HUD inside canvas)
    this.renderKiBar(ctx);

    ctx.restore();
  }

  private renderParallax(ctx: CanvasRenderingContext2D): void {
    const camY = this.world.cameraY;
    // Distant pillars / bamboo / mountain silhouettes at 0.2x parallax
    ctx.fillStyle = this.palette.distantSilhouette;
    const step = 140;
    const offset = ((-camY * 0.2) % step + step) % step;
    for (let y = offset - step; y < this.logicalHeight + step; y += step) {
      ctx.fillRect(24, y, 22, 95);
      ctx.fillRect(312, y + 35, 24, 105);
    }

    // Midground 0.45x parallax
    ctx.fillStyle = this.palette.midSilhouette;
    const midStep = 200;
    const midOffset = ((-camY * 0.45) % midStep + midStep) % midStep;
    for (let y = midOffset - midStep; y < this.logicalHeight + midStep; y += midStep) {
      ctx.fillRect(0, y, 10, 120);
      ctx.fillRect(this.logicalWidth - 10, y + 50, 10, 120);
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
        const cy = plat.y - 14 + Math.sin(this.visualTimeSec * 4 + plat.x) * 2.5;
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

    for (const seal of this.level.seals) {
      if (this.world.collectedSealIds.has(seal.id)) continue;
      if (seal.y < camTop || seal.y > camBottom) continue;

      const bob = Math.sin(this.visualTimeSec * 3.2 + seal.x) * 3;
      const sy = seal.y + bob;

      // Outer aura
      ctx.save();
      ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
      ctx.beginPath();
      ctx.arc(seal.x, sy, 18, 0, Math.PI * 2);
      ctx.fill();

      // Diamond seal core
      ctx.translate(seal.x, sy);
      ctx.rotate(this.visualTimeSec * 1.2);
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

    if (this.spriteLoaded && this.spriteImg) {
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

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cancelAllInputs();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    window.removeEventListener('blur', this.handleBlurBound);
    document.removeEventListener('visibilitychange', this.handleVisibilityBound);
  }
}
