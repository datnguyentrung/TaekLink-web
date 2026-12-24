import { useEffect, useState, useSyncExternalStore } from 'react';
import { PoomsaeSession } from '../pipeline/session';
import type { SessionState } from '../pipeline/session';
import { readForm, readUseGpu } from '../storage/preferences';
import { activeSet, readLibrary } from '../storage/rule-sets';

/** Owns one PoomsaeSession for the page's lifetime and tears every camera/model/worker down on unmount. */
export function useSession(): { session: PoomsaeSession; state: SessionState } {
  const [session] = useState(() => {
    // Dev-only knobs: ?poomsaeDelay=120 reproduces a slow device, ?poomsaeGpuFail=start|run a failing GPU.
    const params = new URLSearchParams(import.meta.env.DEV ? window.location.search : '');
    const delay = Number(params.get('poomsaeDelay'));
    const fail = params.get('poomsaeGpuFail');
    return new PoomsaeSession({
      useGpu: readUseGpu(),
      formId: readForm(), readRuleSet: () => activeSet(readLibrary()),
      debugGpuFailure: fail === 'start' || fail === 'run' ? fail : null,
      ...(Number.isFinite(delay) && delay > 0 ? { debugInferenceDelayMs: delay } : {}),
    });
  });
  const state = useSyncExternalStore(session.subscribe, session.getState);
  useEffect(() => {
    session.checkGpu();
    return () => session.dispose();
  }, [session]);
  return { session, state };
}
