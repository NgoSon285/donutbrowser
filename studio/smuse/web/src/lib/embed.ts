// Inside Donut Browser (its Studio page): Donut opens `?embed=donut&theme=dark|light` and posts
// `{ source: 'donut', type: 'theme', mode }` whenever its theme changes. Embedded, SMUSE hides its logo
// and theme toggle and follows Donut's light/dark mode. Pure helpers are unit-tested (test/embed.test.mjs).

export type Mode = 'light' | 'dark';

export function parseEmbed(search: string): { embedded: boolean; theme: Mode | null } {
  const q = new URLSearchParams(search);
  const embedded = q.get('embed') === 'donut';
  return { embedded, theme: embedded ? (q.get('theme') === 'dark' ? 'dark' : 'light') : null };
}

/** The mode in a message from Donut, or null. Only the parent frame is listened to. */
export function donutThemeFrom(event: { source?: unknown; data?: unknown } | null, parent: unknown): Mode | null {
  const d = event?.data as { source?: string; type?: string; mode?: string } | undefined;
  if (event?.source !== parent || !d || typeof d !== 'object' || d.source !== 'donut' || d.type !== 'theme') return null;
  return d.mode === 'dark' || d.mode === 'light' ? d.mode : null;
}

export const EMBED = typeof window === 'undefined' ? { embedded: false, theme: null } : parseEmbed(window.location.search);

/** Calls cb(mode) whenever Donut changes its theme; returns the unsubscribe. */
export function onDonutTheme(cb: (mode: Mode) => void) {
  const handler = (e: MessageEvent) => {
    const mode = donutThemeFrom(e, window.parent);
    if (mode) cb(mode);
  };
  window.addEventListener('message', handler);
  return () => window.removeEventListener('message', handler);
}
