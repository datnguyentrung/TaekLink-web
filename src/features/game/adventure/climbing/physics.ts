import { HAZARD_CONFIG, stepHazards } from './hazards.ts';
import { ENV_CONFIG } from './environment.ts';
import type { ChapterDefinition, EnvZoneDef, HazardDef } from '../contracts/adventure.types';
import type { ClimbMode } from '../catalog/climb-modes';
import { createCameraStrategy, type CameraStrategy } from './camera-strategy';
import { createRiseState, stepRise, type RiseState } from './hazard-rise';

/**
 * Pure headless 120Hz Climbing Physics, Swept AABB Collision,
 * Animation FSM, and Y-only Camera for TaekLink .
 *
 * No DOM / Canvas dependencies so it can run deterministically in
 * browser RAF, Vitest unit tests, and map-validator reachability solver.
 */

export const JUMP_CONFIG = {
  worldWidth: 360,
  fixedDt: 1 / 120,
  tapMs: 100,
  maxHoldMs: 950,
  minHeight: 70,
  maxHeight: 300,
  riseGravity: 1200,
  fallGravity: 1500,
  terminalVy: 1350,
  walkSpeed: 112,
  walkAccel: 1200,
  walkDecel: 1800,
} as const;

export const PLAYER_HITBOX = {
  width: 26,
  height: 52,
  halfWidth: 13,
} as const;

export const FALL_THRESHOLDS = {
  panicDistance: 340,
  hardLandDistance: 420,
  hardLandDurationMs: 420,
  recoverDurationMs: 220, // 420 + 220 = 640ms <= 720ms
  softLandDurationMs: 90,
} as const;

export const SIM_LIMITS = {
  maxFrameDt: 0.1, // 100ms cap
  maxTicksPerFrame: 12,
} as const;

export type MoveDir = -1 | 0 | 1;

export type ClimbAnimState =
  | 'IDLE'
  | 'WALK'
  | 'CHARGE'
  | 'ASCEND'
  | 'FALL_NORMAL'
  | 'FALL_PANIC'
  | 'HARD_LAND'
  | 'RECOVER'
  | 'SOFT_LAND';

export interface ClimbPlatform {
  id: string;
  x: number;
  y: number;
  width: number;
  height?: number;
  solid?: boolean;
  coins?: number;
  isGatePlatform?: boolean;
  type?: 'moving' | 'crumble' | 'bounce' | 'ice';
  motion?: { amp: number; periodMs: number; phase?: number };
  /** Runtime flag: crumble platform is about to break (visual shake). */
  crumbling?: boolean;
  /** Optional risky-route platform (bonus coins, harder landing). */
  risky?: boolean;
}

export const PLATFORM_CONFIG = {
  crumbleStandMs: 1100,
  crumbleRespawnMs: 2600,
  bounceHeight: 300,
} as const;

export interface ClimbGate {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ClimbLevelDef {
  id: string;
  floorY: number;
  spawnX: number;
  spawnY: number;
  platforms: readonly ClimbPlatform[];
  hazards?: readonly HazardDef[];
  zones?: readonly EnvZoneDef[];
  gate: ClimbGate;
}

export interface ClimbInputState {
  left: boolean;
  right: boolean;
  jumpHeld: boolean;
  tiltDir?: MoveDir;
}

export interface ClimbPlayerState {
  /** Horizontal center of feet in world coordinates [13, 347]. */
  x: number;
  /** Vertical bottom of feet in world coordinates (Y+ is down). */
  y: number;
  vx: number;
  vy: number;
  facing: -1 | 1;
  grounded: boolean;
  groundedPlatformId: string | null;
  charging: boolean;
  chargeMs: number;
  /** Y coordinate where the current fall began (local apex or ledge). */
  fallStartY: number;
  fallDistance: number;
  animState: ClimbAnimState;
  animTimerMs: number;
  animFrame: number;
  hardLandTimerMs: number;
  recoverTimerMs: number;
  softLandTimerMs: number;
}

export interface ClimbStepEvents {
  jumped: boolean;
  landed: boolean;
  hardLanded: boolean;
  coinsEarned: number;
  newlyVisitedPlatformIds: string[];
  atSummit: boolean;
  diedOnSpikes: boolean;
  hazardHit: boolean;
}

export interface ClimbWorldState {
  player: ClimbPlayerState;
  cameraY: number;
  cameraStrategy: CameraStrategy;
  viewportHeight: number;
  bestHeightPx: number;
  visitedPlatformIds: Set<string>;
  rise: RiseState;
  /** Elapsed simulation time driving moving platforms. */
  timeMs: number;
  /** Remaining invulnerability after a trap hit. */
  hazardImmuneMs: number;
  /** Coin multiplier from challenge modifiers (>= 1). */
  coinMult: number;
  /** Per-crumble-platform state: time stood on and remaining broken time. */
  crumble: Record<string, { standMs: number; brokenMs: number }>;
  /** Platforms at their current positions (moving offsets applied, broken ones removed). */
  live: readonly ClimbPlatform[];
  lastSafeX: number;
  lastSafeY: number;
  climbRecoverMult: number;
  accumulator: number;
  prevJumpHeld: boolean;
  /** Id of the platform touched by the most recent landing (set even for bounce pads). */
  lastLandedPlatformId: string | null;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Smoothstep power curve from tapMs (100ms -> 0) to maxHoldMs (950ms -> 1).
 */
export function jumpPower(holdMs: number): number {
  const q = clamp(
    (holdMs - JUMP_CONFIG.tapMs) / (JUMP_CONFIG.maxHoldMs - JUMP_CONFIG.tapMs),
    0,
    1,
  );
  return q * q * (3 - 2 * q);
}

/**
 * Computes launch velocity & target apex height for a given charge duration and direction.
 */
export function launch(
  holdMs: number,
  dir: MoveDir,
): { power: number; height: number; vx: number; vy: number } {
  const power = jumpPower(holdMs);
  const height =
    JUMP_CONFIG.minHeight +
    (JUMP_CONFIG.maxHeight - JUMP_CONFIG.minHeight) * power;
  return {
    power,
    height,
    vx: dir * (100 + 100 * power),
    vy: -Math.sqrt(2 * JUMP_CONFIG.riseGravity * height),
  };
}

/**
 * KI bar color band per GDD Section 4.1:
 * 0-24% green, 25-49% yellow, 50-74% orange, 75-99% red, 100% max.
 */
export function getChargeBandColor(power: number): {
  band: 'green' | 'yellow' | 'orange' | 'red' | 'max';
  hex: string;
} {
  if (power >= 1) return { band: 'max', hex: '#ff3b5c' };
  if (power >= 0.75) return { band: 'red', hex: '#ef4444' };
  if (power >= 0.5) return { band: 'orange', hex: '#f97316' };
  if (power >= 0.25) return { band: 'yellow', hex: '#eab308' };
  return { band: 'green', hex: '#22c55e' };
}

export function chapterToClimbLevel(chapter: ChapterDefinition): ClimbLevelDef {
  return {
    id: chapter.id,
    floorY: chapter.groundY,
    spawnX: chapter.worldWidth / 2,
    spawnY: chapter.groundY,
    platforms: chapter.platforms.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      width: p.width,
      height: p.height,
      solid: p.kind === 'solid',
      coins: p.coinReward,
      isGatePlatform: p.kind === 'checkpoint',
      type: p.kind === 'moving' || p.kind === 'crumble' || p.kind === 'bounce' || p.kind === 'ice' ? p.kind : undefined,
      motion: p.motion,
      risky: p.route === 'risky',
    })),
    hazards: chapter.hazards,
    zones: chapter.zones,
    gate: {
      x: chapter.gateX - 28,
      y: chapter.gateY - 64,
      width: 56,
      height: 64,
    },
  };
}

export function resolveMoveDir(input: ClimbInputState): MoveDir {
  if (input.left && !input.right) return -1;
  if (input.right && !input.left) return 1;
  if (input.left && input.right) return 0;
  return input.tiltDir ?? 0;
}

export function createInitialClimbState(
  level: ClimbLevelDef,
  options?: {
    viewportHeight?: number;
    climbRecoverMult?: number;
    visitedPlatformIds?: Iterable<string>;
    mode?: ClimbMode;
    riseSpeedMult?: number;
    coinMult?: number;
    restorePos?: { x: number; y: number } | null;
  },
): ClimbWorldState {
  const viewportHeight = options?.viewportHeight ?? 570;
  const startX = options?.restorePos?.x ?? level.spawnX;
  const startY = options?.restorePos?.y ?? level.spawnY;

  const player: ClimbPlayerState = {
    x: clamp(startX, PLAYER_HITBOX.halfWidth, JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth),
    y: startY,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: true,
    groundedPlatformId: findSupportingPlatform(startX, startY, level)?.id ?? '__floor__',
    charging: false,
    chargeMs: 0,
    fallStartY: startY,
    fallDistance: 0,
    animState: 'IDLE',
    animTimerMs: 0,
    animFrame: 0,
    hardLandTimerMs: 0,
    recoverTimerMs: 0,
    softLandTimerMs: 0,
  };

  const visited = new Set<string>(options?.visitedPlatformIds ?? []);
  if (player.groundedPlatformId) {
    visited.add(player.groundedPlatformId);
  }

  const mode: ClimbMode = options?.mode ?? 'ASCENSION';
  const cameraStrategy = createCameraStrategy(mode);
  const initialCameraY = cameraStrategy.initialCameraY(startY, viewportHeight);
  const initialSpikeY = cameraStrategy.initialSpikeY(initialCameraY, viewportHeight);

  return {
    player,
    cameraY: initialCameraY,
    cameraStrategy,
    viewportHeight,
    bestHeightPx: Math.max(0, level.floorY - startY),
    visitedPlatformIds: visited,
    timeMs: 0,
    hazardImmuneMs: 0,
    coinMult: Math.max(1, options?.coinMult ?? 1),
    crumble: {},
    live: level.platforms,
    rise: createRiseState(
      mode,
      initialSpikeY,
      options?.riseSpeedMult ?? 1,
    ),
    lastSafeX: player.x,
    lastSafeY: player.y,
    climbRecoverMult: clamp(options?.climbRecoverMult ?? 1, 0.7, 1),
    accumulator: 0,
    prevJumpHeld: false,
    lastLandedPlatformId: null,
  };
}

/**
 * Updates viewport height and delegates camera/spike alignment to the active CameraStrategy.
 */
export function resizeClimbViewport(
  world: ClimbWorldState,
  newViewportHeight: number,
): void {
  if (newViewportHeight <= 0) return;
  world.viewportHeight = newViewportHeight;
  const adjusted = world.cameraStrategy.onViewportResize(
    world.cameraY,
    world.rise.spikeY,
    newViewportHeight,
  );
  world.cameraY = adjusted.cameraY;
  world.rise.spikeY = adjusted.spikeY;
}

/**
 * Cancels active charge and clears held jump without launching.
 */
export function cancelCharge(world: ClimbWorldState): void {
  world.player.charging = false;
  world.player.chargeMs = 0;
  world.prevJumpHeld = false;
}

function findSupportingPlatform(
  x: number,
  y: number,
  level: ClimbLevelDef,
): ClimbPlatform | null {
  const left = x - PLAYER_HITBOX.halfWidth;
  const right = x + PLAYER_HITBOX.halfWidth;
  const eps = 0.5;
  for (const plat of level.platforms) {
    if (Math.abs(y - plat.y) <= eps && right > plat.x && left < plat.x + plat.width) {
      return plat;
    }
  }
  return null;
}

function overlapsHorizontally(x: number, plat: ClimbPlatform): boolean {
  const left = x - PLAYER_HITBOX.halfWidth;
  const right = x + PLAYER_HITBOX.halfWidth;
  return right > plat.x && left < plat.x + plat.width;
}

function isPlayerAtGate(player: ClimbPlayerState, gate: ClimbGate): boolean {
  if (!player.grounded) return false;
  const pLeft = player.x - PLAYER_HITBOX.halfWidth;
  const pRight = player.x + PLAYER_HITBOX.halfWidth;
  const pTop = player.y - PLAYER_HITBOX.height;
  const pBottom = player.y;
  return (
    pRight > gate.x &&
    pLeft < gate.x + gate.width &&
    pBottom >= gate.y &&
    pTop <= gate.y + gate.height
  );
}

/**
 * Advances the simulation by a single fixed 120Hz tick (dt = 1/120).
 */
/**
 * Advances moving/crumbling platforms and returns a level whose platforms sit at their
 * current positions. Static levels are returned as-is (no allocation).
 */
function updateDynamicPlatforms(
  world: ClimbWorldState,
  level: ClimbLevelDef,
  dtMs: number,
): ClimbLevelDef {
  if (!level.platforms.some((pl) => pl.type)) return level;
  const p = world.player;
  const prevT = world.timeMs - dtMs;

  const offsetAt = (pl: ClimbPlatform, t: number): number =>
    pl.type === 'moving' && pl.motion
      ? pl.motion.amp * Math.sin((t / pl.motion.periodMs) * Math.PI * 2 + (pl.motion.phase ?? 0))
      : 0;

  // Carry the rider with a moving platform
  if (p.grounded && p.groundedPlatformId) {
    const ride = level.platforms.find((pl) => pl.id === p.groundedPlatformId);
    if (ride?.type === 'moving') {
      p.x = clamp(
        p.x + offsetAt(ride, world.timeMs) - offsetAt(ride, prevT),
        PLAYER_HITBOX.halfWidth,
        JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth,
      );
    }
  }

  const live: ClimbPlatform[] = [];
  for (const pl of level.platforms) {
    if (pl.type === 'crumble') {
      const st = (world.crumble[pl.id] ??= { standMs: 0, brokenMs: 0 });
      if (st.brokenMs > 0) {
        st.brokenMs = Math.max(0, st.brokenMs - dtMs);
        if (st.brokenMs === 0) st.standMs = 0;
        else continue;
      } else if (p.grounded && p.groundedPlatformId === pl.id) {
        st.standMs += dtMs;
        if (st.standMs >= PLATFORM_CONFIG.crumbleStandMs) {
          st.brokenMs = PLATFORM_CONFIG.crumbleRespawnMs;
          continue;
        }
      } else if (st.standMs > 0) {
        st.standMs = Math.max(0, st.standMs - dtMs * 0.5);
      }
      live.push({ ...pl, crumbling: st.standMs > 0 });
    } else if (pl.type === 'moving') {
      live.push({ ...pl, x: pl.x + offsetAt(pl, world.timeMs) });
    } else {
      live.push(pl);
    }
  }
  world.live = live;
  return { ...level, platforms: live };
}

export function stepFixedTick(
  world: ClimbWorldState,
  baseLevel: ClimbLevelDef,
  input: ClimbInputState,
  dt: number = JUMP_CONFIG.fixedDt,
): ClimbStepEvents {
  const p = world.player;
  const dir = resolveMoveDir(input);
  const dtMs = dt * 1000;
  world.timeMs += dtMs;
  world.hazardImmuneMs = Math.max(0, world.hazardImmuneMs - dtMs);
  const level = updateDynamicPlatforms(world, baseLevel, dtMs);

  const events: ClimbStepEvents = {
    jumped: false,
    landed: false,
    hardLanded: false,
    coinsEarned: 0,
    newlyVisitedPlatformIds: [],
    atSummit: false,
    diedOnSpikes: false,
    hazardHit: false,
  };

  // Update facing when grounded and not locked in hard land / recover
  const isLocked = p.hardLandTimerMs > 0 || p.recoverTimerMs > 0;
  if (p.grounded && !isLocked && dir !== 0) {
    p.facing = dir;
  }

  // Handle hard land -> recover timers
  if (p.hardLandTimerMs > 0) {
    p.hardLandTimerMs = Math.max(0, p.hardLandTimerMs - dtMs);
    p.vx = 0;
    if (p.hardLandTimerMs === 0) {
      p.recoverTimerMs = FALL_THRESHOLDS.recoverDurationMs * world.climbRecoverMult;
    }
  } else if (p.recoverTimerMs > 0) {
    p.recoverTimerMs = Math.max(0, p.recoverTimerMs - dtMs);
    p.vx = 0;
  } else if (p.softLandTimerMs > 0) {
    p.softLandTimerMs = Math.max(0, p.softLandTimerMs - dtMs);
  }

  const canControlGround = p.grounded && p.hardLandTimerMs === 0 && p.recoverTimerMs === 0;

  // Charging & Jump Release
  if (canControlGround) {
    if (input.jumpHeld && !p.charging) {
      p.charging = true;
      p.chargeMs = 0;
      p.vx = 0;
    } else if (input.jumpHeld && p.charging) {
      p.chargeMs = Math.min(JUMP_CONFIG.maxHoldMs, p.chargeMs + dtMs);
      p.vx = 0;
    } else if (!input.jumpHeld && p.charging) {
      // Release -> Launch!
      const launched = launch(p.chargeMs, dir);
      p.charging = false;
      p.chargeMs = 0;
      p.grounded = false;
      p.groundedPlatformId = null;
      p.vx = launched.vx;
      p.vy = launched.vy;
      p.fallStartY = p.y;
      p.fallDistance = 0;
      p.softLandTimerMs = 0;
      events.jumped = true;
    } else {
      // Walking / Decelerating on ground (ice keeps momentum)
      const onIce = level.platforms.some((pl) => pl.id === p.groundedPlatformId && pl.type === 'ice');
      const accelMult = onIce ? ENV_CONFIG.iceAccelMult : 1;
      const decelMult = onIce ? ENV_CONFIG.iceDecelMult : 1;
      if (dir !== 0) {
        const targetVx = dir * JUMP_CONFIG.walkSpeed;
        const delta = JUMP_CONFIG.walkAccel * accelMult * dt;
        if (p.vx < targetVx) {
          p.vx = Math.min(targetVx, p.vx + delta);
        } else if (p.vx > targetVx) {
          p.vx = Math.max(targetVx, p.vx - delta);
        }
      } else {
        const decel = JUMP_CONFIG.walkDecel * decelMult * dt;
        if (Math.abs(p.vx) <= decel) {
          p.vx = 0;
        } else {
          p.vx -= Math.sign(p.vx) * decel;
        }
      }
    }
  } else if (!p.grounded) {
    // Airborne: if jump was somehow charging, cancel it
    p.charging = false;
    p.chargeMs = 0;

    // Mid-air horizontal steering & facing flip
    if (dir !== 0) {
      const airAccel = 420;
      const maxAirSpeed = JUMP_CONFIG.walkSpeed * 1.4;
      if (dir === 1 && p.vx < maxAirSpeed) {
        p.vx = Math.min(maxAirSpeed, p.vx + airAccel * dt);
      } else if (dir === -1 && p.vx > -maxAirSpeed) {
        p.vx = Math.max(-maxAirSpeed, p.vx - airAccel * dt);
      }
      p.facing = dir;
    }
  }

  world.prevJumpHeld = input.jumpHeld;

  // Horizontal Movement & Solid Wall Resolution
  const prevX = p.x;
  let nextX = prevX + p.vx * dt;
  const minX = PLAYER_HITBOX.halfWidth;
  const maxX = JUMP_CONFIG.worldWidth - PLAYER_HITBOX.halfWidth;

  if (nextX <= minX) {
    nextX = minX;
    if (p.vx < 0) p.vx = 0;
  } else if (nextX >= maxX) {
    nextX = maxX;
    if (p.vx > 0) p.vx = 0;
  }

  // Solid horizontal obstacle check
  for (const plat of level.platforms) {
    if (!plat.solid) continue;
    const platH = plat.height ?? 16;
    const pTop = p.y - PLAYER_HITBOX.height;
    const pBottom = p.y;
    // Vertical overlap with solid block (ignore if resting on top)
    if (pBottom > plat.y + 0.5 && pTop < plat.y + platH - 0.5) {
      if (prevX + PLAYER_HITBOX.halfWidth <= plat.x + 0.5 && nextX + PLAYER_HITBOX.halfWidth > plat.x) {
        nextX = plat.x - PLAYER_HITBOX.halfWidth;
        p.vx = 0;
      } else if (
        prevX - PLAYER_HITBOX.halfWidth >= plat.x + plat.width - 0.5 &&
        nextX - PLAYER_HITBOX.halfWidth < plat.x + plat.width
      ) {
        nextX = plat.x + plat.width + PLAYER_HITBOX.halfWidth;
        p.vx = 0;
      }
    }
  }
  p.x = nextX;

  // Grounded ledge walk-off check
  if (p.grounded) {
    if (p.groundedPlatformId && p.groundedPlatformId !== '__floor__') {
      const sup = level.platforms.find((pl) => pl.id === p.groundedPlatformId);
      if (!sup || !overlapsHorizontally(p.x, sup)) {
        // Walked off edge -> fall!
        const alt = findSupportingPlatform(p.x, p.y, level);
        if (alt) {
          p.groundedPlatformId = alt.id;
        } else if (Math.abs(p.y - level.floorY) <= 0.5) {
          p.groundedPlatformId = '__floor__';
        } else {
          p.grounded = false;
          p.groundedPlatformId = null;
          p.vy = 0;
          p.fallStartY = p.y;
          p.fallDistance = 0;
        }
      }
    }
  }

  // Vertical Physics (Airborne) with Apex Split & Swept AABB Landing
  if (!p.grounded) {
    const prevY = p.y;
    let nextY = prevY;

    if (p.vy < 0) {
      const timeToApex = -p.vy / JUMP_CONFIG.riseGravity;
      if (timeToApex < dt) {
        // Split tick exactly at apex (vy = 0)
        nextY = prevY + p.vy * timeToApex + 0.5 * JUMP_CONFIG.riseGravity * timeToApex * timeToApex;
        p.fallStartY = nextY;
        const rem = dt - timeToApex;
        p.vy = Math.min(JUMP_CONFIG.terminalVy, JUMP_CONFIG.fallGravity * rem);
        nextY += 0.5 * JUMP_CONFIG.fallGravity * rem * rem;
      } else {
        nextY = prevY + p.vy * dt + 0.5 * JUMP_CONFIG.riseGravity * dt * dt;
        p.vy += JUMP_CONFIG.riseGravity * dt;
        if (p.vy >= 0) {
          p.vy = 0;
          p.fallStartY = nextY;
        }
      }
    } else {
      const prevVy = p.vy;
      const nextVy = Math.min(JUMP_CONFIG.terminalVy, prevVy + JUMP_CONFIG.fallGravity * dt);
      // Integrate using average velocity or exact acceleration up to terminal
      if (nextVy >= JUMP_CONFIG.terminalVy && prevVy < JUMP_CONFIG.terminalVy) {
        const tToTerm = (JUMP_CONFIG.terminalVy - prevVy) / JUMP_CONFIG.fallGravity;
        nextY =
          prevY +
          prevVy * tToTerm +
          0.5 * JUMP_CONFIG.fallGravity * tToTerm * tToTerm +
          JUMP_CONFIG.terminalVy * (dt - tToTerm);
      } else if (prevVy >= JUMP_CONFIG.terminalVy) {
        nextY = prevY + JUMP_CONFIG.terminalVy * dt;
      } else {
        nextY = prevY + prevVy * dt + 0.5 * JUMP_CONFIG.fallGravity * dt * dt;
      }
      p.vy = nextVy;
    }

    // Solid ceiling collision when ascending
    if (p.vy < 0 || nextY < prevY) {
      const prevTop = prevY - PLAYER_HITBOX.height;
      const nextTop = nextY - PLAYER_HITBOX.height;
      let hitCeilingY: number | null = null;
      for (const plat of level.platforms) {
        if (!plat.solid) continue;
        if (!overlapsHorizontally(p.x, plat)) continue;
        const platBottom = plat.y + (plat.height ?? 16);
        if (prevTop >= platBottom - 0.5 && nextTop <= platBottom) {
          if (hitCeilingY === null || platBottom > hitCeilingY) {
            hitCeilingY = platBottom;
          }
        }
      }
      if (hitCeilingY !== null) {
        nextY = hitCeilingY + PLAYER_HITBOX.height;
        p.vy = 0;
        p.fallStartY = nextY;
      }
    }

    // Swept one-way & solid top landing when descending
    let landedY: number | null = null;
    let landedPlat: ClimbPlatform | null = null;

    if (p.vy >= 0 && nextY >= prevY) {
      for (const plat of level.platforms) {
        if (!overlapsHorizontally(p.x, plat)) continue;
        if (prevY <= plat.y + 0.5 && nextY >= plat.y) {
          if (landedY === null || plat.y < landedY) {
            landedY = plat.y;
            landedPlat = plat;
          }
        }
      }

      // Bottom safe floor
      if (prevY <= level.floorY + 0.5 && nextY >= level.floorY) {
        if (landedY === null || level.floorY < landedY) {
          landedY = level.floorY;
          landedPlat = null;
        }
      }
    }

    if (landedY !== null) {
      p.y = landedY;
      p.fallDistance = Math.max(0, p.y - p.fallStartY);
      p.vy = 0;
      p.vx = landedPlat?.type === 'ice' ? p.vx * ENV_CONFIG.iceLandingKeep : 0;
      p.grounded = true;
      p.groundedPlatformId = landedPlat ? landedPlat.id : '__floor__';
      events.landed = true;
      world.lastLandedPlatformId = landedPlat ? landedPlat.id : '__floor__';

      if (p.fallDistance >= FALL_THRESHOLDS.hardLandDistance) {
        p.hardLandTimerMs = FALL_THRESHOLDS.hardLandDurationMs * world.climbRecoverMult;
        events.hardLanded = true;
      } else if (p.fallDistance > 16) {
        p.softLandTimerMs = FALL_THRESHOLDS.softLandDurationMs;
      }

      // Bounce pad: spring straight back into the air
      if (landedPlat?.type === 'bounce') {
        p.grounded = false;
        p.groundedPlatformId = null;
        p.vy = -Math.sqrt(2 * JUMP_CONFIG.riseGravity * PLATFORM_CONFIG.bounceHeight);
        p.fallStartY = p.y;
        p.fallDistance = 0;
        p.hardLandTimerMs = 0;
        p.softLandTimerMs = 0;
      }

      // Safe checkpoint & first-time coin reward
      world.lastSafeX = p.x;
      world.lastSafeY = p.y;

      if (landedPlat && !world.visitedPlatformIds.has(landedPlat.id)) {
        world.visitedPlatformIds.add(landedPlat.id);
        events.newlyVisitedPlatformIds.push(landedPlat.id);
        events.coinsEarned += Math.round((landedPlat.coins ?? 5) * world.coinMult);
      }
    } else {
      p.y = nextY;
      if (p.vy > 0) {
        p.fallDistance = Math.max(0, p.y - p.fallStartY);
      } else {
        p.fallDistance = 0;
      }
    }
  } else {
    p.fallDistance = 0;
  }

  // Traps: wind drifts airborne players, contact knocks them back
  if (level.hazards && level.hazards.length > 0) {
    const res = stepHazards(level.hazards, p, world.timeMs, dtMs, world.hazardImmuneMs);
    if (res.hit) {
      const dirAway = p.x >= res.hitX ? 1 : -1;
      p.vx = dirAway * HAZARD_CONFIG.knockbackVx;
      p.vy = HAZARD_CONFIG.knockbackVy;
      p.grounded = false;
      p.groundedPlatformId = null;
      p.fallStartY = p.y;
      p.fallDistance = 0;
      cancelCharge(world);
      world.hazardImmuneMs = HAZARD_CONFIG.immuneMs;
      events.hazardHit = true;
    }
  }

  // Clamp player inside top of viewport if required by the active strategy (e.g., Rush Mode)
  if (world.cameraStrategy.clampPlayerTopY) {
    const clampedTop = world.cameraStrategy.clampPlayerTopY(
      p.y,
      PLAYER_HITBOX.height,
      world.cameraY,
    );
    if (clampedTop.vyClamped) {
      p.y = clampedTop.y;
      if (p.vy < 0) {
        p.vy = 0;
        p.fallStartY = p.y;
      }
    }
  }

  // Track best height
  const currentHeight = Math.max(0, level.floorY - p.y);
  if (currentHeight > world.bestHeightPx) {
    world.bestHeightPx = currentHeight;
  }

  // Summit check
  if (p.grounded && p.hardLandTimerMs === 0 && p.recoverTimerMs === 0) {
    events.atSummit = isPlayerAtGate(p, level.gate);
  }

  // Spike bar: advances by deltaTime (Rush) or remains anchored to camera bottom (Ascension)
  const wasDead = world.rise.dead;
  stepRise(world.rise, dt, p.y, world.cameraY + world.viewportHeight);

  // Update Camera Y via active strategy (RushCameraStrategy or AscensionCameraStrategy)
  world.cameraY = world.cameraStrategy.updateCameraY({
    playerY: p.y,
    playerHeight: PLAYER_HITBOX.height,
    cameraY: world.cameraY,
    viewportHeight: world.viewportHeight,
    spikeY: world.rise.spikeY,
    dt,
  });

  // Sync spike bar with camera bottom if strategy couples them (Ascension)
  world.rise.spikeY = world.cameraStrategy.syncSpikeY(
    world.cameraY,
    world.viewportHeight,
    world.rise.spikeY,
  );

  // Re-check spike & death-line collision after camera/spike sync
  if (!world.rise.dead && (p.y >= world.rise.spikeY || p.y >= world.cameraY + world.viewportHeight)) {
    world.rise.dead = true;
  }
  if (!wasDead && world.rise.dead) events.diedOnSpikes = true;

  // Update Animation FSM
  updateClimbAnimation(p, dtMs);

  return events;
}

function updateClimbAnimation(p: ClimbPlayerState, dtMs: number): void {
  let nextState: ClimbAnimState;

  if (!p.grounded) {
    if (p.vy < 0) {
      nextState = 'ASCEND';
    } else if (p.fallDistance >= FALL_THRESHOLDS.panicDistance) {
      nextState = 'FALL_PANIC';
    } else {
      nextState = 'FALL_NORMAL';
    }
  } else if (p.hardLandTimerMs > 0) {
    nextState = 'HARD_LAND';
  } else if (p.recoverTimerMs > 0) {
    nextState = 'RECOVER';
  } else if (p.charging) {
    nextState = 'CHARGE';
  } else if (p.softLandTimerMs > 0 && Math.abs(p.vx) < 5) {
    nextState = 'SOFT_LAND';
  } else if (Math.abs(p.vx) > 4) {
    nextState = 'WALK';
  } else {
    nextState = 'IDLE';
  }

  if (nextState !== p.animState) {
    p.animState = nextState;
    p.animTimerMs = 0;
  } else {
    p.animTimerMs += dtMs;
  }

  // Map state + timer to 0-based frame IDs (4x3 spritesheet, 0..11)
  switch (p.animState) {
    case 'IDLE':
      p.animFrame = 0;
      break;
    case 'WALK': {
      // 1 -> 2 -> 1 -> 3 at ~9 FPS (111ms/frame)
      const seq = [1, 2, 1, 3];
      const idx = Math.floor(p.animTimerMs / 111) % seq.length;
      p.animFrame = seq[idx];
      break;
    }
    case 'CHARGE':
      // 5 for first 120ms, then hold 6
      p.animFrame = p.animTimerMs < 120 ? 5 : 6;
      break;
    case 'ASCEND':
    case 'FALL_NORMAL':
      p.animFrame = 4;
      break;
    case 'FALL_PANIC': {
      // 7 -> 8 -> 9 -> 8 ping-pong loop at ~11 FPS (91ms/frame)
      const seq = [7, 8, 9, 8];
      const idx = Math.floor(p.animTimerMs / 91) % seq.length;
      p.animFrame = seq[idx];
      break;
    }
    case 'HARD_LAND':
      p.animFrame = 10;
      break;
    case 'RECOVER': {
      // 6 -> 5 -> 0 over ~220ms
      if (p.animTimerMs < 75) p.animFrame = 6;
      else if (p.animTimerMs < 150) p.animFrame = 5;
      else p.animFrame = 0;
      break;
    }
    case 'SOFT_LAND':
      p.animFrame = p.animTimerMs < 45 ? 5 : 0;
      break;
  }
}

/**
 * Fixed 120Hz accumulator driver. Caps rawDt <= 100ms and ticks <= 12.
 * Returns aggregated events from all fixed ticks in this frame.
 */
export function advanceClimbSimulation(
  world: ClimbWorldState,
  level: ClimbLevelDef,
  input: ClimbInputState,
  rawDtSeconds: number,
): ClimbStepEvents {
  const clampedDt = clamp(rawDtSeconds, 0, SIM_LIMITS.maxFrameDt);
  world.accumulator += clampedDt;

  const aggregated: ClimbStepEvents = {
    jumped: false,
    landed: false,
    hardLanded: false,
    coinsEarned: 0,
    newlyVisitedPlatformIds: [],
    atSummit: false,
    diedOnSpikes: false,
    hazardHit: false,
  };

  let ticks = 0;
  while (
    world.accumulator >= JUMP_CONFIG.fixedDt - 1e-9 &&
    ticks < SIM_LIMITS.maxTicksPerFrame
  ) {
    const ev = stepFixedTick(world, level, input, JUMP_CONFIG.fixedDt);
    if (ev.jumped) aggregated.jumped = true;
    if (ev.landed) aggregated.landed = true;
    if (ev.hardLanded) aggregated.hardLanded = true;
    aggregated.coinsEarned += ev.coinsEarned;
    for (const id of ev.newlyVisitedPlatformIds) {
      aggregated.newlyVisitedPlatformIds.push(id);
    }
    if (ev.diedOnSpikes) aggregated.diedOnSpikes = true;
    if (ev.hazardHit) aggregated.hazardHit = true;
    aggregated.atSummit = ev.atSummit;
    if (world.rise.dead) break;

    world.accumulator -= JUMP_CONFIG.fixedDt;
    if (world.accumulator < 0) world.accumulator = 0;
    ticks++;
  }

  // Drop excess accumulator if we hit the 12-tick cap (prevents spiral of death)
  if (ticks >= SIM_LIMITS.maxTicksPerFrame) {
    world.accumulator = 0;
  }

  // Always compute gate proximity from current player state so 0-tick frames (e.g. 144Hz+) never flicker false
  const p = world.player;
  aggregated.atSummit =
    p.grounded &&
    p.hardLandTimerMs === 0 &&
    p.recoverTimerMs === 0 &&
    isPlayerAtGate(p, level.gate);

  return aggregated;
}
