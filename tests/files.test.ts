import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const files = require('../desktop/files.cjs');

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'apollo-md-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('desktop/files.cjs', () => {
  it('validates document names and rejects unsafe names', () => {
    expect(files.validName('note')).toBe('note.md');
    expect(files.validName('guide.markdown')).toBe('guide.markdown');
    expect(() => files.validName('../escape.md')).toThrow();
    expect(() => files.validName('bad:name.md')).toThrow();
    expect(() => files.validName('CON.md')).toThrow();
    expect(() => files.validName('trailing ')).toThrow();
  });

  it('creates, reads, and atomically saves documents while preserving CRLF and BOM', async () => {
    const dir = await makeTempDir();
    const created = await files.createDocument(dir, 'draft', '# Hello\nWorld');
    expect(created.name).toBe('draft.md');
    expect(created.text).toBe('# Hello\nWorld');

    // Exclusive creation prevents overwriting an existing document
    await expect(files.createDocument(dir, 'draft.md', 'overwrite')).rejects.toMatchObject({ code: 'EXISTS' });

    // Simulate external CRLF + UTF-8 BOM file
    const crlfPath = path.join(dir, 'crlf.md');
    await fs.writeFile(crlfPath, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('a\r\nb\r\n')]));

    const loaded = await files.readDocument(crlfPath);
    expect(loaded.bom).toBe(true);
    expect(loaded.eol).toBe('\r\n');
    expect(loaded.text).toBe('a\nb\n');

    const saved = await files.saveDocument({
      path: crlfPath,
      text: 'x\ny\n',
      revision: loaded.revision,
      eol: loaded.eol,
      bom: loaded.bom,
    });
    const rawSaved = await fs.readFile(crlfPath);
    expect(rawSaved.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(rawSaved.subarray(3).toString('utf8')).toBe('x\r\ny\r\n');

    // Stale revision must throw CONFLICT
    await expect(
      files.saveDocument({
        path: crlfPath,
        text: 'stale',
        revision: loaded.revision,
        eol: saved.eol,
        bom: saved.bom,
      })
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('imports Uint8Array images with content-hash deduplication and performs two-phase move', async () => {
    const srcDir = await makeTempDir();
    const destDir = await makeTempDir();

    const doc = await files.createDocument(srcDir, 'post.md', 'initial');
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    const rel1 = await files.importImage(srcDir, { name: 'shot.png', bytes: pngBytes });
    const rel2 = await files.importImage(srcDir, { name: 'dup.png', bytes: Buffer.from(pngBytes) });
    expect(rel1).toBe(rel2);
    expect(rel1).toMatch(/^assets\/[a-f0-9]{64}\.png$/);

    const moved = await files.transferDocument({
      path: doc.path,
      text: `![demo](${rel1})`,
      revision: doc.revision,
      destination: destDir,
      name: 'moved.md',
      move: true,
      allowedImageRoots: [doc.folder],
    });

    expect(moved.path).toBe(path.join(await fs.realpath(destDir), 'moved.md'));
    expect(moved.text).toContain(rel1);
    await expect(fs.access(doc.path)).rejects.toThrow();
    await expect(fs.access(path.join(destDir, rel1))).resolves.toBeUndefined();
  });

  it('creates subfolders, renames documents, and builds recursive tree', async () => {
    const dir = await makeTempDir();
    const sub = await files.createSubfolder(dir, 'notes');
    const created = await files.createDocument(sub.path, 'alpha', '# Alpha');
    const renamed = await files.renameDocument(created.path, 'beta.md');
    expect(renamed.name).toBe('beta.md');

    const treeRes = await files.listTree(dir);
    expect(treeRes.flatFiles.map((f: { relPath: string }) => f.relPath)).toEqual(['notes/beta.md']);
  });

  it('supports custom imageFolder presets and sanitizes unsafe folder names to assets', async () => {
    const dir = await makeTempDir();
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 5, 6, 7, 8]);

    const custom = await files.importImage(dir, { name: 'a.png', bytes: pngBytes }, 'images');
    expect(custom).toMatch(/^images\/[a-f0-9]{64}\.png$/);
    await expect(fs.access(path.join(dir, custom))).resolves.toBeUndefined();

    const hidden = await files.importImage(dir, { name: 'b.png', bytes: pngBytes }, '.assets');
    expect(hidden).toMatch(/^\.assets\/[a-f0-9]{64}\.png$/);
    await expect(fs.access(path.join(dir, hidden))).resolves.toBeUndefined();

    for (const unsafe of ['../escape', 'C:\\evil', '.', '..', 'CON']) {
      const fallback = await files.importImage(dir, { name: 'c.png', bytes: pngBytes }, unsafe);
      expect(fallback).toMatch(/^assets\/[a-f0-9]{64}\.png$/);
      const resolved = path.resolve(dir, fallback);
      expect(resolved.startsWith(path.resolve(dir, 'assets') + path.sep)).toBe(true);
    }
  });

  it('supports case-only rename on case-insensitive filesystems', async () => {
    const dir = await makeTempDir();
    const created = await files.createDocument(dir, 'readme.md', '# Case Test');
    const renamed = await files.renameDocument(created.path, 'README.md');
    expect(renamed.name).toBe('README.md');
    expect(path.basename(renamed.path)).toBe('README.md');
  });

  it('rejects UNC paths, malformed file URLs, and symlink escapes in image and tree operations', async () => {
    const rootDir = await makeTempDir();
    const outsideDir = await makeTempDir();

    expect(files.resolveImage(rootDir, '\\\\attacker.example\\share\\shot.png')).toBeNull();
    expect(files.resolveImage(rootDir, '//attacker.example/share/shot.png')).toBeNull();
    expect(files.resolveImage(rootDir, 'file://invalid-url/%zz')).toBeNull();

    const outsidePng = path.join(outsideDir, 'secret.png');
    await fs.writeFile(outsidePng, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    await fs.symlink(outsidePng, path.join(rootDir, 'escape.png'));
    await fs.symlink(outsideDir, path.join(rootDir, 'linked-dir'));
    await fs.writeFile(path.join(outsideDir, 'secret.md'), '# Secret');

    const treeRes = await files.listTree(rootDir);
    expect(treeRes.flatFiles).toEqual([]);

    await expect(
      files.transferDocument({
        path: path.join(rootDir, 'doc.md'),
        text: '![leak](escape.png)',
        revision: 'rev',
        destination: outsideDir,
        name: 'out.md',
        move: false,
        allowedImageRoots: [await fs.realpath(rootDir)],
      })
    ).rejects.toMatchObject({ code: 'PERMISSION' });
  });

  it('prevents prepareExportTarget from overwriting source markdown documents', async () => {
    const dir = await makeTempDir();
    const doc = await files.createDocument(dir, 'source.md', '# Source');
    await expect(
      files.prepareExportTarget(doc.path, { protectedPaths: [doc.path] })
    ).rejects.toMatchObject({ code: 'SOURCE' });
  });
});
