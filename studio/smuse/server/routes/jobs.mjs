import { randomUUID } from 'node:crypto';
import { db, commit, findProject, findJob } from '../store/db.mjs';
import { HttpError, readJson, send } from '../lib/http.mjs';
import { safePath, toRel } from '../lib/paths.mjs';
import { RATIOS } from '../services/prompts.mjs';
import { cancelJobs, kick } from '../services/worker.mjs';

/** Keep only uploaded/generated images (never arbitrary paths on disk), stored project-relative. */
export const cleanImages = images => (Array.isArray(images) ? images : []).map(p => safePath(p)).filter(Boolean).map(toRel);

export default function jobRoutes(router) {
  // one job per non-empty line of `prompts`
  router.add('POST', '/api/jobs', async ({ req, res }) => {
    const { projectId, kind = 'image', ratio = '', prompts = '', images = [] } = await readJson(req);
    if (!findProject(projectId)) throw new HttpError(400, 'Dự án không tồn tại');
    if (!['image', 'video'].includes(kind)) throw new HttpError(400, 'Loại không hợp lệ');
    if (!RATIOS.includes(ratio)) throw new HttpError(400, 'Tỉ lệ không hợp lệ');
    const lines = String(prompts).split('\n').map(s => s.trim()).filter(Boolean);
    if (!lines.length) throw new HttpError(400, 'Thiếu prompt');
    const imgs = cleanImages(images);
    const t = Date.now();
    const created = lines.map((prompt, i) => ({ id: randomUUID(), projectId, kind, ratio, prompt, images: imgs, status: 'pending', files: [], created: t + i }));
    db.jobs.push(...created);
    commit();
    kick();
    send(res, 200, created);
  });

  // retry = new job with the same input (the old one stays in history)
  router.add('POST', '/api/jobs/:id/retry', ({ res, params }) => {
    const j = findJob(params.id);
    if (!j) throw new HttpError(404, 'Không thấy job');
    if (j.status === 'running' || j.status === 'pending') throw new HttpError(409, 'Job chưa chạy xong');
    const copy = { ...j, id: randomUUID(), status: 'pending', files: [], error: null, created: Date.now(), started: null, finished: null, attempt: 0 }; // a manual retry gets fresh auto-retries
    db.jobs.push(copy);
    commit();
    kick();
    send(res, 200, copy);
  });

  // removes the job from the list; files on disk are kept
  router.add('DELETE', '/api/jobs/:id', ({ res, params }) => {
    const j = findJob(params.id);
    if (!j) throw new HttpError(404, 'Không thấy job');
    if (j.status === 'running') throw new HttpError(409, 'Job đang chạy, không xoá được');
    db.jobs = db.jobs.filter(x => x.id !== j.id);
    commit();
    send(res, 200, { ok: true });
  });

  // cancel one job (pending or running) / the whole queue; cancelled jobs stay in history and can be retried
  router.add('POST', '/api/jobs/:id/cancel', async ({ res, params }) => {
    const j = findJob(params.id);
    if (!j) throw new HttpError(404, 'Không thấy job');
    if (j.status !== 'pending' && j.status !== 'running') throw new HttpError(409, 'Job không còn trong hàng đợi');
    send(res, 200, { cancelled: await cancelJobs([j.id]) });
  });
  router.add('POST', '/api/queue/cancel', async ({ req, res }) => {
    const { projectId } = await readJson(req); // optional: only this project's queue
    const ids = db.jobs.filter(j => (j.status === 'pending' || j.status === 'running') && (!projectId || j.projectId === projectId)).map(j => j.id);
    send(res, 200, { cancelled: await cancelJobs(ids) });
  });

  router.add('POST', '/api/run', ({ res }) => { kick(); send(res, 200, { ok: true }); });
}
