// Generated media (/files/*), image uploads, "reveal in Finder", and the built UI.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DIST_DIR, UPLOADS_DIR } from '../config.mjs';
import { outDir } from '../services/settings.mjs';
import { checkSUpload, sendToSUpload, suploadPages } from '../services/supload.mjs';
import { HttpError, readBody, readJson, send } from '../lib/http.mjs';
import { safeFileName, safePath, toRel } from '../lib/paths.mjs';

const MIME = {
  '.mp4': 'video/mp4', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
};
const mime = p => MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';

/** Stream a file with HTTP Range support (needed for video seeking). */
export function serveFile(req, res, abs, headers = {}) {
  const { size } = fs.statSync(abs);
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (m) {
    const start = Number(m[1] || 0), end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { 'Content-Type': mime(abs), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...headers });
    return fs.createReadStream(abs, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': mime(abs), 'Content-Length': size, 'Accept-Ranges': 'bytes', ...headers });
  fs.createReadStream(abs).pipe(res);
}

/** GET /files/<project-relative path> — only out/ and uploads/. */
export function handleFiles(req, res, pathname) {
  const abs = safePath(decodeURIComponent(pathname.slice('/files/'.length)));
  if (!abs || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) return send(res, 404, 'not found', 'text/plain');
  serveFile(req, res, abs);
}

/** Built React app, with index.html fallback for client-side routes. */
export function handleStatic(req, res, pathname) {
  let abs = path.resolve(DIST_DIR, '.' + decodeURIComponent(pathname));
  if (!abs.startsWith(DIST_DIR + path.sep) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) abs = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(abs)) return send(res, 503, 'Giao diện chưa được build. Chạy: npm run build (hoặc npm run dev để phát triển)', 'text/plain; charset=utf-8');
  const hashed = abs.includes(`${path.sep}assets${path.sep}`);
  serveFile(req, res, abs, { 'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache' });
}

export default function fileRoutes(router) {
  // SUpload (sibling app posting to Facebook Pages)
  router.add('GET', '/api/supload/pages', async ({ res }) => send(res, 200, await suploadPages()));
  router.add('POST', '/api/supload/check', async ({ req, res }) => send(res, 200, await checkSUpload(await readJson(req))));
  router.add('POST', '/api/supload/post', async ({ req, res }) => send(res, 200, await sendToSUpload(await readJson(req))));

  // native macOS folder dialog (browsers can't hand out real paths); cancel -> { path: null }
  router.add('POST', '/api/pick-folder', ({ res }) => new Promise(done => {
    const script = 'POSIX path of (choose folder with prompt "Chọn thư mục lưu kết quả")';
    execFile('osascript', ['-e', script], (err, out) => {
      send(res, 200, { path: err ? null : out.trim().replace(/(.)\/$/, '$1') });
      done();
    });
  }));

  // body = raw image bytes, header x-filename = original name
  router.add('POST', '/api/upload', async ({ req, res }) => {
    const name = safeFileName(path.basename(decodeURIComponent(req.headers['x-filename'] || 'image.jpg')));
    if (!/\.(jpe?g|png|webp|gif|mp3|m4a|aac|wav|ogg)$/i.test(name)) throw new HttpError(400, 'Chỉ nhận ảnh jpg/png/webp/gif hoặc nhạc mp3/m4a/aac/wav/ogg');
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const abs = path.join(UPLOADS_DIR, `${Date.now()}_${name}`);
    fs.writeFileSync(abs, await readBody(req));
    send(res, 200, { path: toRel(abs) });
  });

  router.add('POST', '/api/reveal', async ({ req, res }) => {
    const rel = (await readJson(req)).path || '';
    if (rel === 'out') { const d = outDir(); fs.mkdirSync(d, { recursive: true }); execFile('open', [d]); return send(res, 200, { ok: true }); } // open the results folder itself
    const abs = safePath(rel);
    if (!abs || !fs.existsSync(abs)) throw new HttpError(404, 'Không thấy file');
    execFile('open', ['-R', abs]);
    send(res, 200, { ok: true });
  });
}
