import { createContext, createElement, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { detectBrowserCapabilities, type BrowserCapabilities } from './capabilities';
import { createFullscreenController, type FullscreenController } from './FullscreenController';
import { createViewportObserver, type ToolbarState, type ViewportSnapshot } from './ViewportObserver';

export interface ImmersiveToastMessage {
  title: string;
  subtitle: string;
}

export interface GameImmersiveContextValue {
  capabilities: BrowserCapabilities;
  isFullscreen: boolean;
  userExitedFullscreen: boolean;
  toolbarState: ToolbarState;
  keyboardOpen: boolean;
  scrollAssistActive: boolean;
  showSwipeCue: boolean;
  immersiveToast: ImmersiveToastMessage | null;
  dismissImmersiveToast: () => void;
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
  showSwipeCue: false,
  immersiveToast: null,
  dismissImmersiveToast: () => {},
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
  const [immersiveToast, setImmersiveToast] = useState<ImmersiveToastMessage | null>(null);

  const fsRef = useRef<FullscreenController | null>(null);
  const prevCollapsedRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number>(0);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevScrollX = window.scrollX;
    const prevScrollY = window.scrollY;

    html.classList.add('tk-game-immersive');
    body.classList.add('tk-game-immersive');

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

      window.clearTimeout(toastTimerRef.current);
      window.scrollTo(prevScrollX, prevScrollY);
    };
  }, [capabilities]);

  const isCollapsed = isFullscreen || viewport.toolbarState === 'COLLAPSED';

  useEffect(() => {
    if (!prevCollapsedRef.current && isCollapsed) {
      const msg: ImmersiveToastMessage = isFullscreen
        ? {
            title: 'ĐÃ BẬT TOÀN MÀN HÌNH',
            subtitle: 'Vuốt từ mép trên xuống hoặc bấm nút ⛶ để hiện lại thanh địa chỉ.',
          }
        : {
            title: 'ĐÃ ẨN THANH TRÌNH DUYỆT',
            subtitle: 'Vuốt xuống từ mép trên hoặc chạm mép dưới để hiện lại thanh địa chỉ.',
          };
      setImmersiveToast(msg);
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setImmersiveToast(null);
      }, 4500);
    }
    prevCollapsedRef.current = isCollapsed;
  }, [isCollapsed, isFullscreen]);

  const scrollAssistActive =
    !isFullscreen &&
    capabilities.strategy !== 'SAFE_VIEWPORT_ONLY' &&
    (capabilities.strategy === 'SCROLL_ASSISTED' || capabilities.isCoarsePointer);

  const showSwipeCue =
    scrollAssistActive &&
    !isFullscreen &&
    viewport.toolbarState !== 'COLLAPSED' &&
    !viewport.keyboardOpen;

  const value = useMemo<GameImmersiveContextValue>(
    () => ({
      capabilities,
      isFullscreen,
      userExitedFullscreen,
      toolbarState: viewport.toolbarState,
      keyboardOpen: viewport.keyboardOpen,
      scrollAssistActive,
      showSwipeCue,
      immersiveToast,
      dismissImmersiveToast: () => {
        window.clearTimeout(toastTimerRef.current);
        setImmersiveToast(null);
      },
      toggleFullscreen: async () => (capabilities.strategy === 'FULLSCREEN_WITH_SCROLL_FALLBACK' && fsRef.current ? fsRef.current.toggle() : false),
    }),
    [capabilities, isFullscreen, userExitedFullscreen, viewport.toolbarState, viewport.keyboardOpen, scrollAssistActive, showSwipeCue, immersiveToast]
  );

  return createElement(GameImmersiveContext.Provider, { value }, children);
}
