import { useEffect, type RefObject } from 'react';

/**
 * Sets `--app-height` on the element to the height left above the on-screen
 * keyboard. `100dvh` does not shrink for the keyboard on iOS or Android.
 */
export function useVisualViewportHeight(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = ref.current;
    if (!viewport || !element) return;

    const update = () => {
      // Pinch zoom also shrinks the visual viewport; leave the layout alone then.
      const keyboardOpen = viewport.scale <= 1.01 && window.innerHeight - viewport.height > 120;
      if (keyboardOpen) {
        element.style.setProperty('--app-height', `${viewport.height}px`);
        window.scrollTo(0, 0);
      } else {
        element.style.removeProperty('--app-height');
      }
    };

    viewport.addEventListener('resize', update);
    return () => {
      viewport.removeEventListener('resize', update);
      element.style.removeProperty('--app-height');
    };
  }, [ref]);
}
