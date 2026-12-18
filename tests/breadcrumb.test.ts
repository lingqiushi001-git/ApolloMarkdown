import { describe, expect, it } from 'vitest';
import { buildBreadcrumbSegments, listFilesUnderPrefix, stripMarkdownExt } from '../src/lib/breadcrumb';
import type { FlatFileEntry } from '../src/types';

const SAMPLE_FILES: FlatFileEntry[] = [
  { name: 'README.md', path: '/ws/README.md', relPath: 'README.md', folder: '/ws' },
  { name: 'b-note.md', path: '/ws/01-选题/剧名A/b-note.md', relPath: '01-选题/剧名A/b-note.md', folder: '/ws/01-选题/剧名A' },
  { name: 'a-note.md', path: '/ws/01-选题/a-note.md', relPath: '01-选题/a-note.md', folder: '/ws/01-选题' },
  { name: 'spec.markdown', path: '/ws/02-素材/spec.markdown', relPath: '02-素材/spec.markdown', folder: '/ws/02-素材' },
];

describe('breadcrumb helpers', () => {
  it('strips .md and .markdown extensions case-insensitively', () => {
    expect(stripMarkdownExt('工作流规范.md')).toBe('工作流规范');
    expect(stripMarkdownExt('README.MARKDOWN')).toBe('README');
    expect(stripMarkdownExt('plain.txt')).toBe('plain.txt');
  });

  it('builds segments for workspace root and nested files', () => {
    const rootDoc = buildBreadcrumbSegments(
      { path: '/ws/README.md', name: 'README.md', folder: '/ws' },
      '/ws',
      { '/ws': '工作区' }
    );
    expect(rootDoc).toEqual({
      folders: [{ label: '工作区', relPrefix: '' }],
      docLabel: 'README',
      parentRelPrefix: '',
    });

    const nestedDoc = buildBreadcrumbSegments(
      { path: '/ws/01-选题/剧名A/b-note.md', name: 'b-note.md', folder: '/ws/01-选题/剧名A' },
      '/ws/',
      {}
    );
    expect(nestedDoc).toEqual({
      folders: [
        { label: 'ws', relPrefix: '' },
        { label: '01-选题', relPrefix: '01-选题' },
        { label: '剧名A', relPrefix: '01-选题/剧名A' },
      ],
      docLabel: 'b-note',
      parentRelPrefix: '01-选题/剧名A',
    });
  });

  it('handles Windows backslashes, outside-workspace files, and unsaved drafts', () => {
    const winDoc = buildBreadcrumbSegments(
      { path: 'C:\\vault\\sub\\doc.md', name: 'doc.md', folder: 'C:\\vault\\sub' },
      'C:\\vault',
      { 'C:\\vault': 'Vault' }
    );
    expect(winDoc).toEqual({
      folders: [
        { label: 'Vault', relPrefix: '' },
        { label: 'sub', relPrefix: 'sub' },
      ],
      docLabel: 'doc',
      parentRelPrefix: 'sub',
    });

    const outside = buildBreadcrumbSegments(
      { path: '/other/dir/solo.md', name: 'solo.md', folder: '/other/dir' },
      '/ws',
      { '/other/dir': '外部目录' }
    );
    expect(outside).toEqual({
      folders: [{ label: '外部目录', relPrefix: null }],
      docLabel: 'solo',
      parentRelPrefix: null,
    });

    const draft = buildBreadcrumbSegments({ path: null, name: '未命名.md', folder: '' }, '/ws', {});
    expect(draft).toEqual({
      folders: [{ label: '本地草稿', relPrefix: null }],
      docLabel: '未命名',
      parentRelPrefix: null,
    });

    const unixRoot = buildBreadcrumbSegments(
      { path: '/notes/a.md', name: 'a.md', folder: '/notes' },
      '/',
      {}
    );
    expect(unixRoot).toEqual({
      folders: [
        { label: '/', relPrefix: '' },
        { label: 'notes', relPrefix: 'notes' },
      ],
      docLabel: 'a',
      parentRelPrefix: 'notes',
    });

    const winCase = buildBreadcrumbSegments(
      { path: 'c:\\Vault\\sub\\doc.md', name: 'doc.md', folder: 'c:\\Vault\\sub' },
      'C:\\vault',
      { 'C:\\vault': 'Vault' }
    );
    expect(winCase.folders[0].label).toBe('Vault');
    expect(winCase.parentRelPrefix).toBe('sub');
  });

  it('lists and sorts files under a prefix with direct children first', () => {
    expect(listFilesUnderPrefix(SAMPLE_FILES, null)).toEqual([]);

    const underTopic = listFilesUnderPrefix(SAMPLE_FILES, '01-选题');
    expect(underTopic.map((x) => ({ rel: x.file.relPath, subDir: x.subDir }))).toEqual([
      { rel: '01-选题/a-note.md', subDir: '' },
      { rel: '01-选题/剧名A/b-note.md', subDir: '剧名A' },
    ]);

    const underRoot = listFilesUnderPrefix(SAMPLE_FILES, '');
    expect(underRoot[0].file.relPath).toBe('README.md');
    expect(underRoot).toHaveLength(4);
  });
});
