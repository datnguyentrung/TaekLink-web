import {
  LOW_CONFIDENCE_LABEL,
  type PredictionResultPayload,
  type PredictionViewMode,
  type SmoothingConfig,
} from './types';

export interface TimelineChip {
  key: string;
  headName: string;
  label: string;
  startFrame: number;
  endFrame: number;
  startMs: number;
  endMs: number;
  confidence: number;
  isLowConfidence: boolean;
  isStale: boolean;
  isNone: boolean;
}

export interface WarmupRange {
  startFrame: number;
  endFrame: number;
  startMs: number;
  endMs: number;
}

export interface AlignmentOptions {
  /** Align sliding-window predictions back to video action center (compensates window + smoothing lag). */
  compensateDelay: boolean;
  /** Extra causal lag frames introduced by smoothing (e.g. debounce steps * stride). */
  smoothingExtraDelayFrames?: number;
}

/**
 * Estimate additional causal group delay (in frames) introduced by temporal smoothing for a head.
 */
export function estimateSmoothingDelayFrames(
  cfg: SmoothingConfig | undefined,
  headName: string,
  stride: number,
): number {
  if (!cfg) return 0;
  const h = cfg.heads[headName] ?? cfg.default;
  let delay = 0;
  if (h.debounceEnabled && h.debounceSteps > 1) {
    delay += (h.debounceSteps - 1) * stride;
  }
  if (h.emaEnabled && h.emaAlpha < 1) {
    // Group delay of first-order EMA: (1 - alpha) / alpha windows
    delay += Math.round(((1 - h.emaAlpha) / Math.max(0.1, h.emaAlpha)) * stride);
  }
  return delay;
}

/**
 * Compute the aligned frame index & timestamp for a prediction so it matches the visual video frame
 * instead of appearing delayed at `window_end_frame`.
 */
export function getAlignedPredictionPosition(
  pred: PredictionResultPayload,
  align?: AlignmentOptions,
): { frameIndex: number; timestampMs: number; shiftFrames: number } {
  if (!align?.compensateDelay || pred.status !== 'ok' || pred.window_start_frame === null) {
    return {
      frameIndex: pred.frame_index,
      timestampMs: pred.timestamp_ms,
      shiftFrames: 0,
    };
  }

  const halfWindow = Math.floor((pred.window_end_frame - pred.window_start_frame) / 2);
  const extra = Math.max(0, Math.round(align.smoothingExtraDelayFrames ?? 0));
  const totalShift = halfWindow + extra;

  const frameIndex = Math.max(0, pred.window_end_frame - totalShift);
  const windowSpanFrames = Math.max(1, pred.window_end_frame - pred.window_start_frame);
  const windowStartMs = pred.window_start_ms ?? 0;
  const msPerFrame = Math.max(0, pred.window_end_ms - windowStartMs) / windowSpanFrames;
  const timestampMs = Math.max(0, pred.window_end_ms - totalShift * msPerFrame);

  return { frameIndex, timestampMs, shiftFrames: totalShift };
}

/**
 * Binary search the prediction whose aligned timestamp best matches `targetMs`.
 * When `compensateDelay` is enabled, uses nearest aligned window center so labels stay in sync
 * with the video image during playback and frame stepping.
 */
export function findPredictionAtTime(
  predictions: readonly PredictionResultPayload[],
  targetMs: number,
  align?: AlignmentOptions,
): PredictionResultPayload | null {
  if (predictions.length === 0) return null;

  if (!align?.compensateDelay) {
    let lo = 0;
    let hi = predictions.length - 1;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (predictions[mid].timestamp_ms <= targetMs) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return predictions[best];
  }

  // With delay compensation: search among valid 'ok' predictions by aligned timestamp
  const okPreds = predictions.filter((p) => p.status === 'ok');
  if (okPreds.length === 0) {
    return predictions[predictions.length - 1];
  }

  let lo = 0;
  let hi = okPreds.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const pos = getAlignedPredictionPosition(okPreds[mid], align);
    if (pos.timestampMs <= targetMs) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  // Pick closer between `best` and `best + 1` for symmetric video-frame alignment
  if (best + 1 < okPreds.length) {
    const t0 = getAlignedPredictionPosition(okPreds[best], align).timestampMs;
    const t1 = getAlignedPredictionPosition(okPreds[best + 1], align).timestampMs;
    if (Math.abs(t1 - targetMs) < Math.abs(targetMs - t0)) {
      best = best + 1;
    }
  }
  return okPreds[best];
}

export function findWarmupRange(
  predictions: readonly PredictionResultPayload[],
  align?: AlignmentOptions,
): WarmupRange | null {
  // When delay compensation is active, the first aligned window covers back near frame 0
  if (align?.compensateDelay) {
    const firstOk = predictions.find((p) => p.status === 'ok' && p.window_start_frame !== null);
    if (firstOk) {
      const pos = getAlignedPredictionPosition(firstOk, align);
      if (pos.frameIndex <= 1) return null;
      return {
        startFrame: 0,
        endFrame: Math.max(0, pos.frameIndex - 1),
        startMs: 0,
        endMs: Math.max(0, pos.timestampMs),
      };
    }
  }

  let startFrame = Infinity;
  let endFrame = -1;
  let startMs = Infinity;
  let endMs = -1;

  for (const p of predictions) {
    if (p.status === 'warmup') {
      if (p.frame_index < startFrame) {
        startFrame = p.frame_index;
        startMs = p.timestamp_ms;
      }
      if (p.frame_index > endFrame) {
        endFrame = p.frame_index;
        endMs = p.timestamp_ms;
      }
    }
  }

  if (endFrame < 0) return null;
  return { startFrame, endFrame, startMs, endMs };
}

/**
 * Merge consecutive prediction windows with the same label into non-overlapping timeline chips
 * for STANCE / ARM / KICK tracks.
 */
export function buildTimelineChips(
  predictions: readonly PredictionResultPayload[],
  headName: string,
  viewMode: Exclude<PredictionViewMode, 'compare'>,
  align?: AlignmentOptions,
): TimelineChip[] {
  const chips: TimelineChip[] = [];
  const okPreds = predictions.filter((p) => p.status === 'ok' && p.heads?.[headName]);

  for (let i = 0; i < okPreds.length; i++) {
    const pred = okPreds[i];
    const pair = pred.heads![headName];

    const isSmoothed = viewMode === 'smoothed';
    const label = isSmoothed ? pair.smoothed.label : pair.raw.label;
    const confidence = isSmoothed ? pair.smoothed.confidence : pair.raw.confidence;
    const isLowConfidence = isSmoothed ? pair.smoothed.is_low_confidence : false;
    const isStale = isSmoothed ? pair.smoothed.is_stale : false;
    const isNone = !isLowConfidence && label === 'NONE';

    const pos = getAlignedPredictionPosition(pred, align);
    let covStart: number;
    let covEnd: number;

    if (align?.compensateDelay) {
      const prevPos = i > 0 ? getAlignedPredictionPosition(okPreds[i - 1], align) : null;
      const nextPos =
        i + 1 < okPreds.length ? getAlignedPredictionPosition(okPreds[i + 1], align) : null;
      covStart = prevPos ? Math.floor((prevPos.frameIndex + pos.frameIndex) / 2) + 1 : pos.frameIndex;
      covEnd = nextPos ? Math.floor((pos.frameIndex + nextPos.frameIndex) / 2) : pred.window_end_frame;
      if (covEnd < covStart) covEnd = covStart;
    } else {
      [covStart, covEnd] = pred.covered_frame_range;
    }

    const prev = chips[chips.length - 1];
    if (
      prev &&
      prev.label === label &&
      prev.isLowConfidence === isLowConfidence &&
      covStart <= prev.endFrame + 8
    ) {
      prev.endFrame = Math.max(prev.endFrame, covEnd);
      prev.endMs = Math.max(prev.endMs, pos.timestampMs);
      prev.confidence = Math.max(prev.confidence, confidence);
      prev.isStale = prev.isStale || isStale;
    } else {
      // Clamp start so adjacent chips never overlap
      const safeStart = prev ? Math.max(covStart, prev.endFrame + 1) : covStart;
      const safeEnd = Math.max(safeStart, covEnd);
      chips.push({
        key: `${headName}-${pred.window_index ?? safeStart}-${label}`,
        headName,
        label,
        startFrame: safeStart,
        endFrame: safeEnd,
        startMs: pos.timestampMs,
        endMs: pos.timestampMs,
        confidence,
        isLowConfidence,
        isStale,
        isNone,
      });
    }
  }

  return chips;
}

export function isLowConfidenceLabel(label: string): boolean {
  return label === LOW_CONFIDENCE_LABEL;
}
