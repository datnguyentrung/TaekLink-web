import type {
  ChallengeConfig,
  ChallengeModeId,
  MotionEvent,
  MotionEventsSummary,
} from '../contracts/v7-mission.contracts';

export type ChallengeStatus = 'IDLE' | 'ACTIVE' | 'PASSED' | 'FAILED';

export type CueSide = 'LEFT' | 'RIGHT' | 'ANY';

export type CueLifecycleState = 'IDLE' | 'WAITING_INTER_CUE' | 'CUE_OPEN' | 'CLOSED';

export type ChallengeFeedback =
  | 'HIT'
  | 'WRONG_SIDE'
  | 'OUT_OF_ZONE'
  | 'FALSE_START'
  | 'TIMEOUT'
  | 'MISS'
  | 'INVALID'
  | 'UNSCORABLE'
  | 'DUPLICATE_IGNORED';

export interface ActiveCue {
  cueIndex: number;
  side: CueSide;
  openedAtMs: number;
  expiresAtMs: number;
  windowMs: number;
  hit: boolean;
}

export interface ChallengeSnapshot {
  mode: ChallengeModeId;
  status: ChallengeStatus;
  passed: boolean;
  finishReason: string | null;
  validCount: number;
  missCount: number;
  invalidCount: number;
  unscorableCount: number;
  combo: number;
  maxCombo: number;
  qualityFactor: number;
  avgLatencyMs?: number;
  elapsedMs: number;
  remainingMs: number;
  expectedSide: CueSide;
  cueState: CueLifecycleState;
  currentCue: ActiveCue | null;
  currentCueWindowMs: number;
  lastFeedback: ChallengeFeedback | null;
  eventsSummary: MotionEventsSummary;
}

export interface ChallengeStepResult {
  accepted: boolean;
  feedback: ChallengeFeedback;
  snapshot: ChallengeSnapshot;
}

export interface ChallengeEngineOptions {
  /** Optional deterministic RNG in [0, 1) for RANDOM_CUE testing. */
  rng?: () => number;
  /** Whether to start immediately at t=0 on creation (default: true). */
  autoStart?: boolean;
  /** Initial timestamp in ms when autoStart is true (default: 0). */
  initialTimestampMs?: number;
}

export interface ChallengeEngine {
  readonly config: ChallengeConfig;
  start(startTimestampMs?: number): ChallengeSnapshot;
  tick(timestampMs: number): ChallengeSnapshot;
  pushEvent(event: MotionEvent, currentTimestampMs?: number): ChallengeStepResult;
  pushEvents(events: readonly MotionEvent[], currentTimestampMs?: number): ChallengeSnapshot;
  getSnapshot(): ChallengeSnapshot;
  getEventsSummary(): MotionEventsSummary;
}

const DEFAULT_FALLBACK_CUE_WINDOW_MS = 1800;
const DEFAULT_FALLBACK_INTER_CUE_DELAY_MS = 500;
const DEFAULT_FALLBACK_CADENCE_BPM = 90;
const SPEED_UP_DECAY_FACTOR = 0.92;
const SPEED_UP_MIN_WINDOW_RATIO = 0.4;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function isCueDrivenMode(config: ChallengeConfig): boolean {
  if (config.mode === 'RANDOM_REFLEX' || config.mode === 'RHYTHM' || config.mode === 'SPEED_UP') {
    return true;
  }
  if (config.mode === 'SURVIVAL' && (config.cueWindowMs !== undefined || config.sidePolicy === 'RANDOM_CUE')) {
    return true;
  }
  return config.sidePolicy === 'RANDOM_CUE' && config.cueWindowMs !== undefined;
}

export function createChallengeEngine(
  config: ChallengeConfig,
  options: ChallengeEngineOptions = {}
): ChallengeEngine {
  const rng = options.rng ?? Math.random;
  const maxDurationMs = Math.max(0, config.maxDurationSec * 1000);
  const missLimit =
    config.missLimit !== undefined
      ? config.missLimit
      : config.mode === 'SURVIVAL'
        ? 3
        : undefined;
  const comboGoal = config.comboTarget ?? config.targetCount;
  const cueDriven = isCueDrivenMode(config);

  const baseCueWindowMs = Math.max(
    100,
    config.cueWindowMs ??
      (config.mode === 'RHYTHM'
        ? Math.min(
            DEFAULT_FALLBACK_CUE_WINDOW_MS,
            Math.round(60000 / Math.max(20, config.cadenceBpm ?? DEFAULT_FALLBACK_CADENCE_BPM))
          )
        : DEFAULT_FALLBACK_CUE_WINDOW_MS)
  );
  const interCueDelayMs = Math.max(0, config.interCueDelayMs ?? DEFAULT_FALLBACK_INTER_CUE_DELAY_MS);
  const beatIntervalMs =
    config.mode === 'RHYTHM'
      ? Math.max(150, Math.round(60000 / Math.max(20, config.cadenceBpm ?? DEFAULT_FALLBACK_CADENCE_BPM)))
      : 0;

  let status: ChallengeStatus = 'IDLE';
  let finishReason: string | null = null;
  let startMs = 0;
  let lastTimestampMs = 0;

  let validCount = 0;
  let missCount = 0;
  let invalidCount = 0;
  let unscorableCount = 0;
  let totalProcessedEvents = 0;
  let combo = 0;
  let maxCombo = 0;
  let qualitySum = 0;
  let latencySum = 0;
  let latencyCount = 0;

  let lastHitTimestampMs: number | null = null;
  const seenEventIndices = new Set<number>();

  let expectedSide: CueSide = config.sidePolicy === 'ALTERNATING' ? 'LEFT' : 'ANY';
  let cueState: CueLifecycleState = 'IDLE';
  let currentCue: ActiveCue | null = null;
  let currentCueWindowMs = baseCueWindowMs;
  let nextCueAtMs = 0;
  let cueCounter = 0;
  let lastFeedback: ChallengeFeedback | null = null;

  function pickCueSide(): CueSide {
    if (config.sidePolicy === 'RANDOM_CUE' || config.mode === 'RANDOM_REFLEX') {
      if (config.sidePolicy === 'ALTERNATING') {
        return cueCounter % 2 === 0 ? 'LEFT' : 'RIGHT';
      }
      return rng() < 0.5 ? 'LEFT' : 'RIGHT';
    }
    if (config.sidePolicy === 'ALTERNATING') {
      return cueCounter % 2 === 0 ? 'LEFT' : 'RIGHT';
    }
    return 'ANY';
  }

  function openCue(atMs: number): void {
    const windowMs =
      config.mode === 'RHYTHM'
        ? Math.min(currentCueWindowMs, beatIntervalMs)
        : currentCueWindowMs;
    const side = pickCueSide();
    cueCounter += 1;
    currentCue = {
      cueIndex: cueCounter,
      side,
      openedAtMs: atMs,
      expiresAtMs: atMs + windowMs,
      windowMs,
      hit: false,
    };
    expectedSide = side;
    cueState = 'CUE_OPEN';
  }

  function scheduleNextCue(fromMs: number): void {
    currentCue = null;
    if (config.mode === 'RHYTHM') {
      const nextBeatIndex = Math.max(cueCounter, Math.floor((fromMs - startMs) / beatIntervalMs) + 1);
      nextCueAtMs = startMs + nextBeatIndex * beatIntervalMs;
    } else {
      nextCueAtMs = fromMs + interCueDelayMs;
    }
    cueState = 'WAITING_INTER_CUE';
  }

  function finishSession(passed: boolean, reason: string): void {
    if (status === 'PASSED' || status === 'FAILED') return;
    status = passed ? 'PASSED' : 'FAILED';
    finishReason = reason;
    cueState = 'CLOSED';
    currentCue = null;
  }

  function recordMiss(reason: string): void {
    missCount += 1;
    combo = 0;
    totalProcessedEvents += 1;
    lastFeedback = reason === 'FALSE_START' ? 'FALSE_START' : reason === 'TIMEOUT' ? 'TIMEOUT' : 'MISS';
    if (missLimit !== undefined && missCount >= missLimit) {
      finishSession(false, 'MISS_LIMIT_REACHED');
    }
  }

  function checkImmediateWin(): boolean {
    if (status !== 'ACTIVE') return false;

    if (config.mode === 'COMBO') {
      if (maxCombo >= comboGoal) {
        finishSession(true, 'COMBO_TARGET_MET');
        return true;
      }
      return false;
    }

    if (config.mode === 'TIME') {
      // TIME mode runs until maxDurationSec expires, then evaluates validCount >= targetCount.
      return false;
    }

    if (config.targetCount > 0 && validCount >= config.targetCount) {
      finishSession(true, 'TARGET_MET');
      return true;
    }
    return false;
  }

  function advanceCuesTo(timestampMs: number): void {
    if (!cueDriven || status !== 'ACTIVE') return;

    // Guard against huge timestamp jumps in tests by capping iterations per tick.
    let guard = 0;
    while (status === 'ACTIVE' && guard < 1000) {
      guard += 1;
      if (cueState === 'CUE_OPEN' && currentCue) {
        if (timestampMs > currentCue.expiresAtMs) {
          const expiredAt = currentCue.expiresAtMs;
          if (!currentCue.hit) {
            recordMiss('TIMEOUT');
            if (status !== 'ACTIVE') break;
          }
          scheduleNextCue(expiredAt);
          continue;
        }
        break;
      }

      if (cueState === 'WAITING_INTER_CUE') {
        if (timestampMs >= nextCueAtMs) {
          const openAt = nextCueAtMs;
          openCue(openAt);
          continue;
        }
        break;
      }

      break;
    }
  }

  function start(startTimestampMs = 0): ChallengeSnapshot {
    status = 'ACTIVE';
    finishReason = null;
    startMs = startTimestampMs;
    lastTimestampMs = startTimestampMs;

    validCount = 0;
    missCount = 0;
    invalidCount = 0;
    unscorableCount = 0;
    totalProcessedEvents = 0;
    combo = 0;
    maxCombo = 0;
    qualitySum = 0;
    latencySum = 0;
    latencyCount = 0;

    lastHitTimestampMs = null;
    seenEventIndices.clear();
    lastFeedback = null;
    cueCounter = 0;
    currentCueWindowMs = baseCueWindowMs;

    if (cueDriven) {
      if (config.mode === 'RHYTHM') {
        openCue(startTimestampMs);
      } else if (interCueDelayMs === 0) {
        openCue(startTimestampMs);
      } else {
        scheduleNextCue(startTimestampMs);
      }
    } else {
      cueState = 'IDLE';
      currentCue = null;
      expectedSide = config.sidePolicy === 'ALTERNATING' ? 'LEFT' : 'ANY';
    }

    return getSnapshot();
  }

  function tick(timestampMs: number): ChallengeSnapshot {
    if (status === 'IDLE') {
      start(timestampMs);
    }
    if (status !== 'ACTIVE') {
      return getSnapshot();
    }

    const monotonicTs = Math.max(lastTimestampMs, timestampMs);
    lastTimestampMs = monotonicTs;

    const sessionEndMs = startMs + maxDurationMs;
    const effectiveTs = Math.min(monotonicTs, sessionEndMs);

    advanceCuesTo(effectiveTs);

    if (status === 'ACTIVE' && maxDurationMs > 0 && monotonicTs >= sessionEndMs) {
      if (config.mode === 'SURVIVAL') {
        const passed = missLimit === undefined || missCount < missLimit;
        finishSession(passed, passed ? 'SURVIVAL_TIME_COMPLETE' : 'MISS_LIMIT_REACHED');
      } else if (config.mode === 'COMBO') {
        const passed = maxCombo >= comboGoal;
        finishSession(passed, passed ? 'COMBO_TARGET_MET' : 'TIME_UP');
      } else {
        const passed = validCount >= config.targetCount;
        finishSession(passed, passed ? 'TARGET_MET' : 'TIME_UP');
      }
    }

    return getSnapshot();
  }

  function pushEvent(event: MotionEvent, currentTimestampMs?: number): ChallengeStepResult {
    const stepTs = Math.max(lastTimestampMs, currentTimestampMs ?? event.timestampMs);

    if (status === 'IDLE') {
      start(Math.min(event.timestampMs, stepTs));
    }

    if (status !== 'ACTIVE') {
      return {
        accepted: false,
        feedback: lastFeedback ?? 'INVALID',
        snapshot: getSnapshot(),
      };
    }

    if (seenEventIndices.has(event.eventIndex)) {
      lastFeedback = 'DUPLICATE_IGNORED';
      return {
        accepted: false,
        feedback: 'DUPLICATE_IGNORED',
        snapshot: getSnapshot(),
      };
    }
    seenEventIndices.add(event.eventIndex);

    // Advance cues/time up to event timestamp first.
    tick(event.timestampMs);
    if (status !== 'ACTIVE') {
      return {
        accepted: false,
        feedback: lastFeedback ?? 'TIMEOUT',
        snapshot: getSnapshot(),
      };
    }

    // UNSCORABLE (tracking loss) never counts as MISS and never breaks combo.
    if (event.outcome === 'UNSCORABLE') {
      unscorableCount += 1;
      totalProcessedEvents += 1;
      lastFeedback = 'UNSCORABLE';
      return {
        accepted: false,
        feedback: 'UNSCORABLE',
        snapshot: getSnapshot(),
      };
    }

    // Held-peak or explicit duplicate rep guard.
    if (
      event.reason === 'HELD_PEAK' ||
      event.reason === 'DUPLICATE_REP' ||
      event.outcome === 'INVALID'
    ) {
      if (event.reason === 'HELD_PEAK' || event.reason === 'DUPLICATE_REP') {
        lastFeedback = 'DUPLICATE_IGNORED';
        return {
          accepted: false,
          feedback: 'DUPLICATE_IGNORED',
          snapshot: getSnapshot(),
        };
      }
      invalidCount += 1;
      totalProcessedEvents += 1;
      lastFeedback = 'INVALID';
      return {
        accepted: false,
        feedback: 'INVALID',
        snapshot: getSnapshot(),
      };
    }

    if (event.outcome === 'MISS') {
      recordMiss(event.reason ?? 'MISS');
      return {
        accepted: false,
        feedback: lastFeedback ?? 'MISS',
        snapshot: getSnapshot(),
      };
    }

    // event.outcome === 'HIT'
    // 1. False-start check: acting before cue opens in a cue-driven mode.
    if (cueDriven && cueState === 'WAITING_INTER_CUE') {
      recordMiss('FALSE_START');
      if (status === 'ACTIVE') {
        // Re-schedule next cue cleanly from this false-start timestamp.
        scheduleNextCue(event.timestampMs);
      }
      return {
        accepted: false,
        feedback: 'FALSE_START',
        snapshot: getSnapshot(),
      };
    }

    // 2. Strictly max 1 hit per cue/rep; prevent held-peak or same-timestamp double-count.
    if (cueDriven && cueState === 'CUE_OPEN' && currentCue?.hit) {
      lastFeedback = 'DUPLICATE_IGNORED';
      return {
        accepted: false,
        feedback: 'DUPLICATE_IGNORED',
        snapshot: getSnapshot(),
      };
    }
    if (lastHitTimestampMs !== null && event.timestampMs <= lastHitTimestampMs) {
      lastFeedback = 'DUPLICATE_IGNORED';
      return {
        accepted: false,
        feedback: 'DUPLICATE_IGNORED',
        snapshot: getSnapshot(),
      };
    }

    // 3. Side policy check: wrong side = 0 points (not immediate MISS while cue window open).
    if (expectedSide !== 'ANY' && event.side !== 'BOTH' && event.side !== expectedSide) {
      totalProcessedEvents += 1;
      invalidCount += 1;
      lastFeedback = 'WRONG_SIDE';
      return {
        accepted: false,
        feedback: 'WRONG_SIDE',
        snapshot: getSnapshot(),
      };
    }

    // 4. Target zone / precision check: out-of-zone = 0 points (not immediate MISS while cue window open).
    const quality = clamp01(event.qualityScore);
    if (config.targetZone !== undefined && quality < config.targetZone) {
      totalProcessedEvents += 1;
      invalidCount += 1;
      lastFeedback = 'OUT_OF_ZONE';
      return {
        accepted: false,
        feedback: 'OUT_OF_ZONE',
        snapshot: getSnapshot(),
      };
    }

    // 5. Valid HIT!
    validCount += 1;
    combo += 1;
    if (combo > maxCombo) maxCombo = combo;
    totalProcessedEvents += 1;
    qualitySum += quality;
    lastHitTimestampMs = event.timestampMs;

    const signalToHitLatency =
      cueDriven && currentCue
        ? Math.max(0, event.timestampMs - currentCue.openedAtMs)
        : event.latencyMs !== undefined && Number.isFinite(event.latencyMs) && event.latencyMs >= 0
          ? event.latencyMs
          : undefined;

    if (signalToHitLatency !== undefined) {
      latencySum += signalToHitLatency;
      latencyCount += 1;
    }

    lastFeedback = 'HIT';

    if (cueDriven && currentCue) {
      currentCue.hit = true;
      if (config.mode === 'SPEED_UP') {
        const minWindow = Math.max(250, Math.round(baseCueWindowMs * SPEED_UP_MIN_WINDOW_RATIO));
        currentCueWindowMs = Math.max(minWindow, Math.round(currentCueWindowMs * SPEED_UP_DECAY_FACTOR));
      }
      if (!checkImmediateWin()) {
        if (config.mode !== 'RHYTHM' && interCueDelayMs === 0) {
          openCue(event.timestampMs);
        } else {
          scheduleNextCue(event.timestampMs);
        }
      }
    } else {
      if (config.sidePolicy === 'ALTERNATING') {
        expectedSide = expectedSide === 'LEFT' ? 'RIGHT' : 'LEFT';
      }
      checkImmediateWin();
    }

    return {
      accepted: true,
      feedback: 'HIT',
      snapshot: getSnapshot(),
    };
  }

  function pushEvents(events: readonly MotionEvent[], currentTimestampMs?: number): ChallengeSnapshot {
    for (const event of events) {
      pushEvent(event);
    }
    if (currentTimestampMs !== undefined) {
      tick(currentTimestampMs);
    }
    return getSnapshot();
  }

  function getEventsSummary(): MotionEventsSummary {
    const avgQualityScore = validCount > 0 ? clamp01(qualitySum / validCount) : 0;
    const avgLatencyMs = latencyCount > 0 ? Math.round(latencySum / latencyCount) : undefined;
    return {
      totalEvents: totalProcessedEvents,
      hitCount: validCount,
      missCount,
      invalidCount,
      unscorableCount,
      avgQualityScore,
      avgLatencyMs,
    };
  }

  function getSnapshot(): ChallengeSnapshot {
    const elapsedMs = status === 'IDLE' ? 0 : Math.max(0, lastTimestampMs - startMs);
    const remainingMs = Math.max(0, maxDurationMs - elapsedMs);
    const summary = getEventsSummary();
    return {
      mode: config.mode,
      status,
      passed: status === 'PASSED',
      finishReason,
      validCount,
      missCount,
      invalidCount,
      unscorableCount,
      combo,
      maxCombo,
      qualityFactor: summary.avgQualityScore,
      avgLatencyMs: summary.avgLatencyMs,
      elapsedMs,
      remainingMs,
      expectedSide,
      cueState,
      currentCue: currentCue ? { ...currentCue } : null,
      currentCueWindowMs,
      lastFeedback,
      eventsSummary: summary,
    };
  }

  if (options.autoStart !== false) {
    start(options.initialTimestampMs ?? 0);
  }

  return {
    config,
    start,
    tick,
    pushEvent,
    pushEvents,
    getSnapshot,
    getEventsSummary,
  };
}
