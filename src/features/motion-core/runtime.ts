import type {
  DelegateMode,
  ModelVariant,
  PerformanceProfileName,
  PoseDetector,
  PoseSource,
  RuntimeConfig,
  WorkerMode,
} from './types'

export const RUNTIME_CACHE_KEY = 'taeklink.motion.runtime.v1'
export const RUNTIME_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export interface DeviceCapabilities {
  hasWorker: boolean
  hasOffscreenCanvas: boolean
  hasImageBitmap: boolean
  hasVideoFrame: boolean
  hasWebGL: boolean
  hasWebGL2: boolean
  hasRVFC: boolean
  isMobile: boolean
  isAppleMobile: boolean
  hardwareConcurrency: number
  deviceMemoryGb: number | undefined
}

export function detectDeviceCapabilities(): DeviceCapabilities {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined
  const ua = nav?.userAgent ?? ''
  const platform = nav?.platform ?? ''
  const maxTouch = nav?.maxTouchPoints ?? 0
  const isAppleMobile =
    /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouch > 1)
  const isMobile =
    isAppleMobile || /Android|Mobile|Silk|Kindle|Opera Mini|IEMobile/i.test(ua)

  let hasWebGL = false
  let hasWebGL2 = false
  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas')
      hasWebGL2 = !!c.getContext('webgl2')
      hasWebGL = hasWebGL2 || !!c.getContext('webgl')
    } catch {
      hasWebGL = false
      hasWebGL2 = false
    }
  }

  const videoProto =
    typeof HTMLVideoElement !== 'undefined' ? HTMLVideoElement.prototype : undefined

  return {
    hasWorker: typeof Worker !== 'undefined',
    hasOffscreenCanvas: typeof OffscreenCanvas !== 'undefined',
    hasImageBitmap: typeof createImageBitmap === 'function',
    hasVideoFrame: typeof VideoFrame !== 'undefined',
    hasWebGL,
    hasWebGL2,
    hasRVFC: typeof videoProto?.requestVideoFrameCallback === 'function',
    isMobile,
    isAppleMobile,
    hardwareConcurrency: nav?.hardwareConcurrency ?? 4,
    deviceMemoryGb: (nav as { deviceMemory?: number } | undefined)?.deviceMemory,
  }
}

export interface AdaptiveResolution {
  width: number
  height: number
  maxEdge: number
}

export const RESOLUTION_PRESETS: Record<'720p' | '480p' | '360p', AdaptiveResolution> = {
  '720p': { width: 1280, height: 720, maxEdge: 720 },
  '480p': { width: 640, height: 480, maxEdge: 480 },
  '360p': { width: 480, height: 360, maxEdge: 360 },
}

export function computeInferenceDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxEdge: number,
): { width: number; height: number } {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { width: 1, height: 1 }
  }
  const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight))
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  }
}

export function buildDeviceSignature(
  caps: DeviceCapabilities,
  modelVersion: string,
): string {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined
  const ua = nav?.userAgent ?? 'unknown'
  const shortUa = ua.slice(0, 80)
  return [
    modelVersion,
    caps.isAppleMobile ? 'ios' : caps.isMobile ? 'mobile' : 'desktop',
    `c${caps.hardwareConcurrency}`,
    `m${caps.deviceMemoryGb ?? 'u'}`,
    `gl${caps.hasWebGL2 ? 2 : caps.hasWebGL ? 1 : 0}`,
    shortUa,
  ].join('|')
}

interface CachedRuntimeEntry {
  signature: string
  timestamp: number
  config: RuntimeConfig
}

export function loadCachedRuntimeConfig(
  signature: string,
  now = Date.now(),
): RuntimeConfig | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(RUNTIME_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CachedRuntimeEntry
    if (!parsed || parsed.signature !== signature) return null
    if (!Number.isFinite(parsed.timestamp) || now - parsed.timestamp > RUNTIME_CACHE_TTL_MS) {
      return null
    }
    if (!parsed.config || !parsed.config.delegate || !parsed.config.modelVariant) {
      return null
    }
    return { ...parsed.config, fromCache: true }
  } catch {
    return null
  }
}

export function saveCachedRuntimeConfig(
  signature: string,
  config: RuntimeConfig,
  now = Date.now(),
): void {
  try {
    if (typeof localStorage === 'undefined') return
    const entry: CachedRuntimeEntry = { signature, timestamp: now, config }
    localStorage.setItem(RUNTIME_CACHE_KEY, JSON.stringify(entry))
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

export function invalidateCachedRuntimeConfig(): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.removeItem(RUNTIME_CACHE_KEY)
  } catch {
    // Ignore.
  }
}

export interface SelectRuntimeOptions {
  liteModelAssetPath: string
  fullModelAssetPath?: string
  wasmRoot: string
  modelVersion?: string
  preferLiteOnMobile?: boolean
  preferredProfile?: PerformanceProfileName
  /** Optional factory to test/benchmark candidate configs. */
  createDetector?: (config: {
    modelAssetPath: string
    wasmRoot: string
    delegate: DelegateMode
    workerMode: WorkerMode
    modelVariant: ModelVariant
  }) => Promise<PoseDetector>
  /** Optional synthetic source for warm-up benchmark. */
  benchmarkSource?: PoseSource
  /** Max total ms allowed for benchmark probing. */
  maxBenchmarkMs?: number
  /** Bypass cache for diagnostics or re-benchmarking. */
  skipCache?: boolean
}

export function selectDefaultRuntimeConfig(
  caps: DeviceCapabilities,
  options: SelectRuntimeOptions,
): RuntimeConfig {
  const preferLite = options.preferLiteOnMobile ?? true
  const modelVariant: ModelVariant =
    caps.isMobile && preferLite
      ? 'lite'
      : options.fullModelAssetPath && !caps.isMobile && caps.hardwareConcurrency >= 8
        ? 'full'
        : 'lite'

  const modelAssetPath =
    modelVariant === 'full' && options.fullModelAssetPath
      ? options.fullModelAssetPath
      : options.liteModelAssetPath

  const delegate: DelegateMode = caps.hasWebGL ? 'GPU' : 'CPU'
  // On Apple mobile Safari, GPU delegate in Worker is frequently unsupported or unstable;
  // prefer CPU Worker only if no WebGL, otherwise main-thread GPU or worker CPU depending on benchmark.
  const workerMode: WorkerMode =
    caps.hasWorker && caps.hasImageBitmap && !(caps.isAppleMobile && delegate === 'GPU')
      ? 'worker'
      : 'main-thread'

  const profile: PerformanceProfileName =
    options.preferredProfile ??
    (caps.isMobile
      ? caps.hardwareConcurrency >= 6 && caps.hasWebGL2
        ? 'balanced'
        : 'economy'
      : 'performance')

  const res =
    profile === 'performance'
      ? RESOLUTION_PRESETS['720p']
      : profile === 'balanced'
        ? RESOLUTION_PRESETS['480p']
        : RESOLUTION_PRESETS['360p']

  return {
    modelVariant,
    modelAssetPath,
    wasmRoot: options.wasmRoot,
    delegate,
    workerMode,
    inferenceWidth: res.width,
    inferenceHeight: res.height,
    targetCameraFps: profile === 'economy' ? 24 : 30,
    targetRenderFps: profile === 'economy' ? 30 : 60,
    profile,
    fromCache: false,
  }
}

export async function benchmarkDetector(
  detector: PoseDetector,
  source: PoseSource,
  warmupRuns = 2,
  measuredRuns = 4,
  maxMs = 400,
): Promise<{ avgLatencyMs: number; p95LatencyMs: number; ok: boolean }> {
  const start = performance.now()
  let ts = Math.max(1, Math.round(start))
  const samples: number[] = []
  try {
    for (let i = 0; i < warmupRuns; i++) {
      if (performance.now() - start > maxMs) break
      detector.detect(source, ts)
      ts += 33
    }
    for (let i = 0; i < measuredRuns; i++) {
      if (performance.now() - start > maxMs) break
      const frame = detector.detect(source, ts)
      samples.push(frame.latency)
      ts += 33
    }
    if (!samples.length) return { avgLatencyMs: Infinity, p95LatencyMs: Infinity, ok: false }
    samples.sort((a, b) => a - b)
    const avg = samples.reduce((s, n) => s + n, 0) / samples.length
    const p95 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))]
    return { avgLatencyMs: avg, p95LatencyMs: p95, ok: true }
  } catch {
    return { avgLatencyMs: Infinity, p95LatencyMs: Infinity, ok: false }
  }
}

/**
 * Resolves the best runtime config via cache, capability checks, and bounded warm-up benchmark.
 * Never defaults to assuming GPU is always faster than CPU.
 */
export async function resolveAdaptiveRuntime(
  options: SelectRuntimeOptions,
): Promise<RuntimeConfig> {
  const caps = detectDeviceCapabilities()
  const modelVersion = options.modelVersion ?? 'v1'
  const signature = buildDeviceSignature(caps, modelVersion)

  if (!options.skipCache) {
    const cached = loadCachedRuntimeConfig(signature)
    if (cached) return cached
  }

  const baseConfig = selectDefaultRuntimeConfig(caps, options)

  if (!options.createDetector || !options.benchmarkSource) {
    saveCachedRuntimeConfig(signature, baseConfig)
    return baseConfig
  }

  const maxBenchmarkMs = options.maxBenchmarkMs ?? 600
  const benchStart = performance.now()
  const candidates: Array<{ delegate: DelegateMode; workerMode: WorkerMode }> = caps.hasWebGL
    ? [
        { delegate: 'GPU', workerMode: baseConfig.workerMode },
        { delegate: 'CPU', workerMode: caps.hasWorker && caps.hasImageBitmap ? 'worker' : 'main-thread' },
      ]
    : [{ delegate: 'CPU', workerMode: baseConfig.workerMode }]

  let bestConfig = baseConfig
  let bestLatency = Infinity

  for (const cand of candidates) {
    if (performance.now() - benchStart >= maxBenchmarkMs) break
    let detector: PoseDetector | undefined
    try {
      detector = await options.createDetector({
        modelAssetPath: baseConfig.modelAssetPath,
        wasmRoot: baseConfig.wasmRoot,
        delegate: cand.delegate,
        workerMode: cand.workerMode,
        modelVariant: baseConfig.modelVariant,
      })
      const remaining = Math.max(80, maxBenchmarkMs - (performance.now() - benchStart))
      const res = await benchmarkDetector(detector, options.benchmarkSource, 1, 3, remaining)
      if (res.ok && res.avgLatencyMs < bestLatency) {
        bestLatency = res.avgLatencyMs
        bestConfig = {
          ...baseConfig,
          delegate: cand.delegate,
          workerMode: cand.workerMode,
          benchmarkMs: res.avgLatencyMs,
          fromCache: false,
        }
      }
    } catch {
      // Candidate unsupported; try next.
    } finally {
      detector?.close()
    }
  }

  saveCachedRuntimeConfig(signature, bestConfig)
  return bestConfig
}
