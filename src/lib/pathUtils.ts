export function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function baseName(p: string, fallback = ''): string {
  return p.split(/[\\/]/).filter(Boolean).at(-1) || fallback || p;
}

export function normalizePathForCompare(p: string, platform?: string): string {
  const normalized = p.replace(/\\/g, '/').replace(/\/+$/, '');
  const isWin = platform ? platform === 'win32' : /^[a-zA-Z]:\//.test(normalized);
  return isWin ? normalized.toLowerCase() : normalized;
}

export function samePath(a: string | null | undefined, b: string | null | undefined, platform?: string): boolean {
  if (!a || !b) return false;
  return normalizePathForCompare(a, platform) === normalizePathForCompare(b, platform);
}
