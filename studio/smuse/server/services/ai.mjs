// AI writes storyboard scripts (title, lock description, one text per 10-second clip).
// Claude goes through the Anthropic SDK; every other provider through the OpenAI-compatible
// /chat/completions API (OpenAI, DeepSeek, Gemini, OpenRouter, or any custom base URL: Groq, Ollama…).
import fs from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { CLIP_LIMITS, PROVIDERS, AI_KEYS_FILE as KEY_FILE } from '../config.mjs';
import { pushConfig } from './cloud.mjs';
import { HttpError } from '../lib/http.mjs';
import { getSettings } from './settings.mjs';
import { scrapeProduct } from './product.mjs';
import { faceLock } from './prompts.mjs';

// Kept out of data.json on purpose: /api/state sends the whole db to the browser.
const keys = () => { try { return JSON.parse(fs.readFileSync(KEY_FILE, 'utf8')); } catch { return {}; } };
const keyOf = id => process.env[PROVIDERS[id].env] || keys()[id] || '';

/** For the UI: providers with defaults and whether a key is set (never the key itself). */
export const providerList = () => Object.entries(PROVIDERS).map(([id, p]) => ({ id, label: p.label, model: p.model, hasKey: !!keyOf(id) }));

export function saveKey(provider, key) {
  if (!PROVIDERS[provider]) throw new HttpError(400, 'Nhà cung cấp không hợp lệ');
  const k = String(key ?? '').trim();
  if (k && (k.length < 8 || /\s/.test(k))) throw new HttpError(400, 'API key không hợp lệ');
  const all = keys();
  if (k) all[provider] = k; else delete all[provider];
  fs.writeFileSync(KEY_FILE, JSON.stringify(all, null, 1), { mode: 0o600 });
  pushConfig();
}

/** Model ids the provider offers for this key (Claude: Models API; others: GET {baseUrl}/models). */
export async function listModels(provider, customBaseUrl = '') {
  const p = PROVIDERS[provider];
  if (!p) throw new HttpError(400, 'Nhà cung cấp không hợp lệ');
  const key = keyOf(provider);
  if (p.baseUrl === null) {
    if (!key) throw new HttpError(400, `Chưa có API key của ${p.label}`);
    try {
      const ids = [];
      for await (const m of new Anthropic({ apiKey: key }).models.list()) ids.push(m.id);
      return ids;
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new HttpError(400, 'API key của Claude không hợp lệ');
      if (e instanceof Anthropic.APIError) throw new HttpError(502, `Claude lỗi ${e.status ?? ''}: ${e.message}`);
      throw new HttpError(502, 'Không kết nối được tới Claude');
    }
  }
  const baseUrl = provider === 'custom' ? String(customBaseUrl) : p.baseUrl;
  if (!/^https?:\/\/\S+$/.test(baseUrl)) throw new HttpError(400, 'Chưa nhập Base URL hợp lệ');
  let res;
  try {
    res = await fetch(baseUrl.replace(/\/+$/, '') + '/models', {
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new HttpError(502, `Không kết nối được tới ${p.label}`);
  }
  if (res.status === 401 || res.status === 403) throw new HttpError(400, `API key của ${p.label} không hợp lệ`);
  if (!res.ok) throw new HttpError(502, `${p.label} lỗi ${res.status} khi lấy danh sách model`);
  const data = await res.json().catch(() => ({}));
  // Gemini's compat layer prefixes ids with "models/"; its chat endpoint takes them without
  return (data.data ?? []).map(m => String(m.id).replace(/^models\//, '')).filter(Boolean).sort();
}

const SYSTEM = `Bạn là biên kịch video ngắn (TikTok/Reels) cho các AI tạo video như muse.ai.
Viết bằng tiếng Việt. Mỗi clip dài đúng 10 giây và được tạo riêng, nên mỗi clip phải tự đủ nghĩa:
mô tả cụ thể cảnh, góc máy, chuyển động, hành động của nhân vật, và lời thoại/voice-over ngắn (đọc được trong 10 giây) nếu phù hợp.
Các clip nối thành một mạch: mở đầu gây chú ý, thân bài, kết thúc có kêu gọi hành động khi là video bán hàng.
"lock" là mô tả cố định chèn vào mọi clip để giữ đồng nhất: nhân vật (tuổi, ngoại hình, tóc), trang phục, sản phẩm, bối cảnh, ánh sáng, phong cách hình ảnh. Không lặp lại lock bên trong từng clip.
Không đánh số hay ghi "Clip 1" trong nội dung clip.
"caption" là nội dung bài đăng kèm video trên Facebook/TikTok: 1–3 câu tự nhiên, cuốn hút, đúng giọng của video (không lặp lại tên kịch bản), có thể thêm 1–2 emoji, cuối cùng là 3–6 hashtag tiếng Việt không dấu liên quan. Không chèn link.
Chỉ trả về JSON đúng dạng: {"title": "tên kịch bản ≤ 80 ký tự", "lock": "mô tả cố định", "clips": ["nội dung clip 1", "..."], "caption": "nội dung bài đăng"}`;

const SCHEMA = {
  type: 'object',
  properties: { title: { type: 'string' }, lock: { type: 'string' }, clips: { type: 'array', items: { type: 'string' } }, caption: { type: 'string' } },
  required: ['title', 'lock', 'clips', 'caption'],
  additionalProperties: false,
};

async function callClaude(key, model, ask, system = SYSTEM, schema = SCHEMA) {
  const client = new Anthropic({ apiKey: key });
  let res;
  try {
    res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // a policy decline is retried on a fallback model inside the same call
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content: ask }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new HttpError(400, 'API key của Claude không hợp lệ');
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, 'Claude đang quá tải hoặc hết hạn mức, thử lại sau');
    if (e instanceof Anthropic.APIError) throw new HttpError(502, `Claude lỗi ${e.status ?? ''}: ${e.message}`);
    throw new HttpError(502, 'Không kết nối được tới Claude');
  }
  if (res.stop_reason === 'refusal') throw new HttpError(422, 'AI từ chối viết kịch bản này, thử diễn đạt lại ý tưởng');
  if (res.stop_reason === 'max_tokens') throw new HttpError(502, 'Kịch bản quá dài, thử giảm số clip');
  return res.content.filter(b => b.type === 'text').map(b => b.text).join('');
}

async function callOpenAICompatible(label, baseUrl, key, model, ask, system = SYSTEM) {
  let res;
  try {
    res = await fetch(baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: ask }],
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(5 * 60_000),
    });
  } catch {
    throw new HttpError(502, `Không kết nối được tới ${label}`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || data?.[0]?.error?.message || res.statusText;
    if (res.status === 401 || res.status === 403) throw new HttpError(400, `API key của ${label} không hợp lệ`);
    if (res.status === 429) throw new HttpError(429, `${label} đang quá tải hoặc hết hạn mức, thử lại sau`);
    throw new HttpError(502, `${label} lỗi ${res.status}: ${msg}`);
  }
  const choice = data.choices?.[0];
  if (choice?.finish_reason === 'length') throw new HttpError(502, 'Kịch bản quá dài, thử giảm số clip');
  return choice?.message?.content ?? '';
}

/** First {...} block: some providers wrap JSON in ``` fences or add a sentence. */
function parseJson(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  try { return JSON.parse(m ? m[0] : text); } catch { throw new HttpError(502, 'AI trả về dữ liệu không đọc được, thử lại'); }
}

const AFFILIATE = `Đây là video affiliate (tiếp thị liên kết): review/giới thiệu chân thực sản phẩm bên dưới để người xem bấm link mua.
Clip đầu phải có hook mạnh trong 2 giây đầu (vấn đề, kết quả bất ngờ, hoặc câu hỏi). Các clip giữa cho thấy sản phẩm được dùng thật, nêu 2–3 lợi ích/điểm nổi bật cụ thể lấy từ thông tin sản phẩm (không bịa thông số, không hứa hẹn quá mức).
Clip cuối kêu gọi hành động: bấm link/giỏ hàng để mua, nhắc giá nếu có.
"lock" phải mô tả đúng sản phẩm (màu, chất liệu, hình dáng) như trong ảnh tham chiếu đính kèm, cùng người review và bối cảnh.`;

/** Product facts for the prompt (page text last: it is noisy and only fills gaps). */
const productBrief = p => [
  p.name && `Sản phẩm: ${p.name}`,
  p.price && `Giá: ${p.price}`,
  p.description && `Mô tả từ trang bán: ${p.description}`,
  p.text && `Nội dung khác trên trang (có thể lẫn menu/quảng cáo, chỉ dùng phần liên quan đến sản phẩm): ${p.text.slice(0, 4000)}`,
].filter(Boolean).join('\n');

const VLOG = `Đây là vlog đời thường (daily life vlog): một người thật chia sẻ một ngày / một khoảnh khắc trong cuộc sống của mình, chân thực và gần gũi.
Clip đầu có hook trong 2 giây đầu: một khoảnh khắc thú vị, một câu nói tự nhiên với camera, hoặc kiểu "một ngày của mình khi…".
Cách quay như vlogger tự quay: cầm máy selfie, đặt máy quay góc rộng, hoặc POV; ánh sáng tự nhiên theo thời điểm trong ngày; bối cảnh đời thực (nhà, bếp, phố, quán cà phê, chợ, văn phòng, xe máy…) với chi tiết đời thường cụ thể (đồ ăn, đồ vật, giờ giấc).
Lời thoại là voice-over hoặc nói với camera kiểu tâm sự, giọng tự nhiên, ngắn, đọc được trong 10 giây. KHÔNG quảng cáo, không bán hàng, không kêu gọi mua.
Các clip đi theo trình tự thời gian hợp lý của ngày/sự việc. Clip cuối khép lại nhẹ nhàng: cảm nghĩ, lời chúc, hoặc rủ người xem theo dõi tập sau.
"lock" chỉ mô tả vlogger (nhân vật kể chuyện) và phong cách hình ảnh chung (tông màu, kiểu quay, chất lượng như quay điện thoại). Bối cảnh và trang phục thay đổi theo từng clip nên ghi trong clip đó.`;

/** Provider chosen in Settings, checked: { id, label, model, baseUrl (null = Claude), key }. */
function aiConfig() {
  const s = getSettings();
  const id = s.aiProvider;
  const p = PROVIDERS[id];
  const model = s.aiModel || p.model;
  const baseUrl = id === 'custom' ? s.aiBaseUrl : p.baseUrl;
  const key = keyOf(id);
  if (!model) throw new HttpError(400, 'Chưa chọn model, nhập trong Cài đặt → AI');
  if (id === 'custom' && !baseUrl) throw new HttpError(400, 'Chưa nhập Base URL, nhập trong Cài đặt → AI');
  if (!key && id !== 'custom') throw new HttpError(400, `Chưa có API key của ${p.label}, nhập trong Cài đặt → AI`);
  return { label: p.label, model, baseUrl, key };
}

const askAi = (ask, system, schema) => {
  const a = aiConfig();
  return a.baseUrl === null ? callClaude(a.key, a.model, ask, system, schema) : callOpenAICompatible(a.label, a.baseUrl, a.key || 'none', a.model, ask, system);
};

export const SCRIPT_STYLES = ['free', 'affiliate', 'vlog'];

/**
 * { idea, clips, lock?, hasImages?, affiliateUrl?, style? } -> { title, lock, clips[], product?, images? }, using the provider chosen in Settings.
 * With affiliateUrl the product page is scraped first; its images come back as upload paths for the reference images.
 * style 'vlog' writes a daily-life vlog episode instead of a sales video.
 */
export async function writeScript({ idea, clips = 6, lock = '', hasImages = false, hasFace = false, affiliateUrl = '', pageText = '', style = '' }) {
  const brief = String(idea ?? '').trim();
  const pasted = String(pageText ?? '').trim();
  const vlog = style === 'vlog';
  if (vlog ? !brief : (!brief && !affiliateUrl && !pasted)) throw new HttpError(400, vlog ? 'Hãy mô tả chủ đề vlog' : 'Hãy mô tả ý tưởng video');
  const n = Math.min(CLIP_LIMITS.max, Math.max(CLIP_LIMITS.min, Number(clips) || 6));
  aiConfig(); // fail on a missing key before scraping

  // pasted page text (blocked shops) wins over scraping: the user copied exactly the product they want
  const product = vlog ? null : pasted ? { url: String(affiliateUrl || ''), name: '', price: '', description: '', text: pasted.slice(0, 8000), images: [] }
    : affiliateUrl ? await scrapeProduct(affiliateUrl) : null;
  const ask = [
    product && AFFILIATE,
    vlog && VLOG,
    product && productBrief(product),
    brief && `${product ? 'Yêu cầu thêm của người dùng' : vlog ? 'Chủ đề tập vlog' : 'Ý tưởng'}: ${brief.slice(0, 4000)}`,
    `Số clip: đúng ${n} clip (tổng ${n * 10} giây).`,
    lock.trim() && `Giữ nguyên mô tả cố định này (có thể bổ sung chi tiết còn thiếu): ${lock.trim().slice(0, 2000)}`,
    hasFace && 'Có ảnh khuôn mặt nhân vật chính: "lock" PHẢI ghi rõ "khuôn mặt nhân vật chính giữ ĐÚNG theo ảnh nhân vật tham chiếu đính kèm". Chỉ nêu giới tính; KHÔNG tự đặt độ tuổi, màu da, nét mặt hay vóc dáng (dễ mâu thuẫn với ảnh, AI video sẽ làm theo chữ thay vì ảnh). Ánh sáng/tông màu không được làm đổi màu da. Ngoài ra "lock" mô tả phong cách và bối cảnh chung, KHÔNG cố định trang phục hay kiểu tóc. Trang phục/ngoại hình có thể đổi theo kịch bản: clip nào đổi thì ghi rõ trang phục trong clip đó.',
    (hasImages || product?.images.length) && 'Người dùng có đính kèm ảnh nhân vật/sản phẩm làm tham chiếu khi tạo video; mô tả khớp với "nhân vật/sản phẩm trong ảnh".',
  ].filter(Boolean).join('\n');

  const out = parseJson(await askAi(ask, SYSTEM, SCHEMA));
  const cl = (Array.isArray(out.clips) ? out.clips : []).map(c => String(c).trim()).filter(Boolean).slice(0, CLIP_LIMITS.max);
  if (cl.length < CLIP_LIMITS.min) throw new HttpError(502, 'AI trả về quá ít clip, thử lại');
  const script = { title: String(out.title ?? '').trim().slice(0, 80), lock: hasFace ? faceLock(String(out.lock ?? '').trim()) : String(out.lock ?? '').trim(), clips: cl };
  const caption = cleanCaption(out.caption);
  if (caption) script.caption = caption; // some providers skip it: posts then fall back to the title
  return product ? { ...script, product: { name: product.name || script.title, price: product.price, url: product.url }, images: product.images } : script;
}

/** Post text from the AI (unit-tested): trimmed, links removed (SUpload adds the affiliate link as a comment), ≤ 2000 chars. */
export const cleanCaption = v => String(v ?? '').replace(/https?:\/\/\S+/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 2000);

const TOPICS_SYSTEM = `Bạn lên ý tưởng cho kênh vlog đời thường ngắn (TikTok/Reels) bằng tiếng Việt.
Mỗi ý tưởng là chủ đề của một tập vlog 30–120 giây: cụ thể, đời thường, dễ đồng cảm (một buổi sáng, đi chợ, nấu một món, dọn phòng, một ngày đi làm, cuối tuần, đi cà phê, chuyện nhỏ vui/buồn…).
Mỗi chủ đề 1 câu ≤ 120 ký tự, không trùng nhau, không trùng các chủ đề đã làm. Không đánh số.
Chỉ trả về JSON đúng dạng: {"topics": ["chủ đề 1", "..."]}`;
const TOPICS_SCHEMA = { type: 'object', properties: { topics: { type: 'array', items: { type: 'string' } } }, required: ['topics'], additionalProperties: false };

/** Normalised for duplicate checks: case, spaces and trailing punctuation don't count. */
export const topicKey = t => String(t).toLowerCase().replace(/\s+/g, ' ').replace(/[\s.!?…]+$/, '').trim();

/** Clean the AI's topic list (unit-tested): trimmed, numbering removed, no duplicates or avoided topics, at most `count`. */
export function cleanTopics(list, { count, avoid = [] }) {
  const seen = new Set(avoid.map(topicKey));
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const t = String(raw ?? '').replace(/^\s*(\d+[.)]|[-*•])\s*/, '').trim().slice(0, 200);
    const k = topicKey(t);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= count) break;
  }
  return out;
}

/** { theme, count, avoid[] } -> `count` new vlog episode topics for the channel (AI provider from Settings). */
export async function vlogTopics({ theme = '', note = '', count = 5, avoid = [] }) {
  const ask = [
    theme && `Kênh / nhân vật: ${String(theme).slice(0, 1000)}`,
    note && `Yêu cầu chung: ${String(note).slice(0, 1000)}`,
    `Cần đúng ${count} chủ đề mới.`,
    avoid.length && `Đã làm rồi, KHÔNG lặp lại:\n- ${avoid.slice(-100).join('\n- ')}`,
  ].filter(Boolean).join('\n');
  const out = parseJson(await askAi(ask, TOPICS_SYSTEM, TOPICS_SCHEMA));
  return cleanTopics(out.topics, { count, avoid });
}
