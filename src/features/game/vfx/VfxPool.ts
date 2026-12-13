import { Container, Graphics, Text, TextStyle } from 'pixi.js';

interface ActiveEffect {
  gfx: Graphics;
  elapsed: number;
  duration: number;
  updateFn: (t: number) => void;
}

interface ActiveText {
  txt: Text;
  elapsed: number;
  duration: number;
  startY: number;
}

const VFX_COLORS: Record<string, number> = {
  IMPACT: 0xfbbf24,
  SLASH: 0x60a5fa,
  PIERCE: 0xf87171,
  SHIELD: 0x38bdf8,
  BREAK: 0xfb923c,
  DR: 0x818cf8,
  HEAL: 0x4ade80,
  CLEANSE: 0xa7f3d0,
  AURA: 0xc084fc,
  FIRE: 0xf97316,
  LIGHTNING: 0xfacc15,
  STUN: 0xeab308,
  DEBUFF: 0xa855f7,
  TAUNT: 0xef4444,
  COUNTER: 0x22d3ee,
  CHARGE: 0xf43f5e,
  CRIT: 0xef4444,
};

/**
 * Pooled procedural VFX & Floating Combat Text (GDD D18 & D21 object budget).
 */
export class VfxPool {
  public readonly container = new Container();
  private gfxPool: Graphics[] = [];
  private textPool: Text[] = [];
  private activeEffects: ActiveEffect[] = [];
  private activeTexts: ActiveText[] = [];
  private maxVfx = 32;
  private maxTexts = 12;

  setLowTier(low: boolean): void {
    this.maxVfx = low ? 12 : 32;
    this.maxTexts = low ? 6 : 12;
  }

  spawnVfx(vfxId: string, x: number, y: number, reducedMotion: boolean): void {
    if (this.activeEffects.length >= this.maxVfx) return;
    const gfx = this.gfxPool.pop() ?? new Graphics();
    gfx.clear();
    gfx.x = x;
    gfx.y = y;
    gfx.alpha = 1;
    gfx.scale.set(1);

    const color = VFX_COLORS[vfxId] ?? 0xfbbf24;
    if (vfxId === 'SHIELD' || vfxId === 'DR') {
      gfx.circle(0, 0, 44).stroke({ width: 4, color, alpha: 0.9 });
    } else if (vfxId === 'HEAL' || vfxId === 'CLEANSE') {
      gfx.rect(-4, -18, 8, 36).fill(color);
      gfx.rect(-18, -4, 36, 8).fill(color);
    } else if (vfxId === 'SLASH' || vfxId === 'PIERCE') {
      gfx.moveTo(-36, -24).lineTo(36, 24).stroke({ width: 6, color });
    } else {
      gfx.circle(0, 0, 28).fill({ color, alpha: 0.45 });
      gfx.circle(0, 0, 38).stroke({ width: 3, color });
    }

    this.container.addChild(gfx);
    const dur = reducedMotion ? 120 : 240;
    this.activeEffects.push({
      gfx,
      elapsed: 0,
      duration: dur,
      updateFn: (t) => {
        if (!reducedMotion) {
          gfx.scale.set(0.75 + t * 0.55);
        }
        gfx.alpha = 1 - t;
      },
    });
  }

  spawnFloatingText(label: string, x: number, y: number, colorHex: string, reducedMotion: boolean): void {
    if (this.activeTexts.length >= this.maxTexts) return;
    const txt =
      this.textPool.pop() ??
      new Text({
        text: '',
        style: new TextStyle({
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: 20,
          fontWeight: '800',
          fill: '#ffffff',
          stroke: { color: '#0f172a', width: 4 },
        }),
      });
    txt.text = label;
    txt.style.fill = colorHex;
    txt.anchor.set(0.5);
    txt.x = x;
    txt.y = y;
    txt.alpha = 1;
    this.container.addChild(txt);
    this.activeTexts.push({
      txt,
      elapsed: 0,
      duration: reducedMotion ? 450 : 750,
      startY: y,
    });
  }

  update(dtMs: number, reducedMotion: boolean): void {
    for (let i = this.activeEffects.length - 1; i >= 0; i--) {
      const fx = this.activeEffects[i];
      fx.elapsed += dtMs;
      const t = Math.min(1, fx.elapsed / fx.duration);
      fx.updateFn(t);
      if (t >= 1) {
        this.container.removeChild(fx.gfx);
        this.gfxPool.push(fx.gfx);
        this.activeEffects.splice(i, 1);
      }
    }
    for (let i = this.activeTexts.length - 1; i >= 0; i--) {
      const ft = this.activeTexts[i];
      ft.elapsed += dtMs;
      const t = Math.min(1, ft.elapsed / ft.duration);
      if (!reducedMotion) {
        ft.txt.y = ft.startY - t * 34;
      }
      ft.txt.alpha = t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1;
      if (t >= 1) {
        this.container.removeChild(ft.txt);
        this.textPool.push(ft.txt);
        this.activeTexts.splice(i, 1);
      }
    }
  }

  destroy(): void {
    this.activeEffects.forEach((e) => e.gfx.destroy());
    this.gfxPool.forEach((g) => g.destroy());
    this.activeTexts.forEach((t) => t.txt.destroy());
    this.textPool.forEach((t) => t.destroy());
    this.activeEffects = [];
    this.gfxPool = [];
    this.activeTexts = [];
    this.textPool = [];
    this.container.destroy({ children: true });
  }
}
