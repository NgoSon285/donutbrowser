// Hand a finished video to SUpload (sibling app that posts to Facebook Pages), through its local HTTP API:
// POST /api/upload (multipart "files") -> stored name, then POST /api/posts with that video.
import fs from 'node:fs';
import path from 'node:path';
import { HttpError } from '../lib/http.mjs';
import { safePath } from '../lib/paths.mjs';
import { log } from '../lib/log.mjs';
import { getSettings } from './settings.mjs';
import { commit, db } from '../store/db.mjs';

const VIDEO_EXT = ['.mp4', '.mov', '.m4v', '.webm']; // SUpload's ALLOWED_VIDEO_EXT
const KINDS = ['video', 'reel'];

const base = () => getSettings().suploadUrl.replace(/\/+$/, '');

async function call(pathname, init = {}) {
  if (!getSettings().suploadEnabled) throw new HttpError(400, 'Kết nối SUpload đang tắt (Cài đặt → Hệ thống)');
  let res;
  try {
    res = await fetch(base() + pathname, { ...init, signal: AbortSignal.timeout(init.timeout ?? 15_000) });
  } catch {
    throw new HttpError(502, `Không kết nối được SUpload ở ${base()}. Mở SUpload (python app.py) rồi thử lại.`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status >= 500 ? 502 : 400, `SUpload: ${data.error || res.statusText}`);
  return data;
}

/** Pages connected in SUpload: [{ id, name, kind, default }] */
export async function suploadPages() {
  const { pages = [] } = await call('/api/pages');
  return pages.map(p => ({ id: p.id, name: p.name || p.id, kind: p.kind, default: !!p.default }));
}

/**
 * What stops (errors) or limits (warnings) posting to one SUpload page (unit-tested).
 * raw = SUpload's /api/pages entry (token_set, health, url, kind).
 */
export function pageProblems(raw, { affiliateLink = '', aiComment = false } = {}) {
  const errors = [], warnings = [];
  if (raw.kind === 'api') {
    if (!raw.token_set) errors.push('chưa có Access Token (SUpload → Cài đặt → Page → Đổi Access Token)');
    else if (raw.health && raw.health.ok === false) errors.push(`kết nối lỗi: ${raw.health.error || 'token không dùng được'}`);
    else if (!raw.health) warnings.push('SUpload chưa kiểm tra kết nối Page này (bấm Kiểm tra trong SUpload)');
  } else {
    if (!raw.url) errors.push('chưa có địa chỉ Page (SUpload → Cài đặt)');
    warnings.push('đăng qua trình duyệt: cần đăng nhập Facebook trong SUpload và để SUpload chạy lúc tới giờ đăng');
    if (affiliateLink || aiComment) warnings.push('Page qua trình duyệt không tự bình luận link affiliate / bình luận AI');
  }
  return { errors, warnings };
}

/**
 * Is SUpload set up for these options? -> { ok, url, pages: [{ id, name, kind, default, errors, warnings }], errors, warnings }.
 * Never throws: an unreachable SUpload is reported as an error.
 */
export async function checkSUpload({ pages: picked = [], affiliateLink = '', aiComment = false } = {}) {
  const url = base();
  let raw;
  try {
    raw = (await call('/api/pages')).pages ?? [];
  } catch (e) {
    return { ok: false, url, pages: [], errors: [e.message], warnings: [] };
  }
  const pages = raw.map(p => ({ id: p.id, name: p.name || p.id, kind: p.kind, default: !!p.default, ...pageProblems(p, { affiliateLink, aiComment }) }));
  const errors = [], warnings = [];
  if (!pages.length) errors.push('SUpload chưa kết nối Page nào (SUpload → Cài đặt → Thêm Page)');
  const ids = picked.length ? picked : pages.filter(p => p.default).map(p => p.id);
  if (pages.length && !ids.length) errors.push('Chưa chọn Page');
  for (const id of ids) {
    const p = pages.find(x => x.id === id);
    if (!p) { errors.push(`Page ${id} không còn trong SUpload`); continue; }
    errors.push(...p.errors.map(e => `${p.name}: ${e}`));
    warnings.push(...p.warnings.map(w => `${p.name}: ${w}`));
  }
  return { ok: !errors.length, url, pages, errors, warnings };
}

/** Validate + shape the post fields SUpload's clean_body() accepts (unit-tested). */
export function postBody({ message = '', pages = [], videoKind = 'reel', scheduledAt = '', affiliateLink = '', aiComment = false }, video) {
  if (!KINDS.includes(videoKind)) throw new HttpError(400, 'Loại video phải là video hoặc reel');
  const link = String(affiliateLink || '').trim();
  if (link && !/^https?:\/\/\S+$/.test(link)) throw new HttpError(400, 'Link affiliate không hợp lệ');
  const when = String(scheduledAt || '').trim();
  if (when && Number.isNaN(Date.parse(when))) throw new HttpError(400, 'Giờ hẹn không hợp lệ');
  const ids = (Array.isArray(pages) ? pages : []).map(String).filter(Boolean);
  return {
    message: String(message).trim(),
    video,
    video_kind: videoKind,
    scheduled_at: when || null, // null = đăng ngay
    ...(ids.length ? { pages: ids } : {}), // none = SUpload's default page
    ...(link ? { affiliate_link: link } : {}),
    ...(aiComment ? { ai_comment: true } : {}),
  };
}

/** "YYYY-MM-DDTHH:mm" in local time, the shape the SUpload form (datetime-local) sends. */
export const localStamp = ms => {
  const d = new Date(ms), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/**
 * Campaign post spacing (unit-tested): the next post goes `spacingMin` after the previous one, never in the past.
 * -> { slot (ms), scheduledAt: '' = post now | local stamp }
 */
export function nextPostSlot(lastSlot, now, spacingMin, hourFrom = 0, hourTo = 24) {
  const slot = inWindow(Math.max(now, (lastSlot || 0) + spacingMin * 60_000), hourFrom, hourTo);
  return { slot, scheduledAt: slot - now < 2 * 60_000 ? '' : localStamp(slot) };
}

/** Move a time into the daily posting window [hourFrom, hourTo) local time: before it -> that day's start, after -> next day's start. */
export function inWindow(ms, hourFrom = 0, hourTo = 24) {
  if (hourFrom <= 0 && hourTo >= 24) return ms;
  const d = new Date(ms);
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= hourFrom && h < hourTo) return ms;
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (h >= hourTo ? 1 : 0), hourFrom, 0, 0, 0);
  return start.getTime();
}

/** A campaign's posting rules apply when it spaces posts or limits the hours. */
const hasPostRules = cfg => cfg.spacingMin > 0 || (cfg.hourFrom ?? 0) > 0 || (cfg.hourTo ?? 24) < 24;

/**
 * Auto-sync after a storyboard is joined: posts once per storyboard (a later re-join does not post again;
 * the user can resend by hand). Records the outcome on sb.supload; never throws.
 */
export async function syncStoryboard(sb) {
  const cfg = sb.supload;
  if (!cfg?.enabled || !sb.final || cfg.status === 'sent' || cfg.status === 'sending') return;
  if (!getSettings().suploadEnabled) {
    Object.assign(cfg, { status: 'error', at: Date.now(), error: 'Kết nối SUpload đang tắt trong Cài đặt' });
    commit();
    return;
  }
  // campaign videos with spacing: book the next free slot now (synchronously, so parallel joins get different slots)
  const camp = hasPostRules(cfg) && sb.source?.campaignId && db.campaigns?.find(c => c.id === sb.source.campaignId);
  let scheduledAt = cfg.scheduledAt;
  if (camp) {
    const next = nextPostSlot(camp.lastPostSlot, Date.now(), cfg.spacingMin ?? 0, cfg.hourFrom ?? 0, cfg.hourTo ?? 24);
    camp.lastPostSlot = next.slot;
    scheduledAt = next.scheduledAt;
  }
  cfg.status = 'sending';
  commit();
  try {
    const r = await sendToSUpload({
      ...cfg,
      scheduledAt,
      path: sb.final,
      message: cfg.message || sb.caption || sb.title,
      affiliateLink: cfg.affiliateLink ?? sb.affiliateUrl ?? '',
    });
    Object.assign(cfg, { status: 'sent', at: Date.now(), count: r.count, error: null, ...(r.scheduledAt ? { postAt: r.scheduledAt } : {}) });
  } catch (e) {
    Object.assign(cfg, { status: 'error', at: Date.now(), error: e.message });
    log(`SUpload: không gửi được "${sb.title}": ${e.message}`);
  }
  commit();
}

/** { path (project-relative video), message, pages, videoKind, scheduledAt, affiliateLink, aiComment } -> SUpload posts */
export async function sendToSUpload(opts) {
  const abs = safePath(opts.path);
  if (!abs || !fs.existsSync(abs)) throw new HttpError(404, 'Không thấy file video');
  if (!VIDEO_EXT.includes(path.extname(abs).toLowerCase())) throw new HttpError(400, 'SUpload chỉ nhận video .mp4/.mov/.m4v/.webm');
  const draft = postBody(opts, 'x'); // validate before uploading a big file

  const form = new FormData();
  form.append('files', await fs.openAsBlob(abs), path.basename(abs));
  const { files = [] } = await call('/api/upload', { method: 'POST', body: form, timeout: 10 * 60_000 });
  if (!files[0]) throw new HttpError(502, 'SUpload không nhận file');

  const { posts = [] } = await call('/api/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...draft, video: files[0] }),
  });
  log(`SUpload: ${posts.length} bài từ ${path.basename(abs)}${draft.scheduled_at ? `, hẹn ${draft.scheduled_at}` : ', đăng ngay'}`);
  return { count: posts.length, scheduledAt: draft.scheduled_at };
}
