// Daily copy of data.json (projects, jobs, campaigns, accounts) into backups/, keeping the newest KEEP days.
// Cookies, API keys and media are not copied: keys live in their own files, media in out/.
import fs from 'node:fs';
import path from 'node:path';
import { BACKUP_DIR, DATA_FILE } from '../config.mjs';
import { log } from '../lib/log.mjs';

export const KEEP = 14;
const NAME = /^data-(\d{4}-\d{2}-\d{2})\.json$/;
const day = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

/** Today's backup if there is none yet, then drop all but the newest `keep` (unit-tested). Returns the file written or null. */
export function backupData(now = Date.now(), { dir = BACKUP_DIR, src = DATA_FILE, keep = KEEP } = {}) {
  if (!fs.existsSync(src)) return null;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `data-${day(now)}.json`);
  let wrote = null;
  if (!fs.existsSync(file)) {
    fs.copyFileSync(src, file);
    wrote = file;
  }
  const old = fs.readdirSync(dir).filter(f => NAME.test(f)).sort().reverse().slice(keep);
  for (const f of old) fs.rmSync(path.join(dir, f));
  return wrote;
}

/** Called from the server's 5-minute tick; never throws. */
export function backupTick() {
  try {
    const f = backupData();
    if (f) log(`Đã sao lưu dữ liệu: ${path.basename(f)}`);
  } catch (e) {
    log('Không sao lưu được data.json:', e.message);
  }
}
