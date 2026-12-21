/**
 * Physics-based reachability solver for TaekLink  Climbing chapters.
 *
 * Uses the real 120Hz `stepFixedTick` simulation (with `launch()`,
 * `riseGravity`/`fallGravity`, world X bounds, and solid wall/ceiling
 * resolution) to search `(holdMs, dir, launchX)` and prove every
 * platform and the summit gate are reachable from spawn.
 */

import type { ChapterDefinition } from '../contracts/adventure.types';
import { CHAPTER_LIST } from '../catalog/chapters';
import {
  JUMP_CONFIG,
  PLAYER_HITBOX,
  chapterToClimbLevel,
  clamp,
  createInitialClimbState,
  launch,
  stepFixedTick,
  type ClimbInputState,
  type ClimbLevelDef,
  type ClimbPlatform,
  type MoveDir,
} from './physics';

export interface ReachWitness {
  fromPlatformId: string;
  launchX: number;
  holdMs: number;
  dir: MoveDir;
}

export interface MapValidationResult {
  chapterId: string;
  valid: boolean;
  totalPlatforms: number;
  reachablePlatformIds: string[];
  unreachablePlatformIds: string[];
  gateReachable: boolean;
  witnesses: Record<string, ReachWitness>;
  issues: string[];
}

const DEFAULT_HOLD_SAMPLES = [
  100, 175, 250, 325, 400, 475, 550, 625, 700, 775, 850, 900, 950,
] as const;

const DIRECTIONS: readonly MoveDir[] = [-1, 0, 1];

const NO_INPUT: ClimbInputState = {
  left: false,
  right: false,
  jumpHeld: false,
};

function samplePlatformXs(plat: { x: number; width: number }, stepPx = 18): number[] {
  const minX = clamp(plat.x + 2, PLAYER_HITBOX.halfWidth, JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth);
  const maxX = clamp(
    plat.x + plat.width - 2,
    PLAYER_HITBOX.halfWidth,
    JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth,
  );
  if (maxX <= minX) return [minX];

  const xs: number[] = [minX];
  for (let x = minX + stepPx; x < maxX; x += stepPx) {
    xs.push(x);
  }
  const mid = (minX + maxX) / 2;
  if (!xs.some((v) => Math.abs(v - mid) < 4)) {
    xs.push(mid);
  }
  xs.push(maxX);
  return xs;
}

/**
 * Simulates a single jump from `(startX, startY)` using real `launch()` and `stepFixedTick()`.
 * Returns the platform ID (or `'__floor__'`) where the player lands, or `null` if timeout.
 */
export function simulateJumpLanding(
  level: ClimbLevelDef,
  startX: number,
  startY: number,
  holdMs: number,
  dir: MoveDir,
): { landedPlatformId: string | null; landedX: number; landedY: number } {
  const world = createInitialClimbState(level, {
    restorePos: { x: startX, y: startY },
  });

  const launched = launch(holdMs, dir);
  world.player.grounded = false;
  world.player.groundedPlatformId = null;
  world.player.vx = launched.vx;
  world.player.vy = launched.vy;
  world.player.fallStartY = startY;
  world.player.fallDistance = 0;

  // Max air time for 300px jump is ~1.34s; 300 ticks (2.5s) is plenty
  const maxTicks = 300;
  for (let i = 0; i < maxTicks; i++) {
    const ev = stepFixedTick(world, level, NO_INPUT, JUMP_CONFIG.fixedDt);
    if (ev.landed) {
      return {
        landedPlatformId: world.player.groundedPlatformId ?? world.lastLandedPlatformId,
        landedX: world.player.x,
        landedY: world.player.y,
      };
    }
  }

  return {
    landedPlatformId: null,
    landedX: world.player.x,
    landedY: world.player.y,
  };
}

function canWalkToGateOnPlatform(plat: ClimbPlatform, level: ClimbLevelDef): boolean {
  const minCenterX = clamp(
    plat.x - PLAYER_HITBOX.halfWidth + 1,
    PLAYER_HITBOX.halfWidth,
    JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth,
  );
  const maxCenterX = clamp(
    plat.x + plat.width + PLAYER_HITBOX.halfWidth - 1,
    PLAYER_HITBOX.halfWidth,
    JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth,
  );
  const pLeft = minCenterX - PLAYER_HITBOX.halfWidth;
  const pRight = maxCenterX + PLAYER_HITBOX.halfWidth;
  const pTop = plat.y - PLAYER_HITBOX.height;
  const pBottom = plat.y;

  return (
    pRight > level.gate.x &&
    pLeft < level.gate.x + level.gate.width &&
    pBottom >= level.gate.y &&
    pTop <= level.gate.y + level.gate.height
  );
}

/**
 * Validates that every platform and the summit gate in `level` are reachable
 * from `(level.spawnX, level.spawnY)` under real 120Hz climbing physics.
 */
export function validateClimbLevel(level: ClimbLevelDef): MapValidationResult {
  const issues: string[] = [];
  const witnesses: Record<string, ReachWitness> = {};
  const reachableIds = new Set<string>();
  const queue: Array<{ id: string; x: number; width: number; y: number }> = [];

  const platById = new Map<string, ClimbPlatform>();
  for (const p of level.platforms) {
    platById.set(p.id, p);
  }

  // Always seed the floor as a reachable surface
  const floorNode = {
    id: '__floor__',
    x: 0,
    width: JUMP_CONFIG.worldWidth,
    y: level.floorY,
  };

  // Determine starting surface
  const spawnWorld = createInitialClimbState(level);
  const startId = spawnWorld.player.groundedPlatformId ?? '__floor__';
  reachableIds.add(startId);

  if (startId === '__floor__') {
    queue.push(floorNode);
  } else {
    const startPlat = platById.get(startId);
    if (startPlat) {
      queue.push({ id: startPlat.id, x: startPlat.x, width: startPlat.width, y: startPlat.y });
    }
    // Also floor is reachable by dropping off
    reachableIds.add('__floor__');
    queue.push(floorNode);
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    const xs = samplePlatformXs(current);

    for (const launchX of xs) {
      for (const dir of DIRECTIONS) {
        for (const holdMs of DEFAULT_HOLD_SAMPLES) {
          const res = simulateJumpLanding(level, launchX, current.y, holdMs, dir);
          const targetId = res.landedPlatformId;
          if (!targetId || reachableIds.has(targetId)) continue;

          const targetPlat = platById.get(targetId);
          if (!targetPlat) continue;

          reachableIds.add(targetId);
          witnesses[targetId] = {
            fromPlatformId: current.id,
            launchX,
            holdMs,
            dir,
          };
          queue.push({
            id: targetPlat.id,
            x: targetPlat.x,
            width: targetPlat.width,
            y: targetPlat.y,
          });
        }
      }
    }
  }

  const reachablePlatformIds: string[] = [];
  const unreachablePlatformIds: string[] = [];

  for (const plat of level.platforms) {
    if (reachableIds.has(plat.id)) {
      reachablePlatformIds.push(plat.id);
    } else {
      unreachablePlatformIds.push(plat.id);
      issues.push(
        `Platform "${plat.id}" at (x=${plat.x}, y=${plat.y}, w=${plat.width}) is unreachable in chapter "${level.id}".`,
      );
    }
  }

  let gateReachable = false;
  for (const id of reachablePlatformIds) {
    const plat = platById.get(id);
    if (plat && canWalkToGateOnPlatform(plat, level)) {
      gateReachable = true;
      break;
    }
  }

  if (!gateReachable) {
    issues.push(`Summit gate in chapter "${level.id}" is not reachable from any reachable platform.`);
  }

  return {
    chapterId: level.id,
    valid: unreachablePlatformIds.length === 0 && gateReachable,
    totalPlatforms: level.platforms.length,
    reachablePlatformIds,
    unreachablePlatformIds,
    gateReachable,
    witnesses,
    issues,
  };
}

/**
 * Validates a ChapterDefinition from catalog/chapters.ts using the physics solver.
 */
export function validateChapter(chapter: ChapterDefinition): MapValidationResult {
  return validateClimbLevel(chapterToClimbLevel(chapter));
}

/**
 * Validates all chapters in CHAPTER_LIST.
 */
export function validateAllChapters(): MapValidationResult[] {
  return CHAPTER_LIST.map((ch) => validateChapter(ch));
}
