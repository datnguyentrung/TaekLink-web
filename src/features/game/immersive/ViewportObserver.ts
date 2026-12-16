export type ToolbarState = 'COLLAPSED' | 'EXPANDED' | 'UNKNOWN';

export interface ViewportSnapshot {
  width: number;
  height: number;
  keyboardOffset: number;
  keyboardOpen: boolean;
  toolbarState: ToolbarState;
  orientation: 'PORTRAIT' | 'LANDSCAPE';
}

export function classifyViewportMetrics(params: {
  innerWidth: number;
  innerHeight: number;
  visualWidth: number;
  visualHeight: number;
  minObservedHeight: number;
  maxObservedHeight: number;
  activeInputFocused: boolean;
}): ViewportSnapshot {
  const width = Math.round(params.visualWidth || params.innerWidth);
  const height = Math.round(params.visualHeight || params.innerHeight);
  const layoutDiff = Math.max(0, Math.round(params.innerHeight - height));
  const keyboardOpen =
    layoutDiff > 140 || (params.activeInputFocused && layoutDiff > 80);
  const keyboardOffset = keyboardOpen ? layoutDiff : 0;

  let toolbarState: ToolbarState = 'UNKNOWN';
  if (!keyboardOpen && params.maxObservedHeight > 0) {
    if (params.maxObservedHeight - params.minObservedHeight < 20) {
      toolbarState = 'EXPANDED';
    } else if (height >= params.maxObservedHeight - 6) {
      toolbarState = 'COLLAPSED';
    } else {
      toolbarState = 'EXPANDED';
    }
  }

  return {
    width,
    height,
    keyboardOffset,
    keyboardOpen,
    toolbarState,
    orientation: width > height ? 'LANDSCAPE' : 'PORTRAIT',
  };
}

export function createViewportObserver(
  onUpdate: (snapshot: ViewportSnapshot) => void
): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let rafId = 0;
  let lastOrientation: 'PORTRAIT' | 'LANDSCAPE' =
    window.innerWidth > window.innerHeight ? 'LANDSCAPE' : 'PORTRAIT';
  let minObservedHeight = window.visualViewport?.height ?? window.innerHeight;
  let maxObservedHeight = minObservedHeight;

  const measure = () => {
    rafId = 0;
    const vv = window.visualViewport;
    const innerWidth = window.innerWidth;
    const innerHeight = window.innerHeight;
    const visualWidth = vv?.width ?? innerWidth;
    const visualHeight = vv?.height ?? innerHeight;

    const currentOrientation: 'PORTRAIT' | 'LANDSCAPE' =
      visualWidth > visualHeight ? 'LANDSCAPE' : 'PORTRAIT';
    if (currentOrientation !== lastOrientation) {
      lastOrientation = currentOrientation;
      minObservedHeight = visualHeight;
      maxObservedHeight = visualHeight;
    } else {
      if (visualHeight < minObservedHeight) minObservedHeight = visualHeight;
      if (visualHeight > maxObservedHeight) maxObservedHeight = visualHeight;
    }

    const activeEl = document.activeElement;
    const activeInputFocused = Boolean(
      activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl as HTMLElement).isContentEditable)
    );

    const snapshot = classifyViewportMetrics({
      innerWidth,
      innerHeight,
      visualWidth,
      visualHeight,
      minObservedHeight,
      maxObservedHeight,
      activeInputFocused,
    });

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--game-vh', `${snapshot.height}px`);
    rootStyle.setProperty('--game-vw', `${snapshot.width}px`);
    rootStyle.setProperty('--game-keyboard-offset', `${snapshot.keyboardOffset}px`);

    onUpdate(snapshot);
  };

  const schedule = () => {
    if (rafId) return;
    rafId = window.requestAnimationFrame(measure);
  };

  measure();

  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('orientationchange', schedule, { passive: true });
  window.visualViewport?.addEventListener('resize', schedule, { passive: true });
  window.visualViewport?.addEventListener('scroll', schedule, { passive: true });

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('orientationchange', schedule);
    window.visualViewport?.removeEventListener('resize', schedule);
    window.visualViewport?.removeEventListener('scroll', schedule);

    const rootStyle = document.documentElement.style;
    rootStyle.removeProperty('--game-vh');
    rootStyle.removeProperty('--game-vw');
    rootStyle.removeProperty('--game-keyboard-offset');
  };
}
