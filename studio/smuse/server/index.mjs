#!/usr/bin/env node
// SMUSE server: JSON API + SSE + media files + built UI.  npm start -> http://127.0.0.1:7788
import http from 'node:http';
import { HOST, PORT } from './config.mjs';
import { createRouter, send, HttpError } from './lib/http.mjs';
import { log } from './lib/log.mjs';
import { db } from './store/db.mjs';
import { kick, shutdown } from './services/worker.mjs';
import { pullConfig, watchCloud } from './services/cloud.mjs';
import projectRoutes from './routes/projects.mjs';
import jobRoutes from './routes/jobs.mjs';
import storyboardRoutes from './routes/storyboards.mjs';
import accountRoutes from './routes/account.mjs';
import fileRoutes, { handleFiles, handleStatic } from './routes/files.mjs';
import campaignRoutes from './routes/campaigns.mjs';
import { dailyTick, resumeCampaigns } from './services/campaigns.mjs';
import { backupTick } from './services/backup.mjs';

const router = createRouter();
for (const register of [projectRoutes, jobRoutes, storyboardRoutes, accountRoutes, fileRoutes, campaignRoutes]) register(router);

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    // CSRF: other websites must not drive this local API through the user's browser
    if (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new HttpError(403, 'forbidden');

    if (req.method === 'GET' && url.pathname.startsWith('/files/')) return handleFiles(req, res, url.pathname);
    if (url.pathname.startsWith('/api/')) {
      const m = router.match(req.method, url.pathname);
      if (!m) throw new HttpError(404, 'not found');
      return await m.handler({ req, res, params: m.params, query: url.searchParams });
    }
    if (req.method === 'GET') return handleStatic(req, res, url.pathname);
    throw new HttpError(404, 'not found');
  } catch (e) {
    if (res.headersSent) return res.end();
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) log('HTTP 500', req.method, url.pathname, e.message);
    send(res, status, { error: e.message });
  }
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.once(sig, async () => {
    log(`Nhận ${sig}, đóng Chrome và thoát…`);
    server.close();
    await shutdown(); // a running job stays "running" in memory but restarts as pending next launch
    process.exit(0);
  });
}

server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`Cổng ${PORT} đang được dùng — SMUSE có thể đang chạy rồi (http://${HOST}:${PORT}).`);
  else console.error(e);
  process.exit(1);
});

server.listen(PORT, HOST, async () => {
  log(`SMUSE: http://${HOST}:${PORT}`);
  await pullConfig(); // cloud settings first, so a resumed job uses them
  watchCloud(); // then follow changes made on Supabase or on another machine
  resumeCampaigns(); // campaigns that were running before the restart carry on
  dailyTick(); // daily campaigns whose batch is due (also after the machine was asleep)
  backupTick(); // one copy of data.json a day, the last 14 kept
  setInterval(() => { dailyTick(); backupTick(); }, 5 * 60_000).unref();
  if (db.jobs.some(j => j.status === 'pending')) kick(); // resume a queue interrupted by a restart
});
