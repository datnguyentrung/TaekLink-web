import type {
  AnimationTimelineItem,
  LoopMode,
  PlaybackMode,
} from '../../types/studio.types';

/**
 * Expands timeline items according to PlaybackMode.
 * PING_PONG avoids duplicating boundary endpoints: [0, 1, 2, 3] -> [0, 1, 2, 3, 2, 1].
 */
export function expandPlaybackSequence(
  items: AnimationTimelineItem[],
  playbackMode: PlaybackMode,
): AnimationTimelineItem[] {
  if (items.length === 0) return [];
  if (items.length === 1) return [items[0]];

  switch (playbackMode) {
    case 'FORWARD':
      return [...items];
    case 'REVERSE':
      return [...items].reverse();
    case 'PING_PONG': {
      if (items.length === 2) return [items[0], items[1]];
      const backwardInner = items.slice(1, items.length - 1).reverse();
      return [...items, ...backwardInner];
    }
  }
}

export function getEffectiveItemDurationMs(
  item: AnimationTimelineItem,
  defaultFps: number,
): number {
  if (item.durationMs > 0) return item.durationMs;
  const fps = Math.max(1, defaultFps);
  return Math.round(1000 / fps);
}

export interface PlaybackResolution {
  activeItem: AnimationTimelineItem | null;
  stepIndex: number;
  currentLoop: number;
  completed: boolean;
  totalCycleMs: number;
  cycleElapsedMs: number;
}

/**
 * Elapsed-time deterministic animation resolver.
 * Never depends on render count; honors per-item custom durationMs.
 */
export function resolvePlaybackAtTime(
  items: AnimationTimelineItem[],
  defaultFps: number,
  playbackMode: PlaybackMode,
  loopMode: LoopMode,
  loopCount: number,
  elapsedMs: number,
): PlaybackResolution {
  const expanded = expandPlaybackSequence(items, playbackMode);
  if (expanded.length === 0) {
    return {
      activeItem: null,
      stepIndex: 0,
      currentLoop: 0,
      completed: true,
      totalCycleMs: 0,
      cycleElapsedMs: 0,
    };
  }

  const durations = expanded.map((it) => getEffectiveItemDurationMs(it, defaultFps));
  const totalCycleMs = durations.reduce((acc, d) => acc + d, 0);
  if (totalCycleMs <= 0) {
    return {
      activeItem: expanded[0],
      stepIndex: 0,
      currentLoop: 0,
      completed: false,
      totalCycleMs: 0,
      cycleElapsedMs: 0,
    };
  }

  const safeElapsed = Math.max(0, elapsedMs);
  const maxLoops =
    loopMode === 'ONCE' ? 1 : loopMode === 'CUSTOM' ? Math.max(1, loopCount) : Infinity;

  const rawLoop = Math.floor(safeElapsed / totalCycleMs);
  if (rawLoop >= maxLoops) {
    const lastIdx = expanded.length - 1;
    return {
      activeItem: expanded[lastIdx],
      stepIndex: lastIdx,
      currentLoop: maxLoops,
      completed: true,
      totalCycleMs,
      cycleElapsedMs: totalCycleMs,
    };
  }

  const cycleElapsedMs = safeElapsed % totalCycleMs;
  let acc = 0;
  for (let i = 0; i < expanded.length; i++) {
    acc += durations[i];
    if (cycleElapsedMs < acc) {
      return {
        activeItem: expanded[i],
        stepIndex: i,
        currentLoop: rawLoop + 1,
        completed: false,
        totalCycleMs,
        cycleElapsedMs,
      };
    }
  }

  const lastIdx = expanded.length - 1;
  return {
    activeItem: expanded[lastIdx],
    stepIndex: lastIdx,
    currentLoop: rawLoop + 1,
    completed: false,
    totalCycleMs,
    cycleElapsedMs,
  };
}
