import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { db } from '../server/store/db.mjs';
import { AI_KEYS_FILE, ADDLIVETAG_KEY_FILE, ROOT } from '../server/config.mjs';
import { checkCloud, pullConfig, pushConfig, readSecrets } from '../server/services/cloud.mjs';

test('secrets files live outside the project during tests', () => {
  assert.ok(!AI_KEYS_FILE.startsWith(ROOT));
});

// fake PostgREST for public.smuse_config
test('pull: cloud copy wins; push: upserts settings + secrets with the secret key', async () => {
  let row = null, tick = 0;
  const seen = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', c => (b += c)).on('end', () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, apikey: req.headers.apikey, prefer: req.headers.prefer });
      if (req.method === 'GET') return res.end(JSON.stringify(row ? [row] : []));
      row = { ...JSON.parse(b), updated_at: new Date(Date.now() + ++tick).toISOString().replace('Z', '+00:00') }; // DB trigger
      res.statusCode = 201; res.end(JSON.stringify([{ updated_at: row.updated_at }]));
    });
  }).listen(0);
  process.env.SUPABASE_URL = `http://127.0.0.1:${srv.address().port}`;
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_test_key_1234567890';
  const saved = db.settings;
  try {
    fs.writeFileSync(AI_KEYS_FILE, JSON.stringify({ openai: 'sk-local' }));
    db.settings = { jobTimeoutMin: 25, suploadEnabled: true };
    assert.equal(await pullConfig(), 'pushed'); // empty cloud -> local becomes the first copy
    assert.deepEqual(row.settings, { jobTimeoutMin: 25 }); // suploadEnabled never pushed: the DB column owns it
    assert.equal('supload_enabled' in row, false);
    assert.deepEqual(row.secrets, { aiKeys: { openai: 'sk-local' }, addlivetag: '' });
    assert.equal(row.id, 'default');
    assert.equal(seen.at(-1).auth, 'Bearer sb_secret_test_key_1234567890');
    assert.equal(seen.at(-1).apikey, 'sb_secret_test_key_1234567890');
    assert.match(seen.at(-1).prefer, /merge-duplicates/);

    // another machine changed the cloud copy
    assert.equal(await checkCloud(), false); // our own push is not a cloud change
    row = { updated_at: '2030-01-01T00:00:00+00:00', settings: { jobTimeoutMin: 40, suploadEnabled: true }, supload_enabled: false, secrets: { aiKeys: { deepseek: 'sk-cloud' }, addlivetag: 'alt-cloud-key' } };
    assert.equal(await checkCloud(), true); // edited elsewhere -> pulled automatically
    assert.equal(await checkCloud(), false); // nothing new since
    assert.deepEqual(db.settings, { jobTimeoutMin: 40, suploadEnabled: false }); // column wins over settings jsonb
    assert.deepEqual(readSecrets(), { aiKeys: { deepseek: 'sk-cloud' }, addlivetag: 'alt-cloud-key' });
    assert.equal(fs.readFileSync(ADDLIVETAG_KEY_FILE, 'utf8'), 'alt-cloud-key');

    db.settings = { jobTimeoutMin: 41 };
    await pushConfig();
    assert.deepEqual(row.settings, { jobTimeoutMin: 41 });
  } finally {
    db.settings = saved;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
    srv.close();
  }
});
