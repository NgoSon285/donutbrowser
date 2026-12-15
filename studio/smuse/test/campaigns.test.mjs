import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../server/store/db.mjs';
import { pickOffers } from '../server/services/campaigns.mjs';
import { newProject } from '../server/routes/projects.mjs';

const row = (itemId, commissionRate = 0.1, extra = {}) => ({ itemId, name: `SP ${itemId}`, link: `https://shopee.vn/product/1/${itemId}`, commissionRate, price: 100000, ...extra });

test('pickOffers: skips used/duplicate/low-commission products, stops at the wanted count, builds affiliate links', () => {
  const have = new Set(['3']);
  const out = pickOffers([row(1), row(2, 0.02), row(3), row(4), row(1), row(5)], {
    have, used: new Set(['4']), minCommission: 5, want: 2, affiliateId: '12345', subId: '',
  });
  assert.deepEqual(out.map(i => i.itemId), ['1', '5']); // 2 low HH, 3 already in list, 4 used before, 1 again = duplicate
  assert.match(out[0].affLink, /^https:\/\/s\.shopee\.vn\/an_redir\?origin_link=https%3A%2F%2Fshopee\.vn%2Fproduct%2F1%2F1&affiliate_id=12345$/);
  assert.equal(out[0].status, 'pending');
  assert.ok(have.has('5'));
});

test('newProject: one project per product, unique names within 60 chars', () => {
  const saved = db.projects;
  db.projects = [];
  try {
    const long = 'Áo thun nam cổ tròn cotton 100% form rộng unisex phong cách Hàn Quốc nhiều màu';
    const a = newProject(long, { itemId: '1' });
    const b = newProject(long, { itemId: '2' });
    assert.equal(a.name.length <= 60, true);
    assert.equal(b.name, `${long.slice(0, 56).trim()} (2)`);
    assert.equal(b.itemId, '2');
    assert.notEqual(a.id, b.id);
  } finally { db.projects = saved; }
});

test('projectDir: campaign product folders nest as <parent>/<campaign>/<product>', async () => {
  const path = await import('node:path');
  const { projectDir } = await import('../server/lib/paths.mjs');
  const saved = db.projects;
  const parent = { id: 'aff', name: 'Affiliate', dir: '/x/aff' };
  const child = { id: 'p1', name: 'Máy pha cà phê', parentId: 'aff', group: 'test-cafe' };
  db.projects = [parent, child];
  try {
    assert.equal(projectDir(child), path.join('/x/aff', 'test-cafe', 'may-pha-ca-phe'));
    db.projects = [child]; // parent deleted -> top level
    assert.equal(path.basename(projectDir(child)), 'may-pha-ca-phe');
    assert.notEqual(path.dirname(projectDir(child)), path.join('/x/aff', 'test-cafe'));
  } finally { db.projects = saved; }
});

test('dueDaily: once a local day from the set hour, only after a finished or failed batch', async () => {
  const { dueDaily, dayKey } = await import('../server/services/campaigns.mjs');
  const at = (d, h) => new Date(2026, 10, d, h).getTime();
  const c = { daily: { perDay: 2, at: 8 }, status: 'done', dailyDay: dayKey(at(22, 9)) };
  assert.equal(dueDaily(c, at(22, 20)), false); // already ran today
  assert.equal(dueDaily(c, at(23, 7)), false); // before 8h
  assert.equal(dueDaily(c, at(23, 8)), true);
  assert.equal(dueDaily({ ...c, status: 'error' }, at(23, 9)), true); // failed batch: try again tomorrow
  assert.equal(dueDaily({ ...c, status: 'stopped' }, at(23, 9)), false); // stopped by the user
  assert.equal(dueDaily({ ...c, status: 'running' }, at(23, 9)), false);
  assert.equal(dueDaily({ ...c, daily: null }, at(23, 9)), false);
});

test('dailyTick: raises the count by perDay and starts the campaign', async () => {
  const { dailyTick, stopCampaign } = await import('../server/services/campaigns.mjs');
  const c = { id: 'd1', name: 'D', kind: 'vlog', daily: { perDay: 3, at: 0 }, status: 'done', dailyDay: '2000-1-1', maxProducts: 2,
    items: [{ name: 'A', status: 'created' }, { name: 'B', status: 'created' }], topics: [], theme: 't', note: '' };
  const saved = db.campaigns;
  db.campaigns = [c];
  try {
    dailyTick();
    assert.equal(c.maxProducts, 5);
    assert.equal(c.status, 'running');
    stopCampaign(c); // the loop fails on the missing AI key / stops; we only check the kick-off
  } finally { db.campaigns = saved; }
});
