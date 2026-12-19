// Product link -> name, price, shop facts and downloaded image, for affiliate scripts.
// Data comes from data.addlivetag.com (third-party Shopee VN data API; free, non-commercial, needs an API key).
import fs from 'node:fs';
import path from 'node:path';
import { UPLOADS_DIR, ADDLIVETAG_KEY_FILE as ALT_FILE } from '../config.mjs';
import { pushConfig } from './cloud.mjs';
import { HttpError } from '../lib/http.mjs';
import { toRel } from '../lib/paths.mjs';
import { log } from '../lib/log.mjs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 10e6;
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

async function download(urls) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const out = [];
  for (const u of urls) {
    if (out.length >= MAX_IMAGES) break;
    try {
      const res = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) });
      const type = (res.headers.get('content-type') || '').split(';')[0];
      if (!res.ok || !EXT[type]) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 5_000 || buf.length > MAX_IMAGE_BYTES) continue; // skip icons / huge files
      const abs = path.join(UPLOADS_DIR, `${Date.now()}_product${out.length + 1}${EXT[type]}`);
      fs.writeFileSync(abs, buf);
      out.push(toRel(abs));
    } catch { /* one bad image doesn't fail the product */ }
  }
  return out;
}

const isShopee = host => /(^|\.)(shopee\.[a-z.]+|shope\.ee|shp\.ee)$/i.test(host);

/**
 * Shop/item ids from any Shopee link shape (unit-tested): /product/<shop>/<item>, …-i.<shop>.<item>,
 * share links /<shop-name>/<shop>/<item>, ?shopid=&itemid=, and URLs nested (encoded) in ?next= / ?redir= / ?url=.
 */
export function shopeeIds(href, origin = null) {
  let s = String(href);
  for (let i = 0; i < 3; i++) { try { s = decodeURIComponent(s); } catch { break; } } // nested encodings
  const host = /https?:\/\/((?:[\w-]+\.)*shopee\.[a-z.]+)/i.exec(s)?.[1];
  const base = origin || (host ? `https://${host.replace(/^(s|www)\./, '')}` : 'https://shopee.vn');
  const m = /\/product\/(\d+)\/(\d+)/.exec(s) || /-i\.(\d+)\.(\d+)/.exec(s)
    || /shopee\.[a-z.]+\/[\w.-]+\/(\d{3,})\/(\d{5,})/i.exec(s);
  if (m) return { origin: base, shopId: m[1], itemId: m[2] };
  const shop = /shop_?id=(\d+)/i.exec(s)?.[1], item = /item_?id=(\d+)/i.exec(s)?.[1];
  return shop && item ? { origin: base, shopId: shop, itemId: item } : null;
}

/** Short/affiliate links (s.shopee.vn, vn.shp.ee, shope.ee) -> ids; resolved here because addlivetag is slow on them. */
async function resolveIds(href) {
  const ids = shopeeIds(href);
  if (ids) return ids;
  const res = await fetch(href, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(20_000) }).catch(() => null);
  log(`shopee short link ${href} → ${res?.url ?? 'failed'}`);
  // the landing page may redirect with JS: look in the final URL, then in the page itself
  return res && (shopeeIds(res.url) || shopeeIds((await res.text().catch(() => '')).slice(0, 200_000)));
}

// ---- data.addlivetag.com ---------------------------------------------------------------------
const altKey = () => process.env.ADDLIVETAG_KEY || (fs.existsSync(ALT_FILE) ? fs.readFileSync(ALT_FILE, 'utf8').trim() : '');
export const hasAddlivetag = () => !!altKey();

export function saveAddlivetagKey(key) {
  const k = String(key ?? '').trim();
  if (k && (k.length < 8 || /\s/.test(k))) throw new HttpError(400, 'API key addlivetag không hợp lệ');
  if (k) fs.writeFileSync(ALT_FILE, k, { mode: 0o600 }); else fs.rmSync(ALT_FILE, { force: true });
  pushConfig();
}

/** productInfo -> product fields (unit-tested). */
export function parseAddlivetag(info, ids) {
  if (!info?.productName) return null;
  const vnd = v => `${Number(v).toLocaleString('vi-VN')} ₫`;
  return {
    url: info.productLink || `${ids.origin}/product/${ids.shopId}/${ids.itemId}`,
    name: info.productName,
    price: info.price ? vnd(info.price) : '',
    description: [
      info.shopName && `Shop: ${info.shopName}`,
      info.sales && `Đã bán: ${Number(info.sales).toLocaleString('vi-VN')}`,
      info.rating && `Đánh giá: ${info.rating}/5`,
    ].filter(Boolean).join('. '),
    text: '',
    images: info.imageUrl ? [info.imageUrl] : [],
  };
}

/** url -> { url, name, price, description, text, images: [project-relative paths in uploads/] } */
export async function scrapeProduct(url) {
  let u;
  try { u = new URL(String(url ?? '').trim()); } catch { throw new HttpError(400, 'Link sản phẩm không hợp lệ'); }
  if (!/^https?:$/.test(u.protocol)) throw new HttpError(400, 'Link sản phẩm phải bắt đầu bằng http(s)://');
  if (!isShopee(u.hostname)) throw new HttpError(400, 'Chỉ hỗ trợ link Shopee. Với sàn khác, dán nội dung trang sản phẩm vào ô “Nội dung trang”.');
  if (!hasAddlivetag()) throw new HttpError(400, 'Chưa có API key addlivetag, nhập trong Cài đặt → AI viết kịch bản');

  const ids = await resolveIds(u.href);
  if (!ids) throw new HttpError(400, 'Không tìm thấy mã sản phẩm trong link Shopee. Mở link trên trình duyệt rồi copy địa chỉ trang sản phẩm (có dạng …-i.<số>.<số>).');

  let res;
  try {
    res = await fetch(`https://data.addlivetag.com/product-data/product-data.php?item_id=${ids.itemId}`, {
      headers: { 'X-API-Key': altKey(), Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new HttpError(502, 'Không kết nối được data.addlivetag.com');
  }
  const d = await res.json().catch(() => ({}));
  if (res.status === 429) throw new HttpError(429, 'addlivetag: vượt giới hạn gọi, thử lại sau');
  if (d.status !== 'success') throw new HttpError(400, `addlivetag: ${d.message || `lỗi ${res.status}`}`);
  const p = parseAddlivetag(d.productInfo, ids);
  if (!p) throw new HttpError(404, 'addlivetag không có dữ liệu sản phẩm này');
  log(`addlivetag → ${p.name} (${d.productInfo.dataSource})`);
  return { ...p, images: await download(p.images) };
}

// ---- Product Offer: products with commission, searched by keyword ----------------------------
/** sortType values of the source (Shopee affiliate productOfferV2). */
export const OFFER_SORTS = { 1: 'Liên quan', 2: 'Bán chạy', 3: 'Giá cao → thấp', 4: 'Giá thấp → cao', 5: 'Hoa hồng cao' };

/** { keyword, page, limit, sortType } -> { products, page, hasNextPage, dataSource } */
export async function searchOffers({ keyword = '', page = 1, limit = 20, sortType = 1 } = {}) {
  if (!hasAddlivetag()) throw new HttpError(400, 'Chưa có API key addlivetag, nhập trong Cài đặt → AI viết kịch bản');
  const q = new URLSearchParams({
    keyword: String(keyword).trim().slice(0, 100),
    page: String(Math.max(1, Number(page) || 1)),
    limit: String(Math.min(50, Math.max(1, Number(limit) || 20))),
    sortType: String(OFFER_SORTS[sortType] ? sortType : 1),
  });
  let res;
  try {
    res = await fetch(`https://data.addlivetag.com/offers/product-offer.php?${q}`, { headers: { 'X-API-Key': altKey(), Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new HttpError(502, 'Không kết nối được data.addlivetag.com');
  }
  const d = await res.json().catch(() => ({}));
  if (res.status === 429) throw new HttpError(429, 'addlivetag: vượt giới hạn gọi, thử lại sau');
  if (d.status !== 'success') throw new HttpError(400, `addlivetag: ${d.message || `lỗi ${res.status}`}`);
  return { products: d.products ?? [], page: d.page ?? Number(q.get('page')), hasNextPage: !!d.hasNextPage, dataSource: d.dataSource };
}

/**
 * Shopee affiliate link (an_redir, 2026 scheme; unit-tested). The landing is cleaned to
 * https://<shopee host>/product/<shop>/<item> (no utm_/gads_ params) before encoding.
 * subId: up to 5 parts joined by "-". Returns the plain product link when no affiliate ID is set.
 */
export function affiliateLink(productLink, affiliateId, subId = '') {
  const ids = shopeeIds(productLink);
  if (!ids) return productLink;
  const landing = `${ids.origin}/product/${ids.shopId}/${ids.itemId}`;
  if (!affiliateId) return landing;
  const short = ids.origin.replace(/^https:\/\/(www\.)?/, 'https://s.'); // shopee.vn -> s.shopee.vn
  const q = `origin_link=${encodeURIComponent(landing)}&affiliate_id=${encodeURIComponent(affiliateId)}${subId ? `&sub_id=${encodeURIComponent(subId)}` : ''}`;
  return `${short}/an_redir?${q}`;
}

/**
 * Short s.shopee.vn/xxxx link from addlivetag's shopee-link API (uses the affiliate cookie saved on
 * addlivetag.com). subId "a-b" -> sub1=a, sub2=b. Throws on any failure; callers fall back to affiliateLink().
 */
export async function shortAffiliateLink(productLink, affiliateId, subId = '') {
  if (!hasAddlivetag()) throw new Error('chưa có API key addlivetag');
  const ids = shopeeIds(productLink);
  if (!ids) throw new Error('không phải link Shopee');
  const body = { url: `${ids.origin}/product/${ids.shopId}/${ids.itemId}`, ...(affiliateId ? { aff_id: affiliateId } : {}) };
  String(subId).split('-').filter(Boolean).slice(0, 5).forEach((s, i) => { body[`sub${i + 1}`] = s; });
  const res = await fetch('https://addlivetag.com/api/v1/shopee-link.php', {
    method: 'POST',
    headers: { 'X-API-Key': altKey(), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const d = await res.json().catch(() => ({}));
  const r = d.data?.[0];
  // their error pages are HTML, so the status code is often all there is
  const why = { 401: 'API key addlivetag sai', 404: `chưa có cookie affiliate cho ID ${affiliateId || '(trống)'} trên addlivetag.com`, 422: 'cookie affiliate trên addlivetag.com đã hết hạn, dán cookie mới', 429: 'addlivetag: vượt giới hạn 30 lần/phút' }[res.status];
  if (!d.ok || !r?.ok || !r.short_link) throw new Error(why || d.error || r?.error || `lỗi ${res.status}`);
  // the link must pay the ID the campaign asked for, not whichever cookie account addlivetag picked
  if (affiliateId && String(d.account?.aff_id ?? affiliateId) !== String(affiliateId)) throw new Error(`addlivetag dùng tài khoản ${d.account.aff_id}, không phải ${affiliateId}`);
  return r.short_link;
}
