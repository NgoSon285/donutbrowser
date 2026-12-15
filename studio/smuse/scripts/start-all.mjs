#!/usr/bin/env node
// One command for the whole studio: checks Donut Browser, starts SUpload if it is not running, then SMUSE.
//   npm run start-all                     # SUpload started only when the SUpload connection is on in Settings
//   npm run start-all -- --supload        # always start SUpload
//   SUPLOAD_DIR=/path/to/SUpload npm run start-all
// Ctrl+C stops what this script started (a SUpload or Donut that was already running is left alone).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT } from '../server/config.mjs';
import { getSettings } from '../server/services/settings.mjs';
import { db } from '../server/store/db.mjs';
import { donutStatus } from '../server/donut/client.mjs';

const args = process.argv.slice(2);
const started = [];
const say = (...m) => console.log('[start-all]', ...m);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function reachable(url) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(3_000) }); return r.status < 500; } catch { return false; }
}
async function waitFor(url, seconds) {
  for (let i = 0; i < seconds; i++) { if (await reachable(url)) return true; await sleep(1_000); }
  return false;
}

/** The SUpload checkout: SUPLOAD_DIR, or a sibling folder named SUpload / supload. */
export function findSUpload(env = process.env, root = ROOT) {
  const tries = [env.SUPLOAD_DIR, path.join(root, '..', 'SUpload'), path.join(root, '..', 'supload')].filter(Boolean);
  return tries.find(d => fs.existsSync(path.join(d, 'app.py'))) ?? null;
}

/** SUpload's own virtualenv if it has one, else the system Python. */
export function pythonFor(dir, platform = process.platform) {
  const venv = platform === 'win32' ? path.join(dir, '.venv', 'Scripts', 'python.exe') : path.join(dir, '.venv', 'bin', 'python');
  return fs.existsSync(venv) ? venv : platform === 'win32' ? 'python' : 'python3';
}

function child(name, cmd, argv, opts) {
  const p = spawn(cmd, argv, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = line => line && console.log(`[${name}] ${line}`);
  for (const s of [p.stdout, p.stderr]) s.setEncoding('utf8').on('data', d => d.split('\n').forEach(tag));
  p.on('exit', code => say(`${name} đã dừng (mã ${code})`));
  started.push({ name, p });
  return p;
}

async function donut() {
  if (!db.accounts.some(a => a.browserMode === 'donut')) return;
  const st = await donutStatus();
  if (st.ok) return say(`Donut Browser: OK, ${st.profiles.length} profile`);
  say(`Donut Browser chưa sẵn sàng: ${st.error ?? 'chưa có token'}`);
  if (process.platform === 'darwin' && st.hasToken) {
    say('Thử mở Donut Browser…');
    spawn('open', ['-a', 'Donut Browser'], { stdio: 'ignore' }).on('error', () => {});
    for (let i = 0; i < 30; i++) { await sleep(1_000); if ((await donutStatus()).ok) return say('Donut Browser: OK'); }
  }
  say('Tài khoản dùng Donut sẽ tự thử lại khi Donut mở (xem Kiểm tra hệ thống).');
}

async function supload() {
  const s = getSettings();
  if (!s.suploadEnabled && !args.includes('--supload')) return;
  const url = s.suploadUrl.replace(/\/+$/, '');
  if (await reachable(`${url}/api/pages`)) return say(`SUpload đang chạy ở ${url}`);
  const dir = findSUpload();
  if (!dir) return say('Không thấy thư mục SUpload. Đặt SUPLOAD_DIR=/đường/dẫn/SUpload rồi chạy lại.');
  const port = new URL(url).port || '5050';
  say(`Mở SUpload (${dir}) ở cổng ${port}…`);
  child('SUpload', pythonFor(dir), ['app.py', '--no-browser'], { cwd: dir, env: { ...process.env, PORT: port } });
  say((await waitFor(`${url}/api/pages`, 60)) ? `SUpload: OK ${url}` : 'SUpload chưa trả lời sau 60 giây, xem log [SUpload] ở trên.');
}

function stopAll() {
  for (const { p } of started.reverse()) if (p.exitCode == null) p.kill('SIGTERM');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await donut();
  await supload();
  say('Mở SMUSE…');
  const smuse = child('SMUSE', process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { cwd: ROOT, env: process.env });
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => { say('Đang tắt…'); stopAll(); setTimeout(() => process.exit(0), 3_000).unref(); });
  smuse.on('exit', () => { stopAll(); setTimeout(() => process.exit(0), 1_000).unref(); });
}
