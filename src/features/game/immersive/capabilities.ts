export type ImmersiveStrategy =
  | 'FULLSCREEN_WITH_SCROLL_FALLBACK'
  | 'SCROLL_ASSISTED'
  | 'SAFE_VIEWPORT_ONLY';

export interface BrowserCapabilities {
  supportsFullscreen: boolean;
  supportsVisualViewport: boolean;
  isCoarsePointer: boolean;
  isIOSWebKit: boolean;
  isInAppWebView: boolean;
  strategy: ImmersiveStrategy;
}

export interface CapabilityEnvironment {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  fullscreenEnabled: boolean;
  hasRequestFullscreen: boolean;
  hasVisualViewport: boolean;
  isCoarsePointer: boolean;
}

export function detectBrowserCapabilitiesFromEnv(env: CapabilityEnvironment): BrowserCapabilities {
  const ua = env.userAgent;
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (env.platform === 'MacIntel' && env.maxTouchPoints > 1);
  const isInAppWebView =
    /\b(FBAN|FBAV|Instagram|Line|Zalo|MicroMessenger|BytedanceWebview|TikTok)\b/i.test(ua) ||
    (/\bwv\b/i.test(ua) && /Android/i.test(ua));
  const supportsFullscreen = env.fullscreenEnabled && env.hasRequestFullscreen && !isIOS;

  let strategy: ImmersiveStrategy = 'SAFE_VIEWPORT_ONLY';
  if (isInAppWebView) {
    strategy = 'SAFE_VIEWPORT_ONLY';
  } else if (isIOS || /Android/i.test(ua) || env.isCoarsePointer) {
    strategy = 'SCROLL_ASSISTED';
  } else if (supportsFullscreen) {
    strategy = 'FULLSCREEN_WITH_SCROLL_FALLBACK';
  }

  return {
    supportsFullscreen,
    supportsVisualViewport: env.hasVisualViewport,
    isCoarsePointer: env.isCoarsePointer,
    isIOSWebKit: isIOS,
    isInAppWebView,
    strategy,
  };
}

export function detectBrowserCapabilities(): BrowserCapabilities {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      supportsFullscreen: false,
      supportsVisualViewport: false,
      isCoarsePointer: false,
      isIOSWebKit: false,
      isInAppWebView: false,
      strategy: 'SAFE_VIEWPORT_ONLY',
    };
  }

  const root = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  const doc = document as Document & { webkitFullscreenEnabled?: boolean };

  const fullscreenEnabled = Boolean(document.fullscreenEnabled ?? doc.webkitFullscreenEnabled);
  const hasRequestFullscreen =
    typeof root.requestFullscreen === 'function' ||
    typeof root.webkitRequestFullscreen === 'function';
  const isCoarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : navigator.maxTouchPoints > 0;

  return detectBrowserCapabilitiesFromEnv({
    userAgent: navigator.userAgent || '',
    platform: navigator.platform || '',
    maxTouchPoints: navigator.maxTouchPoints || 0,
    fullscreenEnabled,
    hasRequestFullscreen,
    hasVisualViewport: Boolean(window.visualViewport),
    isCoarsePointer,
  });
}
