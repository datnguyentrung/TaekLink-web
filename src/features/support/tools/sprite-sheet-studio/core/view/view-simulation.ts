import { resolvePlaybackAtTime } from '../animation/playback-engine';
import type {
  ActionDirectionKey,
  ActionEaseType,
  ActionRole,
  AnimationSequence,
  IsometricDirectionMode,
  ViewEnvironmentConfig,
  ViewModeType,
} from '../../types/studio.types';

export interface IsoScreenPoint {
  sx: number;
  sy: number;
}

export interface IsoWorldPoint {
  ix: number;
  iy: number;
}

/**
 * 2:1 diamond isometric projection: world (ix, iy) -> screen (sx, sy).
 * +ix moves down-right (+1, +0.5), +iy moves down-left (-1, +0.5).
 */
export function isoToScreen(ix: number, iy: number): IsoScreenPoint {
  return {
    sx: ix - iy,
    sy: (ix + iy) * 0.5,
  };
}

/**
 * Inverse 2:1 diamond isometric projection: screen (sx, sy) -> world (ix, iy).
 */
export function screenToIso(sx: number, sy: number): IsoWorldPoint {
  return {
    ix: sy + sx * 0.5,
    iy: sy - sx * 0.5,
  };
}

/**
 * Resolves a 2D screen-space movement vector (dx, dy) into an ActionDirectionKey.
 * Screen-space axes: +dx = East (right), -dx = West (left), +dy = South (down), -dy = North (up).
 */
export function resolveDirectionKey(
  dx: number,
  dy: number,
  mode: IsometricDirectionMode,
): ActionDirectionKey {
  if (mode === 'FLIP_X' || (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6)) {
    return 'DEFAULT';
  }

  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const norm = ((deg % 360) + 360) % 360;

  if (mode === '4_DIR') {
    if (norm >= 45 && norm < 135) return 'S';
    if (norm >= 135 && norm < 225) return 'W';
    if (norm >= 225 && norm < 315) return 'N';
    return 'E';
  }

  // 8_DIR: 45-degree sectors centered on E(0), SE(45), S(90), SW(135), W(180), NW(225), N(270), NE(315)
  const dirs: readonly ActionDirectionKey[] = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  const idx = Math.floor(((norm + 22.5) % 360) / 45);
  return dirs[idx];
}

/**
 * Applies an easing curve to normalized progress t in [0, 1].
 */
export function applyEase(t: number, ease: ActionEaseType): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (ease) {
    case 'LINEAR':
      return clamped;
    case 'EASE_IN':
      return clamped * clamped;
    case 'EASE_OUT':
      return 1 - (1 - clamped) * (1 - clamped);
    case 'EASE_IN_OUT':
      return clamped < 0.5
        ? 2 * clamped * clamped
        : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
  }
}

export interface ViewCharacterState {
  /**
   * World coordinates:
   * - PLATFORMER: x is horizontal position (px), y is height above ground (>= 0)
   * - ISOMETRIC: x is isoX, y is isoY on the 2D ground plane
   */
  x: number;
  y: number;
  z: number; // Isometric vertical height above floor (>= 0)
  vx: number;
  vy: number;
  vz: number; // Isometric vertical jump velocity
  grounded: boolean;
  facingLeft: boolean;
  directionKey: ActionDirectionKey;

  // Click-to-move A -> B path
  pathStartX: number | null;
  pathStartY: number | null;
  targetX: number | null;
  targetY: number | null;
  pathElapsedSec: number;
  pathDurationSec: number;
  isMovingToTarget: boolean;

  // Action playback tracking
  activeActionId: string | null;
  activeActionRole: ActionRole;
  actionElapsedMs: number;
  oneShotActionId: string | null;
  oneShotElapsedMs: number;
}

export interface ViewKeyboardInput {
  left?: boolean;
  right?: boolean;
  up?: boolean;
  down?: boolean;
  jump?: boolean;
}

export interface ViewSimulationInput {
  dtSec: number;
  config: ViewEnvironmentConfig;
  sequences: AnimationSequence[];
  keyboard?: ViewKeyboardInput;
  /** World-space click destination: Platformer { x, y: 0 } or Isometric { x: ix, y: iy } */
  setTarget?: { x: number; y: number } | null;
  /** Trigger a jump on this frame (when grounded) */
  triggerJump?: boolean;
  /** Trigger a one-shot action by AnimationSequence id */
  triggerActionId?: string | null;
  /** Preferred movement role when moving ('WALK' or 'RUN'), defaults to 'WALK' */
  preferredMoveRole?: 'WALK' | 'RUN';
}

export interface ResolvedViewFrame {
  sequence: AnimationSequence | null;
  frameId: string | null;
  flipX: boolean;
  scale: number;
  offsetX: number;
  offsetY: number;
  completed: boolean;
}

export interface ViewSimulationStepResult {
  state: ViewCharacterState;
  resolved: ResolvedViewFrame;
}

export interface ResolveActiveActionContext {
  oneShotActionId: string | null;
  isAirborne: boolean;
  vy: number;
  isMoving: boolean;
  preferredMoveRole?: 'WALK' | 'RUN';
  directionKey: ActionDirectionKey;
  viewType: ViewModeType;
  isometricDirectionMode: IsometricDirectionMode;
}

export function createInitialViewCharacterState(): ViewCharacterState {
  return {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    grounded: true,
    facingLeft: false,
    directionKey: 'DEFAULT',
    pathStartX: null,
    pathStartY: null,
    targetX: null,
    targetY: null,
    pathElapsedSec: 0,
    pathDurationSec: 0,
    isMovingToTarget: false,
    activeActionId: null,
    activeActionRole: 'IDLE',
    actionElapsedMs: 0,
    oneShotActionId: null,
    oneShotElapsedMs: 0,
  };
}

function findSequenceByRole(
  sequences: AnimationSequence[],
  role: ActionRole,
  directionKey: ActionDirectionKey,
  useDirectionalLookup: boolean,
): AnimationSequence | null {
  const matchingRole = sequences.filter((s) => s.actionRole === role);
  if (matchingRole.length === 0) return null;

  const preferWithItems = (list: AnimationSequence[]): AnimationSequence | null =>
    list.find((s) => s.items.length > 0) ?? list[0] ?? null;

  if (useDirectionalLookup && directionKey !== 'DEFAULT') {
    const exactDir = matchingRole.filter((s) => s.direction === directionKey);
    if (exactDir.length > 0) {
      const hit = preferWithItems(exactDir);
      if (hit) return hit;
    }
  }

  const defaultDir = matchingRole.filter((s) => !s.direction || s.direction === 'DEFAULT');
  if (defaultDir.length > 0) {
    const hit = preferWithItems(defaultDir);
    if (hit) return hit;
  }

  return preferWithItems(matchingRole);
}

/**
 * Resolves which AnimationSequence should play given the current character state.
 * Priority: One-shot -> Airborne (JUMP/FALL) -> Moving (WALK/RUN) -> Stationary (IDLE).
 */
export function resolveActiveAction(
  sequences: AnimationSequence[],
  ctx: ResolveActiveActionContext,
): AnimationSequence | null {
  if (sequences.length === 0) return null;

  if (ctx.oneShotActionId) {
    const oneShot = sequences.find((s) => s.id === ctx.oneShotActionId);
    if (oneShot) return oneShot;
  }

  const useDirectionalLookup =
    ctx.viewType === 'ISOMETRIC' && ctx.isometricDirectionMode !== 'FLIP_X';
  const fallbackFirst = sequences.find((s) => s.items.length > 0) ?? sequences[0] ?? null;

  if (ctx.isAirborne) {
    if (ctx.vy < -20) {
      return (
        findSequenceByRole(sequences, 'FALL', ctx.directionKey, useDirectionalLookup) ??
        findSequenceByRole(sequences, 'JUMP', ctx.directionKey, useDirectionalLookup) ??
        findSequenceByRole(sequences, 'IDLE', ctx.directionKey, useDirectionalLookup) ??
        fallbackFirst
      );
    }
    return (
      findSequenceByRole(sequences, 'JUMP', ctx.directionKey, useDirectionalLookup) ??
      findSequenceByRole(sequences, 'FALL', ctx.directionKey, useDirectionalLookup) ??
      findSequenceByRole(sequences, 'IDLE', ctx.directionKey, useDirectionalLookup) ??
      fallbackFirst
    );
  }

  if (ctx.isMoving) {
    const primary: ActionRole = ctx.preferredMoveRole === 'RUN' ? 'RUN' : 'WALK';
    const secondary: ActionRole = primary === 'RUN' ? 'WALK' : 'RUN';
    return (
      findSequenceByRole(sequences, primary, ctx.directionKey, useDirectionalLookup) ??
      findSequenceByRole(sequences, secondary, ctx.directionKey, useDirectionalLookup) ??
      findSequenceByRole(sequences, 'IDLE', ctx.directionKey, useDirectionalLookup) ??
      fallbackFirst
    );
  }

  return (
    findSequenceByRole(sequences, 'IDLE', ctx.directionKey, useDirectionalLookup) ??
    fallbackFirst
  );
}

function resolveEffectiveFlipX(
  seq: AnimationSequence | null,
  facingLeft: boolean,
  viewType: ViewModeType,
  isometricDirectionMode: IsometricDirectionMode,
): boolean {
  const baseFlip = Boolean(seq?.flipX);
  const hasDedicatedDirection =
    viewType === 'ISOMETRIC' &&
    isometricDirectionMode !== 'FLIP_X' &&
    Boolean(seq?.direction && seq.direction !== 'DEFAULT');

  if (hasDedicatedDirection) {
    return baseFlip;
  }
  return facingLeft !== baseFlip;
}

/**
 * Advances the View Mode simulation by dtSec and returns the next state and resolved sprite frame.
 */
export function stepViewSimulation(
  prevState: ViewCharacterState,
  input: ViewSimulationInput,
): ViewSimulationStepResult {
  const dt = Math.max(0, Math.min(0.1, input.dtSec));
  const { config, sequences } = input;
  const state: ViewCharacterState = { ...prevState };

  // 1. Trigger one-shot action if requested
  if (input.triggerActionId) {
    const targetSeq = sequences.find((s) => s.id === input.triggerActionId);
    if (targetSeq) {
      state.oneShotActionId = targetSeq.id;
      state.oneShotElapsedMs = 0;
    }
  }

  // 2. Determine locomotion speed & easing from active/preferred move action
  const preferredMoveRole = input.preferredMoveRole ?? 'WALK';
  const useDirLookup =
    config.viewType === 'ISOMETRIC' && config.isometricDirectionMode !== 'FLIP_X';
  const moveSeq =
    findSequenceByRole(sequences, preferredMoveRole, state.directionKey, useDirLookup) ??
    findSequenceByRole(
      sequences,
      preferredMoveRole === 'RUN' ? 'WALK' : 'RUN',
      state.directionKey,
      useDirLookup,
    );
  const moveSpeed = Math.max(
    20,
    moveSeq?.moveSpeedPxPerSec && moveSeq.moveSpeedPxPerSec > 0 ? moveSeq.moveSpeedPxPerSec : 180,
  );
  const easeType: ActionEaseType = moveSeq?.easing ?? 'LINEAR';

  // 3. Apply click-to-move target (A -> B)
  if (input.setTarget) {
    const targetX = input.setTarget.x;
    const targetY = config.viewType === 'PLATFORMER' ? 0 : input.setTarget.y;
    const dist =
      config.viewType === 'PLATFORMER'
        ? Math.abs(targetX - state.x)
        : Math.hypot(targetX - state.x, targetY - state.y);

    if (dist > 1) {
      state.pathStartX = state.x;
      state.pathStartY = state.y;
      state.targetX = targetX;
      state.targetY = targetY;
      state.pathElapsedSec = 0;
      state.pathDurationSec = Math.max(0.05, dist / moveSpeed);
      state.isMovingToTarget = true;

      if (config.viewType === 'PLATFORMER') {
        state.facingLeft = targetX < state.x;
      } else {
        const screenDelta = isoToScreen(targetX - state.x, targetY - state.y);
        if (Math.abs(screenDelta.sx) > 0.01) {
          state.facingLeft = screenDelta.sx < 0;
        }
        state.directionKey = resolveDirectionKey(
          screenDelta.sx,
          screenDelta.sy,
          config.isometricDirectionMode,
        );
      }
    } else {
      state.pathStartX = null;
      state.pathStartY = null;
      state.targetX = null;
      state.targetY = null;
      state.pathElapsedSec = 0;
      state.pathDurationSec = 0;
      state.isMovingToTarget = false;
    }
  }

  // 4. Step movement & physics
  const kb = input.keyboard;

  if (config.viewType === 'PLATFORMER') {
    const kbDx = (kb?.right ? 1 : 0) - (kb?.left ? 1 : 0);

    if (kbDx !== 0) {
      // Keyboard overrides click-to-move path
      state.isMovingToTarget = false;
      state.targetX = null;
      state.targetY = null;
      state.pathStartX = null;
      state.pathStartY = null;
      state.vx = kbDx * moveSpeed;
      state.x += state.vx * dt;
      state.facingLeft = kbDx < 0;
    } else if (
      state.isMovingToTarget &&
      state.pathStartX !== null &&
      state.targetX !== null
    ) {
      state.pathElapsedSec += dt;
      const rawT =
        state.pathDurationSec > 0 ? Math.min(1, state.pathElapsedSec / state.pathDurationSec) : 1;
      const easedT = applyEase(rawT, easeType);
      const nextX = state.pathStartX + (state.targetX - state.pathStartX) * easedT;
      state.vx = dt > 0 ? (nextX - state.x) / dt : 0;
      state.x = nextX;

      if (Math.abs(state.targetX - state.pathStartX) > 0.01) {
        state.facingLeft = state.targetX < state.pathStartX;
      }

      if (rawT >= 1) {
        state.x = state.targetX;
        state.vx = 0;
        state.isMovingToTarget = false;
        state.targetX = null;
        state.targetY = null;
        state.pathStartX = null;
        state.pathStartY = null;
        state.pathElapsedSec = 0;
        state.pathDurationSec = 0;
      }
    } else {
      state.vx = 0;
    }

    // Jump impulse
    if ((input.triggerJump || kb?.jump) && state.grounded) {
      state.vy = config.jumpVelocity;
      state.grounded = false;
    }

    // Ledge check when standing on an elevated platform
    if (state.grounded && state.y > 0) {
      const stillSupported = config.platforms.some(
        (p) =>
          state.x >= p.x &&
          state.x <= p.x + p.width &&
          Math.abs(state.y - p.y) <= 1.5,
      );
      if (!stillSupported) {
        state.grounded = false;
      }
    }

    // Vertical gravity & platform landing
    if (!state.grounded) {
      const prevY = state.y;
      state.vy -= config.gravity * dt;
      const nextY = state.y + state.vy * dt;

      let landedY: number | null = null;
      if (state.vy <= 0) {
        for (const p of config.platforms) {
          if (
            state.x >= p.x &&
            state.x <= p.x + p.width &&
            prevY >= p.y - 1 &&
            nextY <= p.y
          ) {
            if (landedY === null || p.y > landedY) {
              landedY = p.y;
            }
          }
        }
      }

      if (landedY !== null) {
        state.y = landedY;
        state.vy = 0;
        state.grounded = true;
      } else if (nextY <= 0) {
        state.y = 0;
        state.vy = 0;
        state.grounded = true;
      } else {
        state.y = nextY;
        state.grounded = false;
      }
    }

    state.directionKey = 'DEFAULT';
  } else {
    // ISOMETRIC 2D plane movement
    const screenKbX = (kb?.right ? 1 : 0) - (kb?.left ? 1 : 0);
    const screenKbY = (kb?.down ? 1 : 0) - (kb?.up ? 1 : 0);

    if (screenKbX !== 0 || screenKbY !== 0) {
      state.isMovingToTarget = false;
      state.targetX = null;
      state.targetY = null;
      state.pathStartX = null;
      state.pathStartY = null;

      const len = Math.hypot(screenKbX, screenKbY);
      const stepScreenX = (screenKbX / len) * moveSpeed * dt;
      const stepScreenY = (screenKbY / len) * moveSpeed * dt;
      const isoStep = screenToIso(stepScreenX, stepScreenY);

      state.x += isoStep.ix;
      state.y += isoStep.iy;
      state.vx = dt > 0 ? isoStep.ix / dt : 0;
      state.vy = dt > 0 ? isoStep.iy / dt : 0;

      if (Math.abs(stepScreenX) > 0.001) {
        state.facingLeft = stepScreenX < 0;
      }
      state.directionKey = resolveDirectionKey(
        stepScreenX,
        stepScreenY,
        config.isometricDirectionMode,
      );
    } else if (
      state.isMovingToTarget &&
      state.pathStartX !== null &&
      state.pathStartY !== null &&
      state.targetX !== null &&
      state.targetY !== null
    ) {
      state.pathElapsedSec += dt;
      const rawT =
        state.pathDurationSec > 0 ? Math.min(1, state.pathElapsedSec / state.pathDurationSec) : 1;
      const easedT = applyEase(rawT, easeType);
      const nextX = state.pathStartX + (state.targetX - state.pathStartX) * easedT;
      const nextY = state.pathStartY + (state.targetY - state.pathStartY) * easedT;

      state.vx = dt > 0 ? (nextX - state.x) / dt : 0;
      state.vy = dt > 0 ? (nextY - state.y) / dt : 0;
      state.x = nextX;
      state.y = nextY;

      const totalScreen = isoToScreen(
        state.targetX - state.pathStartX,
        state.targetY - state.pathStartY,
      );
      if (Math.abs(totalScreen.sx) > 0.01) {
        state.facingLeft = totalScreen.sx < 0;
      }
      state.directionKey = resolveDirectionKey(
        totalScreen.sx,
        totalScreen.sy,
        config.isometricDirectionMode,
      );

      if (rawT >= 1) {
        state.x = state.targetX;
        state.y = state.targetY;
        state.vx = 0;
        state.vy = 0;
        state.isMovingToTarget = false;
        state.targetX = null;
        state.targetY = null;
        state.pathStartX = null;
        state.pathStartY = null;
        state.pathElapsedSec = 0;
        state.pathDurationSec = 0;
      }
    } else {
      state.vx = 0;
      state.vy = 0;
    }

    // Isometric vertical jump above the floor plane
    if ((input.triggerJump || kb?.jump) && state.grounded) {
      state.vz = config.jumpVelocity;
      state.grounded = false;
    }

    if (!state.grounded) {
      state.vz -= config.gravity * dt;
      state.z += state.vz * dt;
      if (state.z <= 0) {
        state.z = 0;
        state.vz = 0;
        state.grounded = true;
      }
    }
  }

  // 5. Resolve one-shot playback first
  if (state.oneShotActionId) {
    const oneShotSeq = sequences.find((s) => s.id === state.oneShotActionId) ?? null;
    if (!oneShotSeq) {
      state.oneShotActionId = null;
      state.oneShotElapsedMs = 0;
    } else {
      state.oneShotElapsedMs += dt * 1000;
      const effectiveLoopMode = oneShotSeq.loopMode === 'INFINITE' ? 'ONCE' : oneShotSeq.loopMode;
      const playback = resolvePlaybackAtTime(
        oneShotSeq.items,
        oneShotSeq.fps,
        oneShotSeq.playbackMode,
        effectiveLoopMode,
        oneShotSeq.loopCount,
        state.oneShotElapsedMs,
      );

      if (!playback.completed) {
        state.activeActionId = oneShotSeq.id;
        state.activeActionRole = oneShotSeq.actionRole ?? 'CUSTOM';
        return {
          state,
          resolved: {
            sequence: oneShotSeq,
            frameId: playback.activeItem?.frameId ?? null,
            flipX: resolveEffectiveFlipX(
              oneShotSeq,
              state.facingLeft,
              config.viewType,
              config.isometricDirectionMode,
            ),
            scale: oneShotSeq.scale ?? 1,
            offsetX: oneShotSeq.offsetX ?? 0,
            offsetY: oneShotSeq.offsetY ?? 0,
            completed: false,
          },
        };
      }

      // One-shot finished — clear and fall through to locomotion/idle resolution
      state.oneShotActionId = null;
      state.oneShotElapsedMs = 0;
    }
  }

  // 6. Resolve normal active action (Airborne -> Moving -> Idle)
  const isMoving =
    state.isMovingToTarget ||
    Math.abs(state.vx) > 0.5 ||
    (config.viewType === 'ISOMETRIC' && Math.abs(state.vy) > 0.5);
  const isAirborne = !state.grounded;

  const activeSeq = resolveActiveAction(sequences, {
    oneShotActionId: null,
    isAirborne,
    vy: config.viewType === 'PLATFORMER' ? state.vy : state.vz,
    isMoving,
    preferredMoveRole,
    directionKey: state.directionKey,
    viewType: config.viewType,
    isometricDirectionMode: config.isometricDirectionMode,
  });

  if (activeSeq?.id !== state.activeActionId) {
    state.activeActionId = activeSeq?.id ?? null;
    state.activeActionRole = activeSeq?.actionRole ?? 'IDLE';
    state.actionElapsedMs = 0;
  } else {
    state.actionElapsedMs += dt * 1000;
  }

  if (!activeSeq) {
    return {
      state,
      resolved: {
        sequence: null,
        frameId: null,
        flipX: state.facingLeft,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        completed: true,
      },
    };
  }

  const playback = resolvePlaybackAtTime(
    activeSeq.items,
    activeSeq.fps,
    activeSeq.playbackMode,
    activeSeq.loopMode,
    activeSeq.loopCount,
    state.actionElapsedMs,
  );

  return {
    state,
    resolved: {
      sequence: activeSeq,
      frameId: playback.activeItem?.frameId ?? null,
      flipX: resolveEffectiveFlipX(
        activeSeq,
        state.facingLeft,
        config.viewType,
        config.isometricDirectionMode,
      ),
      scale: activeSeq.scale ?? 1,
      offsetX: activeSeq.offsetX ?? 0,
      offsetY: activeSeq.offsetY ?? 0,
      completed: playback.completed,
    },
  };
}
