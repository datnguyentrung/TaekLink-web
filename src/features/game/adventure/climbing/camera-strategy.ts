import type { ClimbMode } from '../catalog/climb-modes';

export const SPIKE_TEETH_HEIGHT = 24;
export const SPIKE_BOTTOM_OFFSET = 32;
export const PLAYER_FLOOR_BOTTOM_OFFSET = 200;
export const VIEWPORT_TOP_MARGIN = 12;
export const ASCENSION_FOLLOW_RATIO = 0.42;
export const ASCENSION_FOLLOW_SPEED = 10;

/** Converts a world-space Y coordinate to screen-space Y relative to the viewport top. */
export function worldToScreenY(worldY: number, cameraY: number): number {
  return worldY - cameraY;
}

/** Converts a screen-space Y coordinate to world-space Y. */
export function screenToWorldY(screenY: number, cameraY: number): number {
  return screenY + cameraY;
}

export interface CameraStrategyContext {
  playerY: number;
  playerHeight: number;
  cameraY: number;
  viewportHeight: number;
  spikeY: number;
  dt: number;
}

export interface CameraStrategy {
  readonly mode: ClimbMode;
  initialCameraY(startY: number, viewportHeight: number): number;
  initialSpikeY(cameraY: number, viewportHeight: number): number;
  updateCameraY(ctx: CameraStrategyContext): number;
  syncSpikeY(cameraY: number, viewportHeight: number, currentSpikeY: number): number;
  clampPlayerTopY?(
    playerY: number,
    playerHeight: number,
    cameraY: number,
  ): { y: number; vyClamped: boolean };
  onViewportResize(
    cameraY: number,
    spikeY: number,
    newViewportHeight: number,
  ): { cameraY: number; spikeY: number };
}

/**
 * Rush Mode ("Truy đuổi"):
 * - Spike bar rises continuously by deltaTime, independent of player state.
 * - Camera strictly follows the spike bar, keeping it flush at the bottom of the viewport.
 * - Fast-climbing players move toward the top of the viewport and are clamped so they never vanish off-screen.
 */
export class RushCameraStrategy implements CameraStrategy {
  public readonly mode: ClimbMode = 'RUSH';

  public initialCameraY(startY: number, viewportHeight: number): number {
    return startY - (viewportHeight - PLAYER_FLOOR_BOTTOM_OFFSET);
  }

  public initialSpikeY(cameraY: number, viewportHeight: number): number {
    return cameraY + viewportHeight - SPIKE_BOTTOM_OFFSET;
  }

  public updateCameraY(ctx: CameraStrategyContext): number {
    return ctx.spikeY + SPIKE_BOTTOM_OFFSET - ctx.viewportHeight;
  }

  public syncSpikeY(
    _cameraY: number,
    _viewportHeight: number,
    currentSpikeY: number,
  ): number {
    return currentSpikeY;
  }

  public clampPlayerTopY(
    playerY: number,
    playerHeight: number,
    cameraY: number,
  ): { y: number; vyClamped: boolean } {
    const minFeetY = cameraY + playerHeight + VIEWPORT_TOP_MARGIN;
    if (playerY < minFeetY) {
      return { y: minFeetY, vyClamped: true };
    }
    return { y: playerY, vyClamped: false };
  }

  public onViewportResize(
    _cameraY: number,
    spikeY: number,
    newViewportHeight: number,
  ): { cameraY: number; spikeY: number } {
    return {
      cameraY: spikeY + SPIKE_BOTTOM_OFFSET - newViewportHeight,
      spikeY,
    };
  }
}

/**
 * Ascension Mode ("Chinh phục"):
 * - Spike bar is always visible at the bottom of the viewport.
 * - Camera and spike bar advance upward ONLY when the player crosses the upper follow threshold.
 * - Standing still or falling never moves the camera or spike bar downward.
 */
export class AscensionCameraStrategy implements CameraStrategy {
  public readonly mode: ClimbMode = 'ASCENSION';

  public initialCameraY(startY: number, viewportHeight: number): number {
    return startY - (viewportHeight - PLAYER_FLOOR_BOTTOM_OFFSET);
  }

  public initialSpikeY(cameraY: number, viewportHeight: number): number {
    return cameraY + viewportHeight - SPIKE_BOTTOM_OFFSET;
  }

  public updateCameraY(ctx: CameraStrategyContext): number {
    const followLineY = ctx.cameraY + ctx.viewportHeight * ASCENSION_FOLLOW_RATIO;
    if (ctx.playerY >= followLineY) {
      return ctx.cameraY;
    }

    const targetCamY = ctx.playerY - ctx.viewportHeight * ASCENSION_FOLLOW_RATIO;
    const alpha = 1 - Math.exp(-ASCENSION_FOLLOW_SPEED * Math.max(0, ctx.dt));
    let nextCamY = ctx.cameraY + (targetCamY - ctx.cameraY) * alpha;

    // Hard-clamp so a high-velocity bounce/jump never pushes the player above the viewport
    const maxCamForPlayer = ctx.playerY - ctx.playerHeight - VIEWPORT_TOP_MARGIN;
    if (nextCamY > maxCamForPlayer) {
      nextCamY = maxCamForPlayer;
    }

    // Never move the camera downward
    return Math.min(ctx.cameraY, nextCamY);
  }

  public syncSpikeY(
    cameraY: number,
    viewportHeight: number,
    currentSpikeY: number,
  ): number {
    const targetSpikeY = cameraY + viewportHeight - SPIKE_BOTTOM_OFFSET;
    return Math.min(currentSpikeY, targetSpikeY);
  }

  public onViewportResize(
    cameraY: number,
    spikeY: number,
    newViewportHeight: number,
  ): { cameraY: number; spikeY: number } {
    const nextCamY = Math.min(cameraY, spikeY + SPIKE_BOTTOM_OFFSET - newViewportHeight);
    const nextSpikeY = Math.min(spikeY, nextCamY + newViewportHeight - SPIKE_BOTTOM_OFFSET);
    return { cameraY: nextCamY, spikeY: nextSpikeY };
  }
}

export function createCameraStrategy(mode: ClimbMode): CameraStrategy {
  return mode === 'RUSH' ? new RushCameraStrategy() : new AscensionCameraStrategy();
}
