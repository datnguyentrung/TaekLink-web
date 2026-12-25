/**
 * Feature flags for the Poomsae camera & pose estimation pipeline (PA1 + PA7).
 * Precedence (lowest -> highest):
 *   1. DEFAULT_PIPELINE_FLAGS
 *   2. localStorage (PIPELINE_FLAGS_STORAGE_KEY)
 *   3. URL query parameters (e.g. ?liveStrategy=legacy-ram or ?poomsae_liveStrategy=legacy-ram)
 *   4. Explicit `overrides` passed to `readPipelineFlags(overrides)`
 */

export type LiveStrategy = 'legacy-ram' | 'record-first-offline';
export type CaptureBackend = 'auto' | 'webcodecs' | 'mediarecorder';
export type StorageBackend = 'auto' | 'opfs' | 'indexeddb';
export type DecoderBackend = 'auto' | 'webcodecs' | 'video-element';
export type InferenceStrategy = 'sequential-stateful';

export interface PoomsaePipelineFlags {
  /** Target PA7: 'record-first-offline'; keep 'legacy-ram' for rollback/comparison. */
  liveStrategy: LiveStrategy;
  /** Capture encoder backend selection. */
  captureBackend: CaptureBackend;
  /** Persistent media store backend selection. */
  storageBackend: StorageBackend;
  /** Offline video decoder backend selection. */
  decoderBackend: DecoderBackend;
  /** Pose tracking must remain sequential stateful VIDEO mode. */
  inferenceStrategy: InferenceStrategy;
  /** PA1: Run scorePoomsae in a dedicated Scoring Worker. */
  scoringInWorker: boolean;
  /** PA1: Transfer ImageBitmap/VideoFrame zero-copy without a second clone. */
  zeroCopyTransfer: boolean;
  /** Forbid automatic full -> lite model downgrade mid-run. */
  forbidMidRunDowngrade: boolean;
  /** Enable periodic analysis checkpoints for crash/reload recovery. */
  enableCheckpoints: boolean;
  /** Phase 4 experimental temporal recovery (disabled until benchmark-verified). */
  experimentalTemporalRecovery: boolean;
}

export const PIPELINE_FLAGS_STORAGE_KEY = 'taeklink.poomsae.pipelineFlags';

export const DEFAULT_PIPELINE_FLAGS: Readonly<PoomsaePipelineFlags> = Object.freeze({
  liveStrategy: 'record-first-offline',
  captureBackend: 'auto',
  storageBackend: 'auto',
  decoderBackend: 'auto',
  inferenceStrategy: 'sequential-stateful',
  scoringInWorker: true,
  zeroCopyTransfer: true,
  forbidMidRunDowngrade: true,
  enableCheckpoints: true,
  experimentalTemporalRecovery: false,
});

const LIVE_STRATEGIES = new Set<LiveStrategy>(['legacy-ram', 'record-first-offline']);
const CAPTURE_BACKENDS = new Set<CaptureBackend>(['auto', 'webcodecs', 'mediarecorder']);
const STORAGE_BACKENDS = new Set<StorageBackend>(['auto', 'opfs', 'indexeddb']);
const DECODER_BACKENDS = new Set<DecoderBackend>(['auto', 'webcodecs', 'video-element']);
const INFERENCE_STRATEGIES = new Set<InferenceStrategy>(['sequential-stateful']);

const BOOLEAN_FLAG_KEYS: readonly (keyof Pick<
  PoomsaePipelineFlags,
  | 'scoringInWorker'
  | 'zeroCopyTransfer'
  | 'forbidMidRunDowngrade'
  | 'enableCheckpoints'
  | 'experimentalTemporalRecovery'
>)[] = [
  'scoringInWorker',
  'zeroCopyTransfer',
  'forbidMidRunDowngrade',
  'enableCheckpoints',
  'experimentalTemporalRecovery',
];

function parseBooleanValue(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const norm = value.trim().toLowerCase();
    if (norm === 'true' || norm === '1' || norm === 'yes') return true;
    if (norm === 'false' || norm === '0' || norm === 'no') return false;
  }
  return undefined;
}

function sanitizePartialFlags(raw: unknown): Partial<PoomsaePipelineFlags> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const out: Partial<PoomsaePipelineFlags> = {};

  if (typeof obj.liveStrategy === 'string' && LIVE_STRATEGIES.has(obj.liveStrategy as LiveStrategy)) {
    out.liveStrategy = obj.liveStrategy as LiveStrategy;
  }
  if (typeof obj.captureBackend === 'string' && CAPTURE_BACKENDS.has(obj.captureBackend as CaptureBackend)) {
    out.captureBackend = obj.captureBackend as CaptureBackend;
  }
  if (typeof obj.storageBackend === 'string' && STORAGE_BACKENDS.has(obj.storageBackend as StorageBackend)) {
    out.storageBackend = obj.storageBackend as StorageBackend;
  }
  if (typeof obj.decoderBackend === 'string' && DECODER_BACKENDS.has(obj.decoderBackend as DecoderBackend)) {
    out.decoderBackend = obj.decoderBackend as DecoderBackend;
  }
  if (typeof obj.inferenceStrategy === 'string' && INFERENCE_STRATEGIES.has(obj.inferenceStrategy as InferenceStrategy)) {
    out.inferenceStrategy = obj.inferenceStrategy as InferenceStrategy;
  }

  for (const key of BOOLEAN_FLAG_KEYS) {
    const parsed = parseBooleanValue(obj[key]);
    if (parsed !== undefined) {
      out[key] = parsed;
    }
  }

  return out;
}

function readStoredFlags(): Partial<PoomsaePipelineFlags> {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return {};
    const raw = storage.getItem(PIPELINE_FLAGS_STORAGE_KEY);
    if (!raw) return {};
    return sanitizePartialFlags(JSON.parse(raw));
  } catch {
    return {};
  }
}

/**
 * Parse pipeline flags from a URL query string (e.g. `window.location.search`).
 * Supports both direct flag names (`?liveStrategy=legacy-ram`) and `poomsae_`-prefixed names
 * (`?poomsae_liveStrategy=legacy-ram`), with prefixed params taking precedence over unprefixed ones.
 */
export function parsePipelineFlagsFromSearch(search: string): Partial<PoomsaePipelineFlags> {
  if (!search) return {};
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw: Record<string, string> = {};
  const keys = Object.keys(DEFAULT_PIPELINE_FLAGS) as (keyof PoomsaePipelineFlags)[];

  for (const key of keys) {
    const prefixed = params.get(`poomsae_${key}`);
    const direct = params.get(key);
    if (prefixed !== null) {
      raw[key] = prefixed;
    } else if (direct !== null) {
      raw[key] = direct;
    }
  }

  return sanitizePartialFlags(raw);
}

function readUrlFlags(): Partial<PoomsaePipelineFlags> {
  try {
    const search = globalThis.location?.search;
    return search ? parsePipelineFlagsFromSearch(search) : {};
  } catch {
    return {};
  }
}

/**
 * Resolve effective pipeline flags by layering defaults, localStorage, URL query params, and explicit overrides.
 */
export function readPipelineFlags(overrides?: Partial<PoomsaePipelineFlags>): PoomsaePipelineFlags {
  const stored = readStoredFlags();
  const fromUrl = readUrlFlags();
  const sanitizedOverrides = sanitizePartialFlags(overrides);
  return {
    ...DEFAULT_PIPELINE_FLAGS,
    ...stored,
    ...fromUrl,
    ...sanitizedOverrides,
  };
}

/**
 * Persist partial flag overrides to localStorage and return the resulting stored+default flag set.
 */
export function writePipelineFlags(partial: Partial<PoomsaePipelineFlags>): PoomsaePipelineFlags {
  const currentStored = readStoredFlags();
  const sanitized = sanitizePartialFlags(partial);
  const nextStored: Partial<PoomsaePipelineFlags> = { ...currentStored, ...sanitized };

  try {
    const storage = globalThis.localStorage;
    if (storage) {
      storage.setItem(PIPELINE_FLAGS_STORAGE_KEY, JSON.stringify(nextStored));
    }
  } catch {
    // Ignore storage errors (Private Mode, quota exceeded, SSR/Node without localStorage).
  }

  return {
    ...DEFAULT_PIPELINE_FLAGS,
    ...nextStored,
  };
}

/**
 * Clear persisted pipeline flag overrides from localStorage.
 */
export function resetPipelineFlags(): PoomsaePipelineFlags {
  try {
    globalThis.localStorage?.removeItem(PIPELINE_FLAGS_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
  return { ...DEFAULT_PIPELINE_FLAGS };
}
