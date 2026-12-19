import { test } from 'node:test';
import assert from 'node:assert/strict';
const { diffNotices } = await import('../web/src/lib/notify.ts');

const base = () => ({
  accounts: [{ id: 'default', name: 'Chính', status: 'ok', checked: 1 }],
  campaigns: [{ id: 'c', name: 'Vlog', status: 'running', items: [{ status: 'created' }, { status: 'error' }], finishedAt: null, error: null }],
  storyboards: [{ id: 's', title: 'Tập 1', final: null, supload: { status: 'waiting' } }],
});

test('diffNotices: nothing on first load or when nothing changed', () => {
  assert.deepEqual(diffNotices(null, base()), []);
  assert.deepEqual(diffNotices(base(), base()), []);
});

test('diffNotices: cookie expired, campaign done, video joined, post scheduled', () => {
  const next = base();
  next.accounts = [{ id: 'default', name: 'Chính', status: 'expired', checked: 2 }];
  Object.assign(next.campaigns[0], { status: 'done', finishedAt: 5 });
  Object.assign(next.storyboards[0], { final: 'out/x.mp4', supload: { status: 'sent', at: 9, postAt: '2026-11-23T08:00' } });
  const got = diffNotices(base(), next);
  assert.deepEqual(got.map(n => n.title), ['Cookie muse.ai hết hạn', 'Chiến dịch “Vlog” đã viết xong', 'Video đã ghép xong', 'Đã hẹn đăng 2026-11-23 08:00']);
  assert.match(got[1].body, /^1\/2 kịch bản/);
  assert.equal(new Set(got.map(n => n.id)).size, 4);
});

test('diffNotices: campaign error and SUpload error', () => {
  const next = base();
  Object.assign(next.campaigns[0], { status: 'error', error: 'hết key', finishedAt: 3 });
  next.storyboards[0].supload = { status: 'error', at: 4, error: 'SUpload tắt' };
  const got = diffNotices(base(), next);
  assert.deepEqual(got.map(n => [n.level, n.title]), [['error', 'Chiến dịch “Vlog” lỗi'], ['error', 'Đăng SUpload lỗi']]);
  assert.match(got[1].body, /SUpload tắt/);
});
