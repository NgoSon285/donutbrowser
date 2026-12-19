import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../server/store/db.mjs';
import { COOKIE_FILES, PROFILE_DIR, ACCOUNTS_DIR } from '../server/config.mjs';
import { accountOf, cleanAccount, cookieFilesOf, createAccount, deleteAccount, profileDirOf, resetProjectAccount, updateAccount, DEFAULT_ACCOUNT_ID } from '../server/services/accounts.mjs';
import { saveCookieText, loadCookieFile } from '../server/muse/cookies.mjs';

const snapshot = () => JSON.parse(JSON.stringify({ accounts: db.accounts, projects: db.projects }));
const restore = s => Object.assign(db, s);

test('main account exists and keeps the original files', () => {
  const main = db.accounts.find(a => a.id === DEFAULT_ACCOUNT_ID);
  assert.ok(main);
  assert.deepEqual(cookieFilesOf(main), COOKIE_FILES);
  assert.equal(profileDirOf(main), PROFILE_DIR);
});

test('cleanAccount: name, browser, Donut profile rules', () => {
  const s = snapshot();
  try {
    assert.deepEqual(cleanAccount({ name: '  Acc   2 ' }), { name: 'Acc 2', browserMode: 'local', donutProfileId: '' });
    assert.throws(() => cleanAccount({ name: '' }), /Thiếu tên/);
    assert.throws(() => cleanAccount({ name: 'x', browserMode: 'firefox' }), /local hoặc donut/);
    assert.throws(() => cleanAccount({ name: 'x', browserMode: 'donut' }), /Chọn profile Donut/);
    assert.throws(() => cleanAccount({ name: 'x', browserMode: 'donut', donutProfileId: '../p' }), /không hợp lệ/);
    createAccount({ name: 'Acc 2', browserMode: 'donut', donutProfileId: 'p-1' });
    assert.throws(() => cleanAccount({ name: 'acc 2' }), /trùng tên/);
    assert.throws(() => cleanAccount({ name: 'Acc 3', browserMode: 'donut', donutProfileId: 'p-1' }), /đã dùng cho tài khoản "Acc 2"/);
  } finally { restore(s); }
});

test('accounts: own cookie files, project tree follows the root, delete moves projects back', () => {
  const s = snapshot();
  try {
    const a = createAccount({ name: 'Phụ' });
    const files = cookieFilesOf(a);
    assert.equal(path.dirname(files[0]), path.join(ACCOUNTS_DIR, a.id));
    assert.equal(saveCookieText('sid=1; uid=2', files), 2);
    assert.equal(loadCookieFile(files).cookies.length, 2);
    assert.ok(fs.existsSync(files[1])); // header string -> cookies.txt

    const root = { id: 'r', name: 'Root', threadId: 't1' }, child = { id: 'c', name: 'Child', parentId: 'r', threadId: 't2' };
    db.projects.push(root, child);
    assert.equal(accountOf(child).id, DEFAULT_ACCOUNT_ID);
    resetProjectAccount(root, a.id);
    assert.equal(accountOf(child).id, a.id); // campaign sub-project uses its parent's account
    assert.equal(child.threadId, null); // side chats of the old account are forgotten
    assert.equal(root.threadId, null);

    const r = updateAccount(a, { browserMode: 'donut', donutProfileId: 'p-9' });
    assert.equal(r.browserChanged, true);
    assert.equal(a.status, 'unknown');
    assert.equal(updateAccount(a, { name: 'Phụ 2' }).browserChanged, false);

    deleteAccount(a);
    assert.equal(accountOf(child).id, DEFAULT_ACCOUNT_ID);
    assert.equal(root.accountId, null);
    assert.ok(!fs.existsSync(path.join(ACCOUNTS_DIR, a.id)));
    assert.throws(() => deleteAccount(db.accounts[0]), /tài khoản chính/);
  } finally { restore(s); }
});
