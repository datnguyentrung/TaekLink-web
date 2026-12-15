import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { detectBrowserCapabilities, type BrowserCapabilities } from './capabilities';
import { createFullscreenController, type FullscreenController } from './FullscreenController';
import { createViewportObserver, type ToolbarState, type ViewportSnapshot } from './ViewportObserver';

export interface GameImmersiveContextValue {
  capabilities: BrowserCapabilities;
  isFullscreen: boolean;
  userExitedFullscreen: boolean;
  toolbarState: ToolbarState;
  keyboardOpen: boolean;
  scrollAssistActive: boolean;
  toggleFullscreen: () => Promise<boolean>;
}

const DEFAULT_CAPS = detectBrowserCapabilities();

const GameImmersiveContext = createContext<GameImmersiveContextValue>({
  capabilities: DEFAULT_CAPS,
  isFullscreen: false,
  userExitedFullscreen: false,
  toolbarState: 'UNKNOWN',
  keyboardOpen: false,
  scrollAssistActive: false,
  toggleFullscreen: async () => false,
});

export function useGameImmersive() {
  return useContext(GameImmersiveContext);
}

export function GameImmersiveProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [capabilities] = useState<BrowserCapabilities>(() => detectBrowserCapabilities());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [userExitedFullscreen, setUserExitedFullscreen] = useState(false);
  const [viewport, setViewport] = useState<ViewportSnapshot>({
    width: typeof window !== 'undefined' ? window.innerWidth : 393,
    height: typeof window !== 'undefined' ? window.innerHeight : 783,
    keyboardOffset: 0,
    keyboardOpen: false,
    toolbarState: 'UNKNOWN',
    orientation: 'PORTRAIT',
  });

  const fsRef = useRef<FullscreenController | null>(null);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevScrollX = window.scrollX;
    const prevScrollY = window.scrollY;

    html.classList.add('tk-game-immersive');
    body.classList.add('tk-game-immersive');

    // Suppress browser selection/callouts without cancelling the pointer/touch
    // events used by hold, drag and native vertical scrolling (including portals).
    const preventSelection = (event: Event) => event.preventDefault();
    const preventSelectAll = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
      }
    };
    const selectionEvents = ['selectstart', 'contextmenu', 'copy', 'cut'] as const;
    window.getSelection()?.removeAllRanges();
    selectionEvents.forEach(name => document.addEventListener(name, preventSelection, true));
    document.addEventListener('keydown', preventSelectAll, true);

    // Home-screen launches are the fullscreen fallback on iPhone Safari.
    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = '/game.webmanifest';
    const webAppMeta = document.createElement('meta');
    webAppMeta.name = 'apple-mobile-web-app-capable';
    webAppMeta.content = 'yes';
    document.head.append(manifest, webAppMeta);

    // Sync browser chrome theme-color to game obsidian background while inside /game
    let metaTheme = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    const createdMeta = !metaTheme;
    const prevThemeContent = metaTheme?.getAttribute('content') ?? null;
    if (!metaTheme) {
      metaTheme = document.createElement('meta');
      metaTheme.name = 'theme-color';
      document.head.appendChild(metaTheme);
    }
    metaTheme.setAttribute('content', '#020617');

    const stopViewport = createViewportObserver((snap) => {
      setViewport(snap);
    });

    const fs = createFullscreenController(capabilities, (fsState) => {
      setIsFullscreen(fsState.isFullscreen);
      setUserExitedFullscreen(fsState.userExitedFullscreen);
    });
    fsRef.current = fs;

    return () => {
      fs.destroy();
      fsRef.current = null;
      stopViewport();
      selectionEvents.forEach(name => document.removeEventListener(name, preventSelection, true));
      document.removeEventListener('keydown', preventSelectAll, true);
      manifest.remove();
      webAppMeta.remove();
      html.classList.remove('tk-game-immersive');
      body.classList.remove('tk-game-immersive');

      if (metaTheme) {
        if (createdMeta) {
          metaTheme.remove();
        } else if (prevThemeContent !== null) {
          metaTheme.setAttribute('content', prevThemeContent);
        } else {
          metaTheme.removeAttribute('content');
        }
      }

      window.scrollTo(prevScrollX, prevScrollY);
    };
  }, [capabilities]);

  const scrollAssistActive =
    !isFullscreen &&
    capabilities.strategy !== 'SAFE_VIEWPORT_ONLY' &&
    (capabilities.strategy === 'SCROLL_ASSISTED' || capabilities.isCoarsePointer);

  const toggleFullscreen = useCallback(async () => {
    const controller = fsRef.current;
    return capabilities.supportsFullscreen && capabilities.strategy !== 'SAFE_VIEWPORT_ONLY' && controller
      ? controller.toggle()
      : false;
  }, [capabilities]);

  const value = useMemo<GameImmersiveContextValue>(
    () => ({
      capabilities,
      isFullscreen,
      userExitedFullscreen,
      toolbarState: viewport.toolbarState,
      keyboardOpen: viewport.keyboardOpen,
      scrollAssistActive,
      toggleFullscreen,
    }),
    [capabilities, isFullscreen, userExitedFullscreen, viewport.toolbarState, viewport.keyboardOpen, scrollAssistActive, toggleFullscreen]
  );

  // The provider forwards the click callback; the controller ref is only read on a user gesture.
  // eslint-disable-next-line react-hooks/refs
  return createElement(GameImmersiveContext.Provider, { value }, children);
}
