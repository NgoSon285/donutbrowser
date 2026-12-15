import { db, commit, stateBus } from '../store/db.mjs';
import { HttpError, readBody, send } from '../lib/http.mjs';
import { logBus, recentLogs } from '../lib/log.mjs';
import { saveCookieText } from '../muse/cookies.mjs';
import { accountBusy, isWorking, kick, shutdown } from '../services/worker.mjs';
import { cookieFilesOf, createAccount, defaultAccount, deleteAccount, findAccount, updateAccount } from '../services/accounts.mjs';
import { getSettings, resetSettings, updateSettings, outDir, DEFAULTS } from '../services/settings.mjs';
import { cloudStatus, connectCloud, pullConfig, pushConfig } from '../services/cloud.mjs';
import { readJson } from '../lib/http.mjs';
import { donutStatus, saveDonutToken } from '../donut/client.mjs';
import { systemCheck } from '../services/health.mjs';
import { FFMPEG, OUT_DIR, PROFILE_DIR, ROOT } from '../config.mjs';

export default function accountRoutes(router) {
  // full snapshot for the UI
  router.add('GET', '/api/state', ({ res }) => send(res, 200, { ...db, settings: getSettings(), working: isWorking(), logs: recentLogs() }));

  router.add('GET', '/api/settings', ({ res }) =>
    send(res, 200, { settings: getSettings(), defaults: DEFAULTS, info: { root: ROOT, outDir: outDir(), defaultOutDir: OUT_DIR, profileDir: PROFILE_DIR, ffmpeg: FFMPEG, node: process.version } }));
  router.add('PATCH', '/api/settings', async ({ req, res }) => {
    const s = updateSettings(await readJson(req));
    if (isWorking()) kick(); // a higher "video cùng lúc" starts more jobs now, not after the current one ends
    send(res, 200, s);
  });
  router.add('POST', '/api/settings/reset', ({ res }) => send(res, 200, resetSettings()));

  router.add('GET', '/api/health', async ({ res }) => send(res, 200, await systemCheck()));

  // Donut Browser: token + profiles to pick from
  router.add('GET', '/api/donut', async ({ res }) => send(res, 200, await donutStatus()));
  router.add('POST', '/api/donut/token', async ({ req, res }) => {
    saveDonutToken((await readJson(req)).token);
    send(res, 200, await donutStatus());
  });

  // Supabase copy of settings + API keys
  router.add('GET', '/api/cloud', ({ res }) => send(res, 200, cloudStatus()));
  router.add('POST', '/api/cloud', async ({ req, res }) => {
    const { url, key } = await readJson(req);
    const r = await connectCloud(url, key);
    stateBus.emit('change'); // settings may have been replaced by the cloud copy
    send(res, 200, r);
  });
  // local -> cloud now (after editing files by hand, or when an automatic push failed offline)
  router.add('POST', '/api/cloud/push', async ({ res }) => {
    if (!cloudStatus().configured) throw new HttpError(400, 'Chưa kết nối Supabase');
    await pushConfig();
    if (cloudStatus().state === 'error') throw new HttpError(502, cloudStatus().error);
    send(res, 200, cloudStatus());
  });
  router.add('POST', '/api/cloud/pull', async ({ res }) => {
    const r = await pullConfig();
    if (r === 'error') throw new HttpError(502, cloudStatus().error);
    stateBus.emit('change');
    send(res, 200, { ...cloudStatus(), result: r });
  });

  // live updates: "state" (refetch) and "log" (one line)
  router.add('GET', '/api/events', ({ req, res }) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    const onState = () => res.write('event: state\ndata: 1\n\n');
    const onLog = line => res.write(`event: log\ndata: ${JSON.stringify(line)}\n\n`);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    stateBus.on('change', onState);
    logBus.on('line', onLog);
    req.on('close', () => { clearInterval(ping); stateBus.off('change', onState); logBus.off('line', onLog); });
  });

  // muse.ai accounts
  const account = id => findAccount(id) ?? (() => { throw new HttpError(404, 'Không thấy tài khoản'); })();
  router.add('POST', '/api/accounts', async ({ req, res }) => send(res, 200, createAccount(await readJson(req))));
  router.add('PATCH', '/api/accounts/:id', async ({ req, res, params }) => {
    const a = account(params.id);
    const body = await readJson(req);
    const changesBrowser = ['browserMode', 'donutProfileId'].some(k => k in body && body[k] !== a[k]);
    if (changesBrowser && accountBusy(a.id)) throw new HttpError(409, 'Tài khoản đang chạy job: đổi trình duyệt sau khi các job này xong (hoặc huỷ chúng)');
    const r = updateAccount(a, body);
    if (r.browserChanged) { await shutdown(a.id); kick(); } // the next job opens the newly chosen browser
    send(res, 200, r.account);
  });
  router.add('DELETE', '/api/accounts/:id', async ({ res, params }) => {
    const a = account(params.id);
    if (accountBusy(a.id)) throw new HttpError(409, 'Tài khoản đang chạy job');
    await shutdown(a.id); // Chrome must let go of the profile folder before it is removed
    deleteAccount(a);
    send(res, 200, { ok: true });
  });

  // body = raw cookie text (Cookie-Editor JSON or "name=value; ..." header); ?account=<id> (default: main account)
  router.add('POST', '/api/cookies', async ({ req, res, query }) => {
    const a = query.get('account') ? account(query.get('account')) : defaultAccount();
    let count;
    try { count = saveCookieText((await readBody(req, 1e6)).toString(), cookieFilesOf(a)); } catch (e) {
      throw new HttpError(400, e.message === 'Không có cookie nào' ? e.message : 'Cookie không đúng định dạng (JSON của Cookie-Editor hoặc chuỗi name=value; ...)');
    }
    Object.assign(a, { status: 'unknown', checked: null });
    commit();
    if (!accountBusy(a.id)) await shutdown(a.id); // idle browser still has the old cookies: the next job reopens it with the new ones
    if (db.jobs.some(j => j.status === 'pending')) kick(); // jobs waiting on this account can go now
    send(res, 200, { count });
  });
}
