export type CookieCheck = { ok: true; count: number; format: 'json' | 'header' } | { ok: false; error: string };

/** Quick client-side check of pasted cookie text, so obvious mistakes are caught before saving. */
export function checkCookieText(text: string): CookieCheck {
  const t = text.trim();
  if (!t) return { ok: false, error: '' };
  if (t.startsWith('[') || t.startsWith('{')) {
    try {
      const v: unknown = JSON.parse(t);
      if (!Array.isArray(v)) return { ok: false, error: 'JSON phải là một mảng cookie [ … ] (Cookie-Editor → Export → JSON)' };
      if (!v.every(c => c && typeof c.name === 'string' && 'value' in c)) return { ok: false, error: 'Mỗi cookie cần có "name" và "value"' };
      return { ok: true, count: v.length, format: 'json' };
    } catch (e) {
      return { ok: false, error: 'JSON không hợp lệ: ' + (e as Error).message };
    }
  }
  const pairs = t.replace(/^cookie:\s*/i, '').split(';').map(s => s.trim()).filter(Boolean);
  if (!pairs.length || !pairs.every(p => p.indexOf('=') > 0)) {
    return { ok: false, error: 'Không nhận ra định dạng. Dán JSON từ Cookie-Editor hoặc chuỗi name=value; name2=value2' };
  }
  return { ok: true, count: pairs.length, format: 'header' };
}
