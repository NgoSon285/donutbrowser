#!/usr/bin/env node
// Command-line runner (no UI, no queue). Don't run while the server is processing jobs: both use the same browser profile.
//   npm run cli -- "prompt" [-i a.jpg -i b.jpg] [-o out]
//   npm run cli -- -f prompts.txt [-o out]        # one job per line: prompt || img1, img2
//   npm run login                                  # open Chrome to log in manually
//   --account "Tên" (or id)                        # another muse.ai account (default: the main account)
import fs from 'node:fs';
import path from 'node:path';
import { OUT_DIR } from './config.mjs';
import { log } from './lib/log.mjs';
import { openSession, isLoggedIn } from './muse/browser.mjs';
import { runJob } from './muse/job.mjs';
import { parseLine } from './services/prompts.mjs';
import { db } from './store/db.mjs';
import { defaultAccount } from './services/accounts.mjs';

// the account's own browser (Chrome folder or Donut profile), always with a window
function pickAccount(want) {
  if (!want) return defaultAccount();
  const a = db.accounts.find(x => x.id === want || x.name.toLowerCase() === want.toLowerCase());
  if (!a) throw new Error(`Không có tài khoản "${want}". Có: ${db.accounts.map(x => x.name).join(', ')}`);
  return a;
}

function parseArgs(argv) {
  const a = { jobs: [], images: [], out: OUT_DIR, login: false, prompt: null, account: null };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--login') a.login = true;
    else if (v === '-i') a.images.push(path.resolve(argv[++i]));
    else if (v === '-o') a.out = path.resolve(argv[++i]);
    else if (v === '--account') a.account = argv[++i];
    else if (v === '-f') {
      const lines = fs.readFileSync(argv[++i], 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#'));
      a.jobs.push(...lines.map(parseLine).map(j => ({ ...j, images: j.images.map(p => path.resolve(p)) })));
    } else a.prompt = v;
  }
  if (a.prompt) a.jobs.unshift({ prompt: a.prompt, images: a.images });
  return a;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (a.login) {
    const s = await openSession({ account: pickAccount(a.account) });
    log('Đăng nhập muse.ai trong cửa sổ vừa mở, xong thì đóng cửa sổ.');
    await new Promise(r => s.onClose(r));
    return;
  }
  if (!a.jobs.length) {
    console.log('usage: npm run cli -- "prompt" [-i img] [-o dir] | -f prompts.txt   |   npm run login');
    process.exit(1);
  }
  for (const j of a.jobs) for (const p of j.images) if (!fs.existsSync(p)) throw new Error('Không thấy ảnh: ' + p);

  const s = await openSession({ account: pickAccount(a.account) });
  try {
    if (!(await isLoggedIn(s.page))) throw new Error('Chưa đăng nhập: cập nhật cookie hoặc chạy npm run login');
    for (const [n, job] of a.jobs.entries()) {
      log(`job ${n + 1}/${a.jobs.length}`);
      try { await runJob(s.page, job, a.out); } catch (e) { log('job lỗi:', e.message.split('\n')[0]); }
    }
  } finally {
    await s.close();
  }
}

main().catch(e => { console.error(e.message); process.exit(1); });
