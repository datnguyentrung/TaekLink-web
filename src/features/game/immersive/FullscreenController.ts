import type { BrowserCapabilities } from './capabilities';

export interface FullscreenState {
  isFullscreen: boolean;
  userExitedFullscreen: boolean;
}

export interface FullscreenController {
  request: () => Promise<boolean>;
  exit: () => Promise<void>;
  toggle: () => Promise<boolean>;
  destroy: () => void;
}

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

function getFullscreenElement(): Element | null {
  const doc = document as FullscreenDocument;
  return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export function createFullscreenController(
  capabilities: BrowserCapabilities,
  onChange: (state: FullscreenState) => void
): FullscreenController {
  let destroyed = false;
  let userExitedFullscreen = false;
  let requestedByApp = false;

  const notify = () => {
    if (destroyed) return;
    onChange({
      isFullscreen: Boolean(getFullscreenElement()),
      userExitedFullscreen,
    });
  };

  const request = async (): Promise<boolean> => {
    // Android prefers native scrolling, but must still allow an explicit user request.
    if (destroyed || !capabilities.supportsFullscreen || capabilities.strategy === 'SAFE_VIEWPORT_ONLY') return false;
    if (getFullscreenElement()) return true;
    const root = document.documentElement as FullscreenElement;
    try {
      requestedByApp = true;
      if (typeof root.requestFullscreen === 'function') {
        await root.requestFullscreen({ navigationUI: 'hide' });
      } else if (typeof root.webkitRequestFullscreen === 'function') {
        await root.webkitRequestFullscreen();
      }
      userExitedFullscreen = false;
      notify();
      return Boolean(getFullscreenElement());
    } catch {
      requestedByApp = false;
      return false;
    }
  };

  const exit = async (): Promise<void> => {
    if (!getFullscreenElement()) return;
    const doc = document as FullscreenDocument;
    try {
      if (typeof document.exitFullscreen === 'function') {
        await document.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // Ignore exit errors on unsupported states
    }
  };

  const toggle = async (): Promise<boolean> => {
    if (getFullscreenElement()) {
      userExitedFullscreen = true;
      await exit();
      notify();
      return false;
    }
    userExitedFullscreen = false;
    return request();
  };

  const onFullscreenChange = () => {
    const active = Boolean(getFullscreenElement());
    if (!active && requestedByApp) {
      userExitedFullscreen = true;
    }
    if (active) {
      requestedByApp = false;
    }
    notify();
  };

  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  notify();

  return {
    request,
    exit,
    toggle,
    destroy: () => {
      destroyed = true;
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      if (getFullscreenElement()) {
        void exit();
      }
    },
  };
}
