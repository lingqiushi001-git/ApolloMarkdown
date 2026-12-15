const { app, BrowserWindow, ipcMain, dialog, Menu, shell, protocol, net } = require('electron');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { makeWord, renderExport, printHTML } = require('./exports.cjs');
const files = require('./files.cjs');
const { createStore } = require('./store.cjs');
const { resolveDocumentLink } = require('./links.cjs');
const { createDisplayNameService } = require('./display-names.cjs');

const folderNames = createDisplayNameService();
app.setPath('userData', process.env.A_MARKDOWN_DATA || path.join(app.getPath('appData'), 'A.Markdown'));

function launchDocuments(args, cwd) {
  if (!Array.isArray(args) || typeof cwd !== 'string' || !path.isAbsolute(cwd)) return [];
  return [
    ...new Set(
      args
        .filter((p) => typeof p === 'string' && !p.startsWith('-') && /\.(md|markdown)$/i.test(p))
        .map((p) => path.resolve(cwd, p))
    ),
  ];
}

const initialFiles = launchDocuments(process.argv.slice(1), process.cwd());
if (!app.requestSingleInstanceLock({ files: initialFiles })) {
  app.quit();
  return;
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: 'a-image', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let window,
  store,
  allowClose = false,
  pendingPaths = [],
  pendingFiles = [],
  rendererReady = false,
  focusPending = false,
  settings = {},
  watchTimer,
  boundsTimer,
  pickerActive = false,
  pickerGeneration = 0;

const roots = new Set();
const known = new Set();
const watchers = new Map();
const locks = new Map();
const searchCache = new Map();

const within = (base, file) => {
  const rel = path.relative(base, file);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
};

async function canonical(p) {
  if (typeof p !== 'string') throw files.problem('INPUT', '路径无效');
  return fs.realpath(p);
}

async function authorizeFolder(p, { isCurrent = () => true, onAuthorized, expectedReal } = {}) {
  const real = await canonical(p);
  if (!(await fs.stat(real)).isDirectory()) throw files.problem('TYPE', '请选择文件夹');
  if (
    expectedReal !== undefined &&
    (path.relative(expectedReal, real) !== '' || path.relative(expectedReal, await canonical(p)) !== '')
  ) {
    throw files.problem('CONFLICT', '文档所在目录已指向其他位置，请重新打开');
  }
  if (!isCurrent()) throw files.problem('PICKER_CANCELLED', '文件选择已取消，请重新选择');
  roots.add(real);
  onAuthorized?.();
  if (!watchers.has(real)) {
    try {
      const watcher = fsSync.watch(real, { recursive: process.platform === 'darwin' || process.platform === 'win32' }, () => {
        clearTimeout(watchTimer);
        watchTimer = setTimeout(() => {
          if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
            window.webContents.send('desktop-event', { type: 'changed', folder: real });
          }
        }, 400);
      });
      watcher.on('error', () => {});
      watchers.set(real, watcher);
    } catch {}
  }
  return real;
}

async function allowed(p, { exact = false } = {}) {
  const real = await canonical(p);
  if (!known.has(real) && (exact || ![...roots].some((r) => within(r, real)))) {
    throw files.problem('PERMISSION', '请通过系统选择器打开这个文件或文件夹');
  }
  return real;
}

async function openDocument(p) {
  const real = await allowed(p);
  const doc = await files.readDocument(real);
  known.add(real);
  return doc;
}

function serial(key, fn) {
  const next = (locks.get(key) || Promise.resolve()).then(fn, fn);
  locks.set(key, next.catch(() => {}));
  return next;
}

const dataDir = () => path.join(app.getPath('userData'), 'draft-assets');
const draftsDir = () => path.join(app.getPath('userData'), 'drafts-v2');

function draftFolder(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(id)) {
    throw files.problem('INPUT', '草稿标识无效');
  }
  return path.join(dataDir(), id);
}

function draftFile(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(id)) {
    throw files.problem('INPUT', '草稿标识无效');
  }
  return path.join(draftsDir(), id + '.json');
}

async function loadAllDrafts() {
  const map = new Map();
  // Legacy drafts.json
  const legacy = await store.get('drafts', []);
  if (Array.isArray(legacy)) {
    for (const d of legacy) {
      if (d?.id) map.set(d.id, d);
    }
  }
  // Per-document drafts-v2
  try {
    const entries = await fs.readdir(draftsDir(), { withFileTypes: true });
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith('.json')) continue;
      try {
        const d = JSON.parse(await fs.readFile(path.join(draftsDir(), e.name), 'utf8'));
        if (d?.id) map.set(d.id, d);
      } catch {}
    }
  } catch {}
  return [...map.values()];
}

function unavailableSource(error) {
  return ['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code);
}

async function transferSource(p, { move = false } = {}) {
  if (!p) return { source: null, unavailable: false };
  try {
    const real = await allowed(p, { exact: true });
    if (path.relative(p, real) !== '') throw files.problem('CONFLICT', '原文档路径指向了其他位置，请重新打开');
    if (!(await fs.stat(real)).isFile()) throw files.problem('TYPE', '原文档不再是普通文件');
    return { source: real, unavailable: false };
  } catch (error) {
    if (move || !unavailableSource(error)) throw error;
    if (typeof p !== 'string' || !path.isAbsolute(p) || path.resolve(p) !== p || !known.has(p) || !/\.(md|markdown)$/i.test(p)) {
      throw files.problem('PERMISSION', '只能另存已打开文档或已恢复草稿的内容');
    }
    try {
      if ((await fs.lstat(p)).isSymbolicLink()) throw files.problem('CONFLICT', '原文档目标已发生变化，请重新打开');
    } catch (check) {
      if (!unavailableSource(check)) throw check;
    }
    return { source: p, unavailable: true };
  }
}

async function transferImageSource(source, id) {
  const imageRoots = await files.stableImageRoots([...roots]);
  let sourceBase = source;
  if (!source && id) {
    const base = draftFolder(id);
    sourceBase = path.join(base, 'draft.md');
    try {
      const real = await canonical(base);
      const data = await canonical(dataDir());
      if (!within(data, real) || path.relative(path.join(data, id), real) !== '') {
        throw files.problem('PERMISSION', '草稿图片目录指向了其他位置');
      }
      sourceBase = path.join(real, 'draft.md');
      imageRoots.push(real);
    } catch (error) {
      if (!unavailableSource(error)) throw error;
    }
  }
  return { sourceBase, imageRoots };
}

async function chooseFolder(defaultPath) {
  const result = await dialog.showOpenDialog(window, {
    title: '选择工作区文件夹',
    buttonLabel: '打开工作区',
    defaultPath: defaultPath || settings.lastFolder || app.getPath('documents'),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled) return null;
  return authorizeFolder(result.filePaths[0]);
}

function receivingFiles() {
  return !allowClose && (!window || (!window.isDestroyed() && !window.webContents.isDestroyed()));
}

function focusPrimary() {
  if (!receivingFiles()) return;
  if (!window) {
    focusPending = true;
    return;
  }
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  focusPending = false;
}

async function ingestFile(p) {
  if (!receivingFiles()) return;
  try {
    const doc = await files.readDocument(p);
    if (!receivingFiles()) return;
    await authorizeFolder(doc.folder, {
      isCurrent: receivingFiles,
      onAuthorized: () => known.add(doc.path),
      expectedReal: doc.folder,
    });
    if (!receivingFiles()) return;
    if (!rendererReady || !window) pendingFiles.push(doc);
    else window.webContents.send('desktop-event', { type: 'open', doc });
  } catch (error) {
    if (receivingFiles()) dialog.showErrorBox('无法打开文档', error.message);
  }
}

async function selectEntry(p, isCurrent = () => true) {
  const real = await canonical(p);
  const stat = await fs.stat(real);
  if (!isCurrent()) throw files.problem('PICKER_CANCELLED', '文件选择已取消，请重新选择');
  if (stat.isDirectory()) return { kind: 'folder', folder: await authorizeFolder(real, { isCurrent }) };
  const doc = await files.readDocument(real);
  await authorizeFolder(path.dirname(real), { isCurrent, onAuthorized: () => known.add(real) });
  return doc;
}

async function saveExisting(arg, expectedTarget) {
  const requested = arg.path;
  if (typeof requested !== 'string' || !path.isAbsolute(requested)) throw files.problem('INPUT', '保存路径无效');
  const validate = async () => {
    try {
      return (await transferSource(requested, { move: true })).source;
    } catch (error) {
      if (known.has(requested) && ['PERMISSION', 'ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) {
        throw files.problem('CONFLICT', '文档原路径已变化，请重新打开或另存副本。');
      }
      throw error;
    }
  };
  const source = await validate();
  const target = expectedTarget || (await files.prepareSaveTarget(source));
  return serial(source, async () => {
    if ((await validate()) !== source) throw files.problem('CONFLICT', '文档原路径已变化，请重新打开或另存副本。');
    return files.saveDocument({ ...arg, path: source, expectedTarget: target });
  });
}

const WIKI_SKIP_DIRS = new Set(['node_modules', '.git', '.svn', '.hg', '.idea', '.vscode', 'dist', 'build', 'release', 'assets']);

const handlers = {
  async bootstrap() {
    const initialSettings = await store.get('settings', {});
    settings = initialSettings;
    const toAuthorize = [
      ...(initialSettings.pins || []),
      ...(initialSettings.recentFolders || []),
      ...(initialSettings.lastFolder ? [initialSettings.lastFolder] : []),
    ];
    for (const p of [...new Set(toAuthorize)]) {
      try {
        await authorizeFolder(p);
      } catch {}
    }
    const drafts = await loadAllDrafts();
    const pending = [...pendingFiles];
    rendererReady = true;
    return { settings: initialSettings, drafts, pending, platform: process.platform };
  },

  async chooseFolder(arg) {
    return chooseFolder(arg?.folder);
  },

  async openFileDialog({ folder } = {}) {
    let initial = settings.lastFolder || app.getPath('documents');
    if (folder) {
      try {
        initial = await allowed(folder);
      } catch {}
    }
    const r = await dialog.showOpenDialog(window, {
      title: '打开 Markdown 文档',
      buttonLabel: '打开',
      defaultPath: initial,
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }],
    });
    if (r.canceled || !r.filePaths.length) return [];
    const docs = [];
    for (const fp of r.filePaths) {
      try {
        const real = await canonical(fp);
        const doc = await files.readDocument(real);
        await authorizeFolder(path.dirname(real), { onAuthorized: () => known.add(real) });
        docs.push(doc);
      } catch {}
    }
    return docs;
  },

  async listFolder({ folder }) {
    return files.listFolder(await allowed(folder));
  },

  async listTree({ folder }) {
    return files.listTree(await allowed(folder));
  },

  async statDocument({ path: p }) {
    const real = await allowed(p, { exact: true });
    return files.statDocument(real);
  },

  async openDialog({ folder } = {}) {
    const session = ++pickerGeneration;
    pickerActive = false;
    let initial = settings.lastFolder || app.getPath('documents');
    if (folder) {
      try {
        initial = await allowed(folder);
      } catch {
        initial = app.getPath('documents');
      }
    }
    if (session !== pickerGeneration) return null;
    if (process.platform !== 'darwin') {
      pickerActive = session;
      return { kind: 'picker', folder: initial, session };
    }
    try {
      const r = await dialog.showOpenDialog(window, {
        title: '打开文档或文件夹',
        buttonLabel: '打开',
        defaultPath: initial,
        properties: ['openFile', 'openDirectory'],
        filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }],
      });
      if (r.canceled || session !== pickerGeneration) return null;
      const selected = await selectEntry(r.filePaths[0], () => session === pickerGeneration);
      return session === pickerGeneration ? selected : null;
    } catch (error) {
      if (session === pickerGeneration) throw error;
      return null;
    }
  },

  async browse({ folder, fallback = false, session }) {
    if (!pickerActive || session !== pickerActive) throw files.problem('PERMISSION', '请先打开文件选择框');
    let real;
    try {
      real = await canonical(folder || app.getPath('documents'));
    } catch (error) {
      if (!fallback) throw error;
      real = await canonical(app.getPath('documents'));
    }
    if (!(await fs.stat(real)).isDirectory()) throw files.problem('TYPE', '不是文件夹');
    const items = await fs.readdir(real, { withFileTypes: true });
    const entries = items
      .filter((e) => !e.name.startsWith('.') && (e.isDirectory() || (e.isFile() && /\.(md|markdown)$/i.test(e.name))))
      .map((e) => ({ name: e.name, path: path.join(real, e.name), directory: e.isDirectory() }));
    const labels = await folderNames.get([real, ...entries.filter((e) => e.directory).map((e) => e.path)]);
    if (session !== pickerActive) throw files.problem('PICKER_CANCELLED', '文件选择已取消，请重新选择');
    return {
      folder: real,
      parent: path.dirname(real),
      displayName: labels[real],
      entries: entries
        .map((e) => ({ ...e, displayName: e.directory ? labels[e.path] : e.name }))
        .sort((a, b) => Number(b.directory) - Number(a.directory) || (a.displayName || a.name).localeCompare(b.displayName || b.name)),
    };
  },

  async folderLabels({ paths }) {
    if (!Array.isArray(paths) || paths.length > 1000 || paths.some((p) => typeof p !== 'string')) {
      throw files.problem('INPUT', '文件夹路径无效');
    }
    const granted = [];
    for (const p of [...new Set(paths)]) {
      try {
        const real = await allowed(p);
        if ((await fs.stat(real)).isDirectory()) granted.push([p, real]);
      } catch {}
    }
    const labels = await folderNames.get(granted.map(([, real]) => real));
    return Object.fromEntries(granted.map(([original, real]) => [original, labels[real]]));
  },

  async selectEntry({ path: p, session }) {
    const isCurrent = () => !!pickerActive && session === pickerActive;
    if (!isCurrent()) throw files.problem('PERMISSION', '请先打开文件选择框');
    const selected = await selectEntry(p, isCurrent);
    if (!isCurrent()) throw files.problem('PICKER_CANCELLED', '文件选择已取消，请重新选择');
    pickerActive = false;
    return selected;
  },

  async cancelPicker({ session } = {}) {
    if (!pickerActive || session !== pickerActive) return false;
    pickerActive = false;
    ++pickerGeneration;
    return true;
  },

  async imageData({ path: p, id, src }) {
    const base = p ? path.dirname(await allowed(p, { exact: true })) : draftFolder(id);
    const image = files.resolveImage(base, src);
    if (!image || !within(base, image) || !/\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(image)) {
      throw files.problem('PERMISSION', '图片不在文档文件夹内');
    }
    const real = await canonical(image);
    if (!within(base, real)) throw files.problem('PERMISSION', '图片超出文档文件夹');
    const bytes = await fs.readFile(real);
    if (bytes.length > 30 * 1024 * 1024) throw files.problem('SIZE', '图片超过 30 MB');
    const ext = path.extname(real).slice(1).toLowerCase();
    const type = { svg: 'svg+xml', jpg: 'jpeg' }[ext] || ext;
    return 'data:image/' + type + ';base64,' + bytes.toString('base64');
  },

  async export({ format, path: source, name, html, blocks }) {
    const types = { pdf: ['PDF', 'pdf'], word: ['Word', 'docx'], html: ['HTML', 'html'], png: ['PNG', 'png'] };
    if (!Object.hasOwn(types, format) || typeof html !== 'string' || html.length > 64 * 1024 * 1024) {
      throw files.problem('INPUT', '导出参数无效');
    }
    if (source) source = await allowed(source, { exact: true });
    const [label, extension] = types[format];
    const r = await dialog.showSaveDialog(window, {
      title: '导出 ' + label,
      defaultPath: path.join(
        source ? path.dirname(source) : app.getPath('documents'),
        (name || '文档').replace(/\.(md|markdown)$/i, '') + '.' + extension
      ),
      filters: [{ name: label, extensions: [extension] }],
    });
    if (r.canceled) return null;
    const target = await files.prepareExportTarget(r.filePath, { protectedPaths: [source, ...known].filter(Boolean) });
    const bytes =
      format === 'html'
        ? Buffer.from(html)
        : format === 'word'
          ? await makeWord(blocks)
          : await renderExport({ BrowserWindow, html, format });
    return files.writeExport(target, bytes);
  },

  async resolveLink({ source, href }) {
    source = await allowed(source, { exact: true });
    const target = await allowed(resolveDocumentLink(source, href));
    if (!/\.(md|markdown)$/i.test(target) || !(await fs.stat(target)).isFile()) {
      throw files.problem('TYPE', '链接目标不是 Markdown 文档');
    }
    return target;
  },

  /**
   * Resolve a [[WikiLink]] target name to an absolute file path.
   * Search order:
   *   1. Exact filename match (with or without .md extension) in the current workspace
   *   2. Case-insensitive match
   * Returns null when nothing is found.
   */
  async resolveWikiLink({ target, folder, source }) {
    if (!target || typeof target !== 'string') return null;
    const name = target.trim();
    const segments = name.split('/');
    if (
      !name ||
      name.includes('\0') ||
      name.includes('\\') ||
      segments.some((s) => !s || s === '.' || s === '..')
    ) {
      return null;
    }
    const withExt = /\.(md|markdown)$/i.test(name) ? name : name + '.md';
    const nested = segments.length > 1;

    // Build authorized search roots: source file's directory first, then workspace folder
    const searchRoots = [];
    if (source && typeof source === 'string') {
      try {
        const realSource = await allowed(source, { exact: true });
        const srcDir = path.dirname(realSource);
        if ([...roots].some((r) => within(r, srcDir))) {
          searchRoots.push(srcDir);
        }
      } catch {}
    }
    if (folder && typeof folder === 'string') {
      try {
        const realFolder = await allowed(folder);
        if ((await fs.stat(realFolder)).isDirectory() && !searchRoots.includes(realFolder)) {
          searchRoots.push(realFolder);
        }
      } catch {}
    }
    if (searchRoots.length === 0) return null;

    // Nested targets like [[sub/Doc]] resolve as a path relative to each search root
    if (nested) {
      for (const root of searchRoots) {
        const candidate = path.resolve(root, withExt);
        if (!within(root, candidate)) continue;
        try {
          if (!(await fs.stat(candidate)).isFile()) continue;
          return await allowed(candidate);
        } catch {}
      }
      return null;
    }

    // Bounded recursive file search helper (max depth 5, skips hidden & vendor dirs)
    async function findInDir(dir, depth = 0) {
      if (depth > 5) return null;
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return null;
      }
      // Check files in this directory first (exact, then case-insensitive)
      const filesInDir = entries.filter((e) => e.isFile());
      const exact = filesInDir.find((e) => e.name === withExt);
      if (exact) return path.join(dir, exact.name);
      const ci = filesInDir.find((e) => e.name.toLowerCase() === withExt.toLowerCase());
      if (ci) return path.join(dir, ci.name);
      if (depth >= 5) return null;
      // Recurse into authorized subdirectories
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.') && !WIKI_SKIP_DIRS.has(entry.name)) {
          const found = await findInDir(path.join(dir, entry.name), depth + 1);
          if (found) return found;
        }
      }
      return null;
    }

    for (const root of searchRoots) {
      const found = await findInDir(root);
      if (found) {
        try {
          return await allowed(found);
        } catch {
          return null;
        }
      }
    }
    return null;
  },

  async open({ path: p }) {
    return openDocument(p);
  },

  async save(arg) {
    return saveExisting(arg);
  },

  async new({ folder, name }) {
    const result = await files.createDocument(await allowed(folder), name);
    known.add(result.path);
    return result;
  },

  async createFolder({ folder, name }) {
    return files.createSubfolder(await allowed(folder), name);
  },

  async rename({ path: p, name }) {
    const source = await allowed(p, { exact: true });
    const result = await serial(source, () => files.renameDocument(source, name));
    known.delete(source);
    known.add(result.path);
    return result;
  },

  async transfer(arg) {
    const { source, unavailable } = await transferSource(arg.path, { move: !!arg.move });
    const saveTarget = !arg.move && source && !unavailable ? await files.prepareSaveTarget(source) : null;
    const { sourceBase, imageRoots } = await transferImageSource(source, arg.id);
    let target;
    if (arg.move) {
      const folder = await chooseFolder();
      if (!folder) return null;
      target = path.join(folder, path.basename(source));
    } else {
      const r = await dialog.showSaveDialog(window, {
        defaultPath: arg.path || path.join(settings.lastFolder || app.getPath('documents'), arg.name || '未命名.md'),
        filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }],
      });
      if (r.canceled) return null;
      const name = files.validName(path.basename(r.filePath));
      target = path.join(path.dirname(r.filePath), name);
    }
    if (source === target && !unavailable) {
      if (arg.move) return null;
      return saveExisting({ ...arg, path: source }, saveTarget);
    }
    if (!arg.move) await authorizeFolder(path.dirname(target));
    const result = await serial(source || target, () =>
      files.transferDocument({
        ...arg,
        path: sourceBase,
        allowedImageRoots: imageRoots,
        destination: path.dirname(target),
        name: path.basename(target),
        move: !!arg.move,
        recoveryCopy: unavailable,
        fixedSourceBase: true,
        imageFolder: settings.imageFolder,
      })
    );
    known.add(result.path);
    if (arg.move) known.delete(source);
    return result;
  },

  async trash({ path: p }) {
    if (!p) throw files.problem('INPUT', '路径无效');
    const { source } = await transferSource(p, { move: true });
    await serial(source, async () => {
      await transferSource(source, { move: true });
      await shell.trashItem(source);
    });
    known.delete(source);
    return true;
  },

  async importImage(arg) {
    let folder;
    if (arg.path) {
      folder = path.dirname(await allowed(arg.path, { exact: true }));
    } else {
      folder = draftFolder(arg.id);
      await fs.mkdir(folder, { recursive: true });
    }
    const imageFolder = typeof settings.imageFolder === 'string' && settings.imageFolder.trim()
      ? settings.imageFolder.trim()
      : 'assets';
    return files.importImage(folder, arg, imageFolder);
  },

  async pickImage() {
    const r = await dialog.showOpenDialog(window, {
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp'] }],
    });
    if (r.canceled) return null;
    const p = r.filePaths[0];
    const stat = await fs.stat(p);
    if (!stat.isFile()) throw files.problem('TYPE', '请选择普通图片文件');
    if (stat.size > 30 * 1024 * 1024) throw files.problem('SIZE', '单张图片不能超过 30 MB');
    const bytes = await fs.readFile(p);
    if (bytes.length > 30 * 1024 * 1024) throw files.problem('SIZE', '单张图片不能超过 30 MB');
    return { name: path.basename(p), bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
  },

  async search({ folder, query, recursive = true }) {
    if (typeof query !== 'string' || !query.trim()) return [];
    folder = await allowed(folder);
    const collect = async (dir, depth = 0) => {
      const items = await fs.readdir(dir, { withFileTypes: true });
      const found = items
        .filter((d) => d.isFile() && /\.(md|markdown)$/i.test(d.name))
        .map((d) => ({
          name: path.relative(folder, path.join(dir, d.name)).replace(/\\/g, '/'),
          path: path.join(dir, d.name),
        }));
      if (recursive && depth < 5) {
        for (const sub of items.filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules' && d.name !== 'assets')) {
          const subPath = path.join(dir, sub.name);
          try {
            const real = await canonical(subPath);
            if (within(folder, real)) found.push(...(await collect(real, depth + 1)));
          } catch {}
        }
      }
      return found;
    };
    const entries = (await collect(folder)).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true }));
    const needle = query.toLocaleLowerCase();
    const results = [];
    for (const entry of entries) {
      try {
        const stat = await fs.stat(entry.path);
        const cached = searchCache.get(entry.path);
        let text, lower;
        if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
          text = cached.text;
          lower = cached.lower;
        } else {
          text = (await files.readDocument(entry.path)).text;
          lower = text.toLocaleLowerCase();
          if (searchCache.size > 500) searchCache.delete(searchCache.keys().next().value);
          searchCache.set(entry.path, { mtimeMs: stat.mtimeMs, size: stat.size, text, lower });
        }
        let from = 0;
        let matches = 0;
        while (from < lower.length && matches < 5 && results.length < 200) {
          const index = lower.indexOf(needle, from);
          if (index < 0) break;
          results.push({
            ...entry,
            index,
            line: text.slice(0, index).split('\n').length,
            snippet: text.slice(Math.max(0, index - 35), index + 100).replace(/\n/g, ' '),
          });
          from = index + Math.max(1, needle.length);
          matches++;
        }
      } catch (e) {
        results.push({ ...entry, error: e.message });
      }
    }
    return results;
  },

  async reveal({ path: p }) {
    if (typeof p !== 'string' || !path.isAbsolute(p)) throw files.problem('INPUT', '路径无效');
    const real = await allowed(p);
    shell.showItemInFolder?.(real);
    return true;
  },

  async windowState({ path: p, name, dirty } = {}) {
    if (!window || window.isDestroyed()) return false;
    const title = name ? `${name} — ApolloMarkdown` : 'ApolloMarkdown';
    window.setTitle?.(title);
    if (process.platform === 'darwin') {
      let represented = '';
      if (typeof p === 'string' && path.isAbsolute(p)) {
        try {
          represented = await allowed(p, { exact: true });
        } catch {}
      }
      window.setRepresentedFilename?.(represented);
      window.setDocumentEdited?.(!!dirty);
    }
    return true;
  },

  async dropEntries({ paths }) {
    if (!Array.isArray(paths) || !paths.length) return { folders: [], documents: [] };
    const folders = [];
    const documents = [];
    for (const raw of paths.slice(0, 50)) {
      if (typeof raw !== 'string' || !path.isAbsolute(raw)) continue;
      const real = await canonical(raw);
      const stat = await fs.stat(real);
      if (stat.isDirectory()) folders.push(await authorizeFolder(real, { isCurrent: receivingFiles }));
      else if (stat.isFile() && /\.(md|markdown)$/i.test(real)) {
        const doc = await files.readDocument(real);
        await authorizeFolder(doc.folder, {
          isCurrent: receivingFiles,
          onAuthorized: () => known.add(doc.path),
          expectedReal: doc.folder,
        });
        documents.push(doc);
      }
    }
    return { folders, documents };
  },

  async print({ html }) {
    if (typeof html !== 'string' || html.length > 64 * 1024 * 1024) throw files.problem('INPUT', '打印内容无效');
    await printHTML({ BrowserWindow, parent: window, html });
    return true;
  },

  async settings(value) {
    settings = value;
    await store.set('settings', value);
    return true;
  },

  // Legacy bulk drafts sync (kept for close/clear)
  async drafts(value) {
    if (!Array.isArray(value)) throw files.problem('INPUT', '草稿格式错误');
    await store.set('drafts', []);
    await fs.mkdir(draftsDir(), { recursive: true });
    const keep = new Set(value.map((d) => d.id));
    try {
      const existing = await fs.readdir(draftsDir());
      for (const name of existing) {
        if (!name.endsWith('.json')) continue;
        const id = name.slice(0, -5);
        if (!keep.has(id)) await fs.unlink(path.join(draftsDir(), name)).catch(() => {});
      }
    } catch {}
    for (const d of value) {
      if (!d?.id) continue;
      const target = draftFile(d.id);
      const tmp = target + '.' + crypto.randomUUID() + '.tmp';
      await fs.writeFile(tmp, JSON.stringify(d), { mode: 0o600 });
      await fs.rename(tmp, target);
    }
    return true;
  },

  // Fast single-document draft write (no full-tabs serialization!)
  async saveDraft(draft) {
    if (!draft?.id) throw files.problem('INPUT', '草稿格式错误');
    return serial('draft:' + draft.id, async () => {
      await fs.mkdir(draftsDir(), { recursive: true });
      const target = draftFile(draft.id);
      const tmp = target + '.' + crypto.randomUUID() + '.tmp';
      await fs.writeFile(tmp, JSON.stringify(draft), { mode: 0o600 });
      await fs.rename(tmp, target);
      return true;
    });
  },

  async deleteDraft({ id }) {
    if (!id) return true;
    return serial('draft:' + id, async () => {
      await fs.unlink(draftFile(id)).catch(() => {});
      return true;
    });
  },

  async restoreDraft({ path: p }) {
    if (!p) return null;
    const drafts = await loadAllDrafts();
    if (typeof p !== 'string' || !path.isAbsolute(p) || path.resolve(p) !== p || !drafts.some((d) => d.path === p)) {
      throw files.problem('PERMISSION', '只能恢复已记录的草稿');
    }
    known.add(p);
    try {
      const real = await canonical(p);
      if (path.relative(p, real) !== '') throw files.problem('CONFLICT', '草稿原路径已指向其他位置，请通过打开操作重新授权');
      const fresh = await files.readDocument(real);
      if (path.relative(real, fresh.path) !== '') throw files.problem('CONFLICT', '草稿原文档位置发生变化');
      await authorizeFolder(path.dirname(real));
      return fresh;
    } catch (error) {
      if (!unavailableSource(error)) throw error;
      try {
        if ((await fs.lstat(p)).isSymbolicLink()) throw files.problem('CONFLICT', '草稿原目标已发生变化，请重新打开');
      } catch (check) {
        if (!unavailableSource(check)) throw check;
      }
      return { path: p, unavailable: true, missing: ['ENOENT', 'ENOTDIR'].includes(error.code) };
    }
  },

  async confirm({ title, message, buttons = ['取消', '确认'], defaultId = 0 }) {
    return (
      await dialog.showMessageBox(window, {
        type: 'question',
        title,
        message,
        buttons,
        defaultId,
        cancelId: 0,
        noLink: true,
      })
    ).response;
  },

  async external({ url }) {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw files.problem('URL', '仅允许打开 HTTP(S) 链接');
    await shell.openExternal(parsed.href);
    return true;
  },

  async close() {
    allowClose = true;
    try {
      window.close();
      return true;
    } catch (error) {
      allowClose = false;
      throw error;
    }
  },
};

app.on('open-file', (e, p) => {
  e.preventDefault();
  if (app.isReady()) ingestFile(p);
  else pendingPaths.push(p);
});

app.on('second-instance', async (_event, argv, cwd, additional) => {
  const explicit =
    additional && typeof additional === 'object' && Array.isArray(additional.files)
      ? additional.files.filter((p) => typeof p === 'string' && path.isAbsolute(p) && /\.(md|markdown)$/i.test(p))
      : null;
  const incoming = explicit || launchDocuments(Array.isArray(argv) ? argv.slice(1) : [], cwd);
  for (const file of incoming) await ingestFile(file);
  focusPrimary();
});

app.whenReady().then(async () => {
  store = createStore(app.getPath('userData'));

  protocol.handle('app', async (request) => {
    const u = new URL(request.url);
    const base = path.join(__dirname, '../dist');
    const file = path.resolve(base, '.' + decodeURIComponent(u.pathname));
    if (u.host !== 'bundle' || !within(base, file)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).href);
  });

  protocol.handle('a-image', async (request) => {
    try {
      const u = new URL(request.url);
      const doc = u.searchParams.get('doc');
      const src = u.searchParams.get('src');
      const id = u.searchParams.get('draft');
      let base;
      if (doc) base = path.dirname(await allowed(doc, { exact: true }));
      else base = draftFolder(id);
      const image = files.resolveImage(base, src);
      if (!image || !within(base, image) || !/\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(image)) {
        return new Response('Forbidden', { status: 403 });
      }
      const real = await canonical(image);
      if (!within(base, real)) return new Response('Forbidden', { status: 403 });
      return net.fetch(pathToFileURL(real).href);
    } catch {
      return new Response('Image missing', { status: 404 });
    }
  });

  const savedWindow = await store.get('window', null);
  const bounds =
    savedWindow && Number.isFinite(savedWindow.width) && Number.isFinite(savedWindow.height)
      ? {
          width: Math.max(820, savedWindow.width),
          height: Math.max(560, savedWindow.height),
          ...(Number.isFinite(savedWindow.x) && Number.isFinite(savedWindow.y) ? { x: savedWindow.x, y: savedWindow.y } : {}),
        }
      : { width: 1320, height: 860 };

  window = new BrowserWindow({
    title: 'ApolloMarkdown',
    ...bounds,
    minWidth: 820,
    minHeight: 560,
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 13 } } : {}),
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  if (savedWindow?.maximized) window.maximize?.();

  const saveBounds = () => {
    if (!window || window.isDestroyed()) return;
    clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => {
      if (!window || window.isDestroyed() || window.isMinimized?.() || window.isFullScreen?.()) return;
      const b = window.getNormalBounds?.() || window.getBounds?.();
      if (b) store.set('window', { ...b, maximized: !!window.isMaximized?.() }).catch(() => {});
    }, 300);
  };
  window.on('resize', saveBounds);
  window.on('move', saveBounds);

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (e) => e.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  ipcMain.handle('desktop', async (event, method, arg) => {
    const validSender =
      event.sender === window.webContents &&
      (event.senderFrame.url.startsWith('app://bundle/') || (devUrl && event.senderFrame.url.startsWith(devUrl)));
    if (!validSender) return { ok: false, error: { code: 'PERMISSION', message: '无权限' } };
    try {
      if (!Object.hasOwn(handlers, method)) throw files.problem('METHOD', '不支持此操作');
      return { ok: true, value: await handlers[method](arg) };
    } catch (e) {
      return { ok: false, error: { code: e.code || 'ERROR', message: e.message } };
    }
  });

  window.on('close', (e) => {
    if (!allowClose) {
      e.preventDefault();
      window.webContents.send('desktop-event', { type: 'close-request' });
    }
  });

  const action = (name) => () => window.webContents.send('desktop-event', { type: 'action', name });

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === 'darwin'
        ? [
            {
              label: 'ApolloMarkdown',
              submenu: [
                { role: 'about' },
                { type: 'separator' },
                { label: '偏好设置…', accelerator: 'CmdOrCtrl+,', click: action('settings') },
                { type: 'separator' },
                { role: 'services' },
                { type: 'separator' },
                { role: 'hide' },
                { role: 'hideOthers' },
                { role: 'unhide' },
                { type: 'separator' },
                { role: 'quit' },
              ],
            },
          ]
        : []),
      {
        label: '文件',
        submenu: [
          { label: '打开文档…', accelerator: 'CmdOrCtrl+O', click: action('open-file') },
          { label: '切换工作区文件夹…', accelerator: 'CmdOrCtrl+Shift+O', click: action('choose-folder') },
          { label: '快速跳转文档…', accelerator: 'CmdOrCtrl+P', click: action('quick-open') },
          { type: 'separator' },
          { label: '新建文档', accelerator: 'CmdOrCtrl+N', click: action('new') },
          { label: '保存', accelerator: 'CmdOrCtrl+S', click: action('save') },
          { label: '另存为…', accelerator: 'CmdOrCtrl+Shift+S', click: action('saveas') },
          { type: 'separator' },
          {
            label: process.platform === 'darwin' ? '在访达中显示' : '在文件夹中显示',
            accelerator: 'CmdOrCtrl+Shift+R',
            click: action('reveal'),
          },
          { label: '打印…', accelerator: 'CmdOrCtrl+Shift+P', click: action('print') },
          { type: 'separator' },
          { label: '关闭文档', accelerator: 'CmdOrCtrl+W', click: action('close-tab') },
          ...(process.platform === 'darwin' ? [] : [{ role: 'quit' }]),
        ],
      },
      {
        label: '编辑',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
          { type: 'separator' },
          { label: '加粗', accelerator: 'CmdOrCtrl+B', click: action('format-bold') },
          { label: '斜体', accelerator: 'CmdOrCtrl+I', click: action('format-italic') },
          { label: '插入链接', accelerator: 'CmdOrCtrl+K', click: action('format-link') },
          { label: '代码块', accelerator: 'CmdOrCtrl+Shift+K', click: action('format-code') },
          { type: 'separator' },
          { label: '查找', accelerator: 'CmdOrCtrl+F', click: action('search') },
          { label: '全局检索', accelerator: 'CmdOrCtrl+Shift+F', click: action('search-global') },
        ],
      },
      {
        label: '视图',
        submenu: [
          { label: '阅读 / 编辑', accelerator: 'CmdOrCtrl+E', click: action('toggle-mode') },
          { label: '对照分屏', accelerator: 'CmdOrCtrl+Shift+E', click: action('split') },
          { type: 'separator' },
          { label: '侧边工作区', accelerator: 'CmdOrCtrl+\\', click: action('sidebar') },
          { label: '标题目录', accelerator: 'CmdOrCtrl+Shift+L', click: action('outline') },
          { label: '专注阅读模式', accelerator: 'CmdOrCtrl+Alt+Z', click: action('zen') },
          ...(process.platform !== 'darwin'
            ? [{ label: '偏好设置', accelerator: 'CmdOrCtrl+,', click: action('settings') }]
            : [{ type: 'separator' }]),
          { role: 'toggleDevTools' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { role: 'togglefullscreen' },
        ],
      },
      ...(process.platform === 'darwin' ? [{ label: '窗口', role: 'windowMenu' }] : []),
    ])
  );

  for (const file of [...pendingPaths.splice(0), ...initialFiles]) await ingestFile(file);
  await window.loadURL(devUrl || 'app://bundle/index.html');
  window.show();
  if (focusPending) focusPrimary();
  app.on('activate', () => window && !window.isDestroyed() && window.show());
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  clearTimeout(watchTimer);
  if (typeof boundsTimer !== 'undefined') clearTimeout(boundsTimer);
  for (const w of watchers.values()) w.close();
});
