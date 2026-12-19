// Browser session on muse.ai for one account: Chrome on the account's profile folder, or its Donut Browser profile,
// plus the account's imported cookies.
import { chromium } from 'playwright-core';
import { MUSE_URL } from '../config.mjs';
import { cookieFilesOf, defaultAccount, profileDirOf } from '../services/accounts.mjs';
import { loadCookieFile } from './cookies.mjs';
import { runDonutProfile, killDonutProfile } from '../donut/client.mjs';
import { log } from '../lib/log.mjs';

export const SEL = {
  input: 'textarea[aria-label="Message"]',
  chat: '[role=log]',
  fileInput: 'input[type=file]',
  media: '[aria-label^="Open animated video"], [aria-label^="Open generated image"]',
  loading: '[aria-label="Loading"]',
  dialog: '[role=dialog]',
  // side chats (threads)
  currentThreadRow: '[data-testid=hatch-thread-row][aria-current=page]',
  threadActions: '[aria-label="More thread actions"]',
  chatNameInput: 'input[aria-label="Chat name"]',
};

const THREAD_ID = /\/thread\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
export const threadIdFromUrl = url => THREAD_ID.exec(url)?.[1] ?? null;
export const threadUrl = id => `${MUSE_URL}thread/${id ?? 'new'}`;

/**
 * Open muse.ai for an account -> { context, page, close, onClose }.
 * "local" launches Chrome on the account's profile folder (one session per folder, Chrome locks it);
 * "donut" starts the account's Donut Browser profile (its own proxy and fingerprint) and drives it over CDP.
 */
export async function openSession({ headless = false, account = defaultAccount() } = {}) {
  const s = account.browserMode === 'donut' ? await openDonut(account.donutProfileId, headless) : await openLocal(profileDirOf(account), headless);
  try {
    const ck = loadCookieFile(cookieFilesOf(account));
    if (ck) {
      await s.context.addCookies(ck.cookies);
      log(`loaded ${ck.cookies.length} cookies from ${ck.file}`);
    }
    s.page = s.context.pages()[0] || await s.context.newPage();
    await s.page.goto(MUSE_URL, { waitUntil: 'domcontentloaded' });
    return s;
  } catch (e) {
    await s.close(); // don't leave a browser running that nothing drives
    throw e;
  }
}

async function openLocal(dir, headless) {
  const context = await chromium.launchPersistentContext(dir, { channel: 'chrome', headless, viewport: { width: 1400, height: 900 } });
  return { context, close: () => context.close().catch(() => {}), onClose: cb => context.on('close', cb) };
}

async function openDonut(profileId, headless) {
  if (!profileId) throw new Error('Tài khoản chưa chọn profile Donut (Quản lý tài khoản)');
  const { port, attached } = await runDonutProfile(profileId, { headless });
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0];
  if (!context) { await browser.close().catch(() => {}); throw new Error('Profile Donut không có cửa sổ trình duyệt nào'); }
  log(`${attached ? 'Dùng' : 'Mở'} profile Donut ${profileId} (CDP :${port})`);
  return {
    context,
    // disconnect only; stop the browser only if we started it (one the user had open stays open)
    close: async () => {
      await browser.close().catch(() => {});
      if (!attached) await killDonutProfile(profileId).catch(e => log('Không tắt được profile Donut:', e.message));
    },
    onClose: cb => browser.on('disconnected', cb),
  };
}

export function isLoggedIn(page) {
  return page.locator(SEL.input).waitFor({ timeout: 30_000 }).then(() => true, () => false);
}

/**
 * Open a side chat. threadId = null opens a fresh "/thread/new" (muse only creates the thread
 * when the first message is sent). Returns false if the thread no longer exists.
 */
export async function openThread(page, threadId) {
  if (threadId && threadIdFromUrl(page.url()) === threadId) return true; // already there
  await page.goto(threadUrl(threadId), { waitUntil: 'domcontentloaded' });
  await page.locator(SEL.input).waitFor({ timeout: 60_000 });
  if (threadId) {
    if (threadIdFromUrl(page.url()) !== threadId) return false; // deleted threads redirect away
    // an existing thread loads its history and re-mounts the composer: typing before that is lost
    await page.locator(SEL.chat).waitFor({ timeout: 30_000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
  return true;
}

/** After the first message in /thread/new, muse switches the URL to /thread/<uuid>. */
export async function waitForThreadId(page, timeout = 60_000) {
  await page.waitForURL(u => !!threadIdFromUrl(u.toString()), { timeout });
  return threadIdFromUrl(page.url());
}

/** Rename the open side chat through its "⋯ → Rename" menu. Best effort: returns false on failure. */
export async function renameCurrentThread(page, name) {
  try {
    let row = page.locator(SEL.currentThreadRow);
    if (!(await row.isVisible())) { // chat list panel collapsed
      await page.getByRole('button', { name: /Open chat and side chats/i }).click({ timeout: 5_000 });
      row = page.locator(SEL.currentThreadRow);
    }
    await row.hover({ timeout: 5_000 });
    await row.locator(SEL.threadActions).click({ timeout: 5_000 });
    await page.getByRole('menuitem', { name: 'Rename' }).click({ timeout: 5_000 });
    const input = page.locator(SEL.chatNameInput);
    await input.fill(name, { timeout: 5_000 });
    await input.press('Enter');
    await input.waitFor({ state: 'detached', timeout: 5_000 });
    return true;
  } catch (e) {
    log('Không đổi được tên side chat:', e.message.split('\n')[0]);
    await page.keyboard.press('Escape').catch(() => {});
    return false;
  }
}
