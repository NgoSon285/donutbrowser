import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { db } from '../server/store/db.mjs';
import { writeScript } from '../server/services/ai.mjs';

// fake OpenAI-compatible server: answers with fenced JSON, like some providers do
test('custom OpenAI-compatible provider: request shape + JSON parsing', async () => {
  let seen;
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => (body += c)).on('end', () => {
      seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
      const content = 'Đây:\n```json\n{"title":"Áo polo","lock":"nam 25t","clips":["a","b","c"]}\n```';
      res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
    });
  }).listen(0);
  const saved = db.settings;
  db.settings = { ...saved, aiProvider: 'custom', aiModel: 'm1', aiBaseUrl: `http://127.0.0.1:${srv.address().port}/v1/` };
  try {
    const r = await writeScript({ idea: 'bán áo', clips: 3 });
    assert.deepEqual(r, { title: 'Áo polo', lock: 'nam 25t', clips: ['a', 'b', 'c'] });
    assert.equal(seen.url, '/v1/chat/completions');
    assert.equal(seen.body.model, 'm1');
    assert.match(seen.body.messages[1].content, /đúng 3 clip/);
    await assert.rejects(writeScript({ idea: '  ' }), /ý tưởng/);
  } finally {
    db.settings = saved;
    srv.close();
  }
});

test('listModels: custom base URL, strips Gemini "models/" prefix, sorted', async () => {
  const { listModels } = await import('../server/services/ai.mjs');
  const srv = http.createServer((req, res) => {
    res.end(JSON.stringify(req.url === '/v1/models' ? { data: [{ id: 'models/b' }, { id: 'a' }] } : {}));
  }).listen(0);
  try {
    assert.deepEqual(await listModels('custom', `http://127.0.0.1:${srv.address().port}/v1`), ['a', 'b']);
    await assert.rejects(listModels('custom', 'not a url'), /Base URL/);
  } finally {
    srv.close();
  }
});

test('shopee: ids from every link shape', async () => {
  const { shopeeIds } = await import('../server/services/product.mjs');
  const want = { origin: 'https://shopee.vn', shopId: '12', itemId: '34' };
  assert.deepEqual(shopeeIds('https://shopee.vn/product/12/34?x=1'), want);
  assert.deepEqual(shopeeIds('https://shopee.vn/Ao-polo-nam-i.12.34'), want);
  assert.deepEqual(shopeeIds('https://shopee.vn/verify/traffic/error?next=https%3A%2F%2Fshopee.vn%2Fproduct%2F12%2F34'), want);
  assert.equal(shopeeIds('https://shopee.vn/'), null);
  assert.deepEqual(shopeeIds('https://shopee.vn/opaanlp/852351987/24816657657?__mobile__=1&utm_medium=affiliates'), { origin: 'https://shopee.vn', shopId: '852351987', itemId: '24816657657' });
  assert.deepEqual(shopeeIds('https://shopee.vn/universal-link?redir=https%253A%252F%252Fshopee.vn%252Fproduct%252F12%252F34'), want);
  assert.deepEqual(shopeeIds('https://shopee.vn/api?shopid=12&itemid=34'), want);
});

test('pasted page text skips scraping and reaches the prompt', async () => {
  let seen;
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', c => (b += c)).on('end', () => {
      seen = JSON.parse(b);
      res.end(JSON.stringify({ choices: [{ message: { content: '{"title":"T","lock":"L","clips":["a","b"]}' } }] }));
    });
  }).listen(0);
  const saved = db.settings;
  db.settings = { ...saved, aiProvider: 'custom', aiModel: 'm', aiBaseUrl: `http://127.0.0.1:${srv.address().port}/v1` };
  try {
    const r = await writeScript({ idea: '', clips: 2, affiliateUrl: 'https://s.shopee.vn/x', pageText: 'Áo polo navy 299.000₫ cotton' });
    assert.match(seen.messages[1].content, /affiliate/);
    assert.match(seen.messages[1].content, /Áo polo navy 299\.000₫/);
    assert.equal(r.product.name, 'T');
    assert.deepEqual(r.images, []);
  } finally {
    db.settings = saved;
    srv.close();
  }
});

test('addlivetag productInfo parsing', async () => {
  const { parseAddlivetag } = await import('../server/services/product.mjs');
  const ids = { origin: 'https://shopee.vn', shopId: '1', itemId: '2' };
  assert.deepEqual(parseAddlivetag({ productName: 'Áo', shopName: 'S', imageUrl: 'https://cdn/x.jpg', price: 175000, sales: 12345, rating: 4.9 }, ids), {
    url: 'https://shopee.vn/product/1/2', name: 'Áo', price: '175.000 ₫',
    description: 'Shop: S. Đã bán: 12.345. Đánh giá: 4.9/5', text: '', images: ['https://cdn/x.jpg'],
  });
  assert.equal(parseAddlivetag({}, ids), null);
});

test('affiliateLink: an_redir with clean, encoded landing; plain link without an ID', async () => {
  const { affiliateLink } = await import('../server/services/product.mjs');
  const link = 'https://shopee.vn/opaanlp/852351987/24816657657?utm_source=x&gads_t_sig=y';
  assert.equal(affiliateLink(link, '17381880250', 'smuse-video'),
    'https://s.shopee.vn/an_redir?origin_link=https%3A%2F%2Fshopee.vn%2Fproduct%2F852351987%2F24816657657&affiliate_id=17381880250&sub_id=smuse-video');
  assert.equal(affiliateLink('https://shopee.vn/product/1/22222', '123456'), 'https://s.shopee.vn/an_redir?origin_link=https%3A%2F%2Fshopee.vn%2Fproduct%2F1%2F22222&affiliate_id=123456');
  assert.equal(affiliateLink('https://shopee.vn/product/1/22222', ''), 'https://shopee.vn/product/1/22222');
  assert.equal(affiliateLink('https://example.com/x', '123456'), 'https://example.com/x'); // not Shopee: untouched
});
