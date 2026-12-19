// JSON-file store. Single process, single user: load once, mutate in memory, persist on change.
// ponytail: whole-file rewrite on every change; switch to SQLite if data.json grows past a few MB.
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import { DATA_FILE } from '../config.mjs';

export const DEFAULT_PROJECT_ID = 'default';

/** @type {{projects: any[], jobs: any[], storyboards: any[], campaigns: any[], accounts: any[]}} */
export const db = load();
export const stateBus = new EventEmitter();

function load() {
  const d = fs.existsSync(DATA_FILE) ? JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) : {};
  d.projects ??= [{ id: DEFAULT_PROJECT_ID, name: 'Chung', created: Date.now() }];
  d.jobs ??= [];
  d.storyboards ??= [];
  d.campaigns ??= [];
  for (const c of d.campaigns) for (const it of c.items) if (it.status === 'writing') it.status = 'pending'; // interrupted mid-write
  // accounts: the single account of older versions becomes the main account, with the browser it was set to use
  d.accounts ??= [{
    id: 'default', name: 'Tài khoản chính', created: Date.now(),
    browserMode: d.settings?.browserMode === 'donut' && d.settings?.donutProfileId ? 'donut' : 'local', donutProfileId: d.settings?.donutProfileId ?? '',
    status: d.account?.status ?? 'unknown', checked: d.account?.checked ?? null,
  }];
  delete d.account;
  if (d.settings) { delete d.settings.browserMode; delete d.settings.donutProfileId; }
  for (const j of d.jobs) {
    if (j.status === 'running') j.status = j.cancelRequested ? 'cancelled' : 'pending'; // interrupted by a restart
    delete j.cancelRequested;
  }
  for (const s of d.storyboards) {
    if (s.supload?.status === 'sending') Object.assign(s.supload, { status: 'error', error: 'Bị ngắt khi khởi động lại, bấm Gửi lại' });
  }
  return d;
}

export function save() {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, DATA_FILE); // atomic: a crash mid-write never leaves a half file
}

/** Persist and notify the UI. Call after every mutation. */
export function commit() {
  save();
  stateBus.emit('change');
}

export const findProject = id => db.projects.find(p => p.id === id);
export const projectOf = job => findProject(job.projectId) || findProject(DEFAULT_PROJECT_ID);
export const findJob = id => db.jobs.find(j => j.id === id);
export const findStoryboard = id => db.storyboards.find(s => s.id === id);
