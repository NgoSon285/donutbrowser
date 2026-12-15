import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safePath, slug } from '../server/lib/paths.mjs';
import { createRouter } from '../server/lib/http.mjs';

test('safePath only allows out/ and uploads/', () => {
  assert.ok(safePath('out/a.mp4'));
  assert.ok(safePath('uploads/x.jpg'));
  assert.equal(safePath('../etc/passwd'), null);
  assert.equal(safePath('out/../cookies.json'), null);
  assert.equal(safePath('cookies.json'), null);
  assert.equal(safePath('/etc/passwd'), null);
});

test('slug strips Vietnamese diacritics', () => {
  assert.equal(slug('Áo polo Đen 2026!'), 'ao-polo-den-2026');
  assert.equal(slug('!!!'), 'project');
});

test('router matches params and method', () => {
  const r = createRouter().add('POST', '/api/jobs/:id/retry', 'h1').add('DELETE', '/api/jobs/:id', 'h2');
  assert.deepEqual(r.match('POST', '/api/jobs/abc/retry'), { handler: 'h1', params: { id: 'abc' } });
  assert.equal(r.match('DELETE', '/api/jobs/abc').handler, 'h2');
  assert.equal(r.match('GET', '/api/jobs/abc'), null);
  assert.equal(r.match('POST', '/api/jobs/abc/retry/x'), null);
});

test('threadIdFromUrl extracts muse side chat ids', async () => {
  const { threadIdFromUrl, threadUrl } = await import('../server/muse/browser.mjs');
  assert.equal(threadIdFromUrl('https://muse.ai/thread/645af567-a7f2-442b-9917-263f17131cd5'), '645af567-a7f2-442b-9917-263f17131cd5');
  assert.equal(threadIdFromUrl('https://muse.ai/thread/new'), null);
  assert.equal(threadIdFromUrl('https://muse.ai/'), null);
  assert.equal(threadUrl(null), 'https://muse.ai/thread/new');
});

test('projectDir uses the picked folder, else <output>/<slug>', async () => {
  const { projectDir } = await import('../server/lib/paths.mjs');
  assert.equal(projectDir({ name: 'x', dir: '/tmp/picked' }), '/tmp/picked');
  assert.ok(projectDir({ name: 'Áo polo' }).endsWith('/ao-polo'));
});
