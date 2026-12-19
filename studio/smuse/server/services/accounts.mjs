// muse.ai accounts. Each one has its own cookies, its own browser (Chrome on a profile folder, or a Donut Browser
// profile) and its own queue, so several accounts work at once. A root project belongs to one account; a campaign's
// product projects use their parent's. The main account ('default') keeps the original files: cookies.json, profile/.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ACCOUNTS_DIR, COOKIE_FILES, PROFILE_DIR } from '../config.mjs';
import { db, commit, findProject } from '../store/db.mjs';
import { HttpError } from '../lib/http.mjs';

export const DEFAULT_ACCOUNT_ID = 'default';
const MODES = ['local', 'donut'];

export const findAccount = id => db.accounts.find(a => a.id === id);
export const defaultAccount = () => findAccount(DEFAULT_ACCOUNT_ID);

/** A project's account: its own, else its parent's (campaign product projects), else the main account. */
export function accountOf(project) {
  const root = project?.parentId ? findProject(project.parentId) ?? project : project;
  return (root?.accountId && findAccount(root.accountId)) || defaultAccount();
}

const accountDir = a => path.join(ACCOUNTS_DIR, a.id);
/** Cookie files the account reads, first found wins (the main account: <root>/cookies.json|txt). */
export const cookieFilesOf = a => (a.id === DEFAULT_ACCOUNT_ID ? COOKIE_FILES : ['cookies.json', 'cookies.txt'].map(f => path.join(accountDir(a), f)));
/** Chrome profile folder of the account in "local" mode. */
export const profileDirOf = a => (a.id === DEFAULT_ACCOUNT_ID ? PROFILE_DIR : path.join(accountDir(a), 'profile'));

/** Validate account fields (unit-tested). Partial when `base` is given. */
export function cleanAccount(body, base = { name: '', browserMode: 'local', donutProfileId: '' }, exceptId = null) {
  const out = { ...base };
  if (body.name !== undefined) out.name = String(body.name).replace(/\s+/g, ' ').trim().slice(0, 40);
  if (body.browserMode !== undefined) {
    if (!MODES.includes(body.browserMode)) throw new HttpError(400, 'Trình duyệt phải là local hoặc donut');
    out.browserMode = body.browserMode;
  }
  if (body.donutProfileId !== undefined) {
    const id = String(body.donutProfileId ?? '');
    if (id && !/^[A-Za-z0-9-]{1,64}$/.test(id)) throw new HttpError(400, 'Id profile Donut không hợp lệ');
    out.donutProfileId = id;
  }
  if (!out.name) throw new HttpError(400, 'Thiếu tên tài khoản');
  if (db.accounts.some(a => a.id !== exceptId && a.name.toLowerCase() === out.name.toLowerCase())) throw new HttpError(409, 'Đã có tài khoản trùng tên');
  if (out.browserMode === 'donut' && !out.donutProfileId) throw new HttpError(400, 'Chọn profile Donut cho tài khoản này');
  const twin = out.browserMode === 'donut' && db.accounts.find(a => a.id !== exceptId && a.browserMode === 'donut' && a.donutProfileId === out.donutProfileId);
  if (twin) throw new HttpError(409, `Profile Donut này đã dùng cho tài khoản "${twin.name}"`);
  return out;
}

export function createAccount(body) {
  const a = { id: randomUUID(), ...cleanAccount(body), status: 'unknown', checked: null, created: Date.now() };
  db.accounts.push(a);
  commit();
  return a;
}

/** Returns { account, browserChanged }. */
export function updateAccount(a, body) {
  const next = cleanAccount(body, { name: a.name, browserMode: a.browserMode, donutProfileId: a.donutProfileId }, a.id);
  const browserChanged = next.browserMode !== a.browserMode || next.donutProfileId !== a.donutProfileId;
  Object.assign(a, next);
  if (browserChanged) Object.assign(a, { status: 'unknown', checked: null });
  commit();
  return { account: a, browserChanged };
}

/** Delete an account: its projects move to the main account (with fresh side chats); its cookies and Chrome folder go. */
export function deleteAccount(a) {
  if (a.id === DEFAULT_ACCOUNT_ID) throw new HttpError(400, 'Không xoá được tài khoản chính');
  for (const p of db.projects) if (p.accountId === a.id) resetProjectAccount(p, DEFAULT_ACCOUNT_ID);
  db.accounts = db.accounts.filter(x => x !== a);
  fs.rmSync(accountDir(a), { recursive: true, force: true });
  commit();
}

/** Side chats live in one muse.ai account: moving a project (and its campaign sub-projects) to another forgets them. */
export function resetProjectAccount(project, accountId) {
  project.accountId = accountId === DEFAULT_ACCOUNT_ID ? null : accountId;
  for (const p of db.projects) {
    if (p === project || p.parentId === project.id) Object.assign(p, { threadId: null, threadName: null, extraThreads: [] });
  }
}

/** Projects in this root project's tree (the project and its campaign sub-projects). */
export const projectTree = root => db.projects.filter(p => p.id === root.id || p.parentId === root.id).map(p => p.id);
