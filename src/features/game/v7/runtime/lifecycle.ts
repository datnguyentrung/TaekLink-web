export interface PerfStats {
  fps: number;
  p95Ms: number;
  avgMs: number;
  samples: number;
}

export interface PerfSampler {
  getStats: () => PerfStats;
  destroy: () => void;
}

declare global {
  interface Window {
    __tkV7Perf?: Record<string, { getStats: () => PerfStats }>;
  }
}

const MAX_PERF_SAMPLES = 180;

const loadedImages = new Map<string, HTMLImageElement>();
const pendingImageLoads = new Map<string, Promise<HTMLImageElement | null>>();

/**
 * Safely checks whether the user prefers reduced motion.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Synchronous lookup for a previously loaded image asset.
 */
export function getCachedImageSync(url: string): HTMLImageElement | null {
  if (!url) return null;
  return loadedImages.get(url) ?? null;
}

/**
 * Loads and caches an image in memory with in-flight request deduplication.
 * Ensures chapter backgrounds, boss sprites, and TBot assets load once without flicker.
 */
export function loadCachedImage(url: string): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  const cached = loadedImages.get(url);
  if (cached) {
    return Promise.resolve(cached);
  }

  const inflight = pendingImageLoads.get(url);
  if (inflight) {
    return inflight;
  }

  let settled = false;
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      pendingImageLoads.delete(url);
      if (result) {
        loadedImages.set(url, result);
      }
      resolve(result);
    };

    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = url;

    if (img.complete && img.naturalWidth > 0) {
      finish(img);
    }
  });

  if (!settled) {
    pendingImageLoads.set(url, promise);
  }

  return promise;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Samples requestAnimationFrame deltas into a rolling 180-frame ring buffer
 * and exposes `getStats()` on `window.__tkV7Perf[label]` for Playwright telemetry.
 */
export function createPerfSampler(label: string): PerfSampler {
  const ring = new Float64Array(MAX_PERF_SAMPLES);
  let writeIndex = 0;
  let count = 0;
  let lastTimestamp: number | null = null;
  let rafId: number | null = null;
  let destroyed = false;

  const getStats = (): PerfStats => {
    if (count === 0) {
      return { fps: 0, p95Ms: 0, avgMs: 0, samples: 0 };
    }

    const values = new Array<number>(count);
    let sum = 0;
    for (let i = 0; i < count; i += 1) {
      const v = ring[i];
      values[i] = v;
      sum += v;
    }

    values.sort((a, b) => a - b);
    const p95Index = Math.min(count - 1, Math.max(0, Math.ceil(count * 0.95) - 1));
    const avgMs = sum / count;
    const p95Ms = values[p95Index];
    const fps = avgMs > 0 ? 1000 / avgMs : 0;

    return {
      fps: round2(fps),
      p95Ms: round2(p95Ms),
      avgMs: round2(avgMs),
      samples: count,
    };
  };

  const entry = { getStats };

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.hidden) {
      lastTimestamp = null;
    }
  };

  const tick = (timestamp: number) => {
    if (destroyed) return;

    const isHidden = typeof document !== 'undefined' && document.hidden;
    if (lastTimestamp !== null && !isHidden) {
      const delta = timestamp - lastTimestamp;
      if (delta > 0) {
        ring[writeIndex] = delta;
        writeIndex = (writeIndex + 1) % MAX_PERF_SAMPLES;
        if (count < MAX_PERF_SAMPLES) {
          count += 1;
        }
      }
    }

    lastTimestamp = timestamp;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  if (typeof window !== 'undefined') {
    if (!window.__tkV7Perf) {
      window.__tkV7Perf = {};
    }
    window.__tkV7Perf[label] = entry;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    if (typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;

    if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }

    if (typeof window !== 'undefined' && window.__tkV7Perf?.[label] === entry) {
      delete window.__tkV7Perf[label];
    }
  };

  return { getStats, destroy };
}
