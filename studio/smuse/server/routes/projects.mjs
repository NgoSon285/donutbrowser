import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { db, commit, findProject, DEFAULT_PROJECT_ID } from '../store/db.mjs';
import { HttpError, readJson, send } from '../lib/http.mjs';
import { projectDir, safePath } from '../lib/paths.mjs';
import { expand, isOutDir } from '../services/settings.mjs';
import { findAccount, projectTree, resetProjectAccount, DEFAULT_ACCOUNT_ID } from '../services/accounts.mjs';

/** '' / null = default folder; otherwise an absolute path outside the app folder. */
function cleanDir(dir) {
  if (!dir) return null;
  if (!isOutDir(dir)) throw new HttpError(400, 'Thư mục không hợp lệ (đường dẫn tuyệt đối, không nằm trong thư mục app)');
  return expand(dir);
}

const nameTaken = (name, exceptId) => db.projects.some(p => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase());

function cleanName(name, exceptId) {
  const n = String(name ?? '').trim().slice(0, 60);
  if (!n) throw new HttpError(400, 'Thiếu tên dự án');
  if (nameTaken(n, exceptId)) throw new HttpError(409, 'Đã có dự án trùng tên');
  return n;
}

/**
 * New project named after a product (campaigns): the name is cut to 60 chars and made unique with
 * " (2)", " (3)"… so two products never share a project or a folder (unit-tested).
 */
export function newProject(name, extra = {}) {
  const base = String(name ?? '').replace(/\s+/g, ' ').trim() || 'Sản phẩm';
  let n = base.slice(0, 60).trim();
  for (let i = 2; nameTaken(n); i++) n = `${base.slice(0, 60 - ` (${i})`.length).trim()} (${i})`;
  const p = { id: randomUUID(), name: n, dir: null, created: Date.now(), ...extra };
  db.projects.push(p);
  commit();
  return p;
}

export default function projectRoutes(router) {
  router.add('POST', '/api/projects', async ({ req, res }) => {
    const { name, dir } = await readJson(req);
    const p = { id: randomUUID(), name: cleanName(name), dir: cleanDir(dir), created: Date.now() };
    db.projects.push(p);
    commit();
    send(res, 200, p);
  });

  router.add('PATCH', '/api/projects/:id', async ({ req, res, params }) => {
    const p = findProject(params.id);
    if (!p) throw new HttpError(404, 'Không thấy dự án');
    const body = await readJson(req);
    if (body.name !== undefined) p.name = cleanName(body.name, p.id); // ponytail: earlier results stay in the old folder name; side chat is renamed on the next job
    if (body.dir !== undefined) p.dir = cleanDir(body.dir); // new results only; earlier files stay where they are
    if (body.resetThread) Object.assign(p, { threadId: null, threadName: null, extraThreads: [] }); // next job opens a fresh side chat
    if (body.accountId !== undefined && (body.accountId || DEFAULT_ACCOUNT_ID) !== (p.accountId || DEFAULT_ACCOUNT_ID)) {
      if (p.parentId) throw new HttpError(400, 'Dự án con của chiến dịch dùng tài khoản của dự án gốc');
      if (!findAccount(body.accountId || DEFAULT_ACCOUNT_ID)) throw new HttpError(404, 'Không thấy tài khoản');
      const tree = new Set(projectTree(p));
      if (db.jobs.some(j => tree.has(j.projectId) && j.status === 'running')) throw new HttpError(409, 'Dự án đang có job chạy');
      resetProjectAccount(p, body.accountId || DEFAULT_ACCOUNT_ID); // side chats belong to the old account
    }
    commit();
    send(res, 200, p);
  });

  // ?files=1 deletes jobs, storyboards and their files; otherwise everything moves to the default project
  router.add('DELETE', '/api/projects/:id', ({ res, params, query }) => {
    const p = findProject(params.id);
    if (!p) throw new HttpError(404, 'Không thấy dự án');
    if (p.id === DEFAULT_PROJECT_ID) throw new HttpError(400, 'Không xoá được dự án mặc định');
    if (db.jobs.some(j => j.projectId === p.id && j.status === 'running')) throw new HttpError(409, 'Dự án đang có job chạy');

    let removed = 0;
    if (query.get('files') === '1') {
      const files = [
        ...db.jobs.filter(j => j.projectId === p.id).flatMap(j => j.files || []),
        ...db.storyboards.filter(s => s.projectId === p.id).map(s => s.final).filter(Boolean),
      ];
      for (const f of files) {
        const abs = safePath(f); // never deletes outside out/ or uploads/
        if (abs && fs.existsSync(abs)) { fs.rmSync(abs); removed++; }
      }
      const dir = projectDir(p);
      if (!p.dir && fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir); // never remove a folder the user picked
      db.jobs = db.jobs.filter(j => j.projectId !== p.id);
      db.storyboards = db.storyboards.filter(s => s.projectId !== p.id);
    } else {
      for (const j of db.jobs) if (j.projectId === p.id) j.projectId = DEFAULT_PROJECT_ID;
      for (const s of db.storyboards) if (s.projectId === p.id) s.projectId = DEFAULT_PROJECT_ID;
    }
    db.projects = db.projects.filter(x => x.id !== p.id);
    commit();
    send(res, 200, { ok: true, removed });
  });
}
