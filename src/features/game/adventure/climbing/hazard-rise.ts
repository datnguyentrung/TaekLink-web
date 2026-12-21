import {
  getClimbModeSpec,
  sampleSpeedMult,
  type ClimbMode,
} from '../catalog/climb-modes';

/**
 * Headless spike-bar logic. No DOM / Canvas so it runs in vitest and the engine.
 * World space: Y+ points down; the spike surface rises by decreasing `spikeY`.
 * `spikeY` represents the lethal top edge (spike tips) in world coordinates.
 * The spike surface only ever moves up (never lowers), even when the player falls.
 */

export interface RiseState {
  mode: ClimbMode;
  /** World Y of the lethal top edge (spike tips) of the spike strip. */
  spikeY: number;
  elapsedMs: number;
  dead: boolean;
  /** Modifier: scales time rise speed (1 = normal). */
  speedMult: number;
}

export function createRiseState(
  mode: ClimbMode,
  initialSpikeY?: number,
  speedMult = 1,
): RiseState {
  const spec = getClimbModeSpec(mode);
  return {
    mode,
    spikeY: initialSpikeY ?? spec.startSpikeY,
    elapsedMs: 0,
    dead: false,
    speedMult: Math.max(0.5, speedMult),
  };
}

/**
 * Advances the spike bar by `dtSec` (strictly deltaTime-based, independent of player state)
 * and flags death when the player's feet (`feetY`, world Y) touch the spike surface
 * or cross the viewport death line (`deathLineY`).
 */
export function stepRise(
  state: RiseState,
  dtSec: number,
  feetY: number,
  deathLineY?: number,
): RiseState {
  if (state.dead) return state;
  const spec = getClimbModeSpec(state.mode);
  state.elapsedMs += dtSec * 1000;

  if (spec.timeRisePxPerSec > 0) {
    // Slow-to-fast ramp driven purely by elapsed time (independent of player position/state)
    const timeCurveCoord = (state.elapsedMs / 1000) * 32;
    const curveMult = sampleSpeedMult(spec.speedCurve, timeCurveCoord);
    state.spikeY -= spec.timeRisePxPerSec * curveMult * state.speedMult * dtSec;
  }

  if (feetY >= state.spikeY || (deathLineY !== undefined && feetY >= deathLineY)) {
    state.dead = true;
  }
  return state;
}

/** Gap in px between the player's feet and the spike surface (can be <= 0 when dead). */
export function spikeGapPx(state: RiseState, feetY: number): number {
  return state.spikeY - feetY;
}
