// Donut Browser's local REST API (default http://127.0.0.1:10108): list profiles, start one and get its CDP port.
// The bearer token is in Donut → Settings → API; it stays on this machine (donut-key.txt), never synced.
import fs from 'node:fs';
import { DONUT_KEY_FILE } from '../config.mjs';
import { HttpError } from '../lib/http.mjs';
import { getSettings } from '../services/settings.mjs';

const base = () => getSettings().donutUrl.replace(/\/+$/, '');

export const hasDonutToken = () => !!readToken();
const readToken = () => (fs.existsSync(DONUT_KEY_FILE) ? fs.readFileSync(DONUT_KEY_FILE, 'utf8').trim() : '');

/** Save ('' = remove) the Donut API token. */
export function saveDonutToken(token) {
  const t = String(token ?? '').trim();
  if (t.length > 500 || /\s/.test(t)) throw new HttpError(400, 'Token Donut không hợp lệ');
  if (t) fs.writeFileSync(DONUT_KEY_FILE, t, { mode: 0o600 });
  else fs.rmSync(DONUT_KEY_FILE, { force: true });
}

/** Donut's status codes as messages a person can act on (unit-tested). */
export function donutError(status, body = '') {
  const text = String(body).trim().slice(0, 200);
  switch (status) {
    case 401: return 'Token Donut sai hoặc chưa nhập (Donut → Cài đặt → API)';
    case 402: return 'Donut từ chối điều khiển trình duyệt (402: cần quyền browser automation)';
    case 404: return 'Không tìm thấy profile trong Donut (đã xoá?). Chọn lại profile trong Cài đặt → muse.ai';
    case 409: return `Profile Donut đang bận${text ? `: ${text}` : ''}`;
    case 429: return 'Donut báo gọi API quá nhiều, thử lại sau ít phút';
    default: return `Donut lỗi ${status}${text ? `: ${text}` : ''}`;
  }
}

async function call(method, pathname, body) {
  const token = readToken();
  if (!token) throw Object.assign(new HttpError(400, donutError(401)), { donutStatus: 401 });
  let res;
  try {
    res = await fetch(base() + pathname, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(120_000), // a first run can wait for the browser to start
    });
  } catch {
    throw Object.assign(new HttpError(502, `Không kết nối được Donut ở ${base()}. Mở Donut Browser và bật API (Cài đặt → API).`), { donutStatus: 0 });
  }
  const text = await res.text();
  if (!res.ok) throw Object.assign(new HttpError(res.status >= 500 ? 502 : 400, donutError(res.status, text)), { donutStatus: res.status });
  return text ? JSON.parse(text) : null;
}

/** Profiles in Donut: [{ id, name, browser, running }] */
export async function donutProfiles() {
  const { profiles = [] } = await call('GET', '/v1/profiles');
  return profiles.map(p => ({ id: p.id, name: p.name, browser: p.browser, running: !!p.is_running }));
}

/** Start (or take over, if already open) a profile -> { port, attached }. */
export async function runDonutProfile(id, { headless = false } = {}) {
  const r = await call('POST', `/v1/profiles/${encodeURIComponent(id)}/run`, { headless });
  if (!Number.isInteger(r?.remote_debugging_port)) throw new HttpError(502, 'Donut không trả về cổng CDP');
  return { port: r.remote_debugging_port, attached: !!r.attached };
}

export const killDonutProfile = id => call('POST', `/v1/profiles/${encodeURIComponent(id)}/kill`);

/** Status for the settings dialog; never throws. */
export async function donutStatus() {
  if (!hasDonutToken()) return { url: base(), hasToken: false, ok: false, error: null, profiles: [] };
  try {
    return { url: base(), hasToken: true, ok: true, error: null, profiles: await donutProfiles() };
  } catch (e) {
    return { url: base(), hasToken: true, ok: false, error: e.message, profiles: [] };
  }
}
