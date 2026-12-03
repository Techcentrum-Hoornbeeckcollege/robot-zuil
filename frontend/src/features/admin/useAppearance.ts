import { useEffect, useState } from 'react';

export type Appearance = 'light' | 'dark' | 'system';

const KEY = 'appearance';

function read(): Appearance {
  const stored = window.localStorage.getItem(KEY);
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

/**
 * Light/dark/system for the admin panel only; the visitor screens keep their
 * bright colours. Returns whether the panel should be dark right now.
 */
export function useAppearance(): [Appearance, (next: Appearance) => void, boolean] {
  const [appearance, setAppearance] = useState<Appearance>(read);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }, []);

  const set = (next: Appearance) => {
    window.localStorage.setItem(KEY, next);
    setAppearance(next);
  };

  const dark = appearance === 'dark' || (appearance === 'system' && systemDark);
  return [appearance, set, dark];
}
