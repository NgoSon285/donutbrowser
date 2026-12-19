import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freeThreadSlot, pickJobs, serialKey } from '../server/services/worker.mjs';

const J = (id, projectId, extra = {}) => ({ id, projectId, status: 'pending', ...extra });

test('serialKey: only a chained storyboard is sequential', () => {
  assert.equal(serialKey(J('c1', 'A', { storyboardId: 's' }), { id: 's', chain: true }), 'sb:s');
  assert.equal(serialKey(J('c1', 'A', { storyboardId: 's' }), { id: 's', chain: false }), 'job:c1');
  assert.equal(serialKey(J('x', 'A'), null), 'job:x');
});

test('pickJobs: chained clips wait for each other; everything else fills the free slots', () => {
  const chained = { s: { id: 's', chain: true }, t: { id: 't', chain: false } };
  const keyOf = j => serialKey(j, chained[j.storyboardId]);
  const jobs = [
    J('s1', 'A', { storyboardId: 's' }), J('s2', 'A', { storyboardId: 's' }), // chained: s2 waits for s1
    J('t1', 'A', { storyboardId: 't' }), J('t2', 'A', { storyboardId: 't' }), // not chained: run side by side
    J('x', 'B'), J('d', 'B', { status: 'done' }),
  ];
  assert.deepEqual(pickJobs(jobs, [], 2, keyOf).map(j => j.id), ['s1', 't1']);
  assert.deepEqual(pickJobs(jobs, [], 6, keyOf).map(j => j.id), ['s1', 't1', 't2', 'x']);
  assert.deepEqual(pickJobs(jobs, ['sb:s'], 2, keyOf).map(j => j.id), ['t1', 't2']); // s1 running -> s2 waits
  assert.deepEqual(pickJobs(jobs, [], 0, keyOf), []);
});

test('pickJobs: each account fills its own free slots', () => {
  const jobs = [J('a1', 'A'), J('a2', 'A'), J('a3', 'A'), J('b1', 'B'), J('b2', 'B')];
  const acc = j => (j.projectId === 'A' ? 'acc1' : 'acc2');
  const keyOf = j => serialKey(j, null);
  assert.deepEqual(pickJobs(jobs, [], () => 2, keyOf, acc).map(j => j.id), ['a1', 'a2', 'b1', 'b2']);
  assert.deepEqual(pickJobs(jobs, [], g => (g === 'acc1' ? 0 : 1), keyOf, acc).map(j => j.id), ['b1']); // acc1 full
});

test('freeThreadSlot: same project at once -> different side chats; other projects reuse slot 0', () => {
  const slots = [{ job: { projectId: 'A' }, threadSlot: 0 }, { job: { projectId: 'A' }, threadSlot: 1 }, { job: { projectId: 'B' }, threadSlot: 0 }];
  assert.equal(freeThreadSlot(slots, 'A'), 2);
  assert.equal(freeThreadSlot(slots, 'C'), 0);
  assert.equal(freeThreadSlot([{ job: { projectId: 'A' }, threadSlot: 1 }], 'A'), 0); // slot 0 freed first
});

test('retryDelay: passing trouble backs off to 15 min, settings problems wait for the user', async () => {
  const { retryDelay } = await import('../server/services/worker.mjs');
  const e = (donutStatus, message = 'x') => Object.assign(new Error(message), { donutStatus });
  assert.equal(retryDelay(e(0), 1), 60_000); // Donut not running
  assert.equal(retryDelay(e(409), 2), 120_000); // profile busy
  assert.equal(retryDelay(e(429), 3), 240_000);
  assert.equal(retryDelay(new Error('net::ERR_CONNECTION_RESET'), 10), 15 * 60_000);
  for (const st of [401, 402, 404]) assert.equal(retryDelay(e(st), 1), null);
  assert.equal(retryDelay(new Error('Tài khoản chưa chọn profile Donut (Quản lý tài khoản)'), 1), null);
});
