import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMA, DEFAULTS, validateSettings } from '../server/services/settings.mjs';

test('every default passes its own validator', () => {
  for (const [k, [d, ok]] of Object.entries(SCHEMA)) assert.ok(ok(d), k);
});

test('accepts valid partial updates', () => {
  assert.deepEqual(validateSettings({ headless: true, quietSec: 45, defaultVideoRatio: '16:9' }), { headless: true, quietSec: 45, defaultVideoRatio: '16:9' });
});

test('rejects unknown keys, wrong types and out-of-range values', () => {
  assert.throws(() => validateSettings({ nope: 1 }), /Không có cài đặt/);
  assert.throws(() => validateSettings({ headless: 'yes' }), /headless/);
  assert.throws(() => validateSettings({ jobTimeoutMin: 999 }), /jobTimeoutMin/);
  assert.throws(() => validateSettings({ quietSec: 12.5 }), /quietSec/);
  assert.throws(() => validateSettings({ defaultImageRatio: '4:3' }), /defaultImageRatio/);
  assert.throws(() => validateSettings({ threadPrefix: 'x'.repeat(31) }), /threadPrefix/);
  assert.throws(() => validateSettings([1]), /không hợp lệ/);
});

test('defaults match the previous hard-coded behaviour', () => {
  assert.equal(DEFAULTS.threadPrefix, 'SMUSE · ');
  assert.equal(DEFAULTS.jobTimeoutMin, 20);
  assert.equal(DEFAULTS.headless, false);
});

test('outDir: custom folder validated and used by safePath', async () => {
  const path = await import('node:path');
  const os = await import('node:os');
  const { validateSettings } = await import('../server/services/settings.mjs');
  const { ROOT, OUT_DIR } = await import('../server/config.mjs');
  const bad = v => assert.throws(() => validateSettings({ outDir: v }));
  for (const v of ['relative/dir', '/', ROOT, path.join(ROOT, 'profile'), path.dirname(ROOT)]) bad(v);
  for (const v of ['', '~/Movies/smuse', path.join(OUT_DIR, 'x'), path.join(os.tmpdir(), 'smuse')]) validateSettings({ outDir: v });
});

test('suploadEnabled is cloud-only: the client can neither set nor reset it', async () => {
  const { db } = await import('../server/store/db.mjs');
  const { resetSettings } = await import('../server/services/settings.mjs');
  assert.throws(() => validateSettings({ suploadEnabled: true }), /Supabase/);
  const saved = db.settings;
  try {
    db.settings = { ...DEFAULTS, suploadEnabled: true, quietSec: 99 };
    const r = resetSettings();
    assert.equal(r.suploadEnabled, true);
    assert.equal(r.quietSec, DEFAULTS.quietSec);
  } finally { db.settings = saved; }
});
