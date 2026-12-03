/**
 * Encodes & decodes structured official-form metadata inside an existing string field
 * (e.g. `notes` or `specNotes`) so rich PT St. Morita Excel worksheet fields persist
 * cleanly through existing backend schemas without breaking validation.
 */

const META_START = '\n<!--ST_META:';
const META_END = '-->';

export function decodeFormMeta<T extends Record<string, any>>(
  raw?: string | null
): { text: string; meta: Partial<T> } {
  if (!raw) return { text: '', meta: {} };
  const idx = raw.indexOf(META_START);
  if (idx === -1) return { text: raw, meta: {} };

  const text = raw.slice(0, idx).trim();
  const afterStart = raw.slice(idx + META_START.length);
  const endIdx = afterStart.indexOf(META_END);
  if (endIdx === -1) return { text, meta: {} };

  try {
    const parsed = JSON.parse(afterStart.slice(0, endIdx));
    if (parsed && typeof parsed === 'object') {
      return { text, meta: parsed as Partial<T> };
    }
  } catch {
    // ignore malformed meta block
  }
  return { text, meta: {} };
}

export function encodeFormMeta<T extends Record<string, any>>(
  text: string | null | undefined,
  meta: Partial<T>
): string | null {
  const cleanText = (text || '').trim();
  const cleanedMeta: Record<string, any> = {};
  for (const [k, v] of Object.entries(meta || {})) {
    if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)) {
      cleanedMeta[k] = v;
    }
  }
  const hasMeta = Object.keys(cleanedMeta).length > 0;
  if (!cleanText && !hasMeta) return null;
  if (!hasMeta) return cleanText;
  return `${cleanText}${META_START}${JSON.stringify(cleanedMeta)}${META_END}`;
}
