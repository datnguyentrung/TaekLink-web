import type { BossId } from '../contracts/adventure.types.ts';
import {
  HYBRID_COMBAT_CONFIG,
  resolveTechniqueStats,
  TECHNIQUE_CATALOG,
} from '../catalog/skills.ts';
import {
  getCachedImageSync,
  loadCachedImage,
  prefersReducedMotion,
} from '../runtime/lifecycle.ts';
import { ActionFrameBank, GridSpriteSheet } from '../runtime/sprite-frames.ts';
import {
  CombatAnimationController,
  PLAYER_ATTACK_SHEET_PATH,
  PLAYER_CLIMB_SHEET_PATH,
  type BossActionName,
  type PlayerPoseSample,
} from './animation-pipeline.ts';
import {
  ARENA_BOUNDS,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  type BossSimulation,
} from './BossSimulation.ts';

export const BOSS_ASSET_FOLDERS: Record<BossId, string> = {
  vo_su_ho_phap: '/monthly_bosses/B04_than_ho_ve',
  ho_ve_truc_lam: '/monthly_bosses/B10_moc_linh',
  thach_vuong: '/monthly_bosses/B08_thach_quy',
};

export const BOSS_SPRITE_URLS: Record<BossId, string> = {
  vo_su_ho_phap: `${BOSS_ASSET_FOLDERS.vo_su_ho_phap}/character.png`,
  ho_ve_truc_lam: `${BOSS_ASSET_FOLDERS.ho_ve_truc_lam}/character.png`,
  thach_vuong: `${BOSS_ASSET_FOLDERS.thach_vuong}/character.png`,
};

const BOSS_ACTION_NAMES: readonly BossActionName[] = [
  'idle',
  'attack',
  'special',
  'hit_light',
  'hit_heavy',
  'knockout',
];

export const BOSS_FLOOR_URLS: Record<BossId, string> = {
  vo_su_ho_phap: '/backgrounds/ch01/BG_CH01_GROUND.png',
  ho_ve_truc_lam: '/backgrounds/ch02/BG_CH02_STONE_FOREST.png',
  thach_vuong: '/backgrounds/ch03/BG_CH03_FLAME_TOWER.png',
};

export const BOSS_SCENERY_URLS: Record<BossId, string> = {
  vo_su_ho_phap: '/backgrounds/ch01/BG_CH01_FAR.png',
  ho_ve_truc_lam: '/backgrounds/ch02/BG_CH02_FAR.png',
  thach_vuong: '/backgrounds/ch03/BG_CH03_FAR.png',
};

export const BOSS_PROP_URLS: Record<BossId, string> = {
  vo_su_ho_phap: '/game/adventure/props/prop-rock-dojo.png',
  ho_ve_truc_lam: '/game/adventure/props/prop-bamboo-cluster.png',
  thach_vuong: '/game/adventure/props/prop-cliff-boulder.png',
};

export const RESERVE_PILLAR_URL = '/game/adventure/props/prop-ancient-pillar.png';
export const SEAL_ORB_URL = '/game/adventure/pickups/seal-vodao-orb.png';

export interface JoystickVisualState {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface BossRenderOptions {
  movement: { moveX: number; moveY: number };
  showRangeNumbers?: boolean;
  practiceIndex?: number;
  practiceTotal?: number;
  isMoving?: boolean;
}

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

const PLAYER_DRAW_HEIGHT = 76;
// Reserve headroom for the tallest pose at the back edge of the arena.
export const ARENA_VIEW_TOP = 34;
export const ARENA_VIEW_SCALE_Y = (ARENA_HEIGHT - ARENA_VIEW_TOP) / ARENA_HEIGHT;

/**
 * Canvas 2D renderer for Boss Arena V2.1.
 * Keeps all drawing logic isolated behind a single render(sim, opts) seam.
 */
export class BossRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly spriteUrl: string;
  private readonly playerSheet: GridSpriteSheet;
  private readonly attackSheet: GridSpriteSheet;
  private readonly bossFrameBank: ActionFrameBank;
  private readonly animator: CombatAnimationController;
  private readonly preloadedBosses = new Set<BossId>();
  private lastRenderMs: number | null = null;
  private visualClockSec = 0;
  private prevSimClock = 0;

  constructor(
    ctx: CanvasRenderingContext2D,
    spriteUrl = '/game/adventure/tbot.webp',
    climbSheetUrl = PLAYER_CLIMB_SHEET_PATH,
    attackSheetUrl = PLAYER_ATTACK_SHEET_PATH
  ) {
    this.ctx = ctx;
    this.spriteUrl = spriteUrl;
    this.playerSheet = new GridSpriteSheet(climbSheetUrl, 4, 3, 0);
    this.attackSheet = new GridSpriteSheet(attackSheetUrl, 2, 1, 0);
    this.bossFrameBank = new ActionFrameBank();
    this.animator = new CombatAnimationController();

    void loadCachedImage(spriteUrl);
    for (const url of Object.values(BOSS_SPRITE_URLS)) {
      void loadCachedImage(url);
    }
    for (const url of Object.values(BOSS_FLOOR_URLS)) {
      void loadCachedImage(url);
    }
    for (const url of Object.values(BOSS_SCENERY_URLS)) {
      void loadCachedImage(url);
    }
    for (const url of Object.values(BOSS_PROP_URLS)) {
      void loadCachedImage(url);
    }
    void loadCachedImage(RESERVE_PILLAR_URL);
    void loadCachedImage(SEAL_ORB_URL);
  }

  private ensureBossFramesPreloaded(bossId: BossId): void {
    if (this.preloadedBosses.has(bossId)) return;
    this.preloadedBosses.add(bossId);
    const folder = BOSS_ASSET_FOLDERS[bossId];
    const urls: string[] = [];
    for (const action of BOSS_ACTION_NAMES) {
      for (let frame = 1; frame <= 4; frame += 1) {
        urls.push(`${folder}/actions/${action}(${frame}).png`);
      }
    }
    this.bossFrameBank.preload(urls);
  }

  private advanceRenderClock(sim: BossSimulation): number {
    const nowMs =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    const rawDt =
      this.lastRenderMs === null ? 0 : (nowMs - this.lastRenderMs) / 1000;
    this.lastRenderMs = nowMs;
    const dtSec = clamp(rawDt, 0, 0.05);

    if (sim.clock === 0 && this.prevSimClock > 0) {
      this.animator.reset();
    }
    this.prevSimClock = sim.clock;

    if (sim.mode !== 'paused') {
      this.visualClockSec += dtSec;
      return dtSec;
    }
    return 0;
  }

  render(sim: BossSimulation, opts: BossRenderOptions): void {
    const dtSec = this.advanceRenderClock(sim);
    this.ensureBossFramesPreloaded(sim.boss.id);

    const g = this.ctx;
    // Repaint the opaque scenery under the transparent foreground each frame.
    const sky = g.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
    sky.addColorStop(0, sim.bossConfig.themeColor);
    sky.addColorStop(1, '#53614b');
    g.fillStyle = sky;
    g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    const scenery = getCachedImageSync(BOSS_SCENERY_URLS[sim.boss.id]);
    if (scenery?.naturalWidth && scenery.naturalHeight) {
      const scale = Math.max(ARENA_WIDTH / scenery.naturalWidth, ARENA_HEIGHT / scenery.naturalHeight);
      const width = scenery.naturalWidth * scale;
      g.drawImage(scenery, (ARENA_WIDTH - width) / 2, 0, width, scenery.naturalHeight * scale);
    }

    const floorImg = getCachedImageSync(BOSS_FLOOR_URLS[sim.boss.id]);
    if (floorImg && floorImg.naturalWidth > 0 && floorImg.naturalHeight > 0) {
      const scale = Math.max(
        ARENA_WIDTH / floorImg.naturalWidth,
        ARENA_HEIGHT / floorImg.naturalHeight
      );
      const dw = floorImg.naturalWidth * scale;
      const dh = floorImg.naturalHeight * scale;
      const dx = (ARENA_WIDTH - dw) / 2;
      const dy = Math.max(ARENA_HEIGHT - dh, (ARENA_HEIGHT - dh) / 2 - 52);
      g.drawImage(floorImg, dx, dy, dw, dh);
    }

    // Soft edge vignette
    const vig = g.createRadialGradient(
      ARENA_WIDTH / 2,
      ARENA_HEIGHT / 2,
      ARENA_HEIGHT * 0.28,
      ARENA_WIDTH / 2,
      ARENA_HEIGHT / 2,
      ARENA_WIDTH * 0.62
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(6,14,20,0.24)');
    g.fillStyle = vig;
    g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Layer 2–4: World entities, telegraphs, projectiles, VFX (full viewport, no debug border)
    g.save();
    g.translate(0, ARENA_VIEW_TOP);
    g.scale(1, ARENA_VIEW_SCALE_Y);
    this.drawMovementGuide(sim, opts.movement);
    this.drawTelegraph(sim);
    this.drawAimPreview(sim);

    // Y-depth sorted world entities (obstacles, loot seals, boss, player)
    const depthQueue: Array<{ y: number; draw: () => void }> = [];
    for (const o of sim.rocks) {
      depthQueue.push({
        y: o.y + o.r * 0.7,
        draw: () => this.drawSingleRock(sim, o),
      });
    }
    for (const l of sim.loot) {
      depthQueue.push({
        y: l.y + 10,
        draw: () => this.drawSingleLootSeal(l),
      });
    }
    depthQueue.push({
      y: sim.boss.y + sim.boss.r * 0.9,
      draw: () => this.drawBoss(sim, dtSec),
    });
    depthQueue.push({
      y: sim.player.y + 5,
      draw: () => this.drawPlayer(sim, opts, dtSec),
    });
    depthQueue.sort((a, b) => a.y - b.y);
    for (const item of depthQueue) {
      item.draw();
    }
    const { boss, player } = sim;
    this.drawHealthBar(player.x, player.y + 5 - PLAYER_DRAW_HEIGHT, player.hp / player.maxHp, 48, '#6ee7b7');
    if (!sim.finishing && boss.hp > 0) {
      this.drawHealthBar(boss.x, boss.y - boss.r * 2.35, boss.hp / boss.maxHp, 64, '#fb923c');
    }

    this.drawProjectiles(sim);
    this.drawFx(sim);

    this.drawHud(sim, opts);
    g.restore();
  }

  private drawMovementGuide(sim: BossSimulation, movement: BossRenderOptions['movement']): void {
    const g = this.ctx;
    const { minPlayerX, maxPlayerX, minPlayerY, maxPlayerY } = ARENA_BOUNDS;
    const { x, y, r } = sim.player;
    const strength = Math.hypot(movement.moveX, movement.moveY);
    if (sim.mode !== 'combat' && sim.mode !== 'practice') return;

    g.save();
    g.strokeStyle = 'rgba(255, 243, 190, 0.52)';
    g.setLineDash([5, 6]);
    g.strokeRect(minPlayerX, minPlayerY, maxPlayerX - minPlayerX, maxPlayerY - minPlayerY);
    g.setLineDash([]);

    g.lineWidth = 2;
    g.strokeStyle = '#a6ffde';
    g.fillStyle = 'rgba(16, 77, 66, 0.35)';
    g.beginPath();
    g.ellipse(x, y + 5, r + 5, 9, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    if (strength > 0.12) {
      const distance = 24 + 32 * Math.min(1, strength);
      const tx = clamp(x + movement.moveX / strength * distance, minPlayerX, maxPlayerX);
      const ty = clamp(y + movement.moveY / strength * distance, minPlayerY, maxPlayerY);
      if (Math.hypot(tx - x, ty - y) > 18) {
        g.setLineDash([3, 4]);
        g.beginPath();
        g.moveTo(x, y + 5);
        g.lineTo(tx, ty + 5);
        g.stroke();
        g.setLineDash([]);
        g.beginPath();
        g.ellipse(tx, ty + 5, 7, 4, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    }
    g.restore();
  }

  private drawTelegraph(sim: BossSimulation): void {
    const tele = sim.telegraph;
    if (!tele) return;
    const g = this.ctx;
    if (tele.type === 'circle') {
      const r = sim.bossConfig.circleRadius;
      this.circle(tele.x, tele.y, r, '#ef665044', '#fb9270');
      const progress = clamp(
        1 - tele.remaining / Math.max(0.01, tele.duration),
        0,
        1
      );
      this.circle(tele.x, tele.y, r * progress, '#fa745b38');
    } else {
      g.fillStyle = '#f47d5433';
      g.beginPath();
      g.moveTo(sim.boss.x, sim.boss.y);
      g.arc(
        sim.boss.x,
        sim.boss.y,
        490,
        tele.angle - 0.55,
        tele.angle + 0.55
      );
      g.closePath();
      g.fill();
    }
  }

  private drawBands(sim: BossSimulation): void {
    const id = sim.player.activeTechniqueId;
    const spec = TECHNIQUE_CATALOG[id] ?? TECHNIQUE_CATALOG.tolo;
    const resolved = resolveTechniqueStats(
      id,
      sim.build,
      sim.combatStats.damageMult,
      sim.combatStats.cadenceMult
    );
    const g = this.ctx;
    const canCounter = sim.isBossVulnerable();

    g.save();
    g.setLineDash([5, 5]);
    g.strokeStyle = canCounter ? '#99e6aeaa' : '#d7bd7455';
    g.lineWidth = canCounter ? 1.8 : 1.1;
    g.beginPath();
    g.arc(sim.boss.x, sim.boss.y, HYBRID_COMBAT_CONFIG.counter.meleeRangeWorld, 0, Math.PI * 2);
    g.stroke();

    g.setLineDash([3, 6]);
    g.strokeStyle = spec.color + (sim.practice ? 'dd' : '66');
    g.lineWidth = sim.practice ? 2.0 : 1.2;
    g.beginPath();
    g.arc(sim.player.x, sim.player.y, resolved.range, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.restore();
  }

  private drawSingleRock(
    sim: BossSimulation,
    o: { x: number; y: number; r: number }
  ): void {
    const g = this.ctx;
    const propUrl = BOSS_PROP_URLS[sim.boss.id];
    const sprite =
      getCachedImageSync(propUrl) ?? getCachedImageSync(RESERVE_PILLAR_URL);

    // Grounded collision-base shadow
    g.save();
    g.fillStyle = '#07131aaa';
    g.beginPath();
    g.ellipse(
      o.x,
      o.y + o.r * 0.68,
      o.r * 1.15,
      o.r * 0.45,
      0,
      0,
      Math.PI * 2
    );
    g.fill();
    g.restore();

    if (sprite && sprite.naturalWidth > 0 && sprite.naturalHeight > 0) {
      const targetW = o.r * 2.55;
      const targetH = (targetW * sprite.naturalHeight) / sprite.naturalWidth;
      // Anchor sprite bottom to obstacle base (collision circle remains centered at o.x, o.y)
      const baseY = o.y + o.r * 0.92;
      g.drawImage(sprite, o.x - targetW / 2, baseY - targetH, targetW, targetH);
      return;
    }

    // Fallback procedural obstacle while loading
    const isBamboo = sim.boss.id === 'ho_ve_truc_lam';
    const isDojo = sim.boss.id === 'vo_su_ho_phap';
    const baseFill = isBamboo ? '#546b5c' : isDojo ? '#7c6b58' : '#6f7d7a';
    const rimStroke = isBamboo ? '#9cc4a6' : isDojo ? '#cbb392' : '#aebbb0';
    this.circle(o.x, o.y, o.r, baseFill, rimStroke);
  }

  private drawSingleLootSeal(l: { x: number; y: number; r: number }): void {
    const g = this.ctx;
    const reduced = prefersReducedMotion();
    const t = this.visualClockSec;
    const bob = reduced ? 0 : Math.sin(t * 3.6 + l.x) * 3.5;
    const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 5.2);
    const rot = reduced ? 0 : Math.sin(t * 2.1 + l.y) * 0.08;
    const sy = l.y + bob;

    // Dynamic ground shadow
    const shadowScale = reduced ? 1 : 1 - (bob + 3.5) * 0.025;
    g.save();
    g.fillStyle = '#07131a88';
    g.beginPath();
    g.ellipse(
      l.x,
      l.y + 15,
      13 * shadowScale,
      5 * shadowScale,
      0,
      0,
      Math.PI * 2
    );
    g.fill();
    g.restore();

    // Pulsing golden aura
    this.circle(l.x, sy, 21 + pulse * 5, '#fbbf2424');
    this.circle(l.x, sy, 14 + pulse * 2.5, '#f59e0b33');

    // Orbiting golden particles
    if (!reduced) {
      for (let i = 0; i < 3; i += 1) {
        const ang = t * 2.8 + (i * Math.PI * 2) / 3;
        const px = l.x + Math.cos(ang) * 16;
        const py = sy + Math.sin(ang) * 10;
        this.circle(px, py, 1.9, '#fef08a');
      }
    }

    const orb = getCachedImageSync(SEAL_ORB_URL);
    if (orb && orb.naturalWidth > 0 && orb.naturalHeight > 0) {
      const size = 34;
      g.save();
      g.translate(l.x, sy);
      g.rotate(rot);
      g.drawImage(orb, -size / 2, -size / 2, size, size);
      g.restore();
    } else {
      this.circle(l.x, sy, 11, '#f4c765', '#fff5c2');
      this.txt('✦', l.x, sy + 5, 15, '#7c4c1c');
    }
  }

  private drawHealthBar(x: number, headY: number, ratio: number, width: number, color: string): void {
    const g = this.ctx;
    const left = x - width / 2;
    const top = Math.max(-ARENA_VIEW_TOP / ARENA_VIEW_SCALE_Y + 4, headY - 12);
    g.fillStyle = '#07101d';
    g.fillRect(left, top, width, 7);
    g.fillStyle = color;
    g.fillRect(left + 1, top + 1, (width - 2) * clamp(ratio, 0, 1), 5);
  }

  private drawBoss(sim: BossSimulation, dtSec: number): void {
    const g = this.ctx;
    const b = sim.boss;
    const cfg = sim.bossConfig;
    const reduced = prefersReducedMotion();

    const pose = this.animator.sampleBoss(
      {
        mode: sim.mode,
        bossX: b.x,
        bossY: b.y,
        playerX: sim.player.x,
        bossHp: b.hp,
        bossFsm: b.fsm,
        bossPhase: b.phase,
        bossHitFlash: sim.bossHitFlash,
        lastHit: sim.lastHit,
        telegraph: sim.telegraph,
        bossStateTimer: b.stateTimer,
        recoverySec: cfg.recoverySec,
        finishing: sim.finishing,
        finisherTimer: sim.finisherTimer,
        finisherDurationSec: sim.finisherDurationSec,
      },
      dtSec,
      reduced
    );

    const footY = b.y + b.r * 0.9;

    // Grounded shadow aligned with foot anchor
    g.save();
    g.fillStyle = '#152a36aa';
    g.beginPath();
    g.ellipse(
      b.x + pose.transform.offsetX * 0.5,
      footY - 3,
      b.r * 1.12,
      b.r * 0.42,
      0,
      0,
      Math.PI * 2
    );
    g.fill();
    g.restore();

    if (b.phase === 2) {
      const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(this.visualClockSec * 7);
      this.circle(
        b.x,
        b.y,
        b.r + 11 + pulse * 4,
        '#ff6b4a1a',
        '#ff825caa'
      );
    }
    if (b.fsm === 'VULNERABLE') {
      this.circle(b.x, b.y, b.r + 7, '#7cf2a826', '#7cf2a8aa');
    } else if (b.fsm === 'TELEGRAPH') {
      this.circle(b.x, b.y, b.r + 6, '#ff7d5e22', '#ff9f80aa');
    }

    const dissolveScale = sim.finishing
      ? 1 + (1 - pose.transform.alpha) * 0.22
      : 1;

    const folder = BOSS_ASSET_FOLDERS[b.id];
    const actionUrl = `${folder}/actions/${pose.action}(${pose.frameNumber}).png`;
    const refUrl = `${folder}/actions/idle(1).png`;
    const targetH = b.r * 3.25;

    g.save();
    g.globalAlpha = pose.transform.alpha;
    g.translate(b.x + pose.transform.offsetX, footY + pose.transform.offsetY);
    g.rotate(pose.transform.rotation);
    g.scale(
      pose.facingScale * pose.transform.scaleX * dissolveScale,
      pose.transform.scaleY * dissolveScale
    );

    if (sim.bossHitFlash > 0 || sim.finishing) {
      g.filter = 'brightness(1.75) saturate(0.7)';
    }

    const drewAction = this.bossFrameBank.drawFrame(
      g,
      actionUrl,
      refUrl,
      0,
      0,
      targetH,
      1
    );

    if (!drewAction) {
      const fallbackSprite = getCachedImageSync(BOSS_SPRITE_URLS[b.id]);
      if (
        fallbackSprite &&
        fallbackSprite.naturalWidth > 0 &&
        fallbackSprite.naturalHeight > 0
      ) {
        const targetW =
          (targetH * fallbackSprite.naturalWidth) / fallbackSprite.naturalHeight;
        g.drawImage(fallbackSprite, -targetW / 2, -targetH, targetW, targetH);
      } else {
        g.translate(0, -b.r * 0.9);
        g.fillStyle =
          sim.bossHitFlash > 0
            ? '#fff0d6'
            : b.id === 'vo_su_ho_phap'
              ? '#7d6b56'
              : b.id === 'ho_ve_truc_lam'
                ? '#4b7361'
                : '#85939b';
        g.strokeStyle = '#43565e';
        g.lineWidth = 3;

        g.beginPath();
        g.moveTo(-32, 19);
        g.lineTo(-40, -18);
        g.lineTo(-24, -37);
        g.lineTo(24, -37);
        g.lineTo(40, -18);
        g.lineTo(32, 19);
        g.lineTo(37, 33);
        g.lineTo(9, 33);
        g.lineTo(0, 23);
        g.lineTo(-9, 33);
        g.lineTo(-37, 33);
        g.closePath();
        g.fill();
        g.stroke();

        // Shoulder / crest accents
        g.fillStyle = '#aeb7b8';
        g.beginPath();
        g.moveTo(-25, -33);
        g.lineTo(-36, -47);
        g.lineTo(-38, -20);
        g.moveTo(25, -33);
        g.lineTo(36, -47);
        g.lineTo(38, -20);
        g.fill();

        // Glowing eyes
        g.strokeStyle = b.phase === 2 ? '#ff6f59' : cfg.themeColor;
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(-17, -18);
        g.lineTo(-6, -11);
        g.moveTo(17, -18);
        g.lineTo(6, -11);
        g.stroke();
      }
    }
    g.restore();

    if (pose.hitFlashAlpha > 0) {
      g.save();
      g.globalAlpha = pose.hitFlashAlpha * 0.45;
      this.circle(b.x, b.y, b.r + 4, '#fff4cc');
      g.restore();
    }
  }

  private drawProjectiles(sim: BossSimulation): void {
    const g = this.ctx;
    for (const s of sim.shots) {
      if (s.delay > 0) continue;
      const color = HYBRID_COMBAT_CONFIG.quality[s.quality].color;
      if (s.effectKind === 'meteor' || s.effectKind === 'bomb') {
        const totalDelay = s.effectKind === 'meteor' ? 0.28 : 0.6;
        const progress = clamp(s.age / totalDelay, 0.05, 1);
        g.save();
        g.fillStyle = `${color}22`;
        g.beginPath();
        g.arc(s.tx, s.ty, s.r, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = color;
        g.lineWidth = 2;
        g.stroke();
        g.beginPath();
        g.arc(s.tx, s.ty, s.r * progress, 0, Math.PI * 2);
        g.stroke();
        this.circle(s.tx, s.ty, 5, color);
        g.restore();
        continue;
      }

      if (s.effectKind === 'lightning') continue;

      g.save();
      g.shadowColor = color;
      g.shadowBlur = s.quality === 'perfect' ? 14 : 6;
      const tailLen = s.basic ? 10 : s.quality === 'perfect' ? 36 : 20;
      g.strokeStyle = `${color}88`;
      g.lineWidth = Math.max(2, s.r * 1.25);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(s.x - Math.cos(s.angle) * tailLen, s.y - Math.sin(s.angle) * tailLen);
      g.lineTo(s.x, s.y);
      g.stroke();

      if (s.effectKind === 'return' || s.effectKind === 'boomerang_arc') {
        g.translate(s.x, s.y);
        g.rotate(s.age * 10);
        g.strokeStyle = color;
        g.lineWidth = Math.max(2.5, s.r * 0.65);
        g.beginPath();
        g.arc(0, 0, s.r, -1.3, 1.5);
        g.stroke();
      } else {
        this.circle(s.x, s.y, s.r, color);
        this.circle(s.x, s.y, Math.max(1.5, s.r * 0.4), '#fff8db');
      }
      g.restore();
    }
    for (const s of sim.enemyShots) {
      this.circle(s.x, s.y, 8, '#ff8d4b30');
      this.circle(s.x, s.y, 5, '#ffb35f', '#ffdf91');
    }
  }

  private drawPlayer(
    sim: BossSimulation,
    opts: BossRenderOptions,
    dtSec: number
  ): void {
    const p = sim.player;
    const g = this.ctx;
    const reduced = prefersReducedMotion();

    const pose = this.animator.samplePlayer(
      {
        mode: sim.mode,
        playerX: p.x,
        playerY: p.y,
        bossX: sim.boss.x,
        playerHp: p.hp,
        playerInvuln: p.invuln,
        playerAnim: p.anim,
        activeTech: sim.player.activeTechniqueId,
        action: null,
        telegraphActive: sim.telegraph !== null,
        finishing: sim.finishing,
        isMoving: Boolean(opts.isMoving),
        joystickDx: opts.movement.moveX,
      },
      dtSec,
      reduced
    );

    const footX = p.x;
    const footY = p.y + 5;
    const shadowScale = clamp(1 + pose.transform.offsetY * 0.03, 0.72, 1.05);

    g.save();
    g.fillStyle = '#142d36aa';
    g.beginPath();
    g.ellipse(
      footX + pose.transform.offsetX * 0.4,
      p.y + 3,
      15 * shadowScale,
      5.8 * shadowScale,
      0,
      0,
      Math.PI * 2
    );
    g.fill();
    g.restore();

    const mascotImg = getCachedImageSync(this.spriteUrl);

    g.save();
    g.globalAlpha = pose.transform.alpha;
    g.translate(footX + pose.transform.offsetX, footY + pose.transform.offsetY);
    g.rotate(pose.transform.rotation);
    g.scale(
      pose.facing * pose.transform.scaleX,
      pose.transform.scaleY
    );

    const drewSheetFrame = this.drawPlayerSpriteFrame(g, pose, 0, 0, 1);

    if (!drewSheetFrame) {
      if (mascotImg && mascotImg.naturalWidth > 0) {
        const h = PLAYER_DRAW_HEIGHT;
        const w = (h * mascotImg.naturalWidth) / mascotImg.naturalHeight;
        g.drawImage(mascotImg, -w / 2, -h, w, h);
      } else {
        g.translate(0, -5);
        // Fallback TBot martial artist
        this.circle(0, -12, 18, '#db4555');
        this.circle(0, -9, 12, '#ffe2ca');
        this.circle(-4, -10, 2, '#8e293b');
        this.circle(4, -10, 2, '#8e293b');
        g.fillStyle = '#fff5e4';
        g.fillRect(-9, 1, 18, 13);
      }
    }

    g.restore();
  }

  private drawPlayerSpriteFrame(
    g: CanvasRenderingContext2D,
    pose: PlayerPoseSample,
    footX: number,
    footY: number,
    facing: -1 | 1
  ): boolean {
    if (pose.atlasPath === PLAYER_ATTACK_SHEET_PATH) {
      if (
        this.attackSheet.drawFrame(
          g,
          pose.frameIndex,
          footX,
          footY,
          PLAYER_DRAW_HEIGHT,
          facing
        )
      ) {
        return true;
      }
      // Graceful fallback to 4x3 crouch/lunge frames while 2x1 attack sheet loads
      return this.playerSheet.drawFrame(
        g,
        pose.frameIndex === 1 ? 6 : 5,
        footX,
        footY,
        PLAYER_DRAW_HEIGHT,
        facing
      );
    }
    return this.playerSheet.drawFrame(
      g,
      pose.frameIndex,
      footX,
      footY,
      PLAYER_DRAW_HEIGHT,
      facing
    );
  }

  private drawFx(sim: BossSimulation): void {
    const g = this.ctx;
    for (const f of sim.fx) {
      const progress = clamp(f.t / Math.max(0.01, f.maxT), 0, 1);
      if (f.lightning && f.fromX !== undefined && f.fromY !== undefined) {
        g.save();
        g.globalAlpha = 1 - progress;
        g.strokeStyle = f.color ?? '#fde047';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(f.fromX, f.fromY);
        g.lineTo((f.fromX + f.x) / 2 + 12, (f.fromY + f.y) / 2 - 8);
        g.lineTo(f.x, f.y);
        g.stroke();
        g.restore();
      } else if (f.ring) {
        this.circle(
          f.x,
          f.y,
          35 + progress * 65,
          '#f9d27318',
          '#ffe49e'
        );
      } else if (f.blast) {
        this.circle(f.x, f.y, f.blastRadius ?? 62, '#ff98644a', '#ffc08a');
      } else if (f.txt) {
        this.txt(
          f.txt,
          f.x,
          f.y - progress * 28,
          14,
          f.color ?? '#ffe0a0'
        );
      }
    }

    // V8: Timing ring removed. Casting preview is rendered in drawAimPreview().
  }

  private drawAimPreview(sim: BossSimulation): void {
    const preview = sim.aimPreview;
    if (!preview) return;
    const g = this.ctx;
    const p = sim.player;
    const stroke = preview.cancelled
      ? 'rgba(248, 113, 113, 0.85)'
      : preview.valid
        ? 'rgba(251, 191, 36, 0.92)'
        : 'rgba(248, 113, 113, 0.78)';
    const fill = preview.cancelled
      ? 'rgba(248, 113, 113, 0.16)'
      : preview.valid
        ? 'rgba(251, 191, 36, 0.20)'
        : 'rgba(248, 113, 113, 0.14)';

    g.save();
    if (preview.mode === 'DIRECTIONAL') {
      const len = Math.min(preview.range, 260);
      const ex = p.x + preview.dirX * len;
      const ey = p.y + preview.dirY * len;
      g.strokeStyle = stroke;
      g.lineWidth = 3;
      g.setLineDash([8, 6]);
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(ex, ey);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = stroke;
      g.beginPath();
      g.arc(ex, ey, 5, 0, Math.PI * 2);
      g.fill();
    } else if (preview.mode === 'GROUND_TARGET') {
      // Subtle cast range ring around player while aiming ground target
      g.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      g.lineWidth = 1.5;
      g.setLineDash([5, 5]);
      g.beginPath();
      g.arc(p.x, p.y, preview.range, 0, Math.PI * 2);
      g.stroke();

      // Target AoE circle (matches exact impact areaRadius)
      g.setLineDash([6, 4]);
      g.fillStyle = fill;
      g.strokeStyle = stroke;
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(preview.targetX, preview.targetY, preview.areaRadius, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.setLineDash([]);

      // Center crosshair
      g.strokeStyle = stroke;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(preview.targetX - 10, preview.targetY);
      g.lineTo(preview.targetX + 10, preview.targetY);
      g.moveTo(preview.targetX, preview.targetY - 10);
      g.lineTo(preview.targetX, preview.targetY + 10);
      g.stroke();
    }
    g.restore();
  }

  private drawHud(sim: BossSimulation, opts: BossRenderOptions): void {
    if (sim.boss.brokenTimer > 0) {
      this.txt(`PHÁ THẾ ${sim.boss.brokenTimer.toFixed(1)}s`, sim.boss.x, sim.boss.y - 44, 12, '#ffe0a0');
    }

    if (sim.practice && sim.guideTarget) {
      const g = this.ctx;
      const pSpec = TECHNIQUE_CATALOG[sim.guideTarget];
      const { range } = resolveTechniqueStats(
        sim.guideTarget, sim.build, sim.combatStats.damageMult, sim.combatStats.cadenceMult
      );
      const inRange = sim.centerDist() <= range;
      const idx = (opts.practiceIndex ?? 0) + 1;
      const total = opts.practiceTotal ?? 1;
      this.txt(
        `TẬP ${idx}/${total} · ${pSpec.name}`,
        180,
        93,
        10,
        '#ffe3a2'
      );
      g.fillStyle = '#132b38e8';
      g.fillRect(26, 465, 308, 39);
      const msg =
        sim.practiceDoneTimer > 0
          ? `ĐÃ TRÚNG • ${pSpec.name}`
          : inRange
            ? 'Giữ nút Kỹ thuật -> căn vòng vàng -> THẢ!'
            : 'Tiến lại gần Boss trong tầm đánh';
      this.txt(msg, 180, 488, 12, inRange ? '#c1f6bc' : '#ffe2a5');
    }

    if (sim.noticeTime > 0 && sim.notice) {
      this.txt(sim.notice, 180, 520, 10, sim.noticeColor || '#dfcda4');
    }
  }

  private circle(
    x: number,
    y: number,
    r: number,
    fill: string,
    stroke?: string
  ): void {
    const g = this.ctx;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = 1.5;
      g.stroke();
    }
  }

  private txt(
    s: string,
    x: number,
    y: number,
    size = 12,
    color = '#f6e9cd',
    align: CanvasTextAlign = 'center'
  ): void {
    const g = this.ctx;
    g.fillStyle = color;
    g.font = `700 ${size}px system-ui, sans-serif`;
    g.textAlign = align;
    g.fillText(s, x, y);
  }
}
