/**
 * VirtualTargetEngine — Body-normalized virtual target zones for TaekLink V7 Motion Gameplay.
 *
 * Uses anatomical landmarks (shoulders 11/12, hips 23/24) to normalize target positions
 * and radii to the student's torso box, ensuring consistent reach requirements across
 * different heights, camera distances, and portrait aspect ratios.
 */

export type DesignatedLimb = 'LEFT_HAND' | 'RIGHT_HAND' | 'LEFT_FOOT' | 'RIGHT_FOOT';

export interface NormalizedPoint2D {
  x: number;
  y: number;
}

export interface TorsoBox {
  shoulderMid: NormalizedPoint2D;
  hipMid: NormalizedPoint2D;
  center: NormalizedPoint2D;
  torsoLength: number;
  shoulderWidth: number;
  aspect: number;
}

export interface VirtualTargetZoneConfig {
  id?: string;
  /** Offset in isotropic torso-length units from torso center. */
  position: { dx: number; dy: number };
  /** Radius in isotropic torso-length units. */
  radius: number;
  limb: DesignatedLimb;
  ttlMs?: number;
  points?: number;
}

export interface VirtualTargetEngineConfig {
  baseTtlMs: number;
  minTtlMs?: number;
  interCueDelayMs?: number;
  /** Multiplier applied to TTL after each hit (e.g. 0.94 speeds up; 1 = constant). */
  speedUpFactor?: number;
  missLimit?: number;
  baseScore?: number;
  comboBonusPerStep?: number;
  zones?: VirtualTargetZoneConfig[];
  selectionMode?: 'SEQUENTIAL' | 'ALTERNATING' | 'RANDOM';
  seed?: number;
}

export interface ActiveVirtualTarget {
  id: string;
  cueIndex: number;
  limb: DesignatedLimb;
  position: { dx: number; dy: number };
  /** Target center in raw anatomical normalized frame coordinates [0..1]. */
  framePosition: NormalizedPoint2D;
  radiusTorso: number;
  /** Vertical radius in normalized frame coordinates [0..1] for rendering. */
  radiusNormalizedY: number;
  spawnedAtMs: number;
  expiresAtMs: number;
  ttlMs: number;
  remainingMs: number;
  /** Remaining TTL fraction in [0..1] (1 = fresh, 0 = expired). */
  progress: number;
  hit: boolean;
}

export type TargetOutcome = 'HIT' | 'MISS' | 'WRONG_LIMB' | 'OUT_OF_ZONE' | 'SPAWN' | 'NO_TARGET';

export interface VirtualTargetState {
  activeTarget: ActiveVirtualTarget | null;
  waitingForNextCue: boolean;
  nextCueAtMs: number | null;
  score: number;
  combo: number;
  maxCombo: number;
  hits: number;
  misses: number;
  missLimit: number;
  gameOver: boolean;
  currentTtlMs: number;
  lastEvent: TargetOutcome | null;
}

export interface VirtualTargetTickInput {
  timestampMs: number;
  landmarks?: NormalizedPoint2D[];
  aspect?: number;
}

export interface StrikeCheckInput {
  timestampMs: number;
  limb: DesignatedLimb;
  point: NormalizedPoint2D;
  torso: TorsoBox;
  isValidStrike: boolean;
}

const DEFAULT_ZONES: VirtualTargetZoneConfig[] = [
  { id: 'left-high', position: { dx: 0.95, dy: -0.25 }, radius: 0.32, limb: 'LEFT_HAND' },
  { id: 'right-high', position: { dx: -0.95, dy: -0.25 }, radius: 0.32, limb: 'RIGHT_HAND' },
  { id: 'left-mid', position: { dx: 1.0, dy: 0.05 }, radius: 0.32, limb: 'LEFT_HAND' },
  { id: 'right-mid', position: { dx: -1.0, dy: 0.05 }, radius: 0.32, limb: 'RIGHT_HAND' },
];

const FALLBACK_TORSO: TorsoBox = {
  shoulderMid: { x: 0.5, y: 0.34 },
  hipMid: { x: 0.5, y: 0.58 },
  center: { x: 0.5, y: 0.46 },
  torsoLength: 0.24,
  shoulderWidth: 0.2,
  aspect: 9 / 16,
};

export function limbToLandmarkIndex(limb: DesignatedLimb): number {
  switch (limb) {
    case 'LEFT_HAND':
      return 15;
    case 'RIGHT_HAND':
      return 16;
    case 'LEFT_FOOT':
      return 27;
    case 'RIGHT_FOOT':
      return 28;
  }
}

export function limbSide(limb: DesignatedLimb): 'LEFT' | 'RIGHT' {
  return limb === 'LEFT_HAND' || limb === 'LEFT_FOOT' ? 'LEFT' : 'RIGHT';
}

export function aspectDistance(a: NormalizedPoint2D, b: NormalizedPoint2D, aspect: number): number {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

/**
 * Computes the body-normalized torso box from MediaPipe 33-point landmarks.
 * Requires landmarks 11 (left shoulder), 12 (right shoulder), 23 (left hip), 24 (right hip).
 */
export function computeTorsoBox(landmarks: NormalizedPoint2D[], aspect = 9 / 16): TorsoBox | null {
  const ls = landmarks[11];
  const rs = landmarks[12];
  const lh = landmarks[23];
  const rh = landmarks[24];
  if (!ls || !rs || !lh || !rh) return null;
  if (
    !Number.isFinite(ls.x + ls.y) ||
    !Number.isFinite(rs.x + rs.y) ||
    !Number.isFinite(lh.x + lh.y) ||
    !Number.isFinite(rh.x + rh.y)
  ) {
    return null;
  }
  const safeAspect = aspect > 0 && Number.isFinite(aspect) ? aspect : 9 / 16;
  const shoulderMid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const hipMid = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
  const center = {
    x: (shoulderMid.x + hipMid.x) / 2,
    y: (shoulderMid.y + hipMid.y) / 2,
  };
  const torsoLength = Math.max(0.05, aspectDistance(shoulderMid, hipMid, safeAspect));
  const shoulderWidth = Math.abs(ls.x - rs.x) * safeAspect;
  return {
    shoulderMid,
    hipMid,
    center,
    torsoLength,
    shoulderWidth,
    aspect: safeAspect,
  };
}

/**
 * Converts a torso-normalized offset (dx, dy in torso-length units) to raw normalized frame coordinates [0..1].
 */
export function torsoRelativeToFrame(
  offset: { dx: number; dy: number },
  torso: TorsoBox,
): NormalizedPoint2D {
  const x = torso.center.x + (offset.dx * torso.torsoLength) / torso.aspect;
  const y = torso.center.y + offset.dy * torso.torsoLength;
  return {
    x: Math.max(0.04, Math.min(0.96, x)),
    y: Math.max(0.04, Math.min(0.96, y)),
  };
}

function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function createVirtualTargetEngine(config: VirtualTargetEngineConfig) {
  const zones = config.zones && config.zones.length > 0 ? config.zones : DEFAULT_ZONES;
  const minTtlMs = Math.max(300, config.minTtlMs ?? 700);
  const interCueDelayMs = Math.max(0, config.interCueDelayMs ?? 350);
  const speedUpFactor = config.speedUpFactor ?? 0.95;
  const missLimit = config.missLimit ?? Infinity;
  const baseScore = config.baseScore ?? 100;
  const comboBonusPerStep = config.comboBonusPerStep ?? 10;
  const selectionMode = config.selectionMode ?? 'ALTERNATING';
  const rng = createSeededRng(config.seed ?? 42);

  let cueCounter = 0;
  let lastTorso: TorsoBox = FALLBACK_TORSO;
  let state: VirtualTargetState = {
    activeTarget: null,
    waitingForNextCue: false,
    nextCueAtMs: null,
    score: 0,
    combo: 0,
    maxCombo: 0,
    hits: 0,
    misses: 0,
    missLimit,
    gameOver: false,
    currentTtlMs: Math.max(minTtlMs, config.baseTtlMs),
    lastEvent: null,
  };

  function pickZone(): VirtualTargetZoneConfig {
    if (selectionMode === 'RANDOM') {
      const idx = Math.floor(rng() * zones.length);
      return zones[idx];
    }
    if (selectionMode === 'ALTERNATING') {
      const wantLeft = cueCounter % 2 === 0;
      const matching = zones.filter((z) => limbSide(z.limb) === (wantLeft ? 'LEFT' : 'RIGHT'));
      if (matching.length > 0) {
        return matching[Math.floor(cueCounter / 2) % matching.length];
      }
    }
    return zones[cueCounter % zones.length];
  }

  function spawnNext(timestampMs: number, torso?: TorsoBox | null): ActiveVirtualTarget | null {
    if (state.gameOver) return null;
    if (torso) lastTorso = torso;
    const zone = pickZone();
    const ttlMs = Math.max(minTtlMs, zone.ttlMs ?? state.currentTtlMs);
    const framePosition = torsoRelativeToFrame(zone.position, lastTorso);
    const target: ActiveVirtualTarget = {
      id: zone.id ?? `target-${cueCounter}`,
      cueIndex: cueCounter,
      limb: zone.limb,
      position: { ...zone.position },
      framePosition,
      radiusTorso: zone.radius,
      radiusNormalizedY: zone.radius * lastTorso.torsoLength,
      spawnedAtMs: timestampMs,
      expiresAtMs: timestampMs + ttlMs,
      ttlMs,
      remainingMs: ttlMs,
      progress: 1,
      hit: false,
    };
    cueCounter += 1;
    state = {
      ...state,
      activeTarget: target,
      waitingForNextCue: false,
      nextCueAtMs: null,
      lastEvent: 'SPAWN',
    };
    return target;
  }

  function tick(input: VirtualTargetTickInput): VirtualTargetState {
    const { timestampMs, landmarks, aspect } = input;
    if (landmarks && landmarks.length > 24) {
      const computed = computeTorsoBox(landmarks, aspect ?? lastTorso.aspect);
      if (computed) lastTorso = computed;
    }

    if (state.gameOver) return state;

    if (state.activeTarget) {
      const remainingMs = Math.max(0, state.activeTarget.expiresAtMs - timestampMs);
      if (remainingMs <= 0 && !state.activeTarget.hit) {
        const misses = state.misses + 1;
        const gameOver = misses >= missLimit;
        state = {
          ...state,
          activeTarget: null,
          misses,
          combo: 0,
          gameOver,
          waitingForNextCue: !gameOver,
          nextCueAtMs: gameOver ? null : timestampMs + interCueDelayMs,
          lastEvent: 'MISS',
        };
        return state;
      }

      const framePosition = torsoRelativeToFrame(state.activeTarget.position, lastTorso);
      state = {
        ...state,
        activeTarget: {
          ...state.activeTarget,
          framePosition,
          radiusNormalizedY: state.activeTarget.radiusTorso * lastTorso.torsoLength,
          remainingMs,
          progress: Math.max(0, Math.min(1, remainingMs / state.activeTarget.ttlMs)),
        },
      };
      return state;
    }

    if (state.waitingForNextCue && state.nextCueAtMs !== null && timestampMs >= state.nextCueAtMs) {
      spawnNext(timestampMs, lastTorso);
    } else if (!state.waitingForNextCue && state.nextCueAtMs === null && cueCounter === 0) {
      spawnNext(timestampMs, lastTorso);
    }

    return state;
  }

  function registerStrike(input: StrikeCheckInput): {
    outcome: TargetOutcome;
    state: VirtualTargetState;
  } {
    lastTorso = input.torso;
    if (state.gameOver || !state.activeTarget || state.activeTarget.hit) {
      return { outcome: 'NO_TARGET', state };
    }
    if (!input.isValidStrike) {
      return { outcome: 'OUT_OF_ZONE', state };
    }
    if (input.limb !== state.activeTarget.limb) {
      state = { ...state, lastEvent: 'WRONG_LIMB' };
      return { outcome: 'WRONG_LIMB', state };
    }

    const targetCenter = torsoRelativeToFrame(state.activeTarget.position, input.torso);
    const distTorso =
      aspectDistance(input.point, targetCenter, input.torso.aspect) / input.torso.torsoLength;

    if (distTorso > state.activeTarget.radiusTorso) {
      state = { ...state, lastEvent: 'OUT_OF_ZONE' };
      return { outcome: 'OUT_OF_ZONE', state };
    }

    const nextCombo = state.combo + 1;
    const earned = baseScore + (nextCombo - 1) * comboBonusPerStep;
    const nextTtl = Math.max(minTtlMs, Math.round(state.currentTtlMs * speedUpFactor));

    state = {
      ...state,
      activeTarget: null,
      score: state.score + earned,
      combo: nextCombo,
      maxCombo: Math.max(state.maxCombo, nextCombo),
      hits: state.hits + 1,
      currentTtlMs: nextTtl,
      waitingForNextCue: true,
      nextCueAtMs: input.timestampMs + interCueDelayMs,
      lastEvent: 'HIT',
    };
    return { outcome: 'HIT', state };
  }

  function reset(): void {
    cueCounter = 0;
    lastTorso = FALLBACK_TORSO;
    state = {
      activeTarget: null,
      waitingForNextCue: false,
      nextCueAtMs: null,
      score: 0,
      combo: 0,
      maxCombo: 0,
      hits: 0,
      misses: 0,
      missLimit,
      gameOver: false,
      currentTtlMs: Math.max(minTtlMs, config.baseTtlMs),
      lastEvent: null,
    };
  }

  return {
    tick,
    spawnNext,
    registerStrike,
    getState: () => state,
    reset,
  };
}
