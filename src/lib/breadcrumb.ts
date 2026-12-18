import type { DocTab, FlatFileEntry } from '../types';

export interface BreadcrumbFolderSegment {
  label: string;
  relPrefix: string | null;
}

export interface BreadcrumbModel {
  folders: BreadcrumbFolderSegment[];
  docLabel: string;
  parentRelPrefix: string | null;
}

export interface BreadcrumbFileChoice {
  file: FlatFileEntry;
  subDir: string;
}

export function stripMarkdownExt(name: string): string {
  return name.replace(/\.(md|markdown)$/i, '');
}

export function buildBreadcrumbSegments(
  tab: Pick<DocTab, 'path' | 'name' | 'folder'>,
  workspaceFolder: string,
  folderLabels: Record<string, string>
): BreadcrumbModel {
  const docLabel = stripMarkdownExt(tab.name || '未命名');

  if (!tab.path) {
    return {
      folders: [{ label: '本地草稿', relPrefix: null }],
      docLabel,
      parentRelPrefix: null,
    };
  }

  const wsNorm = workspaceFolder.replace(/\\/g, '/').replace(/\/+$/, '');
  const pathNorm = tab.path.replace(/\\/g, '/');
  const isRootWorkspace = workspaceFolder.replace(/\\/g, '/') === '/';
  const isWin = /^[a-zA-Z]:\//.test(wsNorm) || /^[a-zA-Z]:\//.test(pathNorm);
  const wsCmp = isWin ? wsNorm.toLowerCase() : wsNorm;
  const pathCmp = isWin ? pathNorm.toLowerCase() : pathNorm;

  if (isRootWorkspace && pathNorm.startsWith('/')) {
    const rel = pathNorm.slice(1);
    const parts = rel.split('/').filter(Boolean);
    if (parts.length > 0) {
      const dirParts = parts.slice(0, -1);
      const filePart = parts[parts.length - 1];
      const wsLabel = folderLabels[workspaceFolder] || '/';
      const folders: BreadcrumbFolderSegment[] = [{ label: wsLabel, relPrefix: '' }];
      for (let i = 0; i < dirParts.length; i++) {
        folders.push({
          label: dirParts[i],
          relPrefix: dirParts.slice(0, i + 1).join('/'),
        });
      }
      return {
        folders,
        docLabel: stripMarkdownExt(filePart || docLabel),
        parentRelPrefix: dirParts.length > 0 ? dirParts.join('/') : '',
      };
    }
  }

  if (wsNorm && pathCmp.startsWith(wsCmp + '/')) {
    const rel = pathNorm.slice(wsNorm.length + 1);
    const parts = rel.split('/').filter(Boolean);
    if (parts.length > 0) {
      const dirParts = parts.slice(0, -1);
      const filePart = parts[parts.length - 1];
      const wsLabel = folderLabels[workspaceFolder] || wsNorm.split('/').filter(Boolean).at(-1) || '工作区';
      const folders: BreadcrumbFolderSegment[] = [{ label: wsLabel, relPrefix: '' }];
      for (let i = 0; i < dirParts.length; i++) {
        folders.push({
          label: dirParts[i],
          relPrefix: dirParts.slice(0, i + 1).join('/'),
        });
      }
      return {
        folders,
        docLabel: stripMarkdownExt(filePart || docLabel),
        parentRelPrefix: dirParts.length > 0 ? dirParts.join('/') : '',
      };
    }
  }

  const fallbackDir = (tab.folder || pathNorm.slice(0, Math.max(0, pathNorm.lastIndexOf('/'))))
    .replace(/\\/g, '/')
    .replace(/\/+$/, '');
  const outsideLabel =
    (tab.folder && folderLabels[tab.folder]) || fallbackDir.split('/').filter(Boolean).at(-1) || '本地文档';

  return {
    folders: [{ label: outsideLabel, relPrefix: null }],
    docLabel,
    parentRelPrefix: null,
  };
}

export function listFilesUnderPrefix(
  flatFiles: FlatFileEntry[],
  relPrefix: string | null
): BreadcrumbFileChoice[] {
  if (relPrefix === null) return [];
  const prefix = relPrefix.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const matches: BreadcrumbFileChoice[] = [];

  for (const file of flatFiles) {
    const normRel = file.relPath.replace(/\\/g, '/');
    if (prefix === '') {
      const lastSlash = normRel.lastIndexOf('/');
      matches.push({
        file,
        subDir: lastSlash >= 0 ? normRel.slice(0, lastSlash) : '',
      });
    } else if (normRel.startsWith(prefix + '/')) {
      const rest = normRel.slice(prefix.length + 1);
      const lastSlash = rest.lastIndexOf('/');
      matches.push({
        file,
        subDir: lastSlash >= 0 ? rest.slice(0, lastSlash) : '',
      });
    }
  }

  matches.sort((a, b) => {
    const depthDiff = Number(a.subDir !== '') - Number(b.subDir !== '');
    if (depthDiff !== 0) return depthDiff;
    return a.file.relPath.localeCompare(b.file.relPath);
  });

  return matches;
}
