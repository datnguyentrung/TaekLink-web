import { useCallback, useEffect, useState } from 'react';
import { RULES_KEY, readLibrary, writeLibrary } from '../storage/rule-sets';
import type { Library } from '../storage/rule-sets';

/**
 * The rule sets, kept in step with other tabs. `revision` changes when the values on screen are replaced wholesale
 * (another set picked, restored, imported), so half-typed drafts can be thrown away.
 */
export function useRuleLibrary() {
  const [library, setLibrary] = useState<Library>(readLibrary);
  const [saveFailed, setSaveFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key !== RULES_KEY && e.key !== null) return;
      setLibrary(readLibrary());
      setRevision((n) => n + 1);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const update = useCallback(
    (change: (current: Library) => Library, replaced = false) => {
      const next = change(library);
      setLibrary(next);
      setSaveFailed(!writeLibrary(next));
      if (replaced) setRevision((n) => n + 1);
    },
    [library],
  );

  return { library, update, revision, saveFailed };
}

export type RuleLibrary = ReturnType<typeof useRuleLibrary>;
