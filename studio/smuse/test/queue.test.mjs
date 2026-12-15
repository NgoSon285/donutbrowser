import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../server/store/db.mjs';
import { cancelJobs } from '../server/services/worker.mjs';

test('cancelJobs: pending -> cancelled (kept in history), others untouched', async () => {
  const saved = db.jobs;
  db.jobs = [
    { id: 'a', status: 'pending' },
    { id: 'b', status: 'pending' },
    { id: 'c', status: 'done' },
  ];
  try {
    assert.equal(await cancelJobs(['a', 'c']), 1);
    assert.deepEqual(db.jobs.map(j => j.status), ['cancelled', 'pending', 'done']);
    assert.ok(db.jobs[0].finished);
  } finally { db.jobs = saved; }
});
