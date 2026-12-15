import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitScript } from '../web/src/lib/script.ts';

test('splits muse.ai style "### Clip N (..) - title" headers', () => {
  assert.deepEqual(
    splitScript('### Clip 1 (0-10s)\nAnh đi vào\n\n### Clip 2 (10-20s) - Form\nXoay người\n\nClip 3: kết'),
    ['Anh đi vào', 'Form\nXoay người', 'kết'],
  );
});

test('falls back to blank-line separated paragraphs', () => {
  assert.deepEqual(splitScript('cảnh một\n\ncảnh hai\n\n\ncảnh ba'), ['cảnh một', 'cảnh hai', 'cảnh ba']);
});

test('empty input gives no clips', () => assert.deepEqual(splitScript('  \n '), []));
