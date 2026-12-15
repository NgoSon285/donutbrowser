import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { db } from '../server/store/db.mjs';
import { validateSettings } from '../server/services/settings.mjs';
import { donutError, donutProfiles, donutStatus, hasDonutToken, runDonutProfile, saveDonutToken } from '../server/donut/client.mjs';

// fake Donut API: records requests, answers per route
async function withDonut(handler, fn) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c)).on('end', () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: Buffer.concat(chunks).toString() });
      const [status, body] = handler(req);
      res.statusCode = status;
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    });
  }).listen(0);
  const saved = db.settings;
  db.settings = { ...saved, donutUrl: `http://127.0.0.1:${srv.address().port}/` };
  try { await fn(seen); } finally { db.settings = saved; srv.close(); }
}

test('donutError: status codes as actionable messages', () => {
  assert.match(donutError(401), /Token Donut/);
  assert.match(donutError(402), /browser automation/);
  assert.match(donutError(404), /Không tìm thấy profile/);
  assert.match(donutError(409, 'locked by teammate'), /đang bận: locked by teammate/);
  assert.match(donutError(500, 'boom'), /Donut lỗi 500: boom/);
});

test('settings: Donut URL validated', () => {
  assert.doesNotThrow(() => validateSettings({ donutUrl: 'http://127.0.0.1:10108' }));
  assert.throws(() => validateSettings({ donutUrl: '127.0.0.1' }), /donutUrl/);
});

test('token: saved, then removed; no token -> clear error before any request', async () => {
  saveDonutToken('');
  assert.equal(hasDonutToken(), false);
  await withDonut(() => [200, { profiles: [] }], async seen => {
    await assert.rejects(donutProfiles(), /Token Donut/);
    assert.equal(seen.length, 0);
    assert.deepEqual(await donutStatus(), { url: db.settings.donutUrl.replace(/\/+$/, ''), hasToken: false, ok: false, error: null, profiles: [] });
  });
  assert.throws(() => saveDonutToken('has space'), /không hợp lệ/);
});

test('donutProfiles + runDonutProfile: bearer auth, shapes, CDP port', async () => {
  saveDonutToken('tok_123');
  try {
    await withDonut(req => {
      if (req.url === '/v1/profiles') return [200, { profiles: [{ id: 'p1', name: 'muse 1', browser: 'wayfern', is_running: true, proxy_id: 'x' }], total: 1 }];
      if (req.url === '/v1/profiles/p1/run') return [200, { profile_id: 'p1', remote_debugging_port: 9333, headless: true, attached: false }];
      if (req.url === '/v1/profiles/bad/run') return [200, { profile_id: 'bad' }];
      if (req.url === '/v1/profiles/paid/run') return [402, ''];
      return [404, 'profile not found'];
    }, async seen => {
      assert.deepEqual(await donutProfiles(), [{ id: 'p1', name: 'muse 1', browser: 'wayfern', running: true }]);
      assert.equal(seen[0].auth, 'Bearer tok_123');
      assert.deepEqual(await runDonutProfile('p1', { headless: true }), { port: 9333, attached: false });
      assert.deepEqual(JSON.parse(seen[1].body), { headless: true });
      assert.equal(seen[1].method, 'POST');
      await assert.rejects(runDonutProfile('bad'), /cổng CDP/);
      await assert.rejects(runDonutProfile('paid'), /402/);
      await assert.rejects(runDonutProfile('gone'), /Không tìm thấy profile/);
      const st = await donutStatus();
      assert.equal(st.ok, true);
      assert.equal(st.profiles.length, 1);
    });
  } finally {
    saveDonutToken('');
  }
});

test('Donut not running: connection error names the URL, status does not throw', async () => {
  saveDonutToken('tok_123');
  const saved = db.settings;
  db.settings = { ...saved, donutUrl: 'http://127.0.0.1:9' };
  try {
    await assert.rejects(donutProfiles(), /Không kết nối được Donut ở http:\/\/127\.0\.0\.1:9/);
    const st = await donutStatus();
    assert.equal(st.ok, false);
    assert.match(st.error, /Mở Donut Browser/);
  } finally {
    db.settings = saved;
    saveDonutToken('');
  }
});
