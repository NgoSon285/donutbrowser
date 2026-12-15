import { test } from 'node:test';
import assert from 'node:assert/strict';


const { checkCookieText } = await import('../web/src/lib/cookie-check.ts');

test('accepts Cookie-Editor JSON', () => {
  assert.deepEqual(checkCookieText('[{"name":"a","value":"1"},{"name":"b","value":"2"}]'), { ok: true, count: 2, format: 'json' });
});
test('accepts a raw header string', () => {
  assert.deepEqual(checkCookieText('Cookie: a=1; b=x=y'), { ok: true, count: 2, format: 'header' });
});
test('rejects a JSON object, broken JSON and junk', () => {
  assert.equal(checkCookieText('{"name":"a"}').ok, false);
  assert.equal(checkCookieText('[{"name":"a"').ok, false);
  assert.equal(checkCookieText('hello world').ok, false);
  assert.deepEqual(checkCookieText('   '), { ok: false, error: '' });
});
