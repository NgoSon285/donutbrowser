import { useCallback, useEffect, useState } from 'react';
import { storageSet } from '@/lib/utils';

const EVENT = 'smuse-theme';
const isDark = () => document.documentElement.classList.contains('dark');

/** Theme toggle shared by every caller (sidebar button, settings switch) via a window event. */
export function useTheme() {
  const [dark, setDark] = useState(isDark);

  useEffect(() => {
    const sync = () => setDark(isDark());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);

  const toggle = useCallback(() => {
    const next = !isDark();
    document.documentElement.classList.toggle('dark', next);
    storageSet('smuse.theme', next ? 'dark' : 'light');
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return { dark, toggle };
}
