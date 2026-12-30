export const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/**
 * O(log N) binary search returning the index of the last frame whose timestamp <= targetTimeMs.
 * Always clamps to [0, timestampsMs.length - 1] for non-empty arrays.
 */
export function findFrameIndexAtTime(timestampsMs: Float64Array | readonly number[], targetTimeMs: number): number {
  const len = timestampsMs.length;
  if (len === 0) return 0;
  if (targetTimeMs <= timestampsMs[0]) return 0;
  if (targetTimeMs >= timestampsMs[len - 1]) return len - 1;

  let lo = 0;
  let hi = len - 1;
  let best = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (timestampsMs[mid] <= targetTimeMs + 1e-6) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

export interface MediaTimeStep {
  mediaTimeMs: number;
  ended: boolean;
  wrapped: boolean;
}

/**
 * Drift-free media time calculation anchored against performance.now().
 * Avoids accumulating per-frame delta errors regardless of refresh rate or tab throttling.
 */
export function computeMediaTimeMs(
  anchorPerfMs: number,
  anchorMediaMs: number,
  nowPerfMs: number,
  playbackRate: number,
  startMs: number,
  endMs: number,
  loop: boolean,
): MediaTimeStep {
  const duration = Math.max(0, endMs - startMs);
  if (duration <= 0) {
    return { mediaTimeMs: startMs, ended: !loop, wrapped: false };
  }

  const elapsed = Math.max(0, nowPerfMs - anchorPerfMs) * playbackRate;
  const raw = anchorMediaMs + elapsed;

  if (raw < endMs) {
    return { mediaTimeMs: raw, ended: false, wrapped: false };
  }

  if (loop) {
    const offset = (raw - startMs) % duration;
    return { mediaTimeMs: startMs + offset, ended: false, wrapped: true };
  }

  return { mediaTimeMs: endMs, ended: true, wrapped: false };
}

/** Formats milliseconds into mm:ss.mmm for precise frame inspection. */
export function formatTimestampMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '00:00.000';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const millis = Math.floor(ms % 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}
