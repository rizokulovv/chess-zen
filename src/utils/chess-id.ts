/**
 * Client-side twin of normalizeChessId() in supabase/functions/_shared/validation.ts.
 * Accepts "CH-739281", "ch 739281" or "739281"; returns "CH-739281" or null.
 * The server re-validates every value independently.
 */
export function normalizeChessId(raw: string): string | null {
  const compact = raw.trim().toUpperCase().replace(/[\s_–—-]+/g, '');
  const digits = compact.startsWith('CH') ? compact.slice(2) : compact;
  if (!/^\d{6,9}$/.test(digits)) return null;
  return `CH-${digits}`;
}
