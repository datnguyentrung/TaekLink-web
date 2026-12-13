import type { ClipManifest } from '../assets/asset-registry';

export interface ActiveClipPlayback {
  clip: ClipManifest;
  elapsedMs: number;
  frameIndex: number;
  emittedMarkers: Set<string>;
  completed: boolean;
  onMarker?: (markerName: string) => void;
  onComplete?: () => void;
}

/**
 * Elapsed-time frame player (GDD Ch.18 & E10).
 * Never uses ping-pong for attacks/KO; emits hit markers once per playback.
 */
export class FramePlayer {
  private current: ActiveClipPlayback | null = null;

  play(
    clip: ClipManifest,
    onMarker?: (markerName: string) => void,
    onComplete?: () => void
  ): void {
    this.current = {
      clip,
      elapsedMs: 0,
      frameIndex: 0,
      emittedMarkers: new Set(),
      completed: false,
      onMarker,
      onComplete,
    };
  }

  getCurrentFrameId(): string | null {
    if (!this.current || this.current.clip.frameIds.length === 0) return null;
    const idx = Math.min(this.current.frameIndex, this.current.clip.frameIds.length - 1);
    return this.current.clip.frameIds[idx];
  }

  advance(dtMs: number): void {
    const p = this.current;
    if (!p || p.completed || p.clip.durationsMs.length === 0) return;

    p.elapsedMs += dtMs;
    for (const m of p.clip.markers) {
      if (p.elapsedMs >= m.timeMs && !p.emittedMarkers.has(m.name)) {
        p.emittedMarkers.add(m.name);
        p.onMarker?.(m.name);
      }
    }

    const totalMs = p.clip.durationsMs.reduce((a, b) => a + b, 0);
    if (totalMs <= 0) return;

    if (p.clip.loopMode === 'LOOP') {
      const mod = p.elapsedMs % totalMs;
      p.frameIndex = this.findFrameAt(p.clip.durationsMs, mod);
    } else if (p.elapsedMs >= totalMs) {
      p.frameIndex = p.clip.frameIds.length - 1;
      p.completed = true;
      p.onComplete?.();
    } else {
      p.frameIndex = this.findFrameAt(p.clip.durationsMs, p.elapsedMs);
    }
  }

  private findFrameAt(durations: number[], t: number): number {
    let acc = 0;
    for (let i = 0; i < durations.length; i++) {
      acc += durations[i];
      if (t < acc) return i;
    }
    return durations.length - 1;
  }
}
