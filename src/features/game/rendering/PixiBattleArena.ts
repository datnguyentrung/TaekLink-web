import { Application, Container, Graphics, Rectangle, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import * as TWEEN from '@tweenjs/tween.js';
import type { BattleEventRecord, BattleSnapshot, CombatUnit, QualityTier } from '../contracts/game.types';
import { gameAssetRegistry } from '../assets/asset-registry';
import { PresentationClock } from '../animation/PresentationClock';
import { ActorAnimationFSM } from '../animation/ActorAnimationFSM';
import { FramePlayer } from '../animation/FramePlayer';
import { VfxPool } from '../vfx/VfxPool';
import { CombatTimelineEngine, type TimelineCue } from '../timeline/CombatTimelineEngine';
import { gameAudio } from '../audio/GameAudioDirector';

export type ActorSelectionState = 'IDLE' | 'READY' | 'ASSIGNED' | 'INELIGIBLE' | 'KO';

export interface ActorScreenLayout {
  slot: number;
  x: number;
  y: number;
  targetH: number;
  isCommander: boolean;
}

interface ActorView {
  slot: number;
  visualId: string;
  isPlayer: boolean;
  isCommander: boolean;
  row: CombatUnit['row'];
  hp: number;
  hpMax: number;
  shield: number;
  homeX: number;
  homeY: number;
  targetH: number;
  root: Container;
  sprite: Sprite;
  shadow: Graphics;
  selectionRing: Graphics;
  selectionBeam: Graphics;
  selectionChevron: Graphics;
  hpBarFill: Graphics;
  shieldBarFill: Graphics;
  hpText: Text;
  fallbackBadge: Container;
  fsm: ActorAnimationFSM;
  player: FramePlayer;
  selectionState: ActorSelectionState;
  isHovered: boolean;
  assignBurstProgress: number;
  activeTween?: TWEEN.Tween<{ x: number; y: number }>;
}

const CHAPTER_BG: Record<string, { full: string; far: string; mid: string; ground: string }> = {
  CH01: {
    full: '/backgrounds/ch01/BG_CH01_WIND_HILL.png',
    far: '/backgrounds/ch01/BG_CH01_FAR.png',
    mid: '/backgrounds/ch01/BG_CH01_MID.png',
    ground: '/backgrounds/ch01/BG_CH01_GROUND.png',
  },
  CH02: {
    full: '/backgrounds/ch02/BG_CH02_STONE_FOREST.png',
    far: '/backgrounds/ch02/BG_CH02_FAR.png',
    mid: '/backgrounds/ch02/BG_CH02_MID.png',
    ground: '/backgrounds/ch02/BG_CH02_GROUND.png',
  },
  CH03: {
    full: '/backgrounds/ch03/BG_CH03_FLAME_TOWER.png',
    far: '/backgrounds/ch03/BG_CH03_FAR.png',
    mid: '/backgrounds/ch03/BG_CH03_MID.png',
    ground: '/backgrounds/ch03/BG_CH03_GROUND.png',
  },
};

/**
 * PixiJS 8 Battle Arena (GDD Ch.07, D04, D14, D21).
 * Portrait-first 4v1 arena, 1 render loop, refcounted textures, STATIC/LOW/NORMAL/HIGH tiers.
 */
export class PixiBattleArena {
  private app: Application | null = null;
  private host: HTMLElement;
  private registry = gameAssetRegistry;
  private clock = new PresentationClock();
  private vfx = new VfxPool();
  private timeline = new CombatTimelineEngine();
  private bgContainer = new Container();
  private arenaContainer = new Container();
  private actors = new Map<number, ActorView>();
  private qualityTier: QualityTier = 'NORMAL';
  private reducedMotion = false;
  private destroyed = false;
  private chapterId = 'CH01';
  private onPresentationIdle?: () => void;
  private onActorClick?: (slot: number) => void;
  private onActorLayoutChange?: (layouts: ActorScreenLayout[]) => void;
  private resolving = false;

  constructor(
    host: HTMLElement,
    opts?: {
      qualityTier?: QualityTier;
      reducedMotion?: boolean;
      chapterId?: string;
      onPresentationIdle?: () => void;
      onActorClick?: (slot: number) => void;
      onActorLayoutChange?: (layouts: ActorScreenLayout[]) => void;
    }
  ) {
    this.host = host;
    this.qualityTier = opts?.qualityTier ?? 'NORMAL';
    this.reducedMotion = opts?.reducedMotion ?? false;
    this.chapterId = opts?.chapterId ?? 'CH01';
    this.onPresentationIdle = opts?.onPresentationIdle;
    this.onActorClick = opts?.onActorClick;
    this.onActorLayoutChange = opts?.onActorLayoutChange;
  }

  async init(snapshot: BattleSnapshot): Promise<void> {
    if (this.destroyed) return;
    await this.registry.init();
    if (this.destroyed) return;

    const app = new Application();
    const dpr = this.qualityTier === 'LOW' ? 1 : Math.min(window.devicePixelRatio || 1, this.qualityTier === 'HIGH' ? 2 : 1.5);
    const width = Math.max(280, this.host.clientWidth || 360);
    const height = Math.max(160, this.host.clientHeight || 280);

    await app.init({
      width,
      height,
      resolution: dpr,
      autoDensity: true,
      backgroundAlpha: 0,
      antialias: this.qualityTier !== 'LOW',
      preference: 'webgl',
    });

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    this.app = app;
    this.host.innerHTML = '';
    this.host.appendChild(app.canvas);
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    app.canvas.style.display = 'block';

    app.stage.addChild(this.bgContainer);
    app.stage.addChild(this.arenaContainer);
    app.stage.addChild(this.vfx.container);
    this.vfx.setLowTier(this.qualityTier === 'LOW');

    await this.loadBackground(width, height);
    if (this.destroyed) return;
    await this.setupActors(snapshot, width, height);
    if (this.destroyed) return;

    this.timeline.setCallbacks(
      (cue) => this.handleCueStart(cue),
      () => this.onPresentationIdle?.()
    );

    app.ticker.add((ticker) => {
      if (this.destroyed) return;
      const dt = this.clock.advance(ticker.deltaMS);
      if (dt <= 0) return;
      for (const pl of this.parallaxLayers) {
        if (pl.speed > 0) {
          pl.sprite.x = pl.baseX + Math.sin(this.clock.nowMs * 0.0006) * 8 * pl.speed;
        }
      }
      this.timeline.advance(dt);
      this.vfx.update(dt, this.reducedMotion);
      for (const av of this.actors.values()) {
        av.player.advance(dt);
        if (av.isPlayer) {
          this.renderActorSelectionVisuals(av, dt);
        }
        const fid = av.player.getCurrentFrameId();
        if (fid) {
          const tex = this.registry.getFrameTexture(av.visualId, fid);
          if (tex) {
            av.sprite.texture = tex;
            const targetH = av.isPlayer
              ? Math.min(this.host.clientHeight * 0.30, Math.max(44, this.host.clientHeight * 0.24))
              : Math.min(this.host.clientHeight * 0.42, Math.max(58, this.host.clientHeight * 0.35));
            av.targetH = targetH;
            const hoverBoost =
              !this.resolving &&
              av.isPlayer &&
              av.isHovered &&
              (av.selectionState === 'READY' || av.selectionState === 'ASSIGNED') &&
              !this.reducedMotion
                ? 1.06
                : 1;
            const s = Math.max(0.15, (targetH || 100) / Math.max(1, tex.height)) * hoverBoost;
            av.sprite.scale.set(av.isPlayer ? s : -s, s);
            av.sprite.visible = true;
            av.fallbackBadge.visible = false;
          }
        }
      }
    });
  }

  private parallaxLayers: Array<{ sprite: Sprite; baseX: number; speed: number }> = [];

  private async loadBackground(w: number, h: number): Promise<void> {
    const cfg = CHAPTER_BG[this.chapterId] ?? CHAPTER_BG.CH01;
    const useParallax = this.qualityTier !== 'LOW' && this.qualityTier !== 'STATIC' && !this.reducedMotion;
    if (useParallax) {
      const [farTex, midTex, groundTex] = await Promise.all([
        this.registry.acquireTexture(cfg.far),
        this.registry.acquireTexture(cfg.mid),
        this.registry.acquireTexture(cfg.ground),
      ]);
      if (farTex && midTex && groundTex && !this.destroyed) {
        const layers = [
          { tex: farTex, speed: 0.15 },
          { tex: midTex, speed: 0.35 },
          { tex: groundTex, speed: 0 },
        ];
        for (const l of layers) {
          const spr = new Sprite(l.tex);
          const scale = Math.max((w * 1.08) / l.tex.width, h / l.tex.height);
          spr.scale.set(scale);
          spr.anchor.set(0.5);
          spr.x = w / 2;
          spr.y = h / 2;
          this.bgContainer.addChild(spr);
          this.parallaxLayers.push({ sprite: spr, baseX: w / 2, speed: l.speed });
        }
        return;
      }
    }

    const tex = await this.registry.acquireTexture(cfg.full);
    if (this.destroyed) return;
    if (tex && !this.destroyed) {
      const spr = new Sprite(tex);
      const scale = Math.max(w / tex.width, h / tex.height);
      spr.scale.set(scale);
      spr.anchor.set(0.5);
      spr.x = w / 2;
      spr.y = h / 2;
      this.bgContainer.addChild(spr);
    } else {
      const g = new Graphics().rect(0, 0, w, h).fill(0x0f172a);
      this.bgContainer.addChild(g);
    }
  }

  private async setupActors(snapshot: BattleSnapshot, w: number, h: number): Promise<void> {
    await Promise.all(snapshot.units.map((u) => this.registry.acquireActorAssets(u.visualId)));
    if (this.destroyed) return;

    this.arenaContainer.sortableChildren = true;
    const frontUnits = snapshot.units.filter((u) => u.isPlayer && u.row === 'FRONT').sort((a, b) => a.slot - b.slot);
    const backUnits = snapshot.units.filter((u) => u.isPlayer && u.row !== 'FRONT').sort((a, b) => a.slot - b.slot);

    for (const u of snapshot.units) {
      const rowList = u.row === 'FRONT' ? frontUnits : backUnits;
      const idxInRow = rowList.findIndex((x) => x.slot === u.slot);
      const pos = this.computeRowPosition(u.isPlayer, u.row, idxInRow, rowList.length, w, h);
      const root = new Container();
      root.x = pos.x;
      root.y = pos.y;
      root.zIndex = Math.round(pos.y);

      const ringColor = !u.isPlayer ? 0x6ee7b7 : u.isCommander ? 0xfbbf24 : 0xfde68a;
      const ringRadiusX = u.isPlayer ? 24 : 38;
      const ringRadiusY = u.isPlayer ? 8 : 12;
      const shadow = new Graphics()
        .ellipse(0, 0, ringRadiusX, ringRadiusY)
        .fill({ color: 0x000000, alpha: 0.38 })
        .ellipse(0, 0, ringRadiusX + 3, ringRadiusY + 2)
        .stroke({ width: u.isCommander ? 2.2 : 1.5, color: ringColor, alpha: u.isCommander ? 0.9 : 0.6 });
      const selectionRing = new Graphics();
      selectionRing.visible = false;
      const selectionBeam = new Graphics();
      selectionBeam.visible = false;
      const selectionChevron = new Graphics();
      selectionChevron.visible = false;

      const targetH = u.isPlayer
        ? Math.min(h * 0.30, Math.max(44, h * 0.24))
        : Math.min(h * 0.42, Math.max(58, h * 0.35));

      root.addChild(shadow, selectionRing, selectionBeam);

      if (u.isPlayer) {
        root.eventMode = 'static';
        root.cursor = 'pointer';
        root.hitArea = new Rectangle(-36, -(targetH + 14), 72, targetH + 26);
        root.on('pointertap', () => this.onActorClick?.(u.slot));
        root.on('pointerover', () => this.setHoveredActor(u.slot));
        root.on('pointerout', () => {
          if (this.actors.get(u.slot)?.isHovered) {
            this.setHoveredActor(null);
          }
        });
      }

      const sprite = new Sprite(Texture.EMPTY);
      sprite.anchor.set(0.5, 0.92);
      sprite.scale.set(Math.max(0.28, targetH / 240));
      if (!u.isPlayer) sprite.scale.x *= -1; // Face left toward player team
      sprite.visible = false;
      root.addChild(sprite);

      // Overhead HP Bar + numeric text above head
      const barY = -(targetH + 10);
      const barW = u.isPlayer ? 52 : 76;
      const hpBg = new Graphics()
        .roundRect(-barW / 2 - 1, barY - 1, barW + 2, 7, 3)
        .fill({ color: 0x020617, alpha: 0.85 })
        .stroke({ width: 1, color: 0xd4af37, alpha: 0.75 });
      const hpBarFill = new Graphics();
      const shieldBarFill = new Graphics();
      const hpText = new Text({
        text: `${u.hp}/${u.hpMax}`,
        style: new TextStyle({
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: 10,
          fontWeight: '800',
          fill: '#f8fafc',
          stroke: { color: '#020617', width: 3 },
        }),
      });
      hpText.anchor.set(0.5, 1);
      hpText.x = 0;
      hpText.y = barY - 2;
      root.addChild(hpBg, hpBarFill, shieldBarFill, hpText, selectionChevron);

      // Static fallback token if atlas fails or STATIC tier
      const badge = new Container();
      const circle = new Graphics().circle(0, -32, u.isPlayer ? 22 : 32).fill(u.isPlayer ? 0x2563eb : 0xdc2626).stroke({ width: 2, color: 0xffffff });
      const lbl = new Text({
        text: u.unitId,
        style: new TextStyle({ fontSize: 12, fontWeight: '700', fill: '#ffffff' }),
      });
      lbl.anchor.set(0.5);
      lbl.y = -32;
      badge.addChild(circle, lbl);
      root.addChild(badge);

      this.arenaContainer.addChild(root);

      const fsm = new ActorAnimationFSM();
      fsm.resetFromSnapshot(u.alive, false);
      const player = new FramePlayer();
      const totalShield = u.shields?.reduce((s, x) => s + x.amount, 0) ?? 0;
      const av: ActorView = {
        slot: u.slot, visualId: u.visualId, isPlayer: u.isPlayer, isCommander: u.isCommander, row: u.row,
        hp: u.hp, hpMax: u.hpMax, shield: totalShield,
        homeX: pos.x, homeY: pos.y, targetH, root, sprite, shadow,
        selectionRing, selectionBeam, selectionChevron,
        hpBarFill, shieldBarFill, hpText, fallbackBadge: badge, fsm, player,
        selectionState: u.alive ? 'IDLE' : 'KO',
        isHovered: false,
        assignBurstProgress: -1,
      };
      this.updateActorHpBar(av, u.hp, u.hpMax, totalShield, barY, barW);
      this.actors.set(u.slot, av);
      this.playIdleClip(av);
      const initFid = av.player.getCurrentFrameId();
      if (initFid) {
        const tex = this.registry.getFrameTexture(av.visualId, initFid);
        if (tex) {
          av.sprite.texture = tex;
          const tH = av.isPlayer
            ? Math.min(h * 0.30, Math.max(44, h * 0.24))
            : Math.min(h * 0.42, Math.max(58, h * 0.35));
          const s = Math.max(0.15, (tH || 100) / Math.max(1, tex.height));
          av.sprite.scale.set(av.isPlayer ? s : -s, s);
          av.sprite.visible = true;
          av.fallbackBadge.visible = false;
        }
      }
    }
    this.emitActorLayouts();
  }

  setSelectionStates(states: Record<number, ActorSelectionState>, resolving: boolean): void {
    this.resolving = resolving;
    for (const av of this.actors.values()) {
      if (!av.isPlayer) continue;
      const next: ActorSelectionState = states[av.slot] ?? (av.hp > 0 ? 'IDLE' : 'KO');
      if (!resolving && next === 'ASSIGNED' && av.selectionState !== 'ASSIGNED' && !this.reducedMotion) {
        av.assignBurstProgress = 0;
      }
      av.selectionState = next;
      this.renderActorSelectionVisuals(av, 0);
    }
  }

  setHoveredActor(slot: number | null): void {
    for (const av of this.actors.values()) {
      const hovered = av.isPlayer && av.slot === slot;
      if (av.isHovered !== hovered) {
        av.isHovered = hovered;
        if (av.isPlayer) {
          this.renderActorSelectionVisuals(av, 0);
        }
      }
    }
  }

  private emitActorLayouts(): void {
    if (!this.onActorLayoutChange) return;
    const layouts: ActorScreenLayout[] = [];
    for (const av of this.actors.values()) {
      if (!av.isPlayer) continue;
      layouts.push({
        slot: av.slot,
        x: av.homeX,
        y: av.homeY,
        targetH: av.targetH,
        isCommander: av.isCommander,
      });
    }
    this.onActorLayoutChange(layouts);
  }

  private renderActorSelectionVisuals(av: ActorView, dtMs: number): void {
    if (!av.isPlayer) return;
    if (this.resolving) {
      av.selectionRing.visible = false;
      av.selectionBeam.visible = false;
      av.selectionChevron.visible = false;
      av.sprite.y = 0;
      av.sprite.tint = 0xffffff;
      av.root.alpha = av.hp > 0 ? 1 : 0.45;
      return;
    }

    const pulse = this.reducedMotion ? 0.5 : (Math.sin(this.clock.nowMs * 0.005) + 1) * 0.5;

    if (av.selectionState === 'READY') {
      const ringScale = 1 + (av.isHovered ? 0.14 : 0.06 * pulse);
      const rx = 28 * ringScale;
      const ry = 10 * ringScale;
      av.selectionRing.visible = true;
      av.selectionRing
        .clear()
        .ellipse(0, 0, rx, ry)
        .stroke({ width: av.isHovered ? 2.8 : 2, color: 0xfbbf24, alpha: av.isHovered ? 0.95 : 0.65 + 0.3 * pulse });
      if (av.isHovered) {
        av.selectionRing
          .ellipse(0, 0, rx + 5, ry + 2.5)
          .stroke({ width: 1.5, color: 0xfef08a, alpha: 0.75 });
      }

      const beamH = Math.max(36, av.targetH * 0.85);
      av.selectionBeam.visible = true;
      av.selectionBeam
        .clear()
        .poly([-18, 0, 18, 0, 10, -beamH, -10, -beamH])
        .fill({ color: 0xfde047, alpha: av.isHovered ? 0.26 : 0.1 + 0.08 * pulse });

      const bobY = this.reducedMotion ? 0 : Math.sin(this.clock.nowMs * 0.006) * 3;
      const chevY = av.hpText.y - 16 - bobY;
      av.selectionChevron.visible = true;
      av.selectionChevron
        .clear()
        .poly([-6, chevY - 7, 6, chevY - 7, 0, chevY])
        .fill({ color: 0xfde047, alpha: 0.95 })
        .stroke({ width: 1, color: 0x020617, alpha: 0.85 });

      av.root.alpha = 1;
      av.sprite.tint = av.isHovered ? 0xffffff : 0xfffbeb;
      av.sprite.y = av.isHovered && !this.reducedMotion ? -3 : 0;
    } else if (av.selectionState === 'ASSIGNED') {
      av.selectionRing.visible = true;
      av.selectionRing
        .clear()
        .ellipse(0, 0, 29, 10.5)
        .stroke({ width: 2.5, color: 0x34d399, alpha: 0.95 })
        .ellipse(0, 0, 24, 8.5)
        .fill({ color: 0x10b981, alpha: 0.18 });

      if (av.assignBurstProgress >= 0) {
        av.assignBurstProgress += dtMs / 360;
        if (av.assignBurstProgress >= 1) {
          av.assignBurstProgress = -1;
        } else {
          const bScale = 1 + av.assignBurstProgress * 0.85;
          const bAlpha = Math.max(0, 0.85 * (1 - av.assignBurstProgress));
          av.selectionRing
            .ellipse(0, 0, 29 * bScale, 10.5 * bScale)
            .stroke({ width: 2.2, color: 0x6ee7b7, alpha: bAlpha });
        }
      }

      const beamH = Math.max(32, av.targetH * 0.72);
      av.selectionBeam.visible = true;
      av.selectionBeam
        .clear()
        .poly([-16, 0, 16, 0, 9, -beamH, -9, -beamH])
        .fill({ color: 0x34d399, alpha: av.isHovered ? 0.2 : 0.13 });

      av.selectionChevron.visible = false;
      av.root.alpha = 1;
      av.sprite.tint = 0xffffff;
      av.sprite.y = av.isHovered && !this.reducedMotion ? -2 : 0;
    } else if (av.selectionState === 'INELIGIBLE') {
      av.selectionRing.visible = false;
      av.selectionBeam.visible = false;
      av.selectionChevron.visible = false;
      av.root.alpha = 0.52;
      av.sprite.tint = 0x94a3b8;
      av.sprite.y = 0;
    } else if (av.selectionState === 'KO') {
      av.selectionRing.visible = false;
      av.selectionBeam.visible = false;
      av.selectionChevron.visible = false;
      av.root.alpha = 0.45;
      av.sprite.tint = 0x64748b;
      av.sprite.y = 0;
    } else {
      av.selectionRing.visible = false;
      av.selectionBeam.visible = false;
      av.selectionChevron.visible = false;
      av.root.alpha = 1;
      av.sprite.tint = 0xffffff;
      av.sprite.y = 0;
    }
  }

  private computeRowPosition(
    isPlayer: boolean,
    row: CombatUnit['row'],
    idxInRow: number,
    countInRow: number,
    w: number,
    h: number
  ): { x: number; y: number } {
    if (!isPlayer) return { x: w * 0.74, y: h * 0.72 };
    const safeIdx = Math.max(0, idxInRow);
    if (row === 'FRONT') {
      const x = w * 0.40;
      if (countInRow <= 1) return { x, y: h * 0.68 };
      if (countInRow === 2) return { x, y: [h * 0.56, h * 0.80][safeIdx] ?? h * 0.68 };
      const step = (h * 0.40) / Math.max(1, countInRow - 1);
      return { x, y: h * 0.46 + step * safeIdx };
    }
    const x = w * 0.17;
    if (countInRow <= 1) return { x, y: h * 0.66 };
    if (countInRow === 2) return { x, y: [h * 0.50, h * 0.76][safeIdx] ?? h * 0.66 };
    const step = (h * 0.40) / Math.max(1, countInRow - 1);
    return { x, y: h * 0.44 + step * safeIdx };
  }

  private updateActorHpBar(av: ActorView, hp: number, hpMax: number, shield: number, barYOverride?: number, barWOverride?: number): void {
    av.hp = Math.max(0, hp);
    av.hpMax = Math.max(1, hpMax);
    av.shield = Math.max(0, shield);
    const barW = barWOverride ?? (av.isPlayer ? 52 : 76);
    const barY = barYOverride ?? (av.hpText.y + 2);
    const pct = Math.max(0, Math.min(1, av.hp / av.hpMax));
    av.hpBarFill.clear();
    if (pct > 0) {
      av.hpBarFill
        .roundRect(-barW / 2, barY, Math.max(2, barW * pct), 5, 2)
        .fill(av.isPlayer ? 0x22c55e : 0xef4444);
    }
    av.shieldBarFill.clear();
    if (av.shield > 0) {
      const shPct = Math.min(1, av.shield / av.hpMax);
      av.shieldBarFill
        .roundRect(-barW / 2, barY + 4, Math.max(2, barW * shPct), 2, 1)
        .fill(0x38bdf8);
    }
    av.hpText.text = av.shield > 0 ? `${av.hp}+${av.shield}` : `${av.hp}/${av.hpMax}`;
  }

  private playIdleClip(av: ActorView): void {
    const defId = av.isPlayer ? 'A01' : 'N_IDLE';
    const clip = this.registry.getClip(av.visualId, defId);
    if (clip) av.player.play(clip);
  }

  private handleCueStart(cue: TimelineCue): void {
    const actor = this.actors.get(cue.actorSlot);
    const target = cue.targetSlot !== undefined ? this.actors.get(cue.targetSlot) : undefined;
    if (cue.sfxId) gameAudio.playCue(cue.sfxId);

    if (cue.type === 'APPROACH' && actor && target) {
      if (cue.clipId) {
        const dashClip = this.registry.getClip(actor.visualId, cue.clipId);
        if (dashClip) actor.player.play(dashClip);
      }
      if (!this.reducedMotion) {
        actor.activeTween?.stop();
        const destX = target.homeX + (actor.isPlayer ? -54 : 54);
        actor.activeTween = new TWEEN.Tween(actor.root, this.clock.tweenGroup)
          .to({ x: destX, y: target.homeY }, cue.durationMs)
          .easing(TWEEN.Easing.Quadratic.Out)
          .start(this.clock.nowMs);
      }
    } else if (cue.type === 'ACTION' && actor) {
      const clip = cue.clipId ? this.registry.getClip(actor.visualId, cue.clipId) : undefined;
      if (clip) {
        actor.player.play(clip, undefined, () => {
          this.playIdleClip(actor);
        });
      }
      if (cue.vfxId && target) {
        this.vfx.spawnVfx(cue.vfxId, target.root.x, target.root.y - 36, this.reducedMotion);
      }
    } else if (cue.type === 'RETURN' && actor) {
      this.playIdleClip(actor);
      actor.activeTween?.stop();
      if (!this.reducedMotion) {
        actor.activeTween = new TWEEN.Tween(actor.root, this.clock.tweenGroup)
          .to({ x: actor.homeX, y: actor.homeY }, cue.durationMs)
          .easing(TWEEN.Easing.Quadratic.Out)
          .start(this.clock.nowMs);
      } else {
        actor.root.x = actor.homeX;
        actor.root.y = actor.homeY;
      }
    } else if (cue.type === 'DAMAGE' && target) {
      if (cue.evaded) {
        this.vfx.spawnFloatingText('Né', target.root.x, target.root.y - 68, '#93c5fd', this.reducedMotion);
      } else {
        if (cue.crit) this.clock.triggerHitStop(60);
        else this.clock.triggerHitStop(35);
        if (typeof cue.hpAfter === 'number') {
          this.updateActorHpBar(target, cue.hpAfter, target.hpMax, Math.max(0, target.shield - (cue.shieldUsed ?? 0)));
        }
        this.vfx.spawnFloatingText(
          cue.crit ? `-${cue.amount} Chí mạng!` : `-${cue.amount}`,
          target.root.x,
          target.root.y - 72,
          cue.crit ? '#facc15' : '#f87171',
          this.reducedMotion
        );
        const hitClip = this.registry.getClip(target.visualId, target.isPlayer ? (cue.crit ? 'A19' : 'A18') : (cue.crit ? 'N_HIT_HEAVY' : 'N_HIT_LIGHT'));
        if (hitClip) target.player.play(hitClip, undefined, () => this.playIdleClip(target));
      }
    } else if (cue.type === 'HEAL' && target) {
      if (typeof cue.hpAfter === 'number') {
        this.updateActorHpBar(target, cue.hpAfter, target.hpMax, target.shield);
      }
      this.vfx.spawnVfx('HEAL', target.root.x, target.root.y - 36, this.reducedMotion);
      if ((cue.amount ?? 0) > 0) {
        this.vfx.spawnFloatingText(`+${cue.amount}`, target.root.x, target.root.y - 68, '#4ade80', this.reducedMotion);
      }
    } else if (cue.type === 'SHIELD' && target) {
      if (typeof cue.shieldAfter === 'number') {
        this.updateActorHpBar(target, target.hp, target.hpMax, cue.shieldAfter);
      }
      this.vfx.spawnVfx(cue.vfxId ?? 'SHIELD', target.root.x, target.root.y - 36, this.reducedMotion);
    } else if (cue.type === 'KO' && actor) {
      this.updateActorHpBar(actor, 0, actor.hpMax, 0);
      actor.fsm.transition('KNOCKOUT');
      const koClip = this.registry.getClip(actor.visualId, actor.isPlayer ? 'A25' : 'N_KO');
      if (koClip) actor.player.play(koClip);
      actor.root.alpha = 0.55;
    }
  }

  enqueueServerEvents(battleId: string, events: BattleEventRecord[], snapshot: BattleSnapshot): void {
    const ok = this.timeline.enqueueEvents(battleId, events, this.reducedMotion);
    if (!ok) this.syncSnapshot(snapshot);
  }

  syncSnapshot(snapshot: BattleSnapshot): void {
    this.timeline.syncFromSnapshot();
    this.clock.tweenGroup.removeAll();
    for (const u of snapshot.units) {
      const av = this.actors.get(u.slot);
      if (!av) continue;
      av.activeTween?.stop();
      av.activeTween = undefined;
      av.root.x = av.homeX;
      av.root.y = av.homeY;
      av.root.alpha = u.alive ? 1 : 0.5;
      av.fsm.resetFromSnapshot(u.alive, false);
      const totalShield = u.shields?.reduce((s, x) => s + x.amount, 0) ?? 0;
      this.updateActorHpBar(av, u.hp, u.hpMax, totalShield);
    }
  }

  setPlaybackRate(rate: 1 | 2): void {
    this.clock.setPlaybackRate(rate);
  }

  skipAnimations(snapshot: BattleSnapshot): void {
    this.timeline.skipAll();
    this.syncSnapshot(snapshot);
  }

  resize(): void {
    if (!this.app || this.destroyed) return;
    const w = Math.max(280, this.host.clientWidth || 360);
    const h = Math.max(140, this.host.clientHeight || 280);
    this.app.renderer.resize(w, h);
    const frontUnits = [...this.actors.values()].filter((a) => a.isPlayer && a.row === 'FRONT').sort((a, b) => a.slot - b.slot);
    const backUnits = [...this.actors.values()].filter((a) => a.isPlayer && a.row !== 'FRONT').sort((a, b) => a.slot - b.slot);
    for (const av of this.actors.values()) {
      const rowList = av.row === 'FRONT' ? frontUnits : backUnits;
      const idxInRow = rowList.findIndex((x) => x.slot === av.slot);
      const pos = this.computeRowPosition(av.isPlayer, av.row, idxInRow, rowList.length, w, h);
      av.homeX = pos.x;
      av.homeY = pos.y;
      av.root.x = pos.x;
      av.root.y = pos.y;
      av.root.zIndex = Math.round(pos.y);
      const tH = av.isPlayer
        ? Math.min(h * 0.30, Math.max(44, h * 0.24))
        : Math.min(h * 0.42, Math.max(58, h * 0.35));
      av.targetH = tH;
      if (av.isPlayer) {
        av.root.hitArea = new Rectangle(-36, -(tH + 14), 72, tH + 26);
      }
      if (av.sprite.texture && av.sprite.texture.height > 1) {
        const s = Math.max(0.15, tH / av.sprite.texture.height);
        av.sprite.scale.set(av.isPlayer ? s : -s, s);
      }
      this.updateActorHpBar(av, av.hp, av.hpMax, av.shield, -(tH + 8));
    }
    this.emitActorLayouts();
  }

  destroy(): void {
    this.destroyed = true;
    this.clock.reset();
    for (const av of this.actors.values()) {
      this.registry.releaseActorAssets(av.visualId);
    }
    this.actors.clear();
    this.vfx.destroy();
    this.app?.destroy(true, { children: true });
    this.app = null;
  }
}
