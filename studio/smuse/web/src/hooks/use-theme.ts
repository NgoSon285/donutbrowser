import { useCallback, useEffect, useState } from 'react';
import { storageSet } from '@/lib/utils';
import { EMBED, onDonutTheme } from '@/lib/embed';

const EVENT = 'smuse-theme';
const isDark = () => document.documentElement.classList.contains('dark');

/** Theme toggle shared by every caller (sidebar button, settings switch) via a window event. */
export function useTheme() {
  const [dark, setDark] = useState(isDark);

  useEffect(() => {
    const sync = () => setDark(isDark());
    window.addEventListener(EVENT, sync);
    // embedded in Donut: follow its theme, never store it (the standalone choice stays as it was)
    const stop = EMBED.embedded
      ? onDonutTheme(mode => { document.documentElement.classList.toggle('dark', mode === 'dark'); window.dispatchEvent(new Event(EVENT)); })
      : undefined;
    return () => { window.removeEventListener(EVENT, sync); stop?.(); };
  }, []);

  const toggle = useCallback(() => {
    const next = !isDark();
    document.documentElement.classList.toggle('dark', next);
    storageSet('smuse.theme', next ? 'dark' : 'light');
    window.dispatchEvent(new Event(EVENT));
  }, []);

  /** false inside Donut: the theme comes from Donut there. */
  return { dark, toggle, canToggle: !EMBED.embedded };
}
