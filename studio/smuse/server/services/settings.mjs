// User settings, stored in data.json under "settings". Every key has a default and a validator.
import { db, commit } from '../store/db.mjs';
import { RATIOS } from './prompts.mjs';
import { HttpError } from '../lib/http.mjs';
import { pushConfig } from './cloud.mjs';
import os from 'node:os';
import path from 'node:path';
import { OUT_DIR, ROOT, PROVIDERS } from '../config.mjs';

const int = (min, max) => v => Number.isInteger(v) && v >= min && v <= max;
const bool = v => typeof v === 'boolean';
const ratio = v => RATIOS.includes(v);
const text = max => v => typeof v === 'string' && v.length <= max;

export const expand = v => path.resolve(v.replace(/^~(?=$|\/)/, os.homedir()));
const inside = (child, parent) => { const r = path.relative(parent, child); return !r.startsWith('..') && !path.isAbsolute(r); };
/** '' = default <root>/out. Absolute or ~/…; must not expose the app folder (cookies, Chrome profile). */
export const isOutDir = v => {
  if (v === '') return true;
  if (typeof v !== 'string' || v.length > 500 || !/^[~/]/.test(v)) return false;
  const abs = expand(v);
  return inside(abs, OUT_DIR) || (!inside(abs, ROOT) && !inside(ROOT, abs));
};

/** key -> [default, validator, human hint for errors] */
export const SCHEMA = {
  headless: [false, bool, 'true/false'],
  autoRenameThread: [true, bool, 'true/false'],
  threadPrefix: ['SMUSE · ', text(30), 'tối đa 30 ký tự'],
  defaultImageRatio: ['1:1', ratio, RATIOS.join(', ')],
  defaultVideoRatio: ['9:16', ratio, RATIOS.join(', ')],
  defaultChain: [true, bool, 'true/false'],
  jobTimeoutMin: [20, int(3, 60), '3–60 phút'],
  quietSec: [30, int(10, 180), '10–180 giây'],
  textOnlySec: [300, int(60, 1200), '60–1200 giây'],
  uploadWaitSec: [2, int(1, 15), '1–15 giây'],
  aiProvider: ['claude', v => v in PROVIDERS, Object.keys(PROVIDERS).join(', ')],
  aiModel: ['', text(100), 'tối đa 100 ký tự; trống = mặc định'],
  aiBaseUrl: ['', v => v === '' || (typeof v === 'string' && v.length <= 300 && /^https?:\/\/\S+$/.test(v)), 'http(s)://…'],
  parallelProjects: [2, int(1, 6), '1–6 video cùng lúc'],
  clipRetries: [1, int(0, 3), '0–3 lần'],
  affiliateId: ['', v => v === '' || (typeof v === 'string' && /^\d{5,20}$/.test(v)), 'chỉ gồm số (vd 17381880250)'],
  affiliateSubId: ['', v => v === '' || (typeof v === 'string' && /^[A-Za-z0-9_]{1,40}(-[A-Za-z0-9_]{1,40}){0,4}$/.test(v)), 'tối đa 5 phần chữ/số, nối bằng "-"'],
  suploadEnabled: [false, bool, 'true/false'],
  suploadUrl: ['http://127.0.0.1:5050', v => typeof v === 'string' && v.length <= 300 && /^https?:\/\/\S+$/.test(v), 'http(s)://…'],
  donutUrl: ['http://127.0.0.1:10108', v => typeof v === 'string' && v.length <= 300 && /^https?:\/\/\S+$/.test(v), 'http(s)://…'],
  outDir: ['', isOutDir, 'đường dẫn tuyệt đối hoặc ~/…, không chứa thư mục app'],
};

/** Owned by Supabase (smuse_config.supload_enabled): set only by a cloud pull, never by the client. */
export const CLOUD_ONLY = ['suploadEnabled'];

export const DEFAULTS = Object.fromEntries(Object.entries(SCHEMA).map(([k, [d]]) => [k, d]));

/** Current settings merged over defaults (unknown/invalid stored keys are ignored). */
export function getSettings() {
  const stored = db.settings ?? {};
  return Object.fromEntries(Object.entries(SCHEMA).map(([k, [d, ok]]) => [k, k in stored && ok(stored[k]) ? stored[k] : d]));
}

/** Validate a partial update; throws HttpError(400) naming the first bad key. */
export function validateSettings(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new HttpError(400, 'Cài đặt không hợp lệ');
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in SCHEMA)) throw new HttpError(400, `Không có cài đặt "${k}"`);
    if (CLOUD_ONLY.includes(k)) throw new HttpError(403, 'Kết nối SUpload chỉ bật/tắt trên Supabase (bảng smuse_config, cột supload_enabled)');
    if (!SCHEMA[k][1](v)) throw new HttpError(400, `Giá trị "${k}" không hợp lệ (${SCHEMA[k][2]})`);
  }
  return patch;
}

export function updateSettings(patch) {
  db.settings = { ...getSettings(), ...validateSettings(patch) };
  commit();
  pushConfig();
  return getSettings();
}

export function resetSettings() {
  const cur = getSettings();
  db.settings = { ...DEFAULTS, ...Object.fromEntries(CLOUD_ONLY.map(k => [k, cur[k]])) }; // reset doesn't touch cloud-owned keys
  commit();
  pushConfig();
  return getSettings();
}

/** Where generated media goes: the user's folder, or <root>/out. */
export const outDir = () => (getSettings().outDir ? expand(getSettings().outDir) : OUT_DIR);

/** Timing values in ms for the muse driver. */
export function timing() {
  const s = getSettings();
  return { jobTimeoutMs: s.jobTimeoutMin * 60_000, quietMs: s.quietSec * 1000, textOnlyMs: s.textOnlySec * 1000, uploadWaitMs: s.uploadWaitSec * 1000 };
}
