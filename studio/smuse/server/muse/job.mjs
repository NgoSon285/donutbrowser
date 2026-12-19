// One generation round-trip in the muse.ai chat: send prompt (+images) -> wait -> save media.
import fs from 'node:fs';
import path from 'node:path';
import { TIMING } from '../config.mjs';
import { log } from '../lib/log.mjs';
import { safeFileName } from '../lib/paths.mjs';
import { SEL } from './browser.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * @param {import('playwright-core').Page} page
 * @param {{prompt: string, images: string[]}} job absolute image paths
 * @param {string} outDir
 * @param {{onSent?: () => Promise<void>, timing?: Partial<typeof TIMING>}} [opts]
 *   onSent runs right after the message is sent; timing overrides config defaults
 * @returns {Promise<string[]>} absolute paths of saved files ([] if muse only replied with text)
 */
export async function runJob(page, job, outDir, { onSent, timing, cancelled } = {}) {
  const t = { ...TIMING, ...timing };
  const box = page.locator(SEL.input);
  await box.waitFor({ timeout: 60_000 });

  if (job.images.length) {
    await page.locator(SEL.fileInput).first().setInputFiles(job.images);
    await sleep(3000 + t.uploadWaitMs * job.images.length); // ponytail: fixed wait for upload preview; poll the send button if uploads get flaky
  }
  const snippet = job.prompt.split('\n')[0].slice(0, 40);
  if (cancelled?.()) throw new Error('Đã huỷ trước khi gửi'); // last chance: nothing sent to muse.ai yet
  await send(page, job.prompt, snippet);
  log('sent:', job.prompt.split('\n')[0].slice(0, 80), job.images.length ? `(+${job.images.length} image)` : '');
  await onSent?.();
  await trackActivity(page);

  const result = await waitForResult(page, snippet, t);
  if (!result.media) { log('no media returned. Last reply:', result.tail.trim()); return []; }

  fs.mkdirSync(outDir, { recursive: true });
  const saved = [];
  for (let i = 0; i < result.media; i++) saved.push(await saveMedia(page, page.locator(`[data-smuse="${i}"]`), outDir));
  return saved;
}

/** Is our message bubble (a leaf node containing the prompt's first line) in the chat yet? */
const bubbleVisible = (page, snippet) => page.evaluate(({ snippet, sel }) => {
  const chat = document.querySelector(sel);
  return !!chat && [...chat.querySelectorAll('*')].some(e => !e.children.length && e.textContent.includes(snippet));
}, { snippet, sel: SEL.chat });

/**
 * Type + Enter, then confirm the message really landed in the chat. The composer can re-mount
 * while a thread loads and silently drop the text; retry once, then fail fast instead of waiting 20 min.
 */
async function send(page, prompt, snippet) {
  const box = page.locator(SEL.input);
  for (let attempt = 1; attempt <= 2; attempt++) {
    if ((await box.inputValue()) !== prompt) await box.fill(prompt);
    await box.press('Enter');
    for (let t = 0; t < 30; t++) { // up to ~30 s
      await sleep(1000);
      if (await bubbleVisible(page, snippet)) return;
    }
    log(`Tin nhắn chưa hiện trong chat (lần ${attempt}), gửi lại…`);
  }
  throw new Error('Tin nhắn không gửi được lên muse.ai (không thấy trong side chat)');
}

/** Record the time of the last DOM change in the chat, so we can tell when the agent goes quiet. */
function trackActivity(page) {
  return page.evaluate(sel => {
    window.__smuseLast = Date.now();
    const chat = document.querySelector(sel);
    // switching side chats can swap the log element: re-attach when it changed
    if (window.__smuseObsTarget !== chat) {
      window.__smuseObs?.disconnect();
      window.__smuseObs = new MutationObserver(() => { window.__smuseLast = Date.now(); });
      window.__smuseObs.observe(chat, { subtree: true, childList: true, characterData: true });
      window.__smuseObsTarget = chat;
    }
  }, SEL.chat);
}

/**
 * The chat is virtualized, so counting thumbnails is unreliable. Find our own message bubble
 * (last leaf containing the prompt's first line) and tag the media rendered after it.
 */
async function waitForResult(page, snippet, t) {
  const start = Date.now();
  for (;;) {
    await sleep(t.pollMs);
    const r = await page.evaluate(({ snippet, SEL }) => {
      const chat = document.querySelector(SEL.chat);
      const mine = [...chat.querySelectorAll('*')].filter(e => !e.children.length && e.textContent.includes(snippet)).pop();
      if (!mine) return { media: 0, tail: '', quiet: 0 };
      const after = el => mine.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
      const media = [...chat.querySelectorAll(SEL.media)].filter(after);
      chat.querySelectorAll('[data-smuse]').forEach(m => m.removeAttribute('data-smuse')); // tags from an earlier job
      media.forEach((m, i) => m.setAttribute('data-smuse', String(i)));
      // reply text often lands before the video tile, which sits on a "Loading" spinner for a while
      const loading = [...chat.querySelectorAll(SEL.loading)].some(after);
      return { media: media.length, tail: chat.innerText.slice(-400), quiet: loading ? 0 : Date.now() - window.__smuseLast };
    }, { snippet, SEL });
    if (r.media > 0 && r.quiet > t.quietMs) return r;
    if (r.media === 0 && r.quiet > t.textOnlyMs) return r;
    if (Date.now() - start > t.jobTimeoutMs) throw new Error('Quá thời gian chờ muse.ai (job có thể vẫn đang chạy trên muse.ai)');
  }
}

const EXT = { 'video/mp4': '.mp4', 'image/webp': '.webp', 'image/png': '.png', 'image/jpeg': '.jpg' };

/** Open the media viewer, read the decrypted full-res blob out of the page and write it to disk. */
async function saveMedia(page, tile, outDir) {
  const label = (await tile.getAttribute('aria-label')) || 'media';
  await tile.click();
  const dialog = page.locator(SEL.dialog).last();
  await dialog.waitFor();
  // the viewer first shows the thumbnail, then swaps in the full file: wait until the biggest blob stops growing
  const { b64, type } = await dialog.evaluate(async d => {
    const biggest = async () => {
      const v = d.querySelector('video');
      const srcs = v ? [v.currentSrc || v.src] : [...d.querySelectorAll('img')].map(i => i.currentSrc || i.src);
      let best = null;
      for (const s of srcs.filter(Boolean)) {
        try { const b = await (await fetch(s)).blob(); if (!best || b.size > best.size) best = b; } catch {}
      }
      return best;
    };
    let blob = null;
    for (let i = 0, prev = -1; i < 15; i++) {
      await new Promise(r => setTimeout(r, 1000));
      blob = await biggest();
      if (blob && blob.size === prev) break;
      prev = blob ? blob.size : -1;
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { b64: btoa(s), type: blob.type };
  });
  await page.keyboard.press('Escape');
  const base = safeFileName(label.replace(/^Open (animated video|generated image)\s*/, '').replace(/\.(mp4|webp|png|jpe?g)$/i, '')).slice(0, 80) || 'media';
  const file = path.join(outDir, `${Date.now()}_${base}${EXT[type] || ''}`);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  log('saved', file);
  return file;
}
