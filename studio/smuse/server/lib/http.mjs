// Minimal HTTP helpers + a tiny router (no framework needed for a local single-user API).
import { MAX_BODY_BYTES } from '../config.mjs';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

export function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Dữ liệu quá lớn')); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export async function readJson(req) {
  const text = (await readBody(req)).toString();
  try { return text ? JSON.parse(text) : {}; } catch { throw new HttpError(400, 'JSON không hợp lệ'); }
}

/**
 * router.add('POST', '/api/jobs/:id/retry', handler)
 * handler(ctx) where ctx = { req, res, params, query }
 */
export function createRouter() {
  const routes = [];
  return {
    add(method, pattern, handler) {
      routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });
      return this;
    },
    match(method, pathname) {
      const segs = pathname.split('/').filter(Boolean);
      for (const r of routes) {
        if (r.method !== method || r.parts.length !== segs.length) continue;
        const params = {};
        if (r.parts.every((p, i) => (p.startsWith(':') ? ((params[p.slice(1)] = decodeURIComponent(segs[i])), true) : p === segs[i])))
          return { handler: r.handler, params };
      }
      return null;
    },
  };
}
