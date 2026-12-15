import { db, findProject, findStoryboard } from '../store/db.mjs';
import { HttpError, readJson, send } from '../lib/http.mjs';
import { CLIP_LIMITS } from '../config.mjs';
import { RATIOS } from '../services/prompts.mjs';
import { cleanMusic, clipJobs, createStoryboard, deleteStoryboard, maybeConcat } from '../services/storyboards.mjs';
import { kick } from '../services/worker.mjs';
import { cleanImages } from './jobs.mjs';
import { checkSUpload, postBody, syncStoryboard } from '../services/supload.mjs';
import { getSettings } from '../services/settings.mjs';
import { listModels, providerList, saveKey, writeScript } from '../services/ai.mjs';
import { hasAddlivetag, saveAddlivetagKey } from '../services/product.mjs';

export default function storyboardRoutes(router) {
  // AI script writer: providers (+ whether a key is saved), save a key, write a script
  router.add('GET', '/api/ai/providers', ({ res }) => send(res, 200, providerList()));
  router.add('POST', '/api/ai/key', async ({ req, res }) => {
    const { provider, key } = await readJson(req);
    saveKey(provider, key);
    send(res, 200, providerList());
  });
  router.add('GET', '/api/ai/models', async ({ res, query }) => send(res, 200, await listModels(query.get('provider'), query.get('baseUrl') || '')));
  router.add('GET', '/api/shopee/status', ({ res }) => send(res, 200, { addlivetag: hasAddlivetag() }));
  router.add('POST', '/api/shopee/addlivetag', async ({ req, res }) => {
    saveAddlivetagKey((await readJson(req)).key);
    send(res, 200, { addlivetag: hasAddlivetag() });
  });
  router.add('POST', '/api/ai/script', async ({ req, res }) => send(res, 200, await writeScript(await readJson(req))));

  router.add('POST', '/api/storyboards', async ({ req, res }) => {
    const { projectId, title, lock = '', ratio = '9:16', images = [], faces = [], chain = true, clips = [], affiliateUrl = '', supload = null, music = null, caption = '' } = await readJson(req);
    if (!findProject(projectId)) throw new HttpError(400, 'Dự án không tồn tại');
    if (!String(title ?? '').trim()) throw new HttpError(400, 'Thiếu tên kịch bản');
    if (!RATIOS.includes(ratio)) throw new HttpError(400, 'Tỉ lệ không hợp lệ');
    const cl = (Array.isArray(clips) ? clips : []).map(c => String(c).trim()).filter(Boolean);
    if (cl.length < CLIP_LIMITS.min || cl.length > CLIP_LIMITS.max) throw new HttpError(400, `Cần từ ${CLIP_LIMITS.min} đến ${CLIP_LIMITS.max} clip`);
    const bgm = cleanMusic(music);

    // auto-post via SUpload when joined: refuse now if SUpload isn't set up, rather than failing after the render
    let sync = null;
    if (supload?.enabled) {
      if (!getSettings().suploadEnabled) throw new HttpError(400, 'Kết nối SUpload đang tắt (Cài đặt → Hệ thống)');
      const link = String(supload.affiliateLink ?? affiliateUrl ?? '').trim();
      const opts = { message: String(supload.message ?? '').slice(0, 5000), pages: supload.pages, videoKind: supload.videoKind, scheduledAt: supload.scheduledAt, affiliateLink: link, aiComment: !!supload.aiComment };
      postBody(opts, 'x');
      const check = await checkSUpload(opts);
      if (!check.ok) throw new HttpError(400, `Chưa đăng qua SUpload được: ${check.errors.join('; ')}`);
      sync = { enabled: true, ...opts, status: 'waiting' };
    }
    const sb = createStoryboard({
      projectId, title: String(title).trim().slice(0, 80), lock: String(lock).trim(), ratio, images: cleanImages(images), faces: cleanImages(faces).slice(0, 3), chain: !!chain, clips: cl,
      supload: sync,
      music: bgm,
      caption,
      affiliateUrl: /^https?:\/\/\S+$/.test(String(affiliateUrl).trim()) ? String(affiliateUrl).trim().slice(0, 1000) : null,
    });
    kick();
    send(res, 200, sb);
  });

  router.add('POST', '/api/storyboards/:id/supload/retry', async ({ res, params }) => {
    const sb = findStoryboard(params.id);
    if (!sb?.supload?.enabled) throw new HttpError(404, 'Kịch bản này không bật đồng bộ SUpload');
    if (!sb.final) throw new HttpError(400, 'Chưa có video đã ghép');
    if (sb.supload.status !== 'error') throw new HttpError(409, 'Chỉ gửi lại khi lần trước lỗi');
    sb.supload.status = 'waiting';
    await syncStoryboard(sb);
    send(res, 200, sb);
  });

  router.add('POST', '/api/storyboards/:id/concat', async ({ res, params }) => {
    const sb = findStoryboard(params.id);
    if (!sb) throw new HttpError(404, 'Không thấy kịch bản');
    if (clipJobs(sb).some(j => j?.status !== 'done')) throw new HttpError(400, 'Chưa đủ clip hoàn thành');
    if (!(await maybeConcat(sb, { force: true }))) throw new HttpError(500, sb.error || 'Ghép lỗi');
    send(res, 200, sb);
  });

  router.add('DELETE', '/api/storyboards/:id', ({ res, params }) => {
    const sb = findStoryboard(params.id);
    if (!sb) throw new HttpError(404, 'Không thấy kịch bản');
    if (db.jobs.some(j => j.storyboardId === sb.id && j.status === 'running')) throw new HttpError(409, 'Đang có clip chạy');
    deleteStoryboard(sb);
    send(res, 200, { ok: true });
  });
}
