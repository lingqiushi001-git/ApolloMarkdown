export type ViewMode = 'read' | 'edit' | 'split';

export interface FrontMatter {
  title?: string;
  date?: string;
  tags?: string[];
  author?: string;
  description?: string;
  status?: string;
  /** Any extra key-value pairs the user adds */
  [key: string]: string | string[] | undefined;
}
export type SurfaceTheme = 'auto' | 'pure' | 'paper' | 'sage' | 'mist' | 'night' | 'midnight';
export type AccentColor = 'teal' | 'blue' | 'indigo' | 'violet' | 'amber' | 'rose' | 'graphite';
export type ReadingFont = 'sans' | 'serif' | 'kaiti' | 'hei' | 'rounded' | 'mono';
export type CodeFont = 'sf-mono' | 'menlo' | 'jetbrains';
export type ExportFormat = 'pdf' | 'word' | 'html' | 'png';
export type WidthPreset = 'narrow' | 'wide' | 'ultrawide' | 'full' | 'custom';

export interface HeadingItem {
  id: string;
  text: string;
  level: number;
  line: number;
}

export interface DocumentPayload {
  path: string;
  name: string;
  folder: string;
  text: string;
  revision: string;
  eol: '\n' | '\r\n';
  bom: boolean;
  mtimeMs?: number;
  size?: number;
}

export interface DocTab {
  id: string;
  path: string | null;
  name: string;
  folder: string;
  text: string;
  revision: string | null;
  eol: '\n' | '\r\n';
  bom: boolean;
  mtimeMs?: number;
  size?: number;
  mode: ViewMode;
  dirty: boolean;
  conflict: boolean;
  saving?: boolean;
  transferring?: boolean;
  generation: number;
}

export interface TreeNode {
  kind: 'folder' | 'file';
  name: string;
  path: string;
  relPath: string;
  folder?: string;
  children?: TreeNode[];
}

export interface FlatFileEntry {
  name: string;
  path: string;
  relPath: string;
  folder: string;
}

export interface WorkspaceTreeResult {
  root: string;
  tree: TreeNode[];
  flatFiles: FlatFileEntry[];
}

export interface SearchMatch {
  name: string;
  path: string;
  index?: number;
  line?: number;
  snippet?: string;
  error?: string;
}

export interface DraftRecord {
  id: string;
  path: string | null;
  name: string;
  text: string;
  revision: string | null;
  eol: '\n' | '\r\n';
  bom: boolean;
}

export interface AppSettings {
  theme: SurfaceTheme;
  accent: AccentColor;
  font: ReadingFont;
  codeFont: CodeFont;
  size: number;
  editorSize: number;
  leading: number;
  spacing: number;
  width: number;
  widthMode: 'adaptive' | 'fixed' | WidthPreset;
  margin: number;
  showLineNumbers: boolean;
  save: 'manual' | 'auto';
  delay: number;
  outlineStyle: 'sidebar' | 'floating';
  outlinePosition: 'right' | 'left';
  outlineWidth: number;
  navWidth: number;
  editorPercent: number;
  exportTheme: boolean;
  recursiveSearch: boolean;
  /** Relative sub-folder name used when importing images; defaults to 'assets' */
  imageFolder: string;
  pins: string[];
  recentFolders: string[];
  lastFolder: string;
  sync: boolean;
  swapped: boolean;
  sidebar: boolean;
  outline: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'auto',
  accent: 'teal',
  font: 'sans',
  codeFont: 'sf-mono',
  size: 16,
  editorSize: 14,
  leading: 1.85,
  spacing: 0,
  width: 960,
  widthMode: 'wide',
  margin: 40,
  showLineNumbers: true,
  save: 'manual',
  delay: 2000,
  outlineStyle: 'sidebar',
  outlinePosition: 'right',
  outlineWidth: 224,
  navWidth: 244,
  editorPercent: 50,
  exportTheme: false,
  recursiveSearch: true,
  imageFolder: 'assets',
  pins: [],
  recentFolders: [],
  lastFolder: '',
  sync: true,
  swapped: false,
  sidebar: true,
  outline: true,
};

export interface DesktopEvent {
  type: 'action' | 'open' | 'changed' | 'close-request';
  name?: string;
  doc?: DocumentPayload;
  folder?: string;
}

declare global {
  interface Window {
    desktop?: {
      call: (method: string, arg?: unknown) => Promise<{ ok: boolean; value?: unknown; error?: { code: string; message: string } }>;
      pathForFile: (file: File) => string;
      onEvent: (cb: (event: DesktopEvent) => void) => () => void;
    };
  }
}
