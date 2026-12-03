import type { AccentColor, CodeFont, ReadingFont, SurfaceTheme } from '../types';

export interface SurfaceThemeMeta {
  id: SurfaceTheme;
  label: string;
  dark: boolean;
  swatchBg: string;
  swatchSide: string;
  swatchInk: string;
  swatchMuted: string;
  bg: string;
  side: string;
  elevated: string;
  ink: string;
  secondary: string;
  muted: string;
  line: string;
  lineStrong: string;
  codeBg: string;
  codeHead: string;
  hover: string;
  shadow: string;
}

export const SURFACE_THEMES: SurfaceThemeMeta[] = [
  {
    id: 'auto',
    label: '跟随系统',
    dark: false,
    swatchBg: 'linear-gradient(135deg, #ffffff 50%, #1a1e24 50%)',
    swatchSide: '#e5e7eb',
    swatchInk: '#1c2128',
    swatchMuted: '#6b7280',
    bg: '#ffffff',
    side: '#f6f7f9',
    elevated: '#ffffff',
    ink: '#1c2128',
    secondary: '#4b5563',
    muted: '#6b7280',
    line: 'rgba(15, 23, 42, 0.09)',
    lineStrong: 'rgba(15, 23, 42, 0.18)',
    codeBg: '#f4f6f8',
    codeHead: '#eceff3',
    hover: 'rgba(15, 23, 42, 0.045)',
    shadow: '0 18px 42px rgba(28, 24, 16, 0.12), 0 0 0 1px rgba(15, 23, 42, 0.09)',
  },
  {
    id: 'pure',
    label: '纯净白',
    dark: false,
    swatchBg: '#ffffff',
    swatchSide: '#f6f7f9',
    swatchInk: '#1c2128',
    swatchMuted: '#6b7280',
    bg: '#ffffff',
    side: '#f6f7f9',
    elevated: '#ffffff',
    ink: '#1c2128',
    secondary: '#4b5563',
    muted: '#6b7280',
    line: 'rgba(15, 23, 42, 0.09)',
    lineStrong: 'rgba(15, 23, 42, 0.18)',
    codeBg: '#f4f6f8',
    codeHead: '#eceff3',
    hover: 'rgba(15, 23, 42, 0.045)',
    shadow: '0 18px 42px rgba(28, 24, 16, 0.12), 0 0 0 1px rgba(15, 23, 42, 0.09)',
  },
  {
    id: 'paper',
    label: '暖纸色',
    dark: false,
    swatchBg: '#faf6ec',
    swatchSide: '#f2ecdd',
    swatchInk: '#2c2820',
    swatchMuted: '#787061',
    bg: '#faf6ec',
    side: '#f2ecdd',
    elevated: '#fdfaf3',
    ink: '#2c2820',
    secondary: '#5c5548',
    muted: '#787061',
    line: 'rgba(54, 48, 36, 0.11)',
    lineStrong: 'rgba(54, 48, 36, 0.19)',
    codeBg: '#efe8d8',
    codeHead: '#e7dfc9',
    hover: 'rgba(44, 40, 32, 0.045)',
    shadow: '0 18px 42px rgba(28, 24, 16, 0.12), 0 0 0 1px rgba(54, 48, 36, 0.11)',
  },
  {
    id: 'sage',
    label: '护眼青',
    dark: false,
    swatchBg: '#f1f5f1',
    swatchSide: '#e7eee7',
    swatchInk: '#223027',
    swatchMuted: '#64786b',
    bg: '#f1f5f1',
    side: '#e7eee7',
    elevated: '#f7faf7',
    ink: '#223027',
    secondary: '#4b5e52',
    muted: '#64786b',
    line: 'rgba(34, 48, 39, 0.11)',
    lineStrong: 'rgba(34, 48, 39, 0.19)',
    codeBg: '#e5ede5',
    codeHead: '#dbe5dc',
    hover: 'rgba(34, 48, 39, 0.045)',
    shadow: '0 18px 42px rgba(24, 34, 28, 0.11), 0 0 0 1px rgba(34, 48, 39, 0.11)',
  },
  {
    id: 'mist',
    label: '柔和灰',
    dark: false,
    swatchBg: '#f3f5f8',
    swatchSide: '#e9edf2',
    swatchInk: '#1f2630',
    swatchMuted: '#677282',
    bg: '#f3f5f8',
    side: '#e9edf2',
    elevated: '#f9fafc',
    ink: '#1f2630',
    secondary: '#4d5866',
    muted: '#677282',
    line: 'rgba(31, 38, 48, 0.10)',
    lineStrong: 'rgba(31, 38, 48, 0.18)',
    codeBg: '#e8edf3',
    codeHead: '#dfe5ed',
    hover: 'rgba(31, 38, 48, 0.045)',
    shadow: '0 18px 42px rgba(22, 28, 36, 0.11), 0 0 0 1px rgba(31, 38, 48, 0.10)',
  },
  {
    id: 'night',
    label: '经典深色',
    dark: true,
    swatchBg: '#1a1e24',
    swatchSide: '#20252c',
    swatchInk: '#eef2f6',
    swatchMuted: '#8895a7',
    bg: '#1a1e24',
    side: '#20252c',
    elevated: '#262b34',
    ink: '#eef2f6',
    secondary: '#b4bfce',
    muted: '#8895a7',
    line: 'rgba(255, 255, 255, 0.095)',
    lineStrong: 'rgba(255, 255, 255, 0.18)',
    codeBg: '#15181e',
    codeHead: '#1f242c',
    hover: 'rgba(255, 255, 255, 0.055)',
    shadow: '0 20px 48px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.10)',
  },
  {
    id: 'midnight',
    label: '深邃墨黑',
    dark: true,
    swatchBg: '#101318',
    swatchSide: '#151920',
    swatchInk: '#f1f5f9',
    swatchMuted: '#8391a5',
    bg: '#101318',
    side: '#151920',
    elevated: '#1b2029',
    ink: '#f1f5f9',
    secondary: '#b0bccd',
    muted: '#8391a5',
    line: 'rgba(255, 255, 255, 0.088)',
    lineStrong: 'rgba(255, 255, 255, 0.18)',
    codeBg: '#0c0f14',
    codeHead: '#151a22',
    hover: 'rgba(255, 255, 255, 0.055)',
    shadow: '0 20px 48px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(255, 255, 255, 0.10)',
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
  { id: 'teal', label: '松石绿', light: '#236e63', dark: '#5cc4b3', lightTint: 'rgba(35, 110, 99, 0.11)', darkTint: 'rgba(92, 196, 179, 0.16)' },
  { id: 'blue', label: '钴蓝', light: '#1d63c4', dark: '#6ba8ff', lightTint: 'rgba(29, 99, 196, 0.11)', darkTint: 'rgba(107, 168, 255, 0.16)' },
  { id: 'indigo', label: '靛青', light: '#4551c2', dark: '#8d98ff', lightTint: 'rgba(69, 81, 194, 0.11)', darkTint: 'rgba(141, 152, 255, 0.16)' },
  { id: 'violet', label: '紫罗兰', light: '#7342b8', dark: '#b58cff', lightTint: 'rgba(115, 66, 184, 0.11)', darkTint: 'rgba(181, 140, 255, 0.16)' },
  { id: 'amber', label: '琥珀橙', light: '#b45c17', dark: '#f2a559', lightTint: 'rgba(180, 92, 23, 0.11)', darkTint: 'rgba(242, 165, 89, 0.16)' },
  { id: 'rose', label: '绯红', light: '#b83755', dark: '#f07b96', lightTint: 'rgba(184, 55, 85, 0.11)', darkTint: 'rgba(240, 123, 150, 0.16)' },
  { id: 'graphite', label: '石墨灰', light: '#47505c', dark: '#adb6c4', lightTint: 'rgba(71, 80, 92, 0.11)', darkTint: 'rgba(173, 182, 196, 0.16)' },
];

export const READING_FONTS: { id: ReadingFont; label: string; sample: string; family: string }[] = [
  {
    id: 'sans',
    label: '系统无衬线',
    sample: '清晰现代',
    family: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Helvetica Neue", sans-serif',
  },
  {
    id: 'serif',
    label: '书卷宋体',
    sample: '沉浸长文',
    family: '"Songti SC", "STSong", "Noto Serif SC", SimSun, NSimSun, Georgia, "Times New Roman", serif',
  },
  {
    id: 'kaiti',
    label: '优雅楷体',
    sample: '温润书香',
    family: '"Kaiti SC", "STKaiti", "LXGW WenKai", KaiTi, "Microsoft YaHei", Georgia, serif',
  },
  {
    id: 'hei',
    label: '冬青黑体',
    sample: '利落平衡',
    family: '"Hiragino Sans GB", "Noto Sans SC", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
  },
  {
    id: 'rounded',
    label: '柔和圆体',
    sample: '轻松笔记',
    family: '"SF Pro Rounded", "Yuanti SC", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", ui-rounded, sans-serif',
  },
  {
    id: 'mono',
    label: '等宽排版',
    sample: '技术文档',
    family: 'ui-monospace, "SF Mono", "Cascadia Mono", "JetBrains Mono", Consolas, Menlo, monospace',
  },
];

export const CODE_FONTS: { id: CodeFont; label: string; family: string }[] = [
  { id: 'sf-mono', label: 'SF Mono', family: 'ui-monospace, "SF Mono", SFMono-Regular, "Cascadia Mono", Consolas, Menlo, monospace' },
  { id: 'menlo', label: 'Menlo / Monaco', family: 'Menlo, Monaco, Consolas, "Cascadia Mono", monospace' },
  { id: 'jetbrains', label: 'JetBrains / Fira', family: '"JetBrains Mono", "Fira Code", "Cascadia Mono", "SF Mono", Consolas, Menlo, monospace' },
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

export function resolveSurfaceColors(theme: SurfaceTheme, systemDark?: boolean): SurfaceThemeMeta {
  if (theme === 'auto') {
    const dark = systemDark ?? isDarkSurface('auto');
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
