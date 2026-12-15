import type { TechniqueId } from '../contracts/v7.types.ts';
import { SPECIAL_TECHNIQUE_IDS, TECHNIQUE_CATALOG } from '../catalog/skills.ts';
import {
  ARENA_BOUNDS,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  type BossSimulation,
} from './BossSimulation.ts';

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
}

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

/**
 * Canvas 2D renderer for Boss Arena V2.1.
 * Keeps all drawing logic isolated behind a single render(sim, opts) seam.
 */
export class BossRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private mascotImg: HTMLImageElement | null = null;

  constructor(ctx: CanvasRenderingContext2D, spriteUrl = '/game/v7/tbot.webp') {
    this.ctx = ctx;
    if (typeof Image !== 'undefined') {
      const img = new Image();
      img.src = spriteUrl;
      this.mascotImg = img;
    }
  }

  render(sim: BossSimulation, opts: BossRenderOptions): void {
    const g = this.ctx;
    g.fillStyle = '#162b38';
    g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Arena floor
    g.fillStyle = '#354f54';
    g.fillRect(
      ARENA_BOUNDS.floorX,
      ARENA_BOUNDS.floorY,
      ARENA_BOUNDS.floorW,
      ARENA_BOUNDS.floorH
    );
    g.strokeStyle = '#8e9d89';
    g.lineWidth = 3;
    g.strokeRect(
      ARENA_BOUNDS.floorX,
      ARENA_BOUNDS.floorY,
      ARENA_BOUNDS.floorW,
      ARENA_BOUNDS.floorH
    );

    // Subtle tile grid
    g.strokeStyle = '#b2c2b016';
    g.lineWidth = 1;
    for (let x = 13; x < 347; x += 37) {
      g.beginPath();
      g.moveTo(x, 98);
      g.lineTo(x, 508);
      g.stroke();
    }
    for (let y = 98; y < 508; y += 37) {
      g.beginPath();
      g.moveTo(13, y);
      g.lineTo(347, y);
      g.stroke();
    }

    g.save();
    g.beginPath();
    g.rect(14, 99, 332, 408);
    g.clip();

    this.drawTelegraph(sim);
    if (sim.mode === 'combat' || sim.mode === 'practice' || sim.mode === 'paused') {
      this.drawBands(sim);
    }
    this.drawRocks(sim);
    this.drawLootSeals(sim);
    this.drawBoss(sim);
    this.drawProjectiles(sim);
    this.drawPlayer(sim);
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

  private drawRocks(sim: BossSimulation): void {
    const g = this.ctx;
    for (const o of sim.rocks) {
      this.circle(o.x + 3, o.y + 5, o.r, '#172d38a0');
      this.circle(o.x, o.y, o.r, '#788882', '#a8b3a3');
      g.strokeStyle = '#455b60';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(o.x - 11, o.y - 15);
      g.lineTo(o.x + 3, o.y - 2);
      g.lineTo(o.x - 5, o.y + 12);
      g.stroke();
    }
  }

  private drawLootSeals(sim: BossSimulation): void {
    for (const l of sim.loot) {
      this.circle(l.x, l.y, 17, '#f5c65c22');
      this.circle(l.x, l.y, 10, '#f4c765', '#fff0ab');
      this.txt('✦', l.x, l.y + 5, 15, '#80552b');
    }
  }

  private drawBoss(sim: BossSimulation): void {
    const g = this.ctx;
    const b = sim.boss;
    const cfg = sim.bossConfig;

    this.circle(b.x, b.y + 10, 37, '#152a36aa');
    if (b.fsm === 'VULNERABLE') {
      this.circle(b.x, b.y, b.r + 7, '#7cf2a826', '#7cf2a8aa');
    } else if (b.fsm === 'TELEGRAPH') {
      this.circle(b.x, b.y, b.r + 6, '#ff7d5e22', '#ff9f80aa');
    }

    g.save();
    g.translate(b.x, b.y);
    g.fillStyle =
      b.id === 'vo_su_ho_phap'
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

  private drawPlayer(sim: BossSimulation): void {
    const p = sim.player;
    const g = this.ctx;
    this.circle(p.x, p.y + 3, 15, '#142d36aa');

    if (p.invuln > 0 && Math.floor(p.invuln * 14) % 2 !== 0) {
      return;
    }

    if (this.mascotImg && this.mascotImg.complete && this.mascotImg.naturalWidth > 0) {
      const h = p.anim > 0 ? 55 : 51;
      const w = (h * this.mascotImg.naturalWidth) / this.mascotImg.naturalHeight;
      g.drawImage(this.mascotImg, p.x - w / 2, p.y - h + 5, w, h);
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
        g.save();
        g.translate(f.x, f.y);
        g.rotate(f.angle ?? 0);
        g.strokeStyle = f.color ?? '#ffffff';
        g.lineWidth = 5;
        g.globalAlpha = clamp(f.t / 0.25, 0, 1);
        g.beginPath();
        if (f.id === 'spin') {
          g.arc(0, 0, 48, 0, Math.PI * 1.85);
          g.stroke();
        } else if (f.id === 'side') {
          g.moveTo(10, -8);
          g.lineTo(65, -8);
          g.lineTo(48, -19);
          g.moveTo(65, -8);
          g.lineTo(48, 4);
          g.stroke();
        } else if (f.id === 'slide') {
          for (let i = 0; i < 3; i += 1) {
            g.moveTo(-28 - i * 9, (-1 + i) * 10);
            g.lineTo(31, (-1 + i) * 10);
          }
          g.stroke();
          g.beginPath();
          g.arc(0, 0, 52, -0.95, 0.95);
          g.stroke();
        } else {
          g.arc(0, 0, 45, -0.83, 0.83);
          g.stroke();
          if (f.id === 'combo') {
            g.beginPath();
            g.arc(0, 0, 57, -0.9, 0.5);
            g.stroke();
            g.beginPath();
            g.arc(0, 0, 35, -0.5, 0.95);
            g.stroke();
          }
        }
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, 54, -0.72, 0.72);
        g.stroke();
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

    // Boss header & HP
    this.txt(b.name.toUpperCase(), 180, 21, 14, '#ffdf9a');
    this.bar(48, 31, 264, 13, b.hp / b.maxHp, '#d95a53');
    this.txt(`${Math.ceil(b.hp)} / ${b.maxHp}`, 180, 42, 10);

    // Player HP
    this.txt('TBOT', 20, 64, 10, '#b7d8cc', 'left');
    this.bar(61, 54, 135, 11, p.hp / p.maxHp, '#67c995');
    this.txt(`${Math.ceil(p.hp)} HP`, 205, 64, 10, '#d8efdc', 'left');

    // Distance & active/next skill readout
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

    // Non-clickable Skill Strip HUD
    if (sim.practice && sim.guideTarget) {
      const spec = TECHNIQUE_CATALOG[sim.guideTarget];
      const idx = (opts.practiceIndex ?? 0) + 1;
      const total = opts.practiceTotal ?? 1;
      this.txt(
        `TẬP ${idx}/${total} · ${spec.name} · ${spec.activationMin}–${sim.maxRange(sim.guideTarget)}`,
        180,
        92,
        10,
        '#ffe3a2'
      );
    } else {
      const stripIds = p.skills.filter((k) =>
        (SPECIAL_TECHNIQUE_IDS as readonly string[]).includes(k)
      );
      const displayIds = stripIds.length > 0 ? stripIds : p.skills;
      displayIds.forEach((k, i) => {
        const x = ((i + 0.5) * ARENA_WIDTH) / displayIds.length;
        const spec = TECHNIQUE_CATALOG[k];
        const cd = p.cooldowns[k] ?? 0;
        const inRange = sim.inActivationBand(k, d);
        const isBlocked = Boolean(sim.blocked(p, b, 12));
        const ready = inRange && !isBlocked && cd <= 0;
        const status = ready
          ? ' ✓'
          : cd > 0
            ? ` ${cd.toFixed(1)}s`
            : isBlocked
              ? ' 🧱'
              : d < spec.activationMin
                ? ' ↑'
                : ' ↓';
        this.txt(
          spec.shortName + status,
          x,
          92,
          10,
          ready ? '#b1f3b5' : '#a8b9c1'
        );
      });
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

    // KI Bar
    this.bar(
      20,
      521,
      320,
      12,
      p.ki / 100,
      p.ki >= 100 ? '#f5cb65' : '#62b9df'
    );
    this.txt(`NỘI NĂNG ${Math.floor(p.ki)}/100`, 180, 546, 12);

    // Bottom hint
    const focus = this.resolveFocusSkill(sim, d);
    const fSpec = TECHNIQUE_CATALOG[focus];
    const hint = fSpec
      ? d < fSpec.activationMin
        ? `Lùi ra • ${fSpec.name} ${fSpec.activationMin}–${sim.maxRange(focus)}`
        : d > sim.maxRange(focus)
          ? `Tiến lại • ${fSpec.name} ${fSpec.activationMin}–${sim.maxRange(focus)}`
          : sim.blocked(p, b, 12)
            ? 'Đổi vị trí • vật cản chắn'
            : (p.cooldowns[focus] ?? 0) > 0
              ? `${fSpec.name} hồi chiêu ${(p.cooldowns[focus] ?? 0).toFixed(1)}s`
              : 'Đúng tầm • Thả tay để đánh'
      : 'Dừng để đánh • Di chuyển để né';

    const bottomText = sim.practice
      ? 'Kéo để căn cự ly · Thả tay để thi triển'
      : sim.noticeTime > 0
        ? sim.notice
        : sim.mode === 'combat'
          ? p.ki >= 100
            ? `${sim.ultimateSpec.name} • tầm ${sim.ultimateSpec.gapMin}–${sim.ultimateSpec.gapMax}`
            : hint
          : '';
    this.txt(bottomText, 180, 563, 10, '#dfcda4');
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

  private bar(
    x: number,
    y: number,
    w: number,
    h: number,
    ratio: number,
    color: string
  ): void {
    const g = this.ctx;
    g.fillStyle = '#142a35';
    g.fillRect(x, y, w, h);
    g.fillStyle = color;
    g.fillRect(x + 1, y + 1, (w - 2) * clamp(ratio, 0, 1), h - 2);
  }
}
