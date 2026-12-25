/**
 * Pipeline telemetry collector for Poomsae PA1 + PA7 benchmarking and diagnostics.
 * Tracks all 13 primary benchmark metrics plus diagnostic frame lifecycle counters.
 */

export type InferenceFrameStatus =
  | 'valid_pose'
  | 'inferred_no_pose'
  | 'low_visibility_invalid'
  | 'inference_failed';

export interface LatencyStats {
  count: number;
  minMs: number;
  maxMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}

export interface LongTaskStats {
  supported: boolean;
  count: number;
  totalMs: number;
  maxMs: number;
}

export interface TelemetrySnapshot {
  // Diagnostic frame lifecycle counters
  observedFrames: number;
  capturedFrames: number;
  encodedFrames: number;
  persistedFrames: number;
  decodedFrames: number;
  inferenceCompletedFrames: number;
  validPoseFrames: number;
  noPoseFrames: number;
  lowVisibilityFrames: number;
  failedFrames: number;
  sourceDroppedFrames: number;
  exactDropCount: boolean;
  overflowRejectedFrames: number;
  duplicateFrames: number;
  outOfOrderFrames: number;
  recoveredFrames: number;

  // Coverage & reconciliation (Metrics #1, #2)
  /** System coverage: inferenceCompleted / max(1, persisted || captured). */
  frameCoverageRate: number;
  /** End-to-end coverage: inferenceCompleted / max(1, observed). */
  endToEndCoverageRate: number;
  /** (validPose + noPose + lowVisibility + failed) / max(1, persisted || captured). */
  reconciliationMatchRate: number;

  // Throughput & queue pressure
  recordingDurationMs: number;
  effectiveCaptureFps: number;
  inferenceDurationMs: number;
  inferenceFps: number;
  currentBacklog: number;
  peakBacklog: number;

  // Inference latency & thermal drift (Metric #10)
  inferenceLatency: LatencyStats;
  first10sLatencyP95Ms: number | null;
  last10sLatencyP95Ms: number | null;
  /** last10sP95 / first10sP95; null when run duration is shorter than the thermal window. */
  thermalDriftRatio: number | null;
  /** True when thermalDriftRatio > 1.5 (50% latency degradation). */
  thermalDriftWarning: boolean;

  // Main thread blocking (Metric #12)
  longTasks: LongTaskStats;

  // Memory, storage & post-recording time (Metrics #11, #13)
  peakMemoryBytes: number | null;
  storageBytesWritten: number;
  storageWriteMs: number;
  storageThroughputMBps: number;
  processingTimeAfterRecordingMs: number | null;
  etaMeanAbsErrorRatio: number | null;

  // Replay sync (Metric #9)
  replaySyncMaxErrorMs: number | null;
}

export interface PipelineTelemetryOptions {
  /** Monotonic millisecond clock (defaults to performance.now()). */
  now?: () => number;
  /** Window duration in ms for first/last thermal drift P95 comparison (default: 10_000ms). */
  thermalWindowMs?: number;
}

interface TimestampedLatency {
  tMs: number;
  latencyMs: number;
}

/**
 * Compute percentile p in [0, 100] using linear interpolation on a sorted copy.
 * Returns 0 for an empty array.
 */
export function computePercentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const clampedP = Math.max(0, Math.min(100, p));
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const rank = (clampedP / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  const frac = rank - lo;
  return sorted[lo] + (sorted[hi] - sorted[lo]) * frac;
}

function defaultNow(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export class PipelineTelemetry {
  private readonly now: () => number;
  private readonly thermalWindowMs: number;

  private observedFrames = 0;
  private capturedFrames = 0;
  private encodedFrames = 0;
  private persistedFrames = 0;
  private decodedFrames = 0;
  private inferenceCompletedFrames = 0;
  private validPoseFrames = 0;
  private noPoseFrames = 0;
  private lowVisibilityFrames = 0;
  private failedFrames = 0;
  private sourceDroppedFrames = 0;
  private exactDropCount = false;
  private overflowRejectedFrames = 0;
  private duplicateFrames = 0;
  private outOfOrderFrames = 0;
  private recoveredFrames = 0;

  private currentBacklog = 0;
  private peakBacklog = 0;

  private recordingStartMs: number | null = null;
  private recordingStopMs: number | null = null;
  private analysisStartMs: number | null = null;
  private analysisEndMs: number | null = null;

  private latencySamples: TimestampedLatency[] = [];
  private latencySumMs = 0;
  private latencyMinMs = Infinity;
  private latencyMaxMs = 0;

  private longTaskSupported = false;
  private longTaskCount = 0;
  private longTaskTotalMs = 0;
  private longTaskMaxMs = 0;
  private longTaskObserver: PerformanceObserver | null = null;

  private peakMemoryBytes: number | null = null;
  private storageBytesWritten = 0;
  private storageWriteMs = 0;
  private etaErrorRatios: number[] = [];
  private replaySyncMaxErrorMs: number | null = null;

  constructor(opts: PipelineTelemetryOptions = {}) {
    this.now = opts.now ?? defaultNow;
    this.thermalWindowMs = opts.thermalWindowMs ?? 10_000;
  }

  markRecordingStart(tMs = this.now()): void {
    this.recordingStartMs = tMs;
  }

  markRecordingStop(tMs = this.now()): void {
    this.recordingStopMs = tMs;
  }

  markAnalysisStart(tMs = this.now()): void {
    this.analysisStartMs = tMs;
  }

  markAnalysisEnd(tMs = this.now()): void {
    this.analysisEndMs = tMs;
  }

  recordObserved(count = 1): void {
    if (count > 0) this.observedFrames += count;
  }

  recordCaptured(count = 1): void {
    if (count > 0) this.capturedFrames += count;
  }

  recordEncoded(count = 1): void {
    if (count > 0) this.encodedFrames += count;
  }

  recordPersisted(count = 1): void {
    if (count > 0) this.persistedFrames += count;
  }

  recordDecoded(count = 1): void {
    if (count > 0) this.decodedFrames += count;
  }

  recordInferenceResult(opts: {
    latencyMs: number;
    status: InferenceFrameStatus;
    timestampMs?: number;
  }): void {
    const tMs = opts.timestampMs ?? this.now();
    if (Number.isFinite(opts.latencyMs) && opts.latencyMs >= 0) {
      this.latencySamples.push({ tMs, latencyMs: opts.latencyMs });
      this.latencySumMs += opts.latencyMs;
      if (opts.latencyMs < this.latencyMinMs) this.latencyMinMs = opts.latencyMs;
      if (opts.latencyMs > this.latencyMaxMs) this.latencyMaxMs = opts.latencyMs;
    }

    switch (opts.status) {
      case 'valid_pose':
        this.inferenceCompletedFrames += 1;
        this.validPoseFrames += 1;
        break;
      case 'inferred_no_pose':
        this.inferenceCompletedFrames += 1;
        this.noPoseFrames += 1;
        break;
      case 'low_visibility_invalid':
        this.inferenceCompletedFrames += 1;
        this.lowVisibilityFrames += 1;
        break;
      case 'inference_failed':
        this.failedFrames += 1;
        break;
    }
  }

  recordFailed(count = 1): void {
    if (count > 0) this.failedFrames += count;
  }

  recordSourceDropped(count = 1, exact = false): void {
    if (count > 0) this.sourceDroppedFrames += count;
    if (exact) this.exactDropCount = true;
  }

  recordOverflowRejected(count = 1): void {
    if (count > 0) this.overflowRejectedFrames += count;
  }

  recordDuplicate(count = 1): void {
    if (count > 0) this.duplicateFrames += count;
  }

  recordOutOfOrder(count = 1): void {
    if (count > 0) this.outOfOrderFrames += count;
  }

  recordRecovered(count = 1): void {
    if (count > 0) this.recoveredFrames += count;
  }

  recordBacklog(current: number): void {
    const safe = Math.max(0, current);
    this.currentBacklog = safe;
    if (safe > this.peakBacklog) {
      this.peakBacklog = safe;
    }
  }

  recordStorageWrite(bytes: number, durationMs: number): void {
    if (bytes > 0) this.storageBytesWritten += bytes;
    if (durationMs > 0) this.storageWriteMs += durationMs;
  }

  recordMemorySample(bytes: number): void {
    if (!Number.isFinite(bytes) || bytes < 0) return;
    if (this.peakMemoryBytes === null || bytes > this.peakMemoryBytes) {
      this.peakMemoryBytes = bytes;
    }
  }

  recordLongTask(durationMs: number): void {
    if (!Number.isFinite(durationMs) || durationMs <= 0) return;
    this.longTaskCount += 1;
    this.longTaskTotalMs += durationMs;
    if (durationMs > this.longTaskMaxMs) {
      this.longTaskMaxMs = durationMs;
    }
  }

  recordEtaSample(estimatedRemainingSec: number, actualRemainingSec: number): void {
    if (!Number.isFinite(estimatedRemainingSec) || !Number.isFinite(actualRemainingSec) || actualRemainingSec <= 0) {
      return;
    }
    this.etaErrorRatios.push(Math.abs(estimatedRemainingSec - actualRemainingSec) / actualRemainingSec);
  }

  recordReplaySyncError(errorMs: number): void {
    if (!Number.isFinite(errorMs) || errorMs < 0) return;
    if (this.replaySyncMaxErrorMs === null || errorMs > this.replaySyncMaxErrorMs) {
      this.replaySyncMaxErrorMs = errorMs;
    }
  }

  /**
   * Attach a PerformanceObserver for 'longtask' entries when supported by the runtime.
   * Returns true if attached, false if unsupported (e.g. Safari iOS, Node/jsdom).
   */
  startLongTaskObserver(): boolean {
    if (this.longTaskObserver) return true;
    const PerfObserver = globalThis.PerformanceObserver;
    if (typeof PerfObserver !== 'function') {
      this.longTaskSupported = false;
      return false;
    }

    const supportedTypes = (PerfObserver as unknown as { supportedEntryTypes?: readonly string[] })
      .supportedEntryTypes;
    if (Array.isArray(supportedTypes) && !supportedTypes.includes('longtask')) {
      this.longTaskSupported = false;
      return false;
    }

    try {
      const observer = new PerfObserver((list) => {
        for (const entry of list.getEntries()) {
          this.recordLongTask(entry.duration);
        }
      });
      observer.observe({ type: 'longtask', buffered: true });
      this.longTaskObserver = observer;
      this.longTaskSupported = true;
      return true;
    } catch {
      this.longTaskSupported = false;
      this.longTaskObserver = null;
      return false;
    }
  }

  stopLongTaskObserver(): void {
    if (this.longTaskObserver) {
      try {
        this.longTaskObserver.disconnect();
      } catch {
        // Ignore observer disconnect errors.
      }
      this.longTaskObserver = null;
    }
  }

  reset(): void {
    this.stopLongTaskObserver();
    this.observedFrames = 0;
    this.capturedFrames = 0;
    this.encodedFrames = 0;
    this.persistedFrames = 0;
    this.decodedFrames = 0;
    this.inferenceCompletedFrames = 0;
    this.validPoseFrames = 0;
    this.noPoseFrames = 0;
    this.lowVisibilityFrames = 0;
    this.failedFrames = 0;
    this.sourceDroppedFrames = 0;
    this.exactDropCount = false;
    this.overflowRejectedFrames = 0;
    this.duplicateFrames = 0;
    this.outOfOrderFrames = 0;
    this.recoveredFrames = 0;
    this.currentBacklog = 0;
    this.peakBacklog = 0;
    this.recordingStartMs = null;
    this.recordingStopMs = null;
    this.analysisStartMs = null;
    this.analysisEndMs = null;
    this.latencySamples = [];
    this.latencySumMs = 0;
    this.latencyMinMs = Infinity;
    this.latencyMaxMs = 0;
    this.longTaskCount = 0;
    this.longTaskTotalMs = 0;
    this.longTaskMaxMs = 0;
    this.peakMemoryBytes = null;
    this.storageBytesWritten = 0;
    this.storageWriteMs = 0;
    this.etaErrorRatios = [];
    this.replaySyncMaxErrorMs = null;
  }

  snapshot(): TelemetrySnapshot {
    const nowMs = this.now();
    const systemDenominator = this.persistedFrames > 0 ? this.persistedFrames : this.capturedFrames;
    const frameCoverageRate =
      systemDenominator > 0 ? this.inferenceCompletedFrames / systemDenominator : 0;
    const endToEndCoverageRate =
      this.observedFrames > 0 ? this.inferenceCompletedFrames / this.observedFrames : 0;
    const accountedFrames =
      this.validPoseFrames + this.noPoseFrames + this.lowVisibilityFrames + this.failedFrames;
    const reconciliationMatchRate =
      systemDenominator > 0 ? accountedFrames / systemDenominator : 0;

    const recordingDurationMs =
      this.recordingStartMs !== null
        ? Math.max(0, (this.recordingStopMs ?? nowMs) - this.recordingStartMs)
        : 0;
    const effectiveCaptureFps =
      recordingDurationMs > 0 ? (this.capturedFrames * 1000) / recordingDurationMs : 0;

    const analysisStart =
      this.analysisStartMs ??
      (this.latencySamples.length > 0 ? this.latencySamples[0].tMs : null);
    const analysisEnd =
      this.analysisEndMs ??
      (this.latencySamples.length > 0
        ? this.latencySamples[this.latencySamples.length - 1].tMs
        : null);
    const inferenceDurationMs =
      analysisStart !== null && analysisEnd !== null ? Math.max(0, analysisEnd - analysisStart) : 0;
    const inferenceFps =
      inferenceDurationMs > 0
        ? (this.inferenceCompletedFrames * 1000) / inferenceDurationMs
        : this.latencySumMs > 0
          ? (this.inferenceCompletedFrames * 1000) / this.latencySumMs
          : 0;

    const latencies = this.latencySamples.map((s) => s.latencyMs);
    const inferenceLatency: LatencyStats = {
      count: latencies.length,
      minMs: latencies.length > 0 ? this.latencyMinMs : 0,
      maxMs: latencies.length > 0 ? this.latencyMaxMs : 0,
      meanMs: latencies.length > 0 ? this.latencySumMs / latencies.length : 0,
      p50Ms: computePercentile(latencies, 50),
      p95Ms: computePercentile(latencies, 95),
      p99Ms: computePercentile(latencies, 99),
    };

    let first10sLatencyP95Ms: number | null = null;
    let last10sLatencyP95Ms: number | null = null;
    let thermalDriftRatio: number | null = null;

    if (this.latencySamples.length >= 2) {
      const tFirst = this.latencySamples[0].tMs;
      const tLast = this.latencySamples[this.latencySamples.length - 1].tMs;
      if (tLast - tFirst >= this.thermalWindowMs) {
        const firstWindow = this.latencySamples
          .filter((s) => s.tMs < tFirst + this.thermalWindowMs)
          .map((s) => s.latencyMs);
        const lastWindow = this.latencySamples
          .filter((s) => s.tMs > tLast - this.thermalWindowMs)
          .map((s) => s.latencyMs);

        if (firstWindow.length > 0 && lastWindow.length > 0) {
          first10sLatencyP95Ms = computePercentile(firstWindow, 95);
          last10sLatencyP95Ms = computePercentile(lastWindow, 95);
          if (first10sLatencyP95Ms > 0) {
            thermalDriftRatio = last10sLatencyP95Ms / first10sLatencyP95Ms;
          }
        }
      }
    }

    const storageThroughputMBps =
      this.storageWriteMs > 0
        ? this.storageBytesWritten / (1024 * 1024) / (this.storageWriteMs / 1000)
        : 0;

    const processingTimeAfterRecordingMs =
      this.recordingStopMs !== null && this.analysisEndMs !== null
        ? Math.max(0, this.analysisEndMs - this.recordingStopMs)
        : null;

    const etaMeanAbsErrorRatio =
      this.etaErrorRatios.length > 0
        ? this.etaErrorRatios.reduce((acc, v) => acc + v, 0) / this.etaErrorRatios.length
        : null;

    return {
      observedFrames: this.observedFrames,
      capturedFrames: this.capturedFrames,
      encodedFrames: this.encodedFrames,
      persistedFrames: this.persistedFrames,
      decodedFrames: this.decodedFrames,
      inferenceCompletedFrames: this.inferenceCompletedFrames,
      validPoseFrames: this.validPoseFrames,
      noPoseFrames: this.noPoseFrames,
      lowVisibilityFrames: this.lowVisibilityFrames,
      failedFrames: this.failedFrames,
      sourceDroppedFrames: this.sourceDroppedFrames,
      exactDropCount: this.exactDropCount,
      overflowRejectedFrames: this.overflowRejectedFrames,
      duplicateFrames: this.duplicateFrames,
      outOfOrderFrames: this.outOfOrderFrames,
      recoveredFrames: this.recoveredFrames,
      frameCoverageRate,
      endToEndCoverageRate,
      reconciliationMatchRate,
      recordingDurationMs,
      effectiveCaptureFps,
      inferenceDurationMs,
      inferenceFps,
      currentBacklog: this.currentBacklog,
      peakBacklog: this.peakBacklog,
      inferenceLatency,
      first10sLatencyP95Ms,
      last10sLatencyP95Ms,
      thermalDriftRatio,
      thermalDriftWarning: thermalDriftRatio !== null && thermalDriftRatio > 1.5,
      longTasks: {
        supported: this.longTaskSupported,
        count: this.longTaskCount,
        totalMs: this.longTaskTotalMs,
        maxMs: this.longTaskMaxMs,
      },
      peakMemoryBytes: this.peakMemoryBytes,
      storageBytesWritten: this.storageBytesWritten,
      storageWriteMs: this.storageWriteMs,
      storageThroughputMBps,
      processingTimeAfterRecordingMs,
      etaMeanAbsErrorRatio,
      replaySyncMaxErrorMs: this.replaySyncMaxErrorMs,
    };
  }
}
