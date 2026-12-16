export const POSE_ASSET_VERSION = 'v1' as const;

export interface ProductionPoseAssetConfig {
  version: string;
  modelAssetPath: string;
  wasmRoot: string;
}

export interface ResolvePoseAssetsOptions {
  /** Vite BASE_URL or deployment subpath (defaults to `import.meta.env.BASE_URL ?? '/'`). */
  baseUrl?: string;
  /** Optional explicit override for model `.task` path (e.g. CDN). */
  modelAssetPathOverride?: string;
  /** Optional explicit override for WASM directory root (e.g. CDN). */
  wasmRootOverride?: string;
}

function normalizeBaseUrl(baseUrl?: string): string {
  const raw = (baseUrl ?? '/').trim();
  if (!raw || raw === '/') return '/';
  const withLeading = raw.startsWith('/') || /^https?:\/\//i.test(raw) ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

/** Returns true if a URL points to DEV-only Vite middleware or `node_modules`. */
export function isDevOnlyPoseAssetUrl(url: string): boolean {
  const normalized = url.trim().toLowerCase();
  return (
    normalized.includes('/__motion/') ||
    normalized.startsWith('__motion/') ||
    normalized.includes('/node_modules/') ||
    normalized.startsWith('node_modules/')
  );
}

/**
 * Resolves versioned, production-safe MediaPipe Pose Landmarker asset URLs.
 * Never returns DEV-only `/__motion/pose.task` or `/node_modules/` paths.
 */
export function resolveProductionPoseAssets(
  options: ResolvePoseAssetsOptions = {},
): ProductionPoseAssetConfig {
  const envBase =
    typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const base = normalizeBaseUrl(options.baseUrl ?? envBase);

  const defaultModelPath = `${base}game/adventure/motion/${POSE_ASSET_VERSION}/pose.task`;
  const defaultWasmRoot = `${base}game/adventure/motion/${POSE_ASSET_VERSION}/wasm`;

  const modelAssetPath = options.modelAssetPathOverride?.trim() || defaultModelPath;
  const wasmRoot = options.wasmRootOverride?.trim() || defaultWasmRoot;

  if (isDevOnlyPoseAssetUrl(modelAssetPath)) {
    throw new Error(`Unsafe DEV-only pose model URL in production config: ${modelAssetPath}`);
  }
  if (isDevOnlyPoseAssetUrl(wasmRoot)) {
    throw new Error(`Unsafe DEV-only WASM root URL in production config: ${wasmRoot}`);
  }

  return {
    version: POSE_ASSET_VERSION,
    modelAssetPath,
    wasmRoot,
  };
}
