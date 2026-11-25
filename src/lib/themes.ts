import type { AccentColor, CodeFont, ReadingFont, SurfaceTheme } from '../types';

export interface SurfaceThemeMeta {
  id: SurfaceTheme;
  label: string;
  dark: boolean;
  swatchBg: string;
  swatchSide: string;
  swatchInk: string;
  bg: string;
  side: string;
  elevated: string;
  ink: string;
  muted: string;
  line: string;
  codeBg: string;
}

export const SURFACE_THEMES: SurfaceThemeMeta[] = [
  {
    id: 'auto',
    label: '跟随系统',
    dark: false,
    swatchBg: 'linear-gradient(135deg, #ffffff 50%, #1d2025 50%)',
    swatchSide: '#e5e7eb',
    swatchInk: '#1c2127',
    bg: '#ffffff',
    side: '#f6f7f9',
    elevated: '#ffffff',
    ink: '#1f242b',
    muted: '#66707c',
    line: '#e4e7ec',
    codeBg: '#f3f5f7',
  },
  {
    id: 'pure',
    label: '纯净白',
    dark: false,
    swatchBg: '#ffffff',
    swatchSide: '#f6f7f9',
    swatchInk: '#1f242b',
    bg: '#ffffff',
    side: '#f6f7f9',
    elevated: '#ffffff',
    ink: '#1f242b',
    muted: '#66707c',
    line: '#e4e7ec',
    codeBg: '#f3f5f7',
  },
  {
    id: 'paper',
    label: '暖纸色',
    dark: false,
    swatchBg: '#faf6ec',
    swatchSide: '#f1ebdc',
    swatchInk: '#363229',
    bg: '#faf6ec',
    side: '#f2ecdd',
    elevated: '#fdfaf3',
    ink: '#363229',
    muted: '#776f60',
    line: '#e1d9c8',
    codeBg: '#f0eadb',
  },
  {
    id: 'sage',
    label: '护眼青',
    dark: false,
    swatchBg: '#f2f6f2',
    swatchSide: '#e7efe8',
    swatchInk: '#24312a',
    bg: '#f2f6f2',
    side: '#e8f0e9',
    elevated: '#f7faf7',
    ink: '#24312a',
    muted: '#5c6e63',
    line: '#d6e2d8',
    codeBg: '#e6eee7',
  },
  {
    id: 'mist',
    label: '柔和灰',
    dark: false,
    swatchBg: '#f3f5f8',
    swatchSide: '#e9edf2',
    swatchInk: '#222933',
    bg: '#f3f5f8',
    side: '#eaedf2',
    elevated: '#f9fafc',
    ink: '#222933',
    muted: '#606b78',
    line: '#dadfe7',
    codeBg: '#e7ecf2',
  },
  {
    id: 'night',
    label: '经典深色',
    dark: true,
    swatchBg: '#1d2025',
    swatchSide: '#252930',
    swatchInk: '#e6e9ee',
    bg: '#1d2025',
    side: '#23272e',
    elevated: '#292e36',
    ink: '#e6e9ee',
    muted: '#9ca4b0',
    line: '#343a44',
    codeBg: '#262b33',
  },
  {
    id: 'midnight',
    label: '深邃墨黑',
    dark: true,
    swatchBg: '#111317',
    swatchSide: '#181b21',
    swatchInk: '#eceef2',
    bg: '#111317',
    side: '#16191f',
    elevated: '#1d2129',
    ink: '#eceef2',
    muted: '#9098a6',
    line: '#282d37',
    codeBg: '#1a1e26',
  },
];

export interface AccentMeta {
  id: AccentColor;
  label: string;
  light: string;
  dark: string;
  lightTint: string;
  darkTint: string;
}

export const ACCENT_COLORS: AccentMeta[] = [
  { id: 'teal', label: '松石绿', light: '#236e63', dark: '#67c8b8', lightTint: '#e5f2ef', darkTint: '#1f3b37' },
  { id: 'blue', label: '钴蓝', light: '#1d63c4', dark: '#6ba8ff', lightTint: '#e7f0fd', darkTint: '#1c314e' },
  { id: 'indigo', label: '靛青', light: '#4551c2', dark: '#8d98ff', lightTint: '#eceefd', darkTint: '#25294e' },
  { id: 'violet', label: '紫罗兰', light: '#7342b8', dark: '#b58cff', lightTint: '#f1eafc', darkTint: '#322449' },
  { id: 'amber', label: '琥珀橙', light: '#b45c17', dark: '#f2a559', lightTint: '#fbf0e4', darkTint: '#432d1a' },
  { id: 'rose', label: '绯红', light: '#b83755', dark: '#f07b96', lightTint: '#fcebf0', darkTint: '#44222c' },
  { id: 'graphite', label: '石墨灰', light: '#47505c', dark: '#adb6c4', lightTint: '#eceff2', darkTint: '#2c313a' },
];

export const READING_FONTS: { id: ReadingFont; label: string; sample: string; family: string }[] = [
  {
    id: 'sans',
    label: '系统无衬线',
    sample: '清晰现代',
    family: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif',
  },
  {
    id: 'serif',
    label: '书卷宋体',
    sample: '沉浸长文',
    family: '"Songti SC", "STSong", "Noto Serif SC", Georgia, "Times New Roman", serif',
  },
  {
    id: 'kaiti',
    label: '优雅楷体',
    sample: '温润书香',
    family: '"Kaiti SC", "STKaiti", "LXGW WenKai", KaiTi, Georgia, serif',
  },
  {
    id: 'hei',
    label: '冬青黑体',
    sample: '利落平衡',
    family: '"Hiragino Sans GB", "Noto Sans SC", "PingFang SC", sans-serif',
  },
  {
    id: 'rounded',
    label: '柔和圆体',
    sample: '轻松笔记',
    family: '"SF Pro Rounded", "Yuanti SC", "PingFang SC", ui-rounded, sans-serif',
  },
  {
    id: 'mono',
    label: '等宽排版',
    sample: '技术文档',
    family: 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace',
  },
];

export const CODE_FONTS: { id: CodeFont; label: string; family: string }[] = [
  { id: 'sf-mono', label: 'SF Mono', family: 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace' },
  { id: 'menlo', label: 'Menlo / Monaco', family: 'Menlo, Monaco, Consolas, monospace' },
  { id: 'jetbrains', label: 'JetBrains / Fira', family: '"JetBrains Mono", "Fira Code", "SF Mono", Menlo, monospace' },
];

export function isDarkSurface(theme: SurfaceTheme): boolean {
  if (theme === 'night' || theme === 'midnight') return true;
  if (theme === 'auto') {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function getReadingFontFamily(font: ReadingFont): string {
  return READING_FONTS.find((f) => f.id === font)?.family || READING_FONTS[0].family;
}

export function getCodeFontFamily(font: CodeFont): string {
  return CODE_FONTS.find((f) => f.id === font)?.family || CODE_FONTS[0].family;
}

export function resolveSurfaceColors(theme: SurfaceTheme): SurfaceThemeMeta {
  if (theme === 'auto') {
    const dark = isDarkSurface('auto');
    return SURFACE_THEMES.find((t) => t.id === (dark ? 'night' : 'pure'))!;
  }
  return SURFACE_THEMES.find((t) => t.id === theme) || SURFACE_THEMES[1];
}

export function resolveAccentColors(accent: AccentColor, dark: boolean): { accent: string; tint: string } {
  const item = ACCENT_COLORS.find((a) => a.id === accent) || ACCENT_COLORS[0];
  return {
    accent: dark ? item.dark : item.light,
    tint: dark ? item.darkTint : item.lightTint,
  };
}
