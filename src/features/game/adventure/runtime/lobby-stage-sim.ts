import { COMBAT_ANIMATION_PROFILES } from '../boss/animation-pipeline.ts';

export type LobbyAnimMode = 'IDLE' | 'RUN' | 'JUMP' | 'FALL_PANIC';

export interface LobbyStageLayout {
  width: number;
  height: number;
  floorMinX: number;
  floorMaxX: number;
  floorTopY: number;
  floorBottomY: number;
  baseCharHeight: number;
}

export interface LobbyFloorPoint {
  /** Normalized horizontal floor position in [0, 1] (left..right). */
  fx: number;
  /** Normalized vertical depth position in [0, 1] (back..front). */
  fy: number;
}

export interface LobbyStageState {
  fx: number;
  fy: number;
  /** Vertical height above the floor in reference pixels (>= 0). */
  z: number;
  vz: number;
  jumpCount: number;
  facing: -1 | 1;
  mode: LobbyAnimMode;
  animTimerSec: number;
  settleTimerSec: number;
  /** Persistent walk target on the floor (set by floor tap or hold/drag). */
  target: LobbyFloorPoint | null;
  pointerActive: boolean;
  pointerDownAtMs: number;
  pointerStartScreen: { x: number; y: number };
  pointerStartedOnChar: boolean;
  pointerMovedEnough: boolean;
  holdActivated: boolean;
}

export interface LobbyPose {
  mode: LobbyAnimMode;
  frameIndex: number;
  facing: -1 | 1;
  screenX: number;
  screenY: number;
  shadowX: number;
  shadowY: number;
  depthScale: number;
  charHeight: number;
  shadowScale: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  targetScreen: { x: number; y: number } | null;
}

export const LOBBY_STAGE_CONFIG = {
  floorTopRatio: 0.66,
  floorBottomPaddingPx: 6,
  floorMinHorizontalPaddingPx: 16,
  baseCharHeightRatio: 0.42,
  holdThresholdMs: 160,
  dragThresholdPx: 10,
  jumpVelocity: 235,
  multiJumpVelocityMult: 1.15,
  gravity: 780,
  settleDurationSec: 0.085,
  minDepthScale: 0.84,
  depthScaleRange: 0.28,
  fallPanicFrameDurationSec: 0.091,
  fallPanicWobbleRad: 0.14,
} as const;

const IDLE_SEQ = COMBAT_ANIMATION_PROFILES.IDLE.frameSequence;
const RUN_SEQ = COMBAT_ANIMATION_PROFILES.WALK.frameSequence;
const RUN_FRAME_SEC = COMBAT_ANIMATION_PROFILES.WALK.frameDurationMs / 1000;
const JUMP_AIR_FRAME = COMBAT_ANIMATION_PROFILES.DODGE.frameSequence[1]; // 4 (leap)
const JUMP_SETTLE_FRAME = COMBAT_ANIMATION_PROFILES.DODGE.frameSequence[0]; // 5 (coil/settle)
const FALL_PANIC_SEQ = COMBAT_ANIMATION_PROFILES.HIT.frameSequence; // [7, 8, 9, 8]

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

export function computeLobbyStageLayout(
  width: number,
  height: number
): LobbyStageLayout {
  const safeW = Math.max(120, width);
  const safeH = Math.max(56, height);
  const baseCharHeight = clamp(
    safeH * LOBBY_STAGE_CONFIG.baseCharHeightRatio,
    30,
    92
  );
  const padX = clamp(
    baseCharHeight * 0.4,
    LOBBY_STAGE_CONFIG.floorMinHorizontalPaddingPx,
    36
  );
  const floorMinX = Math.min(padX, safeW * 0.25);
  const floorMaxX = Math.max(floorMinX + 20, safeW - floorMinX);

  const minTopForHeadroom = Math.min(
    safeH * 0.56,
    baseCharHeight * LOBBY_STAGE_CONFIG.minDepthScale + 4
  );
  const maxTopForWalkBand = Math.max(
    minTopForHeadroom,
    safeH - LOBBY_STAGE_CONFIG.floorBottomPaddingPx - 12
  );
  const floorTopY = clamp(
    safeH * LOBBY_STAGE_CONFIG.floorTopRatio,
    minTopForHeadroom,
    maxTopForWalkBand
  );
  const floorBottomY = Math.max(
    floorTopY + 10,
    safeH - LOBBY_STAGE_CONFIG.floorBottomPaddingPx
  );

  return {
    width: safeW,
    height: safeH,
    floorMinX,
    floorMaxX,
    floorTopY,
    floorBottomY,
    baseCharHeight,
  };
}

export function floorToScreen(
  fx: number,
  fy: number,
  layout: LobbyStageLayout
): { x: number; y: number } {
  return {
    x: layout.floorMinX + clamp(fx, 0, 1) * (layout.floorMaxX - layout.floorMinX),
    y: layout.floorTopY + clamp(fy, 0, 1) * (layout.floorBottomY - layout.floorTopY),
  };
}

export function screenToFloorClamped(
  screenX: number,
  screenY: number,
  layout: LobbyStageLayout
): LobbyFloorPoint {
  const spanX = Math.max(1, layout.floorMaxX - layout.floorMinX);
  const spanY = Math.max(1, layout.floorBottomY - layout.floorTopY);
  return {
    fx: clamp((screenX - layout.floorMinX) / spanX, 0, 1),
    fy: clamp((screenY - layout.floorTopY) / spanY, 0, 1),
  };
}

export function computeDepthScale(fy: number): number {
  return (
    LOBBY_STAGE_CONFIG.minDepthScale +
    clamp(fy, 0, 1) * LOBBY_STAGE_CONFIG.depthScaleRange
  );
}

export function isPointOnLobbyCharacter(
  state: LobbyStageState,
  screenX: number,
  screenY: number,
  layout: LobbyStageLayout
): boolean {
  const pose = sampleLobbyPose(state, layout, true);
  const charW = pose.charHeight * 0.86;
  const hitPadX = 14;
  const hitPadY = 12;
  return (
    screenX >= pose.screenX - charW * 0.5 - hitPadX &&
    screenX <= pose.screenX + charW * 0.5 + hitPadX &&
    screenY >= pose.screenY - pose.charHeight - hitPadY &&
    screenY <= pose.screenY + hitPadY
  );
}

export function createInitialLobbyStageState(): LobbyStageState {
  return {
    fx: 0.5,
    fy: 0.52,
    z: 0,
    vz: 0,
    jumpCount: 0,
    facing: 1,
    mode: 'IDLE',
    animTimerSec: 0,
    settleTimerSec: 0,
    target: null,
    pointerActive: false,
    pointerDownAtMs: 0,
    pointerStartScreen: { x: 0, y: 0 },
    pointerStartedOnChar: false,
    pointerMovedEnough: false,
    holdActivated: false,
  };
}

export function triggerLobbyJump(state: LobbyStageState): boolean {
  state.jumpCount = Math.max(1, state.jumpCount + 1);
  const velocityScale =
    state.jumpCount >= 2 ? LOBBY_STAGE_CONFIG.multiJumpVelocityMult : 1;
  state.vz = LOBBY_STAGE_CONFIG.jumpVelocity * velocityScale;
  if (state.z <= 0) state.z = 0.01;
  state.target = null;
  state.mode = 'JUMP';
  state.animTimerSec = 0;
  state.settleTimerSec = 0;
  return true;
}

export function handleLobbyPointerDown(
  state: LobbyStageState,
  screenX: number,
  screenY: number,
  nowMs: number,
  layout: LobbyStageLayout
): void {
  state.pointerActive = true;
  state.pointerDownAtMs = nowMs;
  state.pointerStartScreen = { x: screenX, y: screenY };
  state.pointerStartedOnChar = isPointOnLobbyCharacter(
    state,
    screenX,
    screenY,
    layout
  );
  state.pointerMovedEnough = false;
  state.holdActivated = false;
}

export function handleLobbyPointerMove(
  state: LobbyStageState,
  screenX: number,
  screenY: number,
  layout: LobbyStageLayout
): void {
  if (!state.pointerActive) return;
  const distPx = Math.hypot(
    screenX - state.pointerStartScreen.x,
    screenY - state.pointerStartScreen.y
  );
  if (distPx >= LOBBY_STAGE_CONFIG.dragThresholdPx) {
    state.pointerMovedEnough = true;
    state.holdActivated = true;
    state.target = screenToFloorClamped(screenX, screenY, layout);
  } else if (state.holdActivated) {
    state.target = screenToFloorClamped(screenX, screenY, layout);
  }
}

export function handleLobbyPointerUp(
  state: LobbyStageState,
  screenX: number,
  screenY: number,
  nowMs: number,
  layout: LobbyStageLayout
): { tappedCharacter: boolean } {
  if (!state.pointerActive) {
    return { tappedCharacter: false };
  }
  const heldMs = nowMs - state.pointerDownAtMs;
  const isTap =
    !state.holdActivated &&
    !state.pointerMovedEnough &&
    heldMs < LOBBY_STAGE_CONFIG.holdThresholdMs;

  const tappedChar = isTap && state.pointerStartedOnChar;

  state.pointerActive = false;
  state.holdActivated = false;
  state.pointerMovedEnough = false;
  state.pointerStartedOnChar = false;

  if (tappedChar) {
    triggerLobbyJump(state);
    return { tappedCharacter: true };
  }

  if (isTap) {
    state.target = screenToFloorClamped(screenX, screenY, layout);
  }
  return { tappedCharacter: false };
}

export function handleLobbyPointerCancel(state: LobbyStageState): void {
  state.pointerActive = false;
  state.holdActivated = false;
  state.pointerMovedEnough = false;
  state.pointerStartedOnChar = false;
}

export function stepLobbyStage(
  state: LobbyStageState,
  dtSec: number,
  nowMs: number,
  layout: LobbyStageLayout
): void {
  const dt = clamp(dtSec, 0, 0.05);

  if (
    state.pointerActive &&
    !state.holdActivated &&
    nowMs - state.pointerDownAtMs >= LOBBY_STAGE_CONFIG.holdThresholdMs
  ) {
    state.holdActivated = true;
    state.target = screenToFloorClamped(
      state.pointerStartScreen.x,
      state.pointerStartScreen.y,
      layout
    );
  }

  let moving = false;
  if (state.target && state.z <= 0) {
    const cur = floorToScreen(state.fx, state.fy, layout);
    const dst = floorToScreen(state.target.fx, state.target.fy, layout);
    const dx = dst.x - cur.x;
    const dy = dst.y - cur.y;
    const distPx = Math.hypot(dx, dy);

    if (distPx <= 2) {
      state.fx = state.target.fx;
      state.fy = state.target.fy;
      if (!state.pointerActive || !state.holdActivated) {
        state.target = null;
      }
    } else {
      moving = true;
      const runSpeedPx = clamp(layout.width * 0.52, 135, 210);
      const stepPx = Math.min(distPx, runSpeedPx * dt);
      const nextX = cur.x + (dx / distPx) * stepPx;
      const nextY = cur.y + (dy / distPx) * stepPx;
      if (Math.abs(dx) > 0.5) {
        state.facing = dx < 0 ? -1 : 1;
      }
      const nextFloor = screenToFloorClamped(nextX, nextY, layout);
      state.fx = nextFloor.fx;
      state.fy = nextFloor.fy;
    }
  }

  // Vertical jump physics
  if (state.z > 0 || state.vz > 0) {
    state.z += state.vz * dt;
    state.vz -= LOBBY_STAGE_CONFIG.gravity * dt;
    if (state.z <= 0) {
      state.z = 0;
      state.vz = 0;
      state.jumpCount = 0;
      state.settleTimerSec = LOBBY_STAGE_CONFIG.settleDurationSec;
    }
  } else if (state.settleTimerSec > 0) {
    state.settleTimerSec = Math.max(0, state.settleTimerSec - dt);
  }

  const nextMode: LobbyAnimMode =
    state.z > 0
      ? state.jumpCount >= 2 && state.vz < 0
        ? 'FALL_PANIC'
        : 'JUMP'
      : moving
        ? 'RUN'
        : 'IDLE';

  if (nextMode !== state.mode) {
    state.mode = nextMode;
    state.animTimerSec = 0;
  } else {
    state.animTimerSec += dt;
  }
}

export function sampleLobbyPose(
  state: LobbyStageState,
  layout: LobbyStageLayout,
  reducedMotion = false
): LobbyPose {
  const ground = floorToScreen(state.fx, state.fy, layout);
  const depthScale = computeDepthScale(state.fy);
  const charHeight = layout.baseCharHeight * depthScale;

  let frameIndex: number;
  let scaleX = 1;
  let scaleY = 1;
  let rotation = 0;

  if (state.mode === 'FALL_PANIC') {
    const idx =
      Math.floor(state.animTimerSec / LOBBY_STAGE_CONFIG.fallPanicFrameDurationSec) %
      FALL_PANIC_SEQ.length;
    frameIndex = FALL_PANIC_SEQ[idx];
    if (!reducedMotion) {
      rotation = (frameIndex - 8) * LOBBY_STAGE_CONFIG.fallPanicWobbleRad;
    }
  } else if (state.mode === 'JUMP') {
    frameIndex = JUMP_AIR_FRAME;
    if (!reducedMotion) {
      if (state.vz > 40) {
        scaleX = 0.92;
        scaleY = 1.08;
      } else if (state.vz < -80) {
        scaleX = 0.94;
        scaleY = 1.06;
      }
    }
  } else if (state.mode === 'RUN') {
    const idx = Math.floor(state.animTimerSec / RUN_FRAME_SEC) % RUN_SEQ.length;
    frameIndex = RUN_SEQ[idx];
    if (!reducedMotion) {
      const bob = Math.abs(
        Math.sin((state.animTimerSec / RUN_FRAME_SEC) * Math.PI)
      );
      scaleX = 1 + bob * 0.03;
      scaleY = 1 - bob * 0.03;
    }
  } else if (state.settleTimerSec > 0 && !reducedMotion) {
    frameIndex = JUMP_SETTLE_FRAME;
    scaleX = 1.1;
    scaleY = 0.9;
  } else {
    frameIndex = IDLE_SEQ[0];
    if (!reducedMotion) {
      const breath = Math.sin(state.animTimerSec * 2.8);
      scaleX = 1 + breath * 0.015;
      scaleY = 1 - breath * 0.015;
    }
  }

  const jumpVisualScale = clamp(layout.baseCharHeight / 76, 0.42, 1);
  const screenY = Math.max(
    charHeight + 2,
    ground.y - state.z * depthScale * jumpVisualScale
  );

  const targetScreen = state.target
    ? floorToScreen(state.target.fx, state.target.fy, layout)
    : null;

  return {
    mode: state.mode,
    frameIndex,
    facing: state.facing,
    screenX: ground.x,
    screenY,
    shadowX: ground.x,
    shadowY: ground.y,
    depthScale,
    charHeight,
    shadowScale: clamp(1 - state.z * 0.006, 0.5, 1),
    scaleX,
    scaleY,
    rotation,
    targetScreen,
  };
}
