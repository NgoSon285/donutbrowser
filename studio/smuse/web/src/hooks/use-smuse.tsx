// App-wide store: server state (refetched on SSE "state" events), live log lines, current project.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { DEFAULT_PROJECT_ID, type AppState, type Job, type Storyboard } from '@/lib/types';
import { storageGet, storageSet } from '@/lib/utils';
import { diffNotices, type Notice } from '@/lib/notify';

/** Desktop notifications: per browser, opt-in in Settings -> System (the browser asks for permission). */
export const desktopNotify = {
  supported: () => typeof Notification !== 'undefined',
  on: () => storageGet('smuse.notify') === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted',
  async enable(on: boolean) {
    if (on && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      if ((await Notification.requestPermission()) !== 'granted') return false;
    }
    storageSet('smuse.notify', on ? '1' : '0');
    return on;
  },
};

const seenNotices = new Set<string>();
function announce(n: Notice) {
  if (seenNotices.has(n.id)) return;
  seenNotices.add(n.id);
  const t = n.level === 'error' ? toast.error : n.level === 'success' ? toast.success : toast.info;
  t(n.title, { description: n.body || undefined });
  // only when the tab is in the background: in front, the toast is enough
  if (desktopNotify.on() && document.visibilityState !== 'visible') {
    try { new Notification(n.title, { body: n.body, tag: n.id, icon: '/favicon.svg' }); } catch { /* some browsers need a service worker */ }
  }
}

interface Store {
  state: AppState | null;
  logs: string[];
  connected: boolean;
  projectId: string;
  setProjectId: (id: string) => void;
  refresh: () => Promise<void>;
  /** Run an API call, toast its error, refresh on success. */
  run: <T>(fn: () => Promise<T>, success?: string | ((r: T) => string)) => Promise<T | undefined>;
}

const Ctx = createContext<Store | null>(null);

export function SmuseProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);
  const [projectId, setProjectIdRaw] = useState(() => storageGet('smuse.project') || DEFAULT_PROJECT_ID);
  const inflight = useRef<Promise<void> | null>(null);
  const last = useRef<AppState | null>(null);

  const refresh = useCallback((): Promise<void> => {
    if (inflight.current) return inflight.current; // coalesce bursts of "state" events
    const p: Promise<void> = api.state()
      .then(s => {
        diffNotices(last.current, s).forEach(announce);
        last.current = s;
        setState(s);
        setLogs(l => (l.length ? l : s.logs));
      })
      .catch(e => { toast.error('Không tải được dữ liệu: ' + (e as Error).message); })
      .finally(() => { inflight.current = null; });
    inflight.current = p;
    return p;
  }, []);

  useEffect(() => {
    refresh();
    const es = new EventSource('/api/events');
    es.onopen = () => { setConnected(true); refresh(); };
    es.onerror = () => setConnected(false);
    es.addEventListener('state', () => refresh());
    es.addEventListener('log', e => setLogs(l => [...l.slice(-299), JSON.parse((e as MessageEvent).data)]));
    return () => es.close();
  }, [refresh]);

  const setProjectId = useCallback((id: string) => { setProjectIdRaw(id); storageSet('smuse.project', id); }, []);

  // fall back to the default project if the selected one was deleted
  useEffect(() => {
    if (state && !state.projects.some(p => p.id === projectId)) setProjectId(DEFAULT_PROJECT_ID);
  }, [state, projectId, setProjectId]);

  const run = useCallback(async <T,>(fn: () => Promise<T>, success?: string | ((r: T) => string)) => {
    try {
      const r = await fn();
      if (success) toast.success(typeof success === 'function' ? success(r) : success);
      await refresh();
      return r;
    } catch (e) {
      toast.error((e as Error).message);
      return undefined;
    }
  }, [refresh]);

  const value = useMemo(() => ({ state, logs, connected, projectId, setProjectId, refresh, run }), [state, logs, connected, projectId, setProjectId, refresh, run]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSmuse() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSmuse must be used inside <SmuseProvider>');
  return v;
}

/** Jobs / storyboards of the current project, newest first. */
export function useProjectData() {
  const { state, projectId } = useSmuse();
  return useMemo(() => {
    const jobs = (state?.jobs ?? []).filter(j => j.projectId === projectId).sort((a, b) => b.created - a.created);
    const storyboards = (state?.storyboards ?? []).filter(s => s.projectId === projectId).sort((a, b) => b.created - a.created);
    const project = state?.projects.find(p => p.id === projectId);
    return { project, jobs, storyboards };
  }, [state, projectId]);
}

/** Latest job for each clip of a storyboard (a retry supersedes the older attempt). */
export function clipJobs(sb: Storyboard, jobs: Job[]) {
  return sb.clips.map((_, i) => jobs.filter(j => j.storyboardId === sb.id && j.clipIndex === i).sort((a, b) => b.created - a.created)[0]);
}
