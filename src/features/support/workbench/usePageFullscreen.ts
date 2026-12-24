import { useCallback, useEffect, useState } from 'react';

/**
 * Full screen that also works on iPhone, where Safari has no element fullscreen: the caller stretches its box over the
 * page while `full` is true, and the root attribute hides the app header (see SupportLayout). Where the browser does
 * support it, its own bars are hidden as well.
 */
export function usePageFullscreen(available = true) {
  const [on, setOn] = useState(false);
  if (on && !available) setOn(false);
  const full = on && available;

  const toggle = useCallback(() => {
    if (!on) void document.documentElement.requestFullscreen?.()?.catch(() => undefined);
    setOn(!on);
  }, [on]);

  useEffect(() => {
    if (!full) return;
    const root = document.documentElement;
    root.dataset.stageFull = '';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOn(false);
    };
    const onChange = () => {
      if (!document.fullscreenElement) setOn(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      delete root.dataset.stageFull;
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [full]);

  return { full, toggle };
}
