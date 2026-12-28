import type { CutSegment } from '../types';
import { generateSequenceId, generateVideoId } from './id-generator';

export const MIN_SEGMENT_DURATION_SEC = 0.1;

function roundTime(sec: number): number {
  return Math.round(sec * 1000) / 1000;
}

export function addCutMarker(markers: readonly number[], timeSec: number, durationSec: number): number[] {
  if (!Number.isFinite(durationSec) || durationSec <= MIN_SEGMENT_DURATION_SEC * 2) {
    return [...markers];
  }
  const clamped = roundTime(
    Math.min(durationSec - MIN_SEGMENT_DURATION_SEC, Math.max(MIN_SEGMENT_DURATION_SEC, timeSec)),
  );
  const tooClose = markers.some((m) => Math.abs(m - clamped) < MIN_SEGMENT_DURATION_SEC);
  if (tooClose) {
    return [...markers];
  }
  return [...markers, clamped].sort((a, b) => a - b);
}

export function removeCutMarker(markers: readonly number[], markerIndex: number): number[] {
  if (markerIndex < 0 || markerIndex >= markers.length) {
    return [...markers];
  }
  return markers.filter((_, i) => i !== markerIndex);
}

export function moveCutMarker(
  markers: readonly number[],
  markerIndex: number,
  newTimeSec: number,
  durationSec: number,
): number[] {
  if (markerIndex < 0 || markerIndex >= markers.length || !Number.isFinite(durationSec)) {
    return [...markers];
  }
  const minBound =
    markerIndex === 0 ? MIN_SEGMENT_DURATION_SEC : markers[markerIndex - 1] + MIN_SEGMENT_DURATION_SEC;
  const maxBound =
    markerIndex === markers.length - 1
      ? durationSec - MIN_SEGMENT_DURATION_SEC
      : markers[markerIndex + 1] - MIN_SEGMENT_DURATION_SEC;

  if (minBound > maxBound) {
    return [...markers];
  }
  const clamped = roundTime(Math.min(maxBound, Math.max(minBound, newTimeSec)));
  const next = [...markers];
  next[markerIndex] = clamped;
  return next;
}

export function buildSegmentsFromMarkers(
  markers: readonly number[],
  durationSec: number,
  previousSegments?: readonly CutSegment[],
): CutSegment[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return [];
  }
  const sorted = [...markers]
    .filter((m) => Number.isFinite(m) && m > 0 && m < durationSec)
    .sort((a, b) => a - b);

  const boundaries = [0, ...sorted, roundTime(durationSec)];
  const prevByBoundary = new Map<string, CutSegment>();
  if (previousSegments) {
    for (const seg of previousSegments) {
      prevByBoundary.set(`${roundTime(seg.startSec)}:${roundTime(seg.endSec)}`, seg);
    }
  }

  const segments: CutSegment[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const startSec = roundTime(boundaries[i]);
    const endSec = roundTime(boundaries[i + 1]);
    const key = `${startSec}:${endSec}`;
    const existing = prevByBoundary.get(key);
    if (existing) {
      segments.push({
        ...existing,
        index: i,
        startSec,
        endSec,
      });
    } else {
      const videoId = generateVideoId();
      segments.push({
        id: videoId,
        index: i,
        startSec,
        endSec,
        videoId,
        sequenceId: generateSequenceId(),
        enabled: true,
      });
    }
  }
  return segments;
}

export function estimateFrameCount(durationSec: number, fps: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0 || !Number.isFinite(fps) || fps <= 0) {
    return 0;
  }
  let count = 0;
  for (let i = 0; i / fps < durationSec - 1e-4; i++) {
    count++;
  }
  return Math.max(1, count);
}

export function formatTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.000';
  const totalMs = Math.round(sec * 1000);
  const minutes = Math.floor(totalMs / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
