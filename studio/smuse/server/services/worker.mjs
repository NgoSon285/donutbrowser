// Queue worker. Each muse.ai account has its own browser (one login) and runs up to Settings -> parallelProjects
// jobs at once; accounts run side by side. Only a chained storyboard is sequential (each clip needs the previous
// clip's last frame); every other job, also clips of a non-chained storyboard, can run beside the others. An
// account's main tab runs its first job; extra tabs open only while more of its jobs run at the same time. Two jobs
// of one project at once use different muse.ai side chats ("slots"), so their messages and media never interleave.
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ROOT } from '../config.mjs';
import { db, commit, projectOf, findStoryboard } from '../store/db.mjs';
import { openSession, isLoggedIn, openThread, waitForThreadId, renameCurrentThread } from '../muse/browser.mjs';
import { runJob } from '../muse/job.mjs';
import { lastFrame } from '../media/ffmpeg.mjs';
import { projectDir, toRel } from '../lib/paths.mjs';
import { log } from '../lib/log.mjs';
import { buildPrompt, CHAIN_HINT } from './prompts.mjs';
import { clipJobs, maybeConcat } from './storyboards.mjs';
import { getSettings, timing } from './settings.mjs';
import { accountOf, findAccount } from './accounts.mjs';

let running = false;
const sessions = new Map(); // account id -> { s: browser session, mainBusy } (module-level so shutdown() can close them)
const blocked = new Set(); // accounts whose browser did not open or is logged out: skipped until the next kick()
const failures = new Map(); // account id -> failed opens in a row (for the retry backoff)

/**
 * When to try opening an account's browser again after it failed (unit-tested): passing trouble (Donut not
 * running yet, profile busy, rate limit, Chrome or the network hiccuping) retries by itself, 1, 2, 4… up to 15
 * minutes, so a night of campaigns recovers without anyone clicking. Settings problems (no token, no paid
 * automation, deleted profile) wait for the user. null = don't retry by itself.
 */
export function retryDelay(err, attempt) {
  const st = err?.donutStatus;
  if (st === 401 || st === 402 || st === 404) return null;
  if (/chưa chọn profile Donut/i.test(err?.message ?? '')) return null;
  return Math.min(15 * 60_000, 60_000 * 2 ** Math.max(0, attempt - 1));
}

function scheduleRetry(account, err) {
  const n = (failures.get(account.id) ?? 0) + 1;
  failures.set(account.id, n);
  const ms = retryDelay(err, n);
  if (ms == null) return;
  log(`Thử mở lại trình duyệt${db.accounts.length > 1 ? ` [${account.name}]` : ''} sau ${Math.round(ms / 60_000)} phút (lần ${n})`);
  setTimeout(() => { if (db.jobs.some(j => j.status === 'pending')) kick(); }, ms).unref();
}
const active = new Map(); // serial key -> { job, accountId, page, threadSlot, done: Promise }
let wake = null; // resolves the scheduler's wait when new work arrives
let poked = false; // new work arrived while the scheduler was busy (e.g. opening Chrome): rescan before waiting
export const isWorking = () => running;

/** The account a job runs on. */
export const accountIdOf = job => accountOf(projectOf(job)).id;
/** Is any job of this account running right now? */
export const accountBusy = id => [...active.values()].some(s => s.accountId === id);

/** Close one account's browser, or all of them (server exit, so no orphan Chrome keeps a profile locked). */
export async function shutdown(accountId) {
  const ids = accountId ? [accountId] : [...sessions.keys()];
  await Promise.all(ids.map(async id => {
    const e = sessions.get(id);
    sessions.delete(id);
    await e?.s.close();
  }));
}

/** Jobs sharing a key run one after another: a chained storyboard's clips; anything else runs alone. */
export const serialKey = (job, sb) => (sb?.chain ? `sb:${sb.id}` : `job:${job.id}`);

/**
 * Next jobs to start: oldest pending first, at most one per serial key, up to the free slots of each job's group
 * (account). `free` is a number (one group) or group -> free slots (unit-tested).
 */
export function pickJobs(jobs, busyKeys, free, keyOf = j => serialKey(j, j.storyboardId && findStoryboard(j.storyboardId)), groupOf = () => '') {
  const left = new Map();
  const freeOf = g => (left.has(g) ? left.get(g) : typeof free === 'number' ? free : free(g));
  const picked = [], taken = new Set(busyKeys);
  for (const j of jobs) {
    if (j.status !== 'pending' || taken.has(keyOf(j))) continue;
    const g = groupOf(j), n = freeOf(g);
    if (n <= 0) continue;
    left.set(g, n - 1);
    taken.add(keyOf(j)); // a chained clip waits for the previous one
    picked.push(j);
  }
  return picked;
}

/** Lowest side-chat slot not used by another running job of the same project (0 = the project's main chat). */
export function freeThreadSlot(slots, projectId) {
  const used = new Set(slots.filter(s => s.job.projectId === projectId).map(s => s.threadSlot));
  let i = 0;
  while (used.has(i)) i++;
  return i;
}

// tab pool per account: the session's main tab first, extra tabs only while more jobs run at once
async function takeTab(accountId) {
  const e = sessions.get(accountId);
  if (!e) throw new Error('Trình duyệt của tài khoản đã đóng');
  const { s } = e;
  if (!e.mainBusy && s.page && !s.page.isClosed()) { e.mainBusy = true; return s.page; }
  if (!e.mainBusy) { s.page = await s.context.newPage(); e.mainBusy = true; return s.page; } // main tab was closed (cancel)
  log(`Mở thêm tab (${[...active.values()].filter(x => x.accountId === accountId).length} job đang chạy cùng lúc)`);
  return s.context.newPage();
}
async function releaseTab(accountId, page) {
  if (!page) return;
  const e = sessions.get(accountId);
  if (e && page === e.s.page) { e.mainBusy = false; return; } // keep the main tab for the next job
  await page.close().catch(() => {});
}

/**
 * Cancel jobs: pending ones stop right away; a running one is stopped by closing its tab
 * (runJob then throws and runOne marks it cancelled). Other projects keep running. muse.ai may
 * still finish that generation on its side; we just don't wait for or download it.
 */
export async function cancelJobs(ids) {
  const want = new Set(ids);
  let n = 0;
  const tabs = [];
  for (const j of db.jobs) {
    if (!want.has(j.id)) continue;
    if (j.status === 'pending') { Object.assign(j, { status: 'cancelled', finished: Date.now(), error: null }); n++; }
    else if (j.status === 'running') {
      j.cancelRequested = true; n++;
      const slot = [...active.values()].find(s => s.job === j);
      if (slot?.page) tabs.push(slot.page);
    }
  }
  commit();
  if (tabs.length) log(`Huỷ ${tabs.length} job đang chạy, đóng tab`);
  await Promise.all(tabs.map(p => p.close().catch(() => {})));
  return n;
}

/** Start draining the queue, or wake the running scheduler to pick up new jobs. Safe to call any time. */
export function kick() {
  blocked.clear(); // new cookies / settings / work: give every account another try
  if (running) { poked = true; wake?.(); return; }
  drain().catch(e => log('Worker lỗi:', e.message));
}

const setStatus = (account, status) => { Object.assign(account, { status, checked: Date.now() }); commit(); };

/** Open the account's browser and check the login. false = skip this account until the next kick(). */
async function ensureSession(account) {
  if (sessions.has(account.id)) return true;
  const tag = db.accounts.length > 1 ? ` [${account.name}]` : '';
  let s;
  try {
    s = await openSession({ headless: getSettings().headless, account });
  } catch (e) {
    log(`Không mở được trình duyệt${tag}:`, e.message.split('\n')[0]);
    blocked.add(account.id); // jobs stay pending: fix the account (or open Donut) and the next kick tries again
    scheduleRetry(account, e);
    return false;
  }
  failures.delete(account.id);
  sessions.set(account.id, { s, mainBusy: false });
  s.onClose(() => { if (sessions.get(account.id)?.s === s) sessions.delete(account.id); }); // user quit the browser / it crashed: reopen next time
  const ok = await isLoggedIn(s.page);
  setStatus(account, ok ? 'ok' : 'expired');
  if (!ok) {
    log(`Cookie hết hạn hoặc chưa đăng nhập${tag}. Hãy cập nhật cookie.`);
    blocked.add(account.id);
    await shutdown(account.id); // reopen with fresh cookies next time
  }
  return ok;
}

async function drain() {
  running = true;
  poked = false;
  commit();
  try {
    for (;;) {
      const limit = getSettings().parallelProjects;
      const busy = new Map();
      for (const s of active.values()) busy.set(s.accountId, (busy.get(s.accountId) ?? 0) + 1);
      const runnable = db.jobs.filter(j => j.status === 'pending' && !blocked.has(accountIdOf(j)));
      const start = pickJobs(runnable, active.keys(), acc => limit - (busy.get(acc) ?? 0), undefined, accountIdOf);
      for (const job of start) {
        const accountId = accountIdOf(job);
        if (blocked.has(accountId) || !(await ensureSession(findAccount(accountId)))) continue;
        if (job.status !== 'pending') continue; // cancelled while the browser was opening
        const key = serialKey(job, job.storyboardId && findStoryboard(job.storyboardId));
        const slot = { job, accountId, page: null, threadSlot: freeThreadSlot([...active.values()], job.projectId) };
        active.set(key, slot);
        slot.done = runSlot(slot).finally(() => active.delete(key));
      }
      if (!active.size) break; // nothing running and nothing startable
      if (poked) { poked = false; continue; } // jobs added while we were busy: pick them up now
      await Promise.race([...[...active.values()].map(s => s.done), new Promise(r => { wake = r; })]);
      wake = null;
      poked = false;
    }
  } finally {
    await Promise.allSettled([...active.values()].map(s => s.done));
    // browsers stay open between runs (a campaign empties the queue while the AI writes the next script);
    // they close on server exit, when the user quits them, or when new cookies / another browser is set.
    // ponytail: no idle timeout, add one if always-open browsers bother anyone
    running = false;
    commit();
  }
}

/**
 * A failed storyboard clip is queued again (same input, attempt+1) up to `max` times, so one bad muse.ai
 * answer doesn't leave a video unjoined overnight. Not for cancelled jobs or single image/video jobs,
 * and only while it is still the latest job of its clip (unit-tested). Returns the new job or null.
 */
export function retryClip(job, jobs, max) {
  if (job.status !== 'failed' || !job.storyboardId || (job.attempt ?? 0) >= max) return null;
  const newer = jobs.some(j => j !== job && j.storyboardId === job.storyboardId && j.clipIndex === job.clipIndex && j.created > job.created);
  if (newer) return null;
  const copy = { ...job, id: randomUUID(), status: 'pending', files: [], error: null, created: Date.now(), started: null, finished: null, attempt: (job.attempt ?? 0) + 1 };
  jobs.push(copy);
  return copy;
}

/** One job in its own tab; the tab is closed afterwards. Never throws. */
async function runSlot(slot) {
  const { job } = slot;
  try {
    slot.page = await takeTab(slot.accountId);
    if (job.cancelRequested) { // cancelled while the tab was opening: never touch muse.ai
      Object.assign(job, { status: 'cancelled', finished: Date.now(), error: null });
      delete job.cancelRequested;
      commit();
      return;
    }
    await runOne(slot.page, job, slot.threadSlot);
  } catch {
    // runOne already recorded the failure on the job; a dead browser is noticed via the context 'close' event
  } finally {
    await releaseTab(slot.accountId, slot.page);
  }
  const sb = job.storyboardId && findStoryboard(job.storyboardId);
  const again = sb && retryClip(job, db.jobs, getSettings().clipRetries);
  if (again) {
    log(`Clip ${job.clipIndex + 1} của "${sb.title}" lỗi, tự chạy lại (lần ${again.attempt}/${getSettings().clipRetries})`);
    commit();
    kick();
  }
  if (sb) await maybeConcat(sb).catch(e => log('Ghép lỗi:', e.message));
}

export const threadTitle = project => `${getSettings().threadPrefix}${project.name}`.trim();

/**
 * Side chat per project and slot: slot 0 is the project's main chat (threadId/threadName); slots 1+
 * are extra chats used only when several jobs of the project run at once (extraThreads[slot-1]).
 */
const getThread = (p, slot) => (slot ? p.extraThreads?.[slot - 1] : null) ?? (slot ? { id: null, name: null } : { id: p.threadId, name: p.threadName });
function setThread(p, slot, patch) {
  if (!slot) { if ('id' in patch) p.threadId = patch.id; if ('name' in patch) p.threadName = patch.name; return; }
  p.extraThreads ??= [];
  p.extraThreads[slot - 1] = { ...getThread(p, slot), ...patch };
}

/** Each project works in its own muse.ai side chat(s), so prompts and results never mix. */
async function enterProjectThread(page, project, slot) {
  if (await openThread(page, getThread(project, slot).id)) return;
  log(`Side chat của "${project.name}"${slot ? ` #${slot + 1}` : ''} không còn trên muse.ai, sẽ tạo side chat mới`);
  setThread(project, slot, { id: null, name: null });
  commit();
  await openThread(page, null);
}

/** Keep the side chat title in sync with the project name (muse auto-titles new chats). */
async function nameThread(page, project, slot) {
  const want = threadTitle(project) + (slot ? ` #${slot + 1}` : '');
  const t = getThread(project, slot);
  if (!getSettings().autoRenameThread || !t.id || t.name === want) return;
  if (await renameCurrentThread(page, want)) {
    setThread(project, slot, { name: want });
    commit();
  }
}

async function runOne(page, job, slot = 0) {
  Object.assign(job, { status: 'running', started: Date.now(), finished: null, error: null });
  commit();
  try {
    let prompt = buildPrompt(job);
    const images = job.images.map(p => path.resolve(ROOT, p)); // resolve: older data.json stored absolute paths
    const sb = job.storyboardId && findStoryboard(job.storyboardId);
    if (sb?.chain && job.clipIndex > 0) { // feed the previous clip's last frame for continuity
      const prev = clipJobs(sb)[job.clipIndex - 1];
      const prevVideo = prev?.status === 'done' && prev.files.find(f => f.endsWith('.mp4'));
      if (prevVideo) { images.push(await lastFrame(path.join(ROOT, prevVideo))); prompt += CHAIN_HINT; }
    }
    const project = projectOf(job);
    await enterProjectThread(page, project, slot);
    const files = await runJob(page, { prompt, images }, projectDir(project), {
      timing: timing(),
      cancelled: () => !!job.cancelRequested,
      onSent: async () => {
        if (getThread(project, slot).id) return;
        const id = await waitForThreadId(page); // muse created the side chat on first message
        setThread(project, slot, { id, name: null });
        commit();
        log(`Tạo side chat cho dự án "${project.name}"${slot ? ` #${slot + 1}` : ''}:`, id);
      },
    });
    await nameThread(page, project, slot);
    job.files = files.map(toRel);
    job.status = job.cancelRequested ? 'cancelled' : files.length ? 'done' : 'failed';
    if (!files.length) job.error = 'muse.ai không trả về media (xem log)';
  } catch (e) {
    if (job.cancelRequested) Object.assign(job, { status: 'cancelled', error: null });
    else Object.assign(job, { status: 'failed', error: e.message.split('\n')[0].slice(0, 300) });
    throw e;
  } finally {
    job.finished = Date.now();
    delete job.cancelRequested;
    commit();
  }
}
