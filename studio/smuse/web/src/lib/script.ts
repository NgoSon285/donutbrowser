/**
 * Split a pasted script into clip texts. Understands "Clip 1 (0-10s) - title" / "### Clip 2:" headers
 * (as written by muse.ai) and otherwise splits on blank lines.
 */
export function splitScript(text: string): string[] {
  const t = text.replace(/\r/g, '').trim();
  if (!t) return [];
  const byHeader = t.split(/\n(?=\s*(?:#+\s*)?clip\s*\d+)/i).filter(s => s.trim());
  const parts = byHeader.length > 1 ? byHeader : t.split(/\n\s*\n/);
  return parts
    .map(s => s.replace(/^\s*(?:#+\s*)?clip\s*\d+\s*(\([^)]*\))?\s*[:.)\-–—]?\s*/i, '').trim())
    .filter(Boolean);
}
