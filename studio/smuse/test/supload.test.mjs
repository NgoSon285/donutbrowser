import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { db } from '../server/store/db.mjs';
import { UPLOADS_DIR } from '../server/config.mjs';
import { postBody, sendToSUpload, suploadPages } from '../server/services/supload.mjs';

test('postBody: shapes SUpload fields, validates', () => {
  assert.deepEqual(postBody({ message: ' hi ', pages: ['pg_1'], scheduledAt: '2026-12-01T09:00', affiliateLink: 'https://s.shopee.vn/x', aiComment: true }, 'v.mp4'), {
    message: 'hi', video: 'v.mp4', video_kind: 'reel', scheduled_at: '2026-12-01T09:00', pages: ['pg_1'], affiliate_link: 'https://s.shopee.vn/x', ai_comment: true,
  });
  assert.deepEqual(postBody({}, 'v.mp4'), { message: '', video: 'v.mp4', video_kind: 'reel', scheduled_at: null });
  assert.throws(() => postBody({ videoKind: 'story' }, 'v'), /Loại video/);
  assert.throws(() => postBody({ affiliateLink: 'shopee' }, 'v'), /affiliate/);
  assert.throws(() => postBody({ scheduledAt: 'mai' }, 'v'), /Giờ hẹn/);
});

// fake SUpload: records the multipart upload and the post body
test('sendToSUpload: uploads the file then creates the post', async () => {
  const seen = {};
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c)).on('end', () => {
      const body = Buffer.concat(chunks);
      if (req.url === '/api/pages') return res.end(JSON.stringify({ pages: [{ id: 'pg_1', name: 'Shop', kind: 'api', default: true, token_set: true }] }));
      if (req.url === '/api/upload') { seen.upload = body.toString('latin1'); return res.end(JSON.stringify({ files: ['ab12_clip.mp4'] })); }
      if (req.url === '/api/posts') { seen.post = JSON.parse(body); return res.end(JSON.stringify({ posts: [{}, {}] })); }
      res.statusCode = 404; res.end('{}');
    });
  }).listen(0);
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const file = path.join(UPLOADS_DIR, `test_${Date.now()}.mp4`);
  fs.writeFileSync(file, 'fake-video-bytes');
  const saved = db.settings;
  db.settings = { ...saved, suploadEnabled: true, suploadUrl: `http://127.0.0.1:${srv.address().port}/` };
  try {
    assert.deepEqual(await suploadPages(), [{ id: 'pg_1', name: 'Shop', kind: 'api', default: true }]);
    const r = await sendToSUpload({ path: path.relative(path.resolve(UPLOADS_DIR, '..'), file), message: 'Cap', pages: ['pg_1'], videoKind: 'video' });
    assert.deepEqual(r, { count: 2, scheduledAt: null });
    assert.match(seen.upload, /name="files"; filename="test_\d+\.mp4"/);
    assert.match(seen.upload, /fake-video-bytes/);
    assert.deepEqual(seen.post, { message: 'Cap', video: 'ab12_clip.mp4', video_kind: 'video', scheduled_at: null, pages: ['pg_1'] });
    await assert.rejects(sendToSUpload({ path: 'cookies.json' }), /Không thấy file/);
  } finally {
    db.settings = saved;
    fs.rmSync(file, { force: true });
    srv.close();
  }
  db.settings = { ...saved, suploadEnabled: true, suploadUrl: 'http://127.0.0.1:9' };
  try { await assert.rejects(suploadPages(), /Không kết nối được SUpload/); } finally { db.settings = saved; }
});

test('pageProblems: what blocks or limits each page kind', async () => {
  const { pageProblems } = await import('../server/services/supload.mjs');
  assert.match(pageProblems({ kind: 'api', token_set: false }).errors[0], /Access Token/);
  assert.match(pageProblems({ kind: 'api', token_set: true, health: { ok: false, error: 'Token hết hạn' } }).errors[0], /Token hết hạn/);
  assert.deepEqual(pageProblems({ kind: 'api', token_set: true, health: { ok: true } }), { errors: [], warnings: [] });
  assert.match(pageProblems({ kind: 'api', token_set: true, health: null }).warnings[0], /chưa kiểm tra/);
  assert.match(pageProblems({ kind: 'browser', url: '' }).errors[0], /địa chỉ Page/);
  const b = pageProblems({ kind: 'browser', url: 'https://fb/x' }, { affiliateLink: 'https://s.shopee.vn/x' });
  assert.equal(b.errors.length, 0);
  assert.equal(b.warnings.length, 2);
});

test('checkSUpload + syncStoryboard against a fake SUpload', async () => {
  const { checkSUpload, syncStoryboard } = await import('../server/services/supload.mjs');
  let posts = 0;
  const srv = http.createServer((req, res) => {
    req.resume().on('end', () => {
      if (req.url === '/api/pages') return res.end(JSON.stringify({ pages: [
        { id: 'pg_b', name: 'Bác', kind: 'browser', url: 'https://fb/x', default: true },
        { id: 'pg_a', name: 'Tiệm', kind: 'api', token_set: false },
      ] }));
      if (req.url === '/api/upload') return res.end(JSON.stringify({ files: ['v.mp4'] }));
      if (req.url === '/api/posts') { posts++; return res.end(JSON.stringify({ posts: [{}] })); }
    });
  }).listen(0);
  const saved = db.settings;
  db.settings = { ...saved, suploadEnabled: true, suploadUrl: `http://127.0.0.1:${srv.address().port}` };
  const file = path.join(UPLOADS_DIR, `sync_${Date.now()}.mp4`);
  fs.writeFileSync(file, 'v');
  try {
    const ok = await checkSUpload({}); // default page only
    assert.equal(ok.ok, true);
    assert.equal(ok.warnings.length, 1);
    const bad = await checkSUpload({ pages: ['pg_b', 'pg_a', 'pg_gone'] });
    assert.equal(bad.ok, false);
    assert.deepEqual(bad.errors.map(e => e.split(':')[0]), ['Tiệm', 'Page pg_gone không còn trong SUpload']);

    const sb = { title: 'T', final: path.relative(path.resolve(UPLOADS_DIR, '..'), file), supload: { enabled: true, pages: ['pg_b'], videoKind: 'reel', status: 'waiting' } };
    await syncStoryboard(sb);
    assert.equal(sb.supload.status, 'sent');
    await syncStoryboard(sb); // a re-join must not post twice
    assert.equal(posts, 1);

    const gone = { title: 'T', final: 'uploads/missing.mp4', supload: { enabled: true, status: 'waiting' } };
    await syncStoryboard(gone);
    assert.equal(gone.supload.status, 'error');
    assert.match(gone.supload.error, /Không thấy file/);
  } finally {
    db.settings = saved;
    fs.rmSync(file, { force: true });
    srv.close();
  }
});
