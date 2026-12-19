#!/usr/bin/env node
// Runs after `pnpm install` (postinstall): gets the studio apps ready so one install is enough.
//   smuse:   npm ci + build its UI, only when its lockfile changed or nothing is built yet
//   SUpload: a .venv with its requirements, only when requirements.txt changed
// Never fails the install: a missing Python or a network error prints what to do instead.
// Skipped in CI (Donut's workflows run `pnpm install` too) and with DONUT_SKIP_STUDIO=1.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const STUDIO = path.dirname(fileURLToPath(import.meta.url));
const SMUSE = path.join(STUDIO, 'smuse');
const SUPLOAD = path.join(STUDIO, 'supload');
const WIN = process.platform === 'win32';
const say = (...m) => console.log('[studio]', ...m);

/** Runs a command; true when it exits 0. Windows needs a shell for npm/pnpm shims. */
function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: WIN });
  return r.status === 0;
}

/** mtime of a file, 0 when it is missing. */
const mtime = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

/** Whether `target` is missing or older than any of `sources`. */
function stale(target, sources) {
  const t = mtime(target);
  return !t || sources.some(s => mtime(s) > t);
}

function smuse() {
  if (!fs.existsSync(path.join(SMUSE, 'package.json'))) return; // removed: nothing to set up
  const lock = path.join(SMUSE, 'package-lock.json');
  const installed = path.join(SMUSE, 'node_modules', '.package-lock.json');
  if (stale(installed, [lock])) {
    say('smuse: cài thư viện (npm ci)…');
    if (!run('npm', ['ci', '--no-audit', '--no-fund'], SMUSE)) return say('smuse: npm ci lỗi, chạy lại `pnpm install` sau khi kiểm tra mạng');
  }
  const built = path.join(SMUSE, 'web', 'dist', 'index.html');
  if (stale(built, [installed, ...files(path.join(SMUSE, 'web', 'src')), path.join(SMUSE, 'web', 'index.html')])) {
    say('smuse: build giao diện…');
    if (!run('npm', ['run', 'build'], SMUSE)) return say('smuse: build giao diện lỗi');
  }
  say('smuse: sẵn sàng');
}

/** Every file under dir (the UI sources are a few dozen files). */
function files(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

/** A Python 3.10+ on PATH: python3, python, or the Windows launcher. */
function findPython() {
  for (const [cmd, pre] of [['python3', []], ['python', []], ['py', ['-3']]]) {
    const r = spawnSync(cmd, [...pre, '-c', 'import sys; print(sys.version_info >= (3, 10))'], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim() === 'True') return [cmd, pre];
  }
  return null;
}

function supload() {
  if (!fs.existsSync(path.join(SUPLOAD, 'requirements.txt'))) return;
  const venv = path.join(SUPLOAD, '.venv');
  const py = WIN ? path.join(venv, 'Scripts', 'python.exe') : path.join(venv, 'bin', 'python');
  const marker = path.join(venv, '.supload-installed');
  const reqs = path.join(SUPLOAD, 'requirements.txt');
  if (fs.existsSync(py) && !stale(marker, [reqs])) return say('SUpload: sẵn sàng');
  if (!fs.existsSync(py)) {
    const found = findPython();
    if (!found) return say('SUpload: không thấy Python 3.10+ (python3/python/py). Cài Python rồi chạy lại `pnpm install`.');
    say('SUpload: tạo môi trường ảo .venv…');
    if (!run(found[0], [...found[1], '-m', 'venv', venv], SUPLOAD)) return say('SUpload: không tạo được .venv');
  }
  say('SUpload: cài thư viện Python…');
  if (!run(py, ['-m', 'pip', 'install', '-q', '-r', reqs], SUPLOAD)) return say('SUpload: pip install lỗi, chạy lại `pnpm install` sau khi kiểm tra mạng');
  fs.writeFileSync(marker, new Date().toISOString());
  say('SUpload: sẵn sàng');
}

function ffmpeg() {
  if (!fs.existsSync(path.join(SMUSE, 'package.json'))) return; // only SMUSE needs it
  const r = spawnSync(process.env.FFMPEG || 'ffmpeg', ['-version'], { encoding: 'utf8' });
  if (r.status !== 0) say('Chưa có ffmpeg: smuse cần nó để ghép video (macOS: brew install ffmpeg · Windows: winget install ffmpeg · Linux: apt install ffmpeg)');
}

if (process.env.CI || process.env.DONUT_SKIP_STUDIO === '1') {
  say('bỏ qua (CI hoặc DONUT_SKIP_STUDIO=1)');
} else {
  for (const step of [smuse, supload, ffmpeg]) {
    try { step(); } catch (e) { say(`lỗi: ${e.message}`); }
  }
}
