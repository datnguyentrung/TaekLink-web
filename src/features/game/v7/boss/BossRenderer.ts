import type { BossId, TechniqueId } from '../contracts/v7.types.ts';
import { SPECIAL_TECHNIQUE_IDS, TECHNIQUE_CATALOG } from '../catalog/skills.ts';
import { getCachedImageSync, loadCachedImage, prefersReducedMotion } from '../runtime/lifecycle.ts';
import { resolveCombatAnimationState } from './animation-pipeline.ts';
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

type BossActionName = 'idle' | 'attack' | 'special' | 'hit_light' | 'hit_heavy' | 'knockout';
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

export const BOSS_PROP_URLS: Record<BossId, string> = {
  vo_su_ho_phap: '/game/v7/props/prop-rock-dojo.png',
  ho_ve_truc_lam: '/game/v7/props/prop-bamboo-cluster.png',
  thach_vuong: '/game/v7/props/prop-cliff-boulder.png',
};

export const RESERVE_PILLAR_URL = '/game/v7/props/prop-ancient-pillar.png';
export const SEAL_ORB_URL = '/game/v7/pickups/seal-vodao-orb.png';

export interface JoystickVisualState {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface BossRenderOptions {
  joystick: JoystickVisualState | null;
  showRangeNumbers?: boolean;
  practiceIndex?: number;
  practiceTotal?: number;
  isMoving?: boolean;
}

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

/**
 * Canvas 2D renderer for Boss Arena V2.1.
 * Keeps all drawing logic isolated behind a single render(sim, opts) seam.
 */
export class BossRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly spriteUrl: string;

  constructor(ctx: CanvasRenderingContext2D, spriteUrl = '/game/v7/tbot.webp') {
    this.ctx = ctx;
    this.spriteUrl = spriteUrl;
    void loadCachedImage(spriteUrl);
    for (const url of Object.values(BOSS_SPRITE_URLS)) {
      void loadCachedImage(url);
    }
    for (const folder of Object.values(BOSS_ASSET_FOLDERS)) {
      for (const action of BOSS_ACTION_NAMES) {
        for (let frame = 1; frame <= 4; frame++) {
          void loadCachedImage(`${folder}/actions/${action}(${frame}).png`);
        }
      }
    }
    for (const url of Object.values(BOSS_FLOOR_URLS)) {
      void loadCachedImage(url);
    }
    for (const url of Object.values(BOSS_PROP_URLS)) {
      void loadCachedImage(url);
    }
    void loadCachedImage(RESERVE_PILLAR_URL);
    void loadCachedImage(SEAL_ORB_URL);
  }

  render(sim: BossSimulation, opts: BossRenderOptions): void {
    const g = this.ctx;
    g.fillStyle = '#162b38';
    g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Arena floor with chapter-specific cached texture + atmospheric vignette
    g.save();
    g.beginPath();
    g.rect(
      ARENA_BOUNDS.floorX,
      ARENA_BOUNDS.floorY,
      ARENA_BOUNDS.floorW,
      ARENA_BOUNDS.floorH
    );
    g.clip();

    const floorImg = getCachedImageSync(BOSS_FLOOR_URLS[sim.boss.id]);
    if (floorImg && floorImg.naturalWidth > 0 && floorImg.naturalHeight > 0) {
      const scale = Math.max(
        ARENA_BOUNDS.floorW / floorImg.naturalWidth,
        ARENA_BOUNDS.floorH / floorImg.naturalHeight
      );
      const dw = floorImg.naturalWidth * scale;
      const dh = floorImg.naturalHeight * scale;
      const dx = ARENA_BOUNDS.floorX + (ARENA_BOUNDS.floorW - dw) / 2;
      const dy = ARENA_BOUNDS.floorY + (ARENA_BOUNDS.floorH - dh) / 2;
      g.drawImage(floorImg, dx, dy, dw, dh);
      g.fillStyle = '#11222ca6';
      g.fillRect(
        ARENA_BOUNDS.floorX,
        ARENA_BOUNDS.floorY,
        ARENA_BOUNDS.floorW,
        ARENA_BOUNDS.floorH
      );
    } else {
      g.fillStyle = '#354f54';
      g.fillRect(
        ARENA_BOUNDS.floorX,
        ARENA_BOUNDS.floorY,
        ARENA_BOUNDS.floorW,
        ARENA_BOUNDS.floorH
      );
    }

    // Atmospheric vignette (debug tile grid removed)
    const vig = g.createRadialGradient(180, 303, 90, 180, 303, 250);
    vig.addColorStop(0, '#00000000');
    vig.addColorStop(1, '#08131b88');
    g.fillStyle = vig;
    g.fillRect(
      ARENA_BOUNDS.floorX,
      ARENA_BOUNDS.floorY,
      ARENA_BOUNDS.floorW,
      ARENA_BOUNDS.floorH
    );
    g.restore();

    // Dojo arena border
    g.strokeStyle = '#9aa893';
    g.lineWidth = 3;
    g.strokeRect(
      ARENA_BOUNDS.floorX,
      ARENA_BOUNDS.floorY,
      ARENA_BOUNDS.floorW,
      ARENA_BOUNDS.floorH
    );

    g.save();
    g.beginPath();
    g.rect(14, 99, 332, 408);
    g.clip();

    this.drawTelegraph(sim);
    if (sim.mode === 'combat' || sim.mode === 'practice' || sim.mode === 'paused') {
      this.drawBands(sim);
    }

    // Y-depth sorted world entities (obstacles, loot seals, boss, player)
    const depthQueue: Array<{ y: number; draw: () => void }> = [];
    for (const o of sim.rocks) {
      depthQueue.push({ y: o.y + o.r * 0.7, draw: () => this.drawSingleRock(sim, o) });
    }
    for (const l of sim.loot) {
      depthQueue.push({ y: l.y + 10, draw: () => this.drawSingleLootSeal(sim, l) });
    }
    depthQueue.push({ y: sim.boss.y + 14, draw: () => this.drawBoss(sim) });
    depthQueue.push({ y: sim.player.y + 6, draw: () => this.drawPlayer(sim, opts) });
    depthQueue.sort((a, b) => a.y - b.y);
    for (const item of depthQueue) {
      item.draw();
    }

    this.drawProjectiles(sim);
    this.drawFx(sim);

    g.restore();

    this.drawHud(sim, opts);
  }

  private drawTelegraph(sim: BossSimulation): void {
    const tele = sim.telegraph;
    if (!tele) return;
    const g = this.ctx;
    if (tele.type === 'circle') {
      const r = sim.bossConfig.circleRadius;
      this.circle(tele.x, tele.y, r, '#ef665044', '#fb9270');
      const progress = clamp(1 - tele.remaining / Math.max(0.01, tele.duration), 0, 1);
      this.circle(tele.x, tele.y, r * progress, '#fa745b38');
    } else {
      g.fillStyle = '#f47d5433';
      g.beginPath();
      g.moveTo(sim.boss.x, sim.boss.y);
      g.arc(sim.boss.x, sim.boss.y, 490, tele.angle - 0.55, tele.angle + 0.55);
      g.closePath();
      g.fill();
    }
  }

  private bandDistance(sim: BossSimulation, id: TechniqueId, d: number): number {
    return Math.max(
      TECHNIQUE_CATALOG[id].activationMin - d,
      0,
      d - sim.maxRange(id)
    );
  }

  private resolveFocusSkill(sim: BossSimulation, d: number): TechniqueId {
    if (sim.guideTarget) return sim.guideTarget;
    if (sim.action) return sim.action.id;

    const specials = sim.player.skills.filter((k) =>
      (SPECIAL_TECHNIQUE_IDS as readonly string[]).includes(k)
    );
    const readySpecial = specials.find(
      (k) => sim.inActivationBand(k, d) && !((sim.player.cooldowns[k] ?? 0) > 0)
    );
    if (readySpecial) return readySpecial;

    const nearestSpecial = specials
      .slice()
      .sort((a, b) => this.bandDistance(sim, a, d) - this.bandDistance(sim, b, d))[0];
    if (nearestSpecial) return nearestSpecial;

    const selected = sim.selectSkill(d);
    if (selected) return selected;

    if (d < 22) return 'tolo';
    if (d > sim.player.shotRange) return 'shot';
    return 'tolo';
  }

  private drawBands(sim: BossSimulation): void {
    const d = sim.gap();
    const id = this.resolveFocusSkill(sim, d);
    const spec = TECHNIQUE_CATALOG[id];
    const maxR = sim.maxRange(id);
    const offset = sim.player.r + sim.boss.r;
    const g = this.ctx;

    g.save();
    g.beginPath();
    g.arc(sim.boss.x, sim.boss.y, maxR + offset, 0, Math.PI * 2);
    g.arc(sim.boss.x, sim.boss.y, spec.activationMin + offset, 0, Math.PI * 2, true);
    g.fillStyle = sim.practice
      ? '#a4e6a82e'
      : id === 'shot'
        ? '#76bfff0b'
        : '#8bf1b615';
    g.fill('evenodd');

    g.setLineDash([5, 5]);
    g.strokeStyle = spec.color + (sim.practice ? 'ee' : '99');
    g.lineWidth = sim.practice ? 2.5 : 1.4;
    for (const r of [spec.activationMin + offset, maxR + offset]) {
      g.beginPath();
      g.arc(sim.boss.x, sim.boss.y, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.setLineDash([]);
    g.restore();
  }

  private drawSingleRock(sim: BossSimulation, o: { x: number; y: number; r: number }): void {
    const g = this.ctx;
    const propUrl = BOSS_PROP_URLS[sim.boss.id];
    const sprite = getCachedImageSync(propUrl) ?? getCachedImageSync(RESERVE_PILLAR_URL);

    // Grounded collision-base shadow
    g.save();
    g.fillStyle = '#07131aaa';
    g.beginPath();
    g.ellipse(o.x, o.y + o.r * 0.68, o.r * 1.15, o.r * 0.45, 0, 0, Math.PI * 2);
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

  private drawSingleLootSeal(sim: BossSimulation, l: { x: number; y: number; r: number }): void {
    const g = this.ctx;
    const reduced = prefersReducedMotion();
    const t = sim.clock;
    const bob = reduced ? 0 : Math.sin(t * 3.6 + l.x) * 3.5;
    const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 5.2);
    const rot = reduced ? 0 : Math.sin(t * 2.1 + l.y) * 0.08;
    const sy = l.y + bob;

    // Dynamic ground shadow
    const shadowScale = reduced ? 1 : 1 - (bob + 3.5) * 0.025;
    g.save();
    g.fillStyle = '#07131a88';
    g.beginPath();
    g.ellipse(l.x, l.y + 15, 13 * shadowScale, 5 * shadowScale, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // Pulsing golden aura
    this.circle(l.x, sy, 21 + pulse * 5, '#fbbf2424');
    this.circle(l.x, sy, 14 + pulse * 2.5, '#f59e0b33');

    // Orbiting golden particles
    if (!reduced) {
      for (let i = 0; i < 3; i++) {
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

  private drawBoss(sim: BossSimulation): void {
    const g = this.ctx;
    const b = sim.boss;
    const cfg = sim.bossConfig;

    this.circle(b.x, b.y + 10, 37, '#152a36aa');
    if (b.phase === 2) {
      const pulse = 0.5 + 0.5 * Math.sin(sim.clock * 7);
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

    const dissolveAlpha = sim.finishing
      ? clamp(sim.finisherTimer / Math.max(0.01, sim.finisherDurationSec), 0, 1)
      : 1;
    const dissolveScale = sim.finishing ? 1 + (1 - dissolveAlpha) * 0.22 : 1;

    g.save();
    g.globalAlpha = dissolveAlpha;
    g.translate(b.x, b.y);
    g.scale(dissolveScale, dissolveScale);
    g.translate(-b.x, -b.y);

    const reduced = prefersReducedMotion();
    const facing = sim.player.x < b.x - 4 ? -1 : 1;
    let action: BossActionName = 'idle';
    let frameNum = (Math.floor(sim.clock * 7) % 4) + 1;
    let scaleX = 1;
    let scaleY = 1;

    if (sim.finishing || b.hp <= 0) {
      action = 'knockout';
      const progress = 1 - dissolveAlpha;
      frameNum = clamp(Math.floor(progress * 4) + 1, 1, 4);
      scaleX = 1.08;
      scaleY = 0.9;
    } else if (sim.bossHitFlash > 0) {
      const isHeavyHit = sim.lastHit !== 'tolo' && sim.lastHit !== 'shot';
      action = isHeavyHit ? 'hit_heavy' : 'hit_light';
      frameNum = (Math.floor(sim.clock * 14) % 4) + 1;
      scaleX = 1.1;
      scaleY = 0.9;
    } else if (b.fsm === 'TELEGRAPH') {
      action = b.phase === 2 ? 'special' : 'attack';
      frameNum = (Math.floor(sim.clock * 8) % 2) + 1;
      if (!reduced) {
        scaleX = 1.07;
        scaleY = 0.93;
      }
    } else if (b.fsm === 'ATTACK' || b.fsm === 'RECOVERY') {
      action = b.phase === 2 ? 'special' : 'attack';
      frameNum = (Math.floor(sim.clock * 12) % 4) + 1;
      if (!reduced) {
        scaleX = 0.94;
        scaleY = 1.08;
      }
    } else if (!reduced) {
      const breath = Math.sin(sim.clock * 3.5);
      scaleX = 1 + breath * 0.025;
      scaleY = 1 - breath * 0.025;
    }

    const actionUrl = `${BOSS_ASSET_FOLDERS[b.id]}/actions/${action}(${frameNum}).png`;
    const sprite =
      getCachedImageSync(actionUrl) ?? getCachedImageSync(BOSS_SPRITE_URLS[b.id]);

    if (sprite && sprite.naturalWidth > 0 && sprite.naturalHeight > 0) {
      const targetH = b.r * 2.65;
      const targetW = (targetH * sprite.naturalWidth) / sprite.naturalHeight;
      g.save();
      g.translate(b.x, b.y + 4);
      g.scale(facing * scaleX, scaleY);
      if (sim.bossHitFlash > 0 || sim.finishing) {
        g.filter = 'brightness(1.75) saturate(0.7)';
      }
      g.drawImage(
        sprite,
        -targetW / 2,
        -targetH / 2 - 4,
        targetW,
        targetH
      );
      g.restore();
    } else {
      g.save();
      g.translate(b.x, b.y);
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

      g.restore();
    }

    if (sim.bossHitFlash > 0) {
      const alpha = clamp(sim.bossHitFlash / 0.14, 0, 1);
      g.save();
      g.globalAlpha = alpha * 0.45;
      this.circle(b.x, b.y, b.r + 4, '#fff4cc');
      g.restore();
    }
    g.restore();
  }

  private drawProjectiles(sim: BossSimulation): void {
    for (const s of sim.shots) {
      this.circle(s.x, s.y, 8, '#8ae6ff35');
      this.circle(s.x, s.y, 4, '#c8f7ff');
    }
    for (const s of sim.enemyShots) {
      this.circle(s.x, s.y, 8, '#ff8d4b30');
      this.circle(s.x, s.y, 5, '#ffb35f', '#ffdf91');
    }
  }

  private drawPlayer(sim: BossSimulation, opts: BossRenderOptions): void {
    const p = sim.player;
    const g = this.ctx;
    const reduced = prefersReducedMotion();
    const animState = resolveCombatAnimationState({
      mode: sim.mode,
      activeSkill: sim.activeTech,
      isMoving: Boolean(opts.isMoving),
      playerInvuln: p.invuln,
      finishing: sim.finishing,
    });

    this.circle(p.x, p.y + 3, 15, '#142d36aa');

    if (p.invuln > 0 && Math.floor(p.invuln * 14) % 2 !== 0) {
      return;
    }

    const mascotImg = getCachedImageSync(this.spriteUrl);

    // Subtle afterimage on slide lunge
    if (animState === 'ATTACK_SLIDE' && sim.action && !reduced && mascotImg && mascotImg.naturalWidth > 0) {
      const h = 51;
      const w = (h * mascotImg.naturalWidth) / mascotImg.naturalHeight;
      const fx = sim.action.from.x + (p.x - sim.action.from.x) * 0.45;
      const fy = sim.action.from.y + (p.y - sim.action.from.y) * 0.45;
      g.save();
      g.globalAlpha = 0.28;
      g.drawImage(mascotImg, fx - w / 2, fy - h + 5, w, h);
      g.restore();
    }

    let scaleX = 1;
    let scaleY = 1;
    if (!reduced) {
      if (animState.startsWith('ATTACK_')) {
        scaleX = 1.09;
        scaleY = 0.92;
      } else if (animState === 'WALK') {
        const bob = Math.sin(sim.clock * 14);
        scaleX = 1 + bob * 0.04;
        scaleY = 1 - bob * 0.04;
      }
    }

    if (mascotImg && mascotImg.naturalWidth > 0) {
      const h = p.anim > 0 ? 55 : 51;
      const w = (h * mascotImg.naturalWidth) / mascotImg.naturalHeight;
      g.save();
      g.translate(p.x, p.y + 5);
      g.scale(scaleX, scaleY);
      g.drawImage(mascotImg, -w / 2, -h, w, h);
      g.restore();
    } else {
      // Fallback TBot martial artist
      this.circle(p.x, p.y - 12, 18, '#db4555');
      this.circle(p.x, p.y - 9, 12, '#ffe2ca');
      this.circle(p.x - 4, p.y - 10, 2, '#8e293b');
      this.circle(p.x + 4, p.y - 10, 2, '#8e293b');
      g.fillStyle = '#fff5e4';
      g.fillRect(p.x - 9, p.y + 1, 18, 13);
    }
  }

  private drawFx(sim: BossSimulation): void {
    const g = this.ctx;
    for (const f of sim.fx) {
      if (f.slash) {
        // Compact impact flash + directional shock ring (replaces crude slash arcs)
        const progress = 1 - clamp(f.t / Math.max(0.01, f.maxT), 0, 1);
        const alpha = clamp(f.t / 0.22, 0, 1);
        const ix = f.x + Math.cos(f.angle ?? 0) * 26;
        const iy = f.y + Math.sin(f.angle ?? 0) * 26;
        const color = f.color ?? '#ffe49e';

        g.save();
        g.globalAlpha = alpha;
        const radius = 14 + progress * 18;
        g.strokeStyle = color;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(ix, iy, radius, 0, Math.PI * 2);
        g.stroke();

        // Crisp 4-point impact sparkle
        g.fillStyle = '#fff9e6';
        g.translate(ix, iy);
        const starR = 11 * (1 - progress * 0.5);
        g.beginPath();
        for (let i = 0; i < 4; i += 1) {
          const a = (i * Math.PI) / 2;
          g.lineTo(Math.cos(a) * starR, Math.sin(a) * starR);
          g.lineTo(Math.cos(a + Math.PI / 4) * (starR * 0.28), Math.sin(a + Math.PI / 4) * (starR * 0.28));
        }
        g.closePath();
        g.fill();
        g.restore();
      } else if (f.ring) {
        this.circle(
          f.x,
          f.y,
          35 + (1 - f.t / Math.max(0.01, f.maxT)) * 65,
          '#f9d27318',
          '#ffe49e'
        );
      } else if (f.blast) {
        this.circle(f.x, f.y, f.blastRadius ?? 62, '#ff98644a', '#ffc08a');
      } else if (f.txt) {
        this.txt(
          f.txt,
          f.x,
          f.y - (f.maxT - f.t) * 30,
          14,
          f.color ?? '#ffe0a0'
        );
      }
    }
  }

  private drawHud(sim: BossSimulation, opts: BossRenderOptions): void {
    const g = this.ctx;
    const b = sim.boss;
    const p = sim.player;

    // Distance & active/next skill readout (Boss/Player HP bars owned by React Top HUD)
    const d = sim.gap();
    const nextId = sim.action?.id ?? sim.selectSkill(d);
    const showRange = opts.showRangeNumbers ?? true;
    const rangePrefix = showRange ? `Cự ly ${Math.round(d)}  •  ` : '';
    this.txt(
      `${rangePrefix}${nextId ? TECHNIQUE_CATALOG[nextId].name : 'Chưa có đòn hợp lệ'}`,
      180,
      79,
      11,
      nextId ? '#b8efd8' : '#ffba9d'
    );

    // Practice header (combat skill strip moved to React V7CombatSkillHud)
    if (sim.practice && sim.guideTarget) {
      const spec = TECHNIQUE_CATALOG[sim.guideTarget];
      const idx = (opts.practiceIndex ?? 0) + 1;
      const total = opts.practiceTotal ?? 1;
      this.txt(
        `TẬP ${idx}/${total} · ${spec.name} · ${spec.activationMin}–${sim.maxRange(sim.guideTarget)}`,
        180,
        93,
        10,
        '#ffe3a2'
      );
    }

    // Practice banner or TRÚNG hit banner
    if (sim.mode === 'practice' && sim.guideTarget) {
      const spec = TECHNIQUE_CATALOG[sim.guideTarget];
      const maxR = sim.maxRange(sim.guideTarget);
      const ready =
        sim.inActivationBand(sim.guideTarget, d) && !sim.blocked(p, b, 12);
      g.fillStyle = '#132b38e8';
      g.fillRect(26, 465, 308, 39);
      const msg =
        sim.practiceDoneTimer > 0
          ? `ĐÃ TRÚNG • ${spec.name}`
          : ready
            ? 'Đúng tầm! THẢ TAY để đánh'
            : d > maxR
              ? 'Tiến vào vòng sáng'
              : d < spec.activationMin
                ? 'Lùi ra vòng sáng'
                : 'Đổi hướng để tránh vật cản';
      this.txt(msg, 180, 482, 12, ready ? '#c1f6bc' : '#ffe2a5');
      this.txt('Boss chưa tấn công · Tập tự do', 180, 496, 10, '#c4d6da');
    } else if (sim.mode === 'combat' && sim.hitFlash > 0 && sim.lastHit) {
      g.fillStyle = '#142d38dc';
      g.fillRect(70, 103, 220, 22);
      this.txt(
        `TRÚNG • ${TECHNIQUE_CATALOG[sim.lastHit].name}`,
        180,
        118,
        11,
        TECHNIQUE_CATALOG[sim.lastHit].color
      );
    }

    // Floating joystick (25-35% opacity)
    if (opts.joystick) {
      const j = opts.joystick;
      this.circle(j.x, j.y, 40, '#dceee548', '#e4f3ef55');
      this.circle(
        j.x + j.dx * 35,
        j.y + j.dy * 35,
        16,
        '#dbece555',
        '#e8f7f078'
      );
    }

    // Bottom notice/hint (KI bar replaced by React V7UltimateRadialButton)
    if (sim.practice || sim.noticeTime > 0) {
      const bottomText = sim.practice
        ? 'Kéo để căn cự ly · Thả tay để thi triển'
        : sim.notice;
      this.txt(bottomText, 180, 520, 10, '#dfcda4');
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
