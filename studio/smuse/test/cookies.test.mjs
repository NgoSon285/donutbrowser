import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCookies } from '../server/muse/cookies.mjs';

test('parses a raw Cookie header, keeping "=" inside values', () => {
  const c = parseCookies('Cookie: a=1; b=x=y');
  assert.equal(c.length, 2);
  assert.deepEqual([c[1].name, c[1].value, c[1].domain], ['b', 'x=y', '.muse.ai']);
});

test('parses Cookie-Editor JSON, mapping sameSite and expiry', () => {
  const [c] = parseCookies('[{"name":"s","value":"v","domain":".muse.ai","sameSite":"no_restriction","expirationDate":1.9e9}]');
  assert.equal(c.sameSite, 'None');
  assert.equal(c.expires, 1900000000);
});

test('throws on malformed JSON', () => assert.throws(() => parseCookies('[{bad')));
