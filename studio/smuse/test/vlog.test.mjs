import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { db } from '../server/store/db.mjs';
import { cleanTopics, vlogTopics, writeScript } from '../server/services/ai.mjs';
import { cleanCampaign, collectTopics, topicItems } from '../server/services/campaigns.mjs';

/** Fake OpenAI-compatible server answering `content`; returns the request bodies it saw. */
async function withAi(content, fn) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', c => (b += c)).on('end', () => {
      seen.push(JSON.parse(b));
      res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
    });
  }).listen(0);
  const saved = db.settings;
  db.settings = { ...saved, aiProvider: 'custom', aiModel: 'm', aiBaseUrl: `http://127.0.0.1:${srv.address().port}/v1` };
  try { await fn(seen); } finally { db.settings = saved; srv.close(); }
}

test('cleanTopics: strips numbering, drops duplicates and avoided topics, stops at count', () => {
  assert.deepEqual(
    cleanTopics(['1. Buổi sáng đi chợ', '- Nấu phở', 'buổi sáng  ĐI CHỢ!', '', 'Dọn phòng cuối tuần', 'Đi cà phê'], { count: 2, avoid: ['Nấu phở.'] }),
    ['Buổi sáng đi chợ', 'Dọn phòng cuối tuần'],
  );
  assert.deepEqual(cleanTopics(null, { count: 3 }), []);
});

test('vlog script: vlog brief reaches the AI, no product scraping, empty topic refused', async () => {
  await withAi('{"title":"Sáng thứ 7","lock":"nữ vlogger","clips":["a","b","c"]}', async seen => {
    const r = await writeScript({ idea: 'Một buổi sáng thứ 7 đi chợ', clips: 3, style: 'vlog' });
    assert.deepEqual(r, { title: 'Sáng thứ 7', lock: 'nữ vlogger', clips: ['a', 'b', 'c'] });
    assert.match(seen[0].messages[1].content, /vlog đời thường/);
    assert.match(seen[0].messages[1].content, /Chủ đề tập vlog: Một buổi sáng/);
    assert.doesNotMatch(seen[0].messages[1].content, /affiliate/);
    await assert.rejects(writeScript({ idea: ' ', style: 'vlog', affiliateUrl: 'https://shopee.vn/x' }), /chủ đề vlog/);
  });
});

test('vlogTopics: asks for the missing count, never returns an avoided topic', async () => {
  await withAi('{"topics":["Đi chợ sáng","Nấu canh chua","Dọn tủ quần áo"]}', async seen => {
    const r = await vlogTopics({ theme: 'Cô gái sống một mình ở Sài Gòn', count: 2, avoid: ['Đi chợ sáng'] });
    assert.deepEqual(r, ['Nấu canh chua', 'Dọn tủ quần áo']);
    assert.match(seen[0].messages[1].content, /đúng 2 chủ đề/);
    assert.match(seen[0].messages[1].content, /KHÔNG lặp lại:\n- Đi chợ sáng/);
  });
});

test('cleanCampaign vlog: topics from lines, no affiliate fields, needs a theme or topics', async () => {
  const c = await cleanCampaign({ kind: 'vlog', name: 'Vlog SG', topics: 'Đi chợ\n\n Nấu ăn ', maxProducts: 3, clips: 3, affiliateId: '12345', lock: 'nữ 25 tuổi', faces: ['../../etc/passwd'] });
  assert.equal(c.kind, 'vlog');
  assert.deepEqual(c.topics, ['Đi chợ', 'Nấu ăn']);
  assert.equal(c.affiliateId, '');
  assert.equal(c.lock, 'nữ 25 tuổi');
  assert.deepEqual(c.faces, []); // outside uploads/out: dropped
  await assert.rejects(cleanCampaign({ kind: 'vlog', name: 'x' }), /chủ đề/);
  assert.equal((await cleanCampaign({ name: 'Aff', keyword: 'tai nghe' })).kind, 'affiliate');
});

test('topicItems: pending items with their own ids', () => {
  const [a, b] = topicItems(['Đi chợ', 'Nấu ăn']);
  assert.equal(a.name, 'Đi chợ');
  assert.equal(a.status, 'pending');
  assert.notEqual(a.itemId, b.itemId);
});

test('collectTopics: typed topics first, AI fills the rest; a resume does not repeat typed topics', async () => {
  await withAi('{"topics":["Đi chợ","Nấu canh chua","Tối hóng gió"]}', async () => {
    const c = { name: 'v', kind: 'vlog', status: 'running', maxProducts: 3, topics: ['Đi chợ', 'Dọn phòng'], theme: 't', note: '', items: [] };
    db.campaigns.push(c);
    try {
      await collectTopics(c);
      assert.deepEqual(c.items.map(i => i.name), ['Đi chợ', 'Dọn phòng', 'Nấu canh chua']); // AI's "Đi chợ" is already a topic
      c.maxProducts = 4; // resume with room for one more
      await collectTopics(c);
      assert.deepEqual(c.items.map(i => i.name), ['Đi chợ', 'Dọn phòng', 'Nấu canh chua', 'Tối hóng gió']);
    } finally { db.campaigns = db.campaigns.filter(x => x !== c); }
  });
});

test('updateCampaign: keeps items, kind fixed, raising the count reopens a finished campaign, refused while running', async () => {
  const { createCampaign, updateCampaign } = await import('../server/services/campaigns.mjs');
  const c = await createCampaign({ kind: 'vlog', name: 'V', topics: ['A'], maxProducts: 1, clips: 2 });
  try {
    c.items = topicItems(['A']); c.items[0].status = 'created'; c.status = 'done';
    await updateCampaign(c, { kind: 'affiliate', name: 'V2', topics: ['A', 'B'], maxProducts: 2, clips: 3, lock: 'nữ' });
    assert.equal(c.kind, 'vlog');
    assert.equal(c.name, 'V2');
    assert.equal(c.clips, 3);
    assert.equal(c.items.length, 1);
    assert.equal(c.status, 'stopped'); // can continue with the new topic
    c.status = 'running';
    await assert.rejects(updateCampaign(c, { name: 'x', topics: ['A'] }), /Dừng chiến dịch/);
  } finally { db.campaigns = db.campaigns.filter(x => x !== c); }
});
