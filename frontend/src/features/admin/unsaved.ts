import { createContext, useContext, useEffect } from 'react';

/**
 * Lets each admin form say it has changes that are not stored yet, so the panel
 * can ask before a page switch or "Terug naar start" throws them away. Without
 * it, edits were dropped silently and looked as if they had been accepted.
 */
export interface UnsavedRegistry {
  report: (key: string, dirty: boolean) => void;
}

export const UnsavedContext = createContext<UnsavedRegistry>({ report: () => undefined });

/** Call in every form with its own key and its `dirty` flag. */
export function useUnsaved(key: string, dirty: boolean) {
  const { report } = useContext(UnsavedContext);

  useEffect(() => {
    report(key, dirty);
  }, [report, key, dirty]);

  // A form that goes away has nothing left to lose.
  useEffect(() => () => report(key, false), [report, key]);
}
