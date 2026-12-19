import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { backupData } from '../server/services/backup.mjs';

test('backupData: one copy a day, newest kept, nothing without data', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'smuse-bk-'));
  const dir = path.join(root, 'backups'), src = path.join(root, 'data.json');
  try {
    assert.equal(backupData(Date.now(), { dir, src }), null); // no data.json yet
    fs.writeFileSync(src, '{"v":1}');
    const day = d => new Date(2026, 11, d, 12).getTime();
    assert.match(backupData(day(1), { dir, src, keep: 3 }), /data-2026-12-01\.json$/);
    fs.writeFileSync(src, '{"v":2}');
    assert.equal(backupData(day(1), { dir, src, keep: 3 }), null); // already backed up today
    assert.equal(fs.readFileSync(path.join(dir, 'data-2026-12-01.json'), 'utf8'), '{"v":1}');
    for (const d of [2, 3, 4, 5]) backupData(day(d), { dir, src, keep: 3 });
    assert.deepEqual(fs.readdirSync(dir).sort(), ['data-2026-12-03.json', 'data-2026-12-04.json', 'data-2026-12-05.json']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('start-all: finds SUpload next to SMUSE or via SUPLOAD_DIR, prefers its virtualenv', async () => {
  const { findSUpload, pythonFor } = await import('../scripts/start-all.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'smuse-sa-'));
  try {
    const me = path.join(root, 'smuse'), sup = path.join(root, 'SUpload');
    fs.mkdirSync(me); fs.mkdirSync(sup);
    assert.equal(findSUpload({}, me), null);
    fs.writeFileSync(path.join(sup, 'app.py'), '');
    assert.equal(findSUpload({}, me), sup);
    assert.equal(findSUpload({ SUPLOAD_DIR: '/nope' }, me), sup);
    assert.equal(pythonFor(sup, 'linux'), 'python3');
    assert.equal(pythonFor(sup, 'win32'), 'python');
    fs.mkdirSync(path.join(sup, '.venv', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(sup, '.venv', 'bin', 'python'), '');
    assert.equal(pythonFor(sup, 'linux'), path.join(sup, '.venv', 'bin', 'python'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
