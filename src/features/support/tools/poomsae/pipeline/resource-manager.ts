export interface ResourceProbeInput {
  /** Logical CPU cores (`navigator.hardwareConcurrency`). */
  hwConcurrency?: number;
  /** Approximate device RAM in GiB (`navigator.deviceMemory`). */
  deviceMemoryGb?: number;
  /** Thermal drift ratio from `detectThermalDrift` (`lateP95 / earlyP95`, baseline = 1.0). */
  thermalDrift?: number;
}

export interface IndependentPoolConfig {
  /** Bounded offline decoder look-ahead window in frames (strictly clamped to 4..8). */
  decoderWindowSize: number;
  /** Independent stateless worker count for frame preprocessing / CameraTracker. */
  preprocessWorkers: number;
  /** Independent stateless worker count for Poomsae scoring & post-processing. */
  scoringWorkers: number;
  /**
   * HARD INVARIANT: Always 1.
   * MediaPipe PoseLandmarker runs in Sequential Stateful `VIDEO` mode; splitting frames
   * across multiple pose workers would break temporal ROI tracking and landmark consistency.
   */
  readonly poseWorkers: 1;
  /** True when thermal throttling (drift > 1.5x) was detected. */
  thermalThrottled: boolean;
  /** True when memory, core count, or thermal constraints force conservative sizing. */
  constrained: boolean;
}

export const THERMAL_DRIFT_WARN_THRESHOLD = 1.5;

/**
 * Dynamically size the bounded decoder window (4..8) and independent stateless worker pools
 * (`preprocessWorkers`, `scoringWorkers`) while strictly enforcing `poseWorkers: 1`.
 */
export function computeIndependentPoolConfig(input: ResourceProbeInput = {}): IndependentPoolConfig {
  const hwConcurrency =
    typeof input.hwConcurrency === 'number' && Number.isFinite(input.hwConcurrency) && input.hwConcurrency > 0
      ? Math.floor(input.hwConcurrency)
      : 4;
  const deviceMemoryGb =
    typeof input.deviceMemoryGb === 'number' && Number.isFinite(input.deviceMemoryGb) && input.deviceMemoryGb > 0
      ? input.deviceMemoryGb
      : 4;
  const thermalDrift =
    typeof input.thermalDrift === 'number' && Number.isFinite(input.thermalDrift) && input.thermalDrift > 0
      ? input.thermalDrift
      : 1.0;

  const thermalThrottled = thermalDrift > THERMAL_DRIFT_WARN_THRESHOLD;
  const constrained = deviceMemoryGb <= 4 || hwConcurrency <= 2 || thermalThrottled;

  let decoderWindowSize: number;
  if (constrained) {
    decoderWindowSize = 4;
  } else if (thermalDrift > 1.25 || deviceMemoryGb < 8 || hwConcurrency < 6) {
    decoderWindowSize = 6;
  } else {
    decoderWindowSize = 8;
  }
  // Enforce 4..8 bounds defensively
  decoderWindowSize = Math.min(8, Math.max(4, decoderWindowSize));

  const preprocessWorkers = constrained ? 1 : Math.min(2, Math.max(1, Math.floor(hwConcurrency / 4)));
  const scoringWorkers = 1;

  return {
    decoderWindowSize,
    preprocessWorkers,
    scoringWorkers,
    poseWorkers: 1,
    thermalThrottled,
    constrained,
  };
}

function percentile95(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[Math.max(0, idx)];
}

/**
 * Estimate thermal throttling drift as the sliding P95 latency ratio (`lateP95 / earlyP95`).
 * - Returns `1.0` when there are fewer than 2 valid samples.
 * - Values > 1.5 indicate significant thermal throttling (50%+ tail latency degradation).
 */
export function detectThermalDrift(latenciesMs: readonly number[]): number {
  const valid = latenciesMs.filter((v) => Number.isFinite(v) && v >= 0);
  if (valid.length < 2) return 1;

  const windowSize =
    valid.length < 20
      ? Math.max(1, Math.floor(valid.length / 2))
      : Math.min(60, Math.max(5, Math.floor(valid.length * 0.25)));

  const earlyWindow = valid.slice(0, windowSize);
  const lateWindow = valid.slice(valid.length - windowSize);

  const earlyP95 = percentile95(earlyWindow);
  const lateP95 = percentile95(lateWindow);

  if (earlyP95 <= 0) {
    return lateP95 > 0 ? Infinity : 1;
  }
  return lateP95 / earlyP95;
}
