import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, clipPrompt, parseLine } from '../server/services/prompts.mjs';

test('buildPrompt appends the ratio hint', () => {
  assert.equal(buildPrompt({ prompt: 'p', kind: 'video', ratio: '9:16' }), 'p\nOutput the video in a vertical 9:16 frame.');
  assert.equal(buildPrompt({ prompt: 'p', kind: 'image', ratio: '1:1' }), 'p\nOutput the image in a square 1:1 frame.');
  assert.equal(buildPrompt({ prompt: 'p', kind: 'image', ratio: '' }), 'p');
});

test('clipPrompt puts a unique "Clip i/n" first line and adds lock + image hint', () => {
  const p = clipPrompt({ clips: ['a', 'b'], lock: 'L', images: ['x'] }, 1);
  assert.ok(p.startsWith('Clip 2/2: b\n'));
  assert.ok(p.includes('Giữ cố định ở mọi clip: L'));
  assert.ok(p.includes('ảnh tham chiếu'));
  assert.equal(clipPrompt({ clips: ['a'], lock: '', images: [] }, 0), 'Clip 1/1: a\nVideo dài 10 giây.');
});

test('parseLine splits prompt and images', () => {
  assert.deepEqual(parseLine('a cat, 1:1 || x.jpg, y.png'), { prompt: 'a cat, 1:1', images: ['x.jpg', 'y.png'] });
  assert.deepEqual(parseLine('just text'), { prompt: 'just text', images: [] });
});

test('clipPrompt with face photos: faces first, fixed face, outfit follows the clip', async () => {
  const { storyboardImages } = await import('../server/services/prompts.mjs');
  const sb = { clips: ['mặc vest đi làm', 'mặc đồ ngủ ở nhà'], lock: 'Nam 25 tuổi', images: ['p.jpg'], faces: ['f1.jpg', 'f2.jpg'] };
  const p = clipPrompt(sb, 1);
  assert.ok(p.startsWith('Clip 2/2: mặc đồ ngủ ở nhà\n'));
  assert.match(p, /2 ảnh đính kèm đầu tiên là ảnh khuôn mặt/);
  assert.match(p, /không sao chép quần áo/);
  assert.match(p, /ảnh đính kèm còn lại là sản phẩm/);
  assert.deepEqual(storyboardImages(sb), ['f1.jpg', 'f2.jpg', 'p.jpg']);
  assert.match(clipPrompt({ ...sb, faces: ['f.jpg'], images: [] }, 0), /Ảnh đính kèm đầu tiên là ảnh khuôn mặt/);
  assert.deepEqual(storyboardImages({ images: ['p.jpg'] }), ['p.jpg']); // old storyboards without faces
});

test('faceLock: AI-written lock always says the face follows the photo', async () => {
  const { faceLock, FACE_LOCK } = await import('../server/services/prompts.mjs');
  assert.equal(faceLock('Nam, bối cảnh đèo'), `${FACE_LOCK} Nam, bối cảnh đèo`);
  assert.equal(faceLock('Nam, mặt giữ theo ảnh tham chiếu'), 'Nam, mặt giữ theo ảnh tham chiếu');
});
