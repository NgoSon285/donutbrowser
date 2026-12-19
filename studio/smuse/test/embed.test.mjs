import { test } from 'node:test';
import assert from 'node:assert/strict';
const { donutThemeFrom, parseEmbed } = await import('../web/src/lib/embed.ts');

test('parseEmbed: embedded only when Donut opens with embed=donut; light by default', () => {
  assert.deepEqual(parseEmbed('?embed=donut&theme=dark'), { embedded: true, theme: 'dark' });
  assert.deepEqual(parseEmbed('?embed=donut'), { embedded: true, theme: 'light' });
  assert.deepEqual(parseEmbed('?theme=dark'), { embedded: false, theme: null });
});

test('donutThemeFrom: only well-formed theme messages from the parent frame', () => {
  const parent = {};
  const msg = (data, source = parent) => donutThemeFrom({ source, data }, parent);
  assert.equal(msg({ source: 'donut', type: 'theme', mode: 'dark' }), 'dark');
  assert.equal(msg({ source: 'donut', type: 'theme', mode: 'dark' }, {}), null);
  assert.equal(msg({ source: 'other', type: 'theme', mode: 'dark' }), null);
  assert.equal(msg({ source: 'donut', type: 'theme', mode: 'sepia' }), null);
  assert.equal(msg('dark'), null);
  assert.equal(donutThemeFrom(null, parent), null);
});
