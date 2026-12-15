import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** URL for a project-relative file served by /files. */
// one encoded segment: a custom output folder gives '../..' paths the browser would otherwise collapse
export const fileUrl = (p: string) => '/files/' + encodeURIComponent(p);

export const isVideo = (p: string) => /\.mp4$/i.test(p);

export const fmtTime = (ms?: number | null) =>
  ms ? new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';

export const fmtDuration = (from?: number | null, to?: number | null) => {
  if (!from) return '';
  const s = Math.round(((to ?? Date.now()) - from) / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}p ${s % 60}s`;
};

export function storageGet(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function storageSet(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}
