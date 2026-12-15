import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { db } from '../server/store/db.mjs';
import { retryClip } from '../server/services/worker.mjs';
import { localStamp, nextPostSlot } from '../server/services/supload.mjs';
import { cleanCaption, writeScript } from '../server/services/ai.mjs';
import { previousEpisodes } from '../server/services/campaigns.mjs';
import { getSettings } from '../server/services/settings.mjs';

const clip = (extra = {}) => ({ id: 'a', storyboardId: 's', clipIndex: 1, status: 'failed', files: [], created: 100, error: 'x', ...extra });

test('retryClip: requeues a failed storyboard clip up to max, then stops', () => {
  const jobs = [clip()];
  const r1 = retryClip(jobs[0], jobs, 2);
  assert.equal(r1.status, 'pending');
  assert.equal(r1.attempt, 1);
  assert.equal(r1.error, null);
  assert.notEqual(r1.id, 'a');
  assert.equal(jobs.length, 2);
  assert.equal(retryClip(jobs[0], jobs, 2), null); // a newer job for this clip exists already
  r1.status = 'failed';
  assert.equal(retryClip(r1, jobs, 2).attempt, 2);
  const last = jobs.at(-1); last.status = 'failed';
  assert.equal(retryClip(last, jobs, 2), null); // max reached
});

test('retryClip: never for cancelled, done, or non-storyboard jobs; off with max 0', () => {
  assert.equal(retryClip(clip({ status: 'cancelled' }), [], 3), null);
  assert.equal(retryClip(clip({ status: 'done' }), [], 3), null);
  assert.equal(retryClip(clip({ storyboardId: undefined }), [], 3), null);
  assert.equal(retryClip(clip(), [], 0), null);
  assert.equal(getSettings().clipRetries, 1); // default
});

test('nextPostSlot: spaced after the last post, never in the past, now when close', () => {
  const now = new Date(2026, 10, 22, 20, 0).getTime();
  assert.deepEqual(nextPostSlot(null, now, 60), { slot: now, scheduledAt: '' }); // first post: right away
  const second = nextPostSlot(now, now + 5 * 60_000, 60);
  assert.equal(second.slot, now + 60 * 60_000);
  assert.equal(second.scheduledAt, '2026-11-22T21:00');
  assert.equal(nextPostSlot(now - 5 * 3600_000, now, 60).scheduledAt, ''); // last slot long ago: now
  assert.equal(localStamp(new Date(2026, 0, 5, 7, 3).getTime()), '2026-01-05T07:03');
});

test('cleanCaption: links removed, blank lines squeezed, trimmed', () => {
  assert.equal(cleanCaption('  Sáng nay đi chợ 🍲 https://s.shopee.vn/abc\n\n\n\n#vlog #cuocsong  '), 'Sáng nay đi chợ 🍲\n\n#vlog #cuocsong');
  assert.equal(cleanCaption(undefined), '');
});

test('writeScript returns the caption when the AI gives one', async () => {
  const srv = http.createServer((req, res) => {
    req.resume().on('end', () => res.end(JSON.stringify({ choices: [{ message: { content: '{"title":"T","lock":"L","clips":["a","b"],"caption":"Hay quá #vlog"}' } }] })));
  }).listen(0);
  const saved = db.settings;
  db.settings = { ...saved, aiProvider: 'custom', aiModel: 'm', aiBaseUrl: `http://127.0.0.1:${srv.address().port}/v1` };
  try {
    assert.equal((await writeScript({ idea: 'x', clips: 2, style: 'vlog' })).caption, 'Hay quá #vlog');
  } finally { db.settings = saved; srv.close(); }
});

test('previousEpisodes: only finished earlier episodes, last 5', () => {
  const items = ['A', 'B', 'C', 'D'].map((name, i) => ({ name, status: i === 1 ? 'error' : 'created' }));
  const c = { items };
  assert.equal(previousEpisodes(c, items[0]), '');
  const p = previousEpisodes(c, items[3]);
  assert.match(p, /- A\n- C$/);
  assert.doesNotMatch(p, /- B/);
});

test('posting window: before -> same day start, after -> next day start, inside unchanged', async () => {
  const { inWindow } = await import('../server/services/supload.mjs');
  const at = (d, h, m = 0) => new Date(2026, 10, d, h, m).getTime();
  assert.equal(inWindow(at(22, 6, 30), 8, 22), at(22, 8));
  assert.equal(inWindow(at(22, 22, 0), 8, 22), at(23, 8));
  assert.equal(inWindow(at(22, 23, 59), 8, 22), at(23, 8));
  assert.equal(inWindow(at(22, 12, 15), 8, 22), at(22, 12, 15));
  assert.equal(inWindow(at(22, 3), 0, 24), at(22, 3));
  // a 21:30 slot plus 60 min spacing lands at 22:30 -> pushed to 08:00 next day
  assert.equal(nextPostSlot(at(22, 21, 30), at(22, 21, 35), 60, 8, 22).scheduledAt, '2026-11-23T08:00');
  // joined at night with no spacing: scheduled for the morning, not posted now
  assert.equal(nextPostSlot(null, at(22, 2), 0, 8, 22).scheduledAt, '2026-11-22T08:00');
});
