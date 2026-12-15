#!/usr/bin/env node
// `pnpm start`: the studio apps (SUpload, then SMUSE) and Donut Browser (`tauri dev`) together.
// First brings the studio apps up to date (studio/install.mjs: instant when nothing changed, e.g. after
// a `git pull` that `pnpm install` would skip). Closing Donut or Ctrl+C stops all of them.
// Extra arguments go to `tauri dev`.
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIN = process.platform === 'win32';
const children = [];

function start(name, cmd, args) {
  const p = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: WIN });
  p.on('exit', code => {
    console.log(`[start] ${name} đã dừng (mã ${code})`);
    stopAll(); // one gone: the rest follow, so nothing is left running in the background
  });
  children.push(p);
  return p;
}

let stopping = false;
function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const p of children) if (p.exitCode == null) p.kill('SIGTERM');
  setTimeout(() => process.exit(0), 3_000).unref();
}

for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, stopAll);

spawnSync(process.execPath, [path.join(ROOT, 'studio', 'install.mjs')], { cwd: ROOT, stdio: 'inherit' });
start('studio', process.execPath, [path.join(ROOT, 'studio', 'smuse', 'scripts', 'start-all.mjs'), '--supload']);
start('Donut', 'pnpm', ['tauri', 'dev', ...process.argv.slice(2)]);
