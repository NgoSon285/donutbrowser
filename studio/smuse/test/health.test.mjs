import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { accountChecks, aiCheck } from '../server/services/health.mjs';
import { cookieFilesOf } from '../server/services/accounts.mjs';

const acc = (id, extra = {}) => ({ id, name: id, browserMode: 'local', donutProfileId: '', status: 'ok', checked: 1, ...extra });

test('accountChecks: cookies, expiry, Donut token/profile, one line per account', () => {
  const a = acc('h1'), files = cookieFilesOf(a);
  fs.mkdirSync(path.dirname(files[0]), { recursive: true });
  try {
    assert.equal(accountChecks([a], null)[0].detail, 'Chưa có cookie');
    fs.writeFileSync(files[0], '[]');
    assert.equal(accountChecks([a], null)[0].level, 'ok');
    assert.equal(accountChecks([a], null)[0].label, 'muse.ai');
    assert.equal(accountChecks([{ ...a, status: 'expired' }], null)[0].detail, 'Cookie hết hạn');
    const d = acc('h1', { browserMode: 'donut', donutProfileId: 'p1' });
    assert.match(accountChecks([d], { hasToken: false })[0].detail, /chưa có token/);
    assert.match(accountChecks([d], { hasToken: true, ok: false, error: 'Không kết nối được Donut' })[0].detail, /Không kết nối/);
    assert.match(accountChecks([d], { hasToken: true, ok: true, profiles: [] })[0].detail, /không còn trong Donut/);
    const ok = accountChecks([d, acc('h2')], { hasToken: true, ok: true, profiles: [{ id: 'p1', name: 'Muse 1' }] });
    assert.equal(ok[0].level, 'ok');
    assert.equal(ok[0].label, 'muse.ai: h1');
    assert.equal(ok[1].level, 'error'); // h2 has no cookies
  } finally {
    fs.rmSync(path.dirname(files[0]), { recursive: true, force: true });
  }
});

test('aiCheck: missing key is a warning, missing custom URL an error', () => {
  const providers = [{ id: 'claude', label: 'Claude', hasKey: false }, { id: 'custom', label: 'Tuỳ chỉnh', hasKey: false }];
  assert.equal(aiCheck(providers, { aiProvider: 'claude', aiModel: '' }).level, 'warn');
  assert.equal(aiCheck([{ ...providers[0], hasKey: true }], { aiProvider: 'claude', aiModel: 'm' }).detail, 'Claude · m');
  assert.equal(aiCheck(providers, { aiProvider: 'custom', aiBaseUrl: '' }).level, 'error');
  assert.equal(aiCheck(providers, { aiProvider: 'nope' }).level, 'error');
});
