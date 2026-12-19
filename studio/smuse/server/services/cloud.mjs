// Cloud copy of the config in Supabase (table public.smuse_config, row id 'default'):
// settings (data.json "settings") + secrets (ai-keys.json, addlivetag-key.txt).
// Local files stay the working copy; Supabase is the shared copy other machines pull from.
// Uses the secret (service_role) key through PostgREST: the table has RLS on and no policies,
// so only this server can read it. The key never leaves the server.
import fs from 'node:fs';
import { AI_KEYS_FILE, ADDLIVETAG_KEY_FILE, SUPABASE_FILE } from '../config.mjs';
import { db, commit } from '../store/db.mjs';
import { HttpError } from '../lib/http.mjs';
import { log } from '../lib/log.mjs';

const ROW = 'default';
let status = { state: 'off', at: null, error: null }; // off | ok | error
let lastSeen = null; // updated_at of the cloud row we last pulled or pushed

const conf = () => {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) return { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SECRET_KEY };
  try { const c = JSON.parse(fs.readFileSync(SUPABASE_FILE, 'utf8')); return c.url && c.key ? c : null; } catch { return null; }
};

/** For the UI: never the key itself. */
export const cloudStatus = () => ({ configured: !!conf(), url: conf()?.url ?? '', ...status });

async function rest(method, query = '', body) {
  const c = conf();
  const res = await fetch(`${c.url.replace(/\/+$/, '')}/rest/v1/smuse_config${query}`, {
    method,
    headers: {
      apikey: c.key,
      Authorization: `Bearer ${c.key}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(res.status === 401 || res.status === 403 ? 'Supabase từ chối key (cần secret / service_role key)' : `Supabase ${res.status}: ${e.message || res.statusText}`);
  }
  return res.json();
}

/** Local secrets as one object (unit-tested shape). */
export function readSecrets() {
  let aiKeys = {};
  try { aiKeys = JSON.parse(fs.readFileSync(AI_KEYS_FILE, 'utf8')); } catch { /* none yet */ }
  const addlivetag = fs.existsSync(ADDLIVETAG_KEY_FILE) ? fs.readFileSync(ADDLIVETAG_KEY_FILE, 'utf8').trim() : '';
  return { aiKeys, addlivetag };
}

function writeSecrets({ aiKeys = {}, addlivetag = '' } = {}) {
  fs.writeFileSync(AI_KEYS_FILE, JSON.stringify(aiKeys, null, 1), { mode: 0o600 });
  if (addlivetag) fs.writeFileSync(ADDLIVETAG_KEY_FILE, addlivetag, { mode: 0o600 });
  else fs.rmSync(ADDLIVETAG_KEY_FILE, { force: true });
}

/** Settings about this machine (Donut Browser runs on it): never pushed, kept on pull. */
export const MACHINE_ONLY = ['donutUrl'];
const machineOnly = src => Object.fromEntries(MACHINE_ONLY.filter(k => src && k in src).map(k => [k, src[k]]));
const withoutMachineOnly = src => Object.fromEntries(Object.entries(src).filter(([k]) => !MACHINE_ONLY.includes(k)));

const mark = (state, error = null) => { status = { state, at: Date.now(), error }; };

let pushing = Promise.resolve();
/** Upload settings + secrets. Fire-and-forget from save paths; serialized so writes land in order. */
export function pushConfig() {
  if (!conf()) return pushing;
  pushing = pushing.then(async () => {
    try {
      // suploadEnabled is owned by the supload_enabled column: never pushed, so the DB value stays authoritative
      const { suploadEnabled, ...local } = db.settings ?? {};
      const settings = withoutMachineOnly(local);
      // updated_at is set by the DB trigger; remember the stored value so the watcher won't pull our own write back
      const [row] = await rest('POST', '?select=updated_at', { id: ROW, settings, secrets: readSecrets() });
      lastSeen = row?.updated_at ?? lastSeen;
      mark('ok');
    } catch (e) {
      mark('error', e.message);
      log(`Supabase: không lưu được config: ${e.message}`);
    }
  });
  return pushing;
}

/**
 * Startup / connect: the cloud copy wins when it exists (another machine may have changed it);
 * otherwise the local config is uploaded as the first copy. Returns 'pulled' | 'pushed' | 'off'.
 */
export async function pullConfig() {
  if (!conf()) { status = { state: 'off', at: null, error: null }; return 'off'; }
  try {
    const [row] = await rest('GET', `?id=eq.${ROW}&select=settings,secrets,supload_enabled,updated_at`);
    if (!row) { await pushConfig(); return 'pushed'; }
    // SUpload on/off comes only from its column (flipped in the Supabase table editor), never from settings jsonb
    const { suploadEnabled, ...settings } = row.settings ?? {};
    db.settings = { ...withoutMachineOnly(settings), ...machineOnly(db.settings), suploadEnabled: row.supload_enabled === true };
    commit(); // persist + tell open browsers to refetch
    lastSeen = row.updated_at;
    writeSecrets(row.secrets);
    mark('ok');
    log('Supabase: đã tải config từ cloud');
    return 'pulled';
  } catch (e) {
    mark('error', e.message);
    log(`Supabase: không tải được config, dùng bản trên máy: ${e.message}`);
    return 'error';
  }
}

/** Save (or clear, with empty values) the Supabase connection, then sync. */
export async function connectCloud(url, key) {
  const u = String(url ?? '').trim(), k = String(key ?? '').trim();
  if (!u && !k) {
    fs.rmSync(SUPABASE_FILE, { force: true });
    status = { state: 'off', at: null, error: null };
    return cloudStatus();
  }
  if (!/^https:\/\/[\w-]+\.supabase\.co\/?$/.test(u)) throw new HttpError(400, 'URL Supabase có dạng https://<project>.supabase.co');
  if (k.length < 20 || /\s/.test(k)) throw new HttpError(400, 'Secret key không hợp lệ');
  const prev = fs.existsSync(SUPABASE_FILE) ? fs.readFileSync(SUPABASE_FILE) : null;
  fs.writeFileSync(SUPABASE_FILE, JSON.stringify({ url: u, key: k }), { mode: 0o600 });
  const r = await pullConfig();
  if (r === 'error') { // don't keep a connection that doesn't work
    if (prev) fs.writeFileSync(SUPABASE_FILE, prev, { mode: 0o600 }); else fs.rmSync(SUPABASE_FILE, { force: true });
    throw new HttpError(400, status.error);
  }
  return { ...cloudStatus(), result: r };
}

/**
 * One watcher tick: pull when the cloud row changed since we last saw it (edited in the Supabase
 * table editor or by another machine). Cheap: only updated_at is read. Returns true if it pulled.
 */
export async function checkCloud() {
  if (!conf()) return false;
  try {
    await pushing; // let a pending local save land first, so it isn't mistaken for a cloud change
    const [row] = await rest('GET', `?id=eq.${ROW}&select=updated_at`);
    if (!row || Date.parse(row.updated_at) === Date.parse(lastSeen)) return false; // same instant, any format
    return (await pullConfig()) === 'pulled';
  } catch (e) {
    mark('error', e.message);
    return false;
  }
}

/**
 * Poll every 10 s. ponytail: polling, not Supabase Realtime (no extra dependency / websocket);
 * switch to a Realtime subscription if 10 s of lag or the request count ever matters.
 */
export function watchCloud(everyMs = 10_000) {
  const t = setInterval(checkCloud, everyMs);
  t.unref(); // never keeps the process alive
  return t;
}
