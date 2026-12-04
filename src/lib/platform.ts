export function isMacPlatform(platform?: string): boolean {
  if (platform) return platform === 'darwin';
  if (typeof navigator === 'undefined') return true;
  return /mac/i.test(navigator.platform || navigator.userAgent || '');
}

export function shortcutLabel(combo: string, platform?: string): string {
  const parts = combo.split('+');
  if (isMacPlatform(platform)) {
    const hasMod = parts.includes('Mod');
    const hasAlt = parts.includes('Alt');
    const hasShift = parts.includes('Shift');
    const key = parts.find((p) => p !== 'Mod' && p !== 'Alt' && p !== 'Shift') || '';
    return `${hasAlt ? '⌥' : ''}${hasShift && !hasMod ? '⇧' : ''}${hasMod ? '⌘' : ''}${hasShift && hasMod ? '⇧' : ''}${key}`;
  }
  return parts.map((p) => (p === 'Mod' ? 'Ctrl' : p)).join('+');
}
