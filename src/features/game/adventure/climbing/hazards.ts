import type { HazardDef } from '../contracts/adventure.types.ts';
import type { ClimbPlayerState } from './physics.ts';

/** Player hitbox, mirrored from physics (kept local to avoid a runtime import cycle). */
const HALF_W = 13;
const BODY_H = 44;

export const HAZARD_CONFIG = {
  /** Invulnerability after being hit, so one trap cannot chain-hit. */
  immuneMs: 1000,
  knockbackVx: 150,
  knockbackVy: -130,
  maxWindVx: 320,
  defaultRockTelegraphMs: 700,
  defaultRockFallSpeed: 520,
} as const;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type RockPhase = 'idle' | 'warn' | 'fall';

export interface RockState {
  phase: RockPhase;
  /** Top-left rect of the rock while falling; undefined otherwise. */
  rect?: Rect;
  /** 0..1 progress of the warning telegraph. */
  warnProgress: number;
}

type RockDef = Extract<HazardDef, { type: 'falling_rock' }>;

/** Rocks are a pure function of time, so replays and tests are deterministic. */
export function rockStateAt(h: RockDef, timeMs: number): RockState {
  const telegraph = h.telegraphMs ?? HAZARD_CONFIG.defaultRockTelegraphMs;
  const speed = h.fallSpeed ?? HAZARD_CONFIG.defaultRockFallSpeed;
  const t = (((timeMs + (h.phaseMs ?? 0)) % h.periodMs) + h.periodMs) % h.periodMs;
  if (t < telegraph) return { phase: 'warn', warnProgress: t / telegraph };
  const y = h.topY + (speed * (t - telegraph)) / 1000;
  if (y > h.groundY) return { phase: 'idle', warnProgress: 0 };
  return {
    phase: 'fall',
    warnProgress: 1,
    rect: { x: h.x - h.size / 2, y, w: h.size, h: h.size },
  };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export interface HazardStepResult {
  hit: boolean;
  /** Horizontal center of the hazard that hit, for knockback direction. */
  hitX: number;
}

/**
 * Applies wind drift and detects trap contact. Pure with respect to the player:
 * the caller applies knockback so physics stays the single owner of movement.
 */
export function stepHazards(
  hazards: readonly HazardDef[],
  player: ClimbPlayerState,
  timeMs: number,
  dtMs: number,
  immuneMs: number,
): HazardStepResult {
  const body: Rect = { x: player.x - HALF_W, y: player.y - BODY_H, w: HALF_W * 2, h: BODY_H };
  let result: HazardStepResult = { hit: false, hitX: player.x };

  for (const h of hazards) {
    if (h.type === 'wind') {
      if (!player.grounded && player.y >= h.y && player.y <= h.y + h.height) {
        const next = player.vx + (h.force * dtMs) / 1000;
        player.vx = Math.max(-HAZARD_CONFIG.maxWindVx, Math.min(HAZARD_CONFIG.maxWindVx, next));
      }
      continue;
    }
    if (immuneMs > 0 || result.hit) continue;
    if (h.type === 'wall_spike') {
      if (overlaps(body, { x: h.x, y: h.y, w: h.width, h: h.height })) {
        result = { hit: true, hitX: h.x + h.width / 2 };
      }
    } else {
      const rock = rockStateAt(h, timeMs);
      if (rock.rect && overlaps(body, rock.rect)) {
        result = { hit: true, hitX: rock.rect.x + rock.rect.w / 2 };
      }
    }
  }
  return result;
}
