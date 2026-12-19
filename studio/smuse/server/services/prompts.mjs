// Pure prompt builders (unit-tested in test/prompts.test.mjs).

const RATIO_HINT = { '1:1': 'square 1:1', '9:16': 'vertical 9:16', '16:9': 'horizontal 16:9' };
export const RATIOS = ['', ...Object.keys(RATIO_HINT)];

/** Append the aspect-ratio instruction muse.ai understands. */
export function buildPrompt({ prompt, kind, ratio }) {
  return RATIO_HINT[ratio] ? `${prompt}\nOutput the ${kind === 'video' ? 'video' : 'image'} in a ${RATIO_HINT[ratio]} frame.` : prompt;
}

/**
 * Prompt for clip i of a storyboard. The first line ("Clip i/n: ...") is unique per clip,
 * which the muse driver relies on to find its own message bubble.
 */
export function clipPrompt(sb, i) {
  const faces = sb.faces?.length ?? 0;
  let p = `Clip ${i + 1}/${sb.clips.length}: ${sb.clips[i]}`;
  if (sb.lock) p += `\n\nGiữ cố định ở mọi clip: ${sb.lock}`;
  if (faces) p += `\n${faceHint(faces)}`;
  if (sb.images.length) p += faces
    ? '\nCác ảnh đính kèm còn lại là sản phẩm/bối cảnh tham chiếu: dùng đúng sản phẩm trong ảnh.'
    : '\nDùng đúng nhân vật/sản phẩm trong ảnh tham chiếu đính kèm.';
  return p + '\nVideo dài 10 giây.';
}

/** Face images go first in the attachment list (see storyboardImages). */
const faceHint = n => `${n > 1 ? `${n} ảnh đính kèm đầu tiên là` : 'Ảnh đính kèm đầu tiên là'} ảnh khuôn mặt nhân vật chính: `
  + 'giữ CHÍNH XÁC khuôn mặt này (đường nét, tỉ lệ, mắt, mũi, miệng, màu da) ở mọi khung hình. '
  + 'Trang phục, kiểu tóc, trang điểm, phụ kiện và bối cảnh làm theo mô tả của clip này, không sao chép quần áo trong ảnh khuôn mặt, '
  + 'kể cả khi khung hình nối tiếp của clip trước đang mặc đồ khác.';

/** Attachment order for a storyboard clip: faces first, then product/reference images (chain frame is added last). */
export const storyboardImages = sb => [...(sb.faces ?? []), ...sb.images];

export const CHAIN_HINT = '\nẢnh đính kèm cuối cùng là khung hình kết thúc của clip trước: bắt đầu clip này nối tiếp liền mạch từ đúng khung hình đó.';

export const FACE_LOCK = 'Khuôn mặt nhân vật chính giữ ĐÚNG theo ảnh nhân vật tham chiếu đính kèm.';

/** AI-written lock when face photos exist: make sure it says the face follows the photo. */
export const faceLock = lock => (/theo ảnh/i.test(lock) ? lock : `${FACE_LOCK} ${lock}`.trim());

/** "prompt || a.jpg, b.png" -> { prompt, images } (prompts.txt format used by the CLI). */
export function parseLine(line) {
  const [prompt, imgs = ''] = line.split('||');
  return { prompt: prompt.trim(), images: imgs.split(',').map(s => s.trim()).filter(Boolean) };
}
