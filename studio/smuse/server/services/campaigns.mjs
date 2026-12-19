// Campaigns: hands-off affiliate review videos. Start -> fetch the Product Offer list (keyword, sort,
// min commission) -> for each product, in order: its own new project (one product = one project,
// never repeated) -> product facts by link + AI review script (writeScript, the same path as
// "AI viết" in affiliate mode) -> storyboard created and queued (renders, joins, optional SUpload
// post as usual). Runs on the server; survives restarts.
// kind 'vlog': daily-life vlog series. Topics typed by the user first, the rest invented by AI (never
// repeating earlier episodes of the same project) -> each topic its own project -> AI vlog script with
// the campaign's fixed vlogger (lock + face photos) -> storyboard queued, same as above.
import { randomUUID } from 'node:crypto';
import { db, commit, findProject, DEFAULT_PROJECT_ID } from '../store/db.mjs';
import { slug } from '../lib/paths.mjs';
import { newProject } from '../routes/projects.mjs';
import { HttpError } from '../lib/http.mjs';
import { log } from '../lib/log.mjs';
import { CLIP_LIMITS } from '../config.mjs';
import { affiliateLink, OFFER_SORTS, searchOffers, shortAffiliateLink } from './product.mjs';
import { cleanTopics, vlogTopics, writeScript } from './ai.mjs';
import { cleanImages } from '../routes/jobs.mjs';
import { faceLock } from './prompts.mjs';
import { cleanMusic, createStoryboard } from './storyboards.mjs';
import { kick } from './worker.mjs';
import { getSettings, updateSettings, validateSettings } from './settings.mjs';
import { checkSUpload, postBody } from './supload.mjs';
import { RATIOS } from './prompts.mjs';

export const CAMPAIGN_KINDS = ['affiliate', 'vlog'];
const MAX_PAGES = 20;
const MAX_DAILY_TOTAL = 5000; // videos over the whole life of a daily campaign // offer pages scanned per campaign (50 products each)
const running = new Set(); // campaign ids with a live loop in this process

export const findCampaign = id => db.campaigns.find(c => c.id === id);

/** Product ids that already have a project or a storyboard, so no campaign ever repeats a product. */
const usedItemIds = () => new Set([
  ...db.projects.map(p => p.itemId),
  ...db.storyboards.map(s => s.source?.itemId),
].filter(Boolean).map(String));

/** Validate the form; throws HttpError. Returns the clean campaign config. */
export async function cleanCampaign(b) {
  const kind = b.kind === 'vlog' ? 'vlog' : 'affiliate';
  const name = String(b.name ?? '').trim().slice(0, 80);
  if (!name) throw new HttpError(400, 'Thiếu tên chiến dịch');
  const home = findProject(b.projectId ?? DEFAULT_PROJECT_ID);
  if (!home || home.parentId) throw new HttpError(400, 'Chiến dịch phải nằm trong một dự án gốc');
  const int = (v, min, max, label) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${label}: ${min}–${max}`);
    return n;
  };
  const ratio = String(b.ratio ?? '9:16');
  if (!RATIOS.includes(ratio) || !ratio) throw new HttpError(400, 'Tỉ lệ không hợp lệ');
  const vlog = kind === 'vlog';
  let daily = null;
  if (b.daily) {
    daily = { perDay: int(b.daily.perDay ?? 1, 1, 20, 'Số video mỗi ngày'), at: int(b.daily.at ?? 8, 0, 23, 'Giờ chạy mỗi ngày') };
  }
  const affiliateId = vlog ? '' : String(b.affiliateId ?? '').trim(), subId = vlog ? '' : String(b.subId ?? '').trim();
  validateSettings({ affiliateId, affiliateSubId: subId });
  let supload = null;
  if (b.supload) {
    if (!getSettings().suploadEnabled) throw new HttpError(400, 'Kết nối SUpload đang tắt');
    const opts = { message: '', pages: b.supload.pages ?? [], videoKind: b.supload.videoKind ?? 'reel', scheduledAt: '', affiliateLink: '', aiComment: !!b.supload.aiComment };
    postBody(opts, 'x');
    const check = await checkSUpload({ ...opts, affiliateLink: affiliateId ? 'x' : '' });
    if (!check.ok) throw new HttpError(400, `SUpload chưa sẵn sàng: ${check.errors.join('; ')}`);
    const spacingMin = Number(b.supload.spacingMin ?? 0);
    if (!Number.isInteger(spacingMin) || spacingMin < 0 || spacingMin > 1440) throw new HttpError(400, 'Khoảng cách giữa 2 bài: 0–1440 phút');
    const hourFrom = Number(b.supload.hourFrom ?? 0), hourTo = Number(b.supload.hourTo ?? 24);
    if (!Number.isInteger(hourFrom) || !Number.isInteger(hourTo) || hourFrom < 0 || hourTo > 24 || hourFrom >= hourTo) throw new HttpError(400, 'Khung giờ đăng không hợp lệ (từ 0–23 đến 1–24 giờ)');
    supload = { pages: opts.pages, videoKind: opts.videoKind, aiComment: opts.aiComment, spacingMin, hourFrom, hourTo };
  }
  const common = {
    kind,
    name,
    projectId: home.id, // the project this campaign lives in; per-video projects nest under it
    // number of videos (products or vlog episodes); a daily campaign keeps raising it, so it may pass 50
    maxProducts: int(b.maxProducts ?? 5, 1, daily ? MAX_DAILY_TOTAL : 50, vlog ? 'Số tập' : 'Số sản phẩm'),
    daily, // { perDay, at } = add perDay more videos every day from hour `at`; null = one batch only
    clips: int(b.clips ?? 4, CLIP_LIMITS.min, CLIP_LIMITS.max, 'Số clip'),
    chain: b.chain !== false,
    ratio,
    note: String(b.note ?? '').trim().slice(0, 1000), // extra instructions for every script
    affiliateId,
    subId,
    supload,
    music: cleanMusic(b.music), // same background music under every video
  };
  if (vlog) {
    const theme = String(b.theme ?? '').trim().slice(0, 1000);
    const topics = (Array.isArray(b.topics) ? b.topics : String(b.topics ?? '').split('\n'))
      .map(t => String(t).trim().slice(0, 200)).filter(Boolean).slice(0, 50);
    if (!theme && !topics.length) throw new HttpError(400, 'Nhập chủ đề kênh vlog hoặc danh sách chủ đề từng tập');
    return {
      ...common,
      keyword: '', sortType: 2, minCommission: 0,
      theme, // the channel / vlogger: what AI invents topics around
      topics, // episode topics typed by the user, used first
      lock: String(b.lock ?? '').trim().slice(0, 2000), // fixed vlogger description, same in every episode ('' = taken from the first script)
      faces: cleanImages(b.faces).slice(0, 3),
      images: cleanImages(b.images).slice(0, 6),
    };
  }
  return {
    ...common,
    keyword: String(b.keyword ?? '').trim().slice(0, 100),
    sortType: OFFER_SORTS[b.sortType] ? Number(b.sortType) : 2,
    minCommission: Math.max(0, Math.min(100, Number(b.minCommission) || 0)), // %
  };
}

export async function createCampaign(body) {
  const cfg = await cleanCampaign(body);
  const c = { id: randomUUID(), ...cfg, status: 'draft', items: [], created: Date.now(), startedAt: null, finishedAt: null, error: null };
  db.campaigns.push(c);
  commit();
  // remember the affiliate ID for the next campaign form
  const s = getSettings();
  if (cfg.kind !== 'vlog' && s.affiliateId !== cfg.affiliateId || s.affiliateSubId !== cfg.subId) updateSettings({ affiliateId: cfg.affiliateId, affiliateSubId: cfg.subId });
  return c;
}

/**
 * Pick products from the offer rows (unit-tested): not used before, not already in the list,
 * commission >= min %, up to `want` more.
 */
export function pickOffers(rows, { have, used, minCommission, want, affiliateId, subId }) {
  const out = [];
  for (const p of rows) {
    if (out.length >= want) break;
    const id = String(p.itemId);
    if (used.has(id) || have.has(id) || (p.commissionRate ?? 0) * 100 < minCommission || !p.link) continue;
    have.add(id);
    out.push({
      itemId: id, name: String(p.name ?? '').slice(0, 300), link: p.link, affLink: affiliateLink(p.link, affiliateId, subId),
      image: p.image ?? '', price: p.price ?? 0, commissionRate: p.commissionRate ?? 0, sales: p.sales ?? 0,
      status: 'pending', projectId: null, storyboardId: null, error: null,
    });
  }
  return out;
}

/** Vlog episodes as campaign items (unit-tested shape). */
export const topicItems = topics => topics.map(name => ({ itemId: randomUUID(), name, status: 'pending', projectId: null, storyboardId: null, error: null }));

/** Episode topics already made or planned by vlog campaigns of this project, so AI never repeats one. */
const usedTopics = c => db.campaigns
  .filter(x => x.kind === 'vlog' && (x.projectId ?? DEFAULT_PROJECT_ID) === (c.projectId ?? DEFAULT_PROJECT_ID))
  .flatMap(x => x.items.map(i => i.name));

export async function collectTopics(c) {
  // topics the user typed are used as given (only duplicates within the list are dropped)
  // (a resume after a short AI list skips the ones already in the campaign)
  c.items.push(...topicItems(cleanTopics(c.topics ?? [], { count: c.maxProducts - c.items.length, avoid: c.items.map(i => i.name) })));
  commit();
  for (let tries = 0; tries < 3 && c.items.length < c.maxProducts && c.status === 'running'; tries++) {
    const more = await vlogTopics({ theme: c.theme, note: c.note, count: c.maxProducts - c.items.length, avoid: usedTopics(c) });
    c.items.push(...topicItems(more));
    commit();
  }
  log(`Chiến dịch "${c.name}": ${c.items.length} tập vlog`);
  if (!c.items.length) throw new Error('AI không nghĩ ra được chủ đề nào, thử mô tả kênh rõ hơn');
}

async function collect(c) {
  if (c.kind === 'vlog') return collectTopics(c);
  const have = new Set(c.items.map(i => i.itemId)), used = usedItemIds();
  for (let page = 1; page <= MAX_PAGES && c.items.length < c.maxProducts && c.status === 'running'; page++) {
    const r = await searchOffers({ keyword: c.keyword, page, limit: 50, sortType: c.sortType });
    c.items.push(...pickOffers(r.products, { have, used, minCommission: c.minCommission, want: c.maxProducts - c.items.length, affiliateId: c.affiliateId, subId: c.subId }));
    commit();
    if (!r.hasNextPage) break;
  }
  log(`Chiến dịch "${c.name}": ${c.items.length} sản phẩm`);
  if (!c.items.length) throw new Error('Không tìm thấy sản phẩm phù hợp (thử từ khoá khác hoặc giảm hoa hồng tối thiểu)');
}

/** Earlier episodes of the series (unit-tested), so a new one can nod to them and never retells one. '' when none. */
export function previousEpisodes(c, it) {
  const done = c.items.slice(0, c.items.indexOf(it)).filter(i => i.status === 'created').slice(-5).map(i => i.name);
  return done.length
    ? `Các tập trước của kênh (tập này KHÔNG kể lại; có thể nhắc nhẹ một câu nếu tự nhiên, nhưng vẫn phải tự đủ nghĩa với người mới xem):\n- ${done.join('\n- ')}`
    : '';
}

async function processVlog(c, it) {
  const idea = [it.name, c.theme && `Kênh vlog / nhân vật: ${c.theme}`, c.note && `Yêu cầu chung: ${c.note}`, previousEpisodes(c, it)].filter(Boolean).join('\n');
  const faces = c.faces ?? [], images = c.images ?? [];
  const s = await writeScript({ idea, clips: c.clips, lock: c.lock, hasImages: images.length > 0, hasFace: faces.length > 0, style: 'vlog' });
  // same vlogger in every episode: the campaign's lock wins; without one, the first episode's lock becomes it
  if (!c.lock) c.lock = s.lock;
  const lock = faces.length ? faceLock(c.lock) : c.lock;
  let project = it.projectId && findProject(it.projectId);
  if (!project) {
    project = newProject(s.title || it.name, { campaignId: c.id, parentId: c.projectId ?? DEFAULT_PROJECT_ID, group: slug(c.name) });
    it.projectId = project.id;
  }
  const sb = createStoryboard({
    projectId: project.id, title: s.title || it.name.slice(0, 80), lock, ratio: c.ratio, images, faces, chain: c.chain, clips: s.clips, music: c.music ?? null,
    supload: c.supload && { enabled: true, ...c.supload, message: '', scheduledAt: '', affiliateLink: '', status: 'waiting' },
    source: { kind: 'vlog', topic: it.name, campaignId: c.id },
    caption: s.caption ?? '',
  });
  Object.assign(it, { status: 'created', storyboardId: sb.id, error: null });
  kick();
}

async function processItem(c, it) {
  it.status = 'writing';
  commit();
  try {
    if (c.kind === 'vlog') return await processVlog(c, it);
    if (c.affiliateId && it.affLink.includes('/an_redir?')) { // a retry keeps the short link made before
      try {
        it.affLink = await shortAffiliateLink(it.link, c.affiliateId, c.subId);
      } catch (e) { // keep the an_redir link: it still pays the same affiliate ID
        log(`Chiến dịch "${c.name}": không tạo được link rút gọn (${e.message}), dùng link an_redir`);
      }
    }
    const s = await writeScript({ idea: c.note, clips: c.clips, affiliateUrl: it.link, hasImages: true });
    // one product = one project; a retry reuses the project made for it earlier
    let project = it.projectId && findProject(it.projectId);
    if (!project) {
      project = newProject(it.name, { itemId: it.itemId, campaignId: c.id, parentId: c.projectId ?? DEFAULT_PROJECT_ID, group: slug(c.name) });
      it.projectId = project.id;
    }
    const sb = createStoryboard({
      projectId: project.id, title: s.title, lock: s.lock, ratio: c.ratio, images: s.images ?? [], chain: c.chain, clips: s.clips, music: c.music ?? null,
      affiliateUrl: it.affLink,
      supload: c.supload && { enabled: true, ...c.supload, message: '', scheduledAt: '', affiliateLink: it.affLink, status: 'waiting' },
      source: { kind: 'offer', itemId: it.itemId, commissionRate: it.commissionRate, campaignId: c.id },
      caption: s.caption ?? '',
    });
    Object.assign(it, { status: 'created', storyboardId: sb.id, error: null });
    kick();
  } catch (e) {
    Object.assign(it, { status: 'error', error: e.message.slice(0, 300) });
    log(`Chiến dịch "${c.name}": lỗi "${it.name.slice(0, 40)}": ${e.message}`);
  } finally {
    commit();
  }
}

async function loop(c) {
  try {
    // also tops up a list that fell short (AI error) or whose count was raised by an edit
    if (c.items.length < c.maxProducts) await collect(c);
    for (const it of c.items) {
      if (c.status !== 'running') return; // stopped
      if (it.status === 'pending') await processItem(c, it);
    }
    if (c.status === 'running') Object.assign(c, { status: 'done', finishedAt: Date.now() });
    log(`Chiến dịch "${c.name}" xong: ${c.items.filter(i => i.status === 'created').length}/${c.items.length} kịch bản`);
  } catch (e) {
    Object.assign(c, { status: 'error', error: e.message, finishedAt: Date.now() });
    log(`Chiến dịch "${c.name}" lỗi: ${e.message}`);
  } finally {
    commit();
  }
}

/**
 * Edit a campaign that is not running. Settings apply to the videos still to be made; videos already
 * created keep theirs. The kind never changes. Raising the count on a finished campaign lets it continue.
 */
export async function updateCampaign(c, body) {
  if (running.has(c.id) || c.status === 'running') throw new HttpError(409, 'Dừng chiến dịch trước khi sửa');
  const cfg = await cleanCampaign({ ...body, kind: c.kind ?? 'affiliate', projectId: body.projectId ?? c.projectId });
  Object.assign(c, cfg);
  if (c.status === 'done' && c.items.length < c.maxProducts) c.status = 'stopped';
  commit();
  return c;
}

/** Local calendar day, e.g. "2026-11-22". */
export const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

/**
 * Daily campaigns (unit-tested): due once per local day from hour `daily.at`, when the last batch has
 * finished (done) or failed (error). A campaign the user stopped stays stopped.
 */
export function dueDaily(c, now) {
  if (!c.daily || !['done', 'error'].includes(c.status) || c.dailyDay === dayKey(now)) return false;
  return new Date(now).getHours() >= c.daily.at;
}

/** Called every few minutes: start today's batch of each due daily campaign. */
export function dailyTick(now = Date.now()) {
  for (const c of db.campaigns) {
    if (!dueDaily(c, now)) continue;
    c.dailyDay = dayKey(now);
    c.maxProducts = Math.min(MAX_DAILY_TOTAL, c.items.length + c.daily.perDay);
    log(`Chiến dịch "${c.name}": chạy mỗi ngày, thêm ${c.daily.perDay} video`);
    startCampaign(c);
  }
}

/** Start or resume (failed items are retried). No-op if already running in this process. */
export function startCampaign(c) {
  if (running.has(c.id)) return c;
  for (const it of c.items) if (it.status === 'error' || it.status === 'writing') Object.assign(it, { status: 'pending', error: null });
  Object.assign(c, { status: 'running', startedAt: c.startedAt ?? Date.now(), finishedAt: null, error: null });
  if (c.daily) c.dailyDay ??= dayKey(Date.now()); // the first (manual) batch counts as today's
  commit();
  running.add(c.id);
  loop(c).finally(() => running.delete(c.id));
  return c;
}

/** Stop after the product being written now; storyboards already created keep rendering. */
export function stopCampaign(c) {
  if (c.status === 'running') { c.status = 'stopped'; commit(); }
  return c;
}

/**
 * Change the campaign's background music; also applied to its storyboards that are not joined yet
 * (joined videos keep theirs). Returns how many storyboards were updated.
 */
export function setCampaignMusic(c, music) {
  c.music = cleanMusic(music);
  let n = 0;
  for (const it of c.items) {
    const sb = it.storyboardId && db.storyboards.find(s => s.id === it.storyboardId);
    if (sb && !sb.final) { sb.music = c.music; n++; }
  }
  commit();
  return n;
}

/** Move a campaign (and its product projects) into another root project; files already made stay where they are. */
export function moveCampaign(c, projectId) {
  const home = findProject(projectId);
  if (!home || home.parentId) throw new HttpError(400, 'Chiến dịch phải nằm trong một dự án gốc');
  c.projectId = home.id;
  for (const p of db.projects) if (p.campaignId === c.id) p.parentId = home.id;
  commit();
  return c;
}

export function deleteCampaign(c) {
  if (running.has(c.id)) throw new HttpError(409, 'Dừng chiến dịch trước khi xoá');
  db.campaigns = db.campaigns.filter(x => x.id !== c.id);
  commit();
}

/** After a restart: carry on with campaigns that were running. */
export function resumeCampaigns() {
  for (const c of db.campaigns) if (c.status === 'running') startCampaign(c);
}
