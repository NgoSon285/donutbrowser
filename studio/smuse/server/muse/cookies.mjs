// Cookie import: Cookie-Editor "Export as JSON" or a raw "name=value; name2=value2" header string.
import fs from 'node:fs';
import path from 'node:path';
import { COOKIE_FILES } from '../config.mjs';

const SAME_SITE = { no_restriction: 'None', lax: 'Lax', strict: 'Strict' };

/** Parse cookie text into Playwright cookie objects. Throws on malformed JSON. */
export function parseCookies(text) {
  const t = String(text).trim();
  if (t.startsWith('[')) {
    return JSON.parse(t).map(c => ({
      name: c.name, value: c.value, domain: c.domain || '.muse.ai', path: c.path || '/',
      secure: c.secure ?? true, httpOnly: !!c.httpOnly,
      ...(c.expirationDate ? { expires: Math.floor(c.expirationDate) } : {}),
      ...(SAME_SITE[c.sameSite] ? { sameSite: SAME_SITE[c.sameSite] } : {}),
    }));
  }
  return t.replace(/^cookie:\s*/i, '').split(';').map(p => p.trim()).filter(Boolean).map(p => {
    const i = p.indexOf('=');
    return { name: p.slice(0, i), value: p.slice(i + 1), domain: '.muse.ai', path: '/', secure: true };
  });
}

/** First cookie file found among `files` (an account's cookie files; default: the main account's), parsed. */
export function loadCookieFile(files = COOKIE_FILES) {
  const file = files.find(f => fs.existsSync(f));
  return file ? { file: path.basename(file), cookies: parseCookies(fs.readFileSync(file, 'utf8')) } : null;
}

/** Validate and store new cookie text in `files` ([json, txt]; replaces any previous one). Returns the cookie count. */
export function saveCookieText(text, files = COOKIE_FILES) {
  const count = parseCookies(text).length; // throws if malformed
  if (!count) throw new Error('Không có cookie nào');
  for (const f of files) fs.rmSync(f, { force: true });
  const file = String(text).trim().startsWith('[') ? files[0] : files[1];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode: 0o600 }); // session secret: owner-only
  return count;
}
