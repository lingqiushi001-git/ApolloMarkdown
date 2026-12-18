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
  boundsTimer;

const pathKey = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
const samePath = (a, b) =>
  typeof a === 'string' && typeof b === 'string' && pathKey(path.resolve(a)) === pathKey(path.resolve(b));

const roots = new Map();
const known = new Map();
const fileImageBases = new Map();
const initialDraftPaths = new Set();
const watchers = new Map();
const watchTimers = new Map();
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

function authorizeFile(realFile, realDir) {
  known.set(pathKey(realFile), realFile);
  if (realDir) fileImageBases.set(pathKey(realDir), realDir);
}

async function authorizeFolder(p, { isCurrent = () => true, onAuthorized, expectedReal } = {}) {
  const real = await canonical(p);
  if (!(await fs.stat(real)).isDirectory()) throw files.problem('TYPE', '请选择文件夹');
  if (
    expectedReal !== undefined &&
    (!samePath(expectedReal, real) || !samePath(expectedReal, await canonical(p)))
  ) {
    throw files.problem('CONFLICT', '文档所在目录已指向其他位置，请重新打开');
  }
  if (!isCurrent()) throw files.problem('PICKER_CANCELLED', '文件选择已取消，请重新选择');
  const key = pathKey(real);
  roots.set(key, real);
  onAuthorized?.();
  if (!watchers.has(key)) {
    try {
      const watcher = fsSync.watch(real, { recursive: process.platform === 'darwin' || process.platform === 'win32' }, () => {
        const prevTimer = watchTimers.get(key);
        if (prevTimer) clearTimeout(prevTimer);
        watchTimers.set(
          key,
          setTimeout(() => {
            watchTimers.delete(key);
            if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
              window.webContents.send('desktop-event', { type: 'changed', folder: real });
            }
          }, 400)
        );
      });
      watcher.on('error', () => {});
      watchers.set(key, watcher);
    } catch {}
  }
  return real;
}

async function allowed(p, { exact = false } = {}) {
  const real = await canonical(p);
  const key = pathKey(real);
  if (!known.has(key) && (exact || ![...roots.values()].some((r) => within(r, real)))) {
    throw files.problem('PERMISSION', '请通过系统选择器打开这个文件或文件夹');
  }
  return real;
}

async function openDocument(p) {
  const real = await allowed(p);
  const doc = await files.readDocument(real);
  known.set(pathKey(real), real);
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

async function canonicalDraftFolder(id, { create = false } = {}) {
  const folder = draftFolder(id);
  if (create) await fs.mkdir(folder, { recursive: true });
  const realData = await canonical(dataDir());
  const real = await canonical(folder);
  if (!within(realData, real) || !samePath(path.join(realData, id), real)) {
    throw files.problem('PERMISSION', '草稿图片目录指向了其他位置');
  }
  return real;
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
    if (!samePath(p, real)) throw files.problem('CONFLICT', '原文档路径指向了其他位置，请重新打开');
    if (!(await fs.stat(real)).isFile()) throw files.problem('TYPE', '原文档不再是普通文件');
    return { source: real, unavailable: false };
  } catch (error) {
    if (move || !unavailableSource(error)) throw error;
    if (typeof p !== 'string' || !path.isAbsolute(p) || path.resolve(p) !== p || !known.has(pathKey(p)) || !/\.(md|markdown)$/i.test(p)) {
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
  const imageRoots = await files.stableImageRoots([...new Set([...roots.values(), ...fileImageBases.values()])]);
  let sourceBase = source;
  if (!source && id) {
    const base = draftFolder(id);
    sourceBase = path.join(base, 'draft.md');
    try {
      const real = await canonicalDraftFolder(id);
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
    authorizeFile(doc.path, doc.folder);
    if (!rendererReady || !window) pendingFiles.push(doc);
    else window.webContents.send('desktop-event', { type: 'open', doc });
  } catch (error) {
    if (receivingFiles()) dialog.showErrorBox('无法打开文档', error.message);
  }
}

async function saveExisting(arg, expectedTarget) {
  const requested = arg.path;
  if (typeof requested !== 'string' || !path.isAbsolute(requested)) throw files.problem('INPUT', '保存路径无效');
  const validate = async () => {
    try {
      return (await transferSource(requested, { move: true })).source;
    } catch (error) {
      if (known.has(pathKey(requested)) && ['PERMISSION', 'ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) {
        throw files.problem('CONFLICT', '文档原路径已变化，请重新打开或另存副本。');
      }
      throw error;
    }
  };
  const source = await validate();
  const target = expectedTarget || (await files.prepareSaveTarget(source));
  return serial(source, async () => {
    if (!samePath(await validate(), source)) throw files.problem('CONFLICT', '文档原路径已变化，请重新打开或另存副本。');
    return files.saveDocument({ ...arg, path: source, expectedTarget: target });
  });
}

function sanitizeSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw files.problem('INPUT', '设置格式无效');
  }
  const allowedThemes = new Set(['auto', 'pure', 'paper', 'sage', 'mist', 'night', 'midnight']);
  const allowedAccents = new Set(['teal', 'blue', 'indigo', 'violet', 'amber', 'rose', 'graphite']);
  const allowedFonts = new Set(['sans', 'serif', 'kaiti', 'hei', 'rounded', 'mono']);
  const allowedCodeFonts = new Set(['sf-mono', 'menlo', 'jetbrains']);
  const allowedWidthModes = new Set(['adaptive', 'fixed', 'narrow', 'wide', 'ultrawide', 'full', 'custom']);
  const clampNum = (v, min, max, fallback) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  const resolveRoot = (p) => {
    if (typeof p !== 'string' || !p) return null;
    return roots.get(pathKey(p)) || roots.get(pathKey(path.resolve(p))) || null;
  };
  const filterRootPaths = (arr) =>
    Array.isArray(arr) ? [...new Set(arr.map(resolveRoot).filter(Boolean))].slice(0, 20) : [];
  return {
    theme: allowedThemes.has(raw.theme) ? raw.theme : 'auto',
    accent: allowedAccents.has(raw.accent) ? raw.accent : 'teal',
    font: allowedFonts.has(raw.font) ? raw.font : 'sans',
    codeFont: allowedCodeFonts.has(raw.codeFont) ? raw.codeFont : 'sf-mono',
    size: clampNum(raw.size, 12, 32, 16),
    editorSize: clampNum(raw.editorSize, 11, 28, 14),
    leading: clampNum(raw.leading, 1.2, 2.6, 1.85),
    spacing: clampNum(raw.spacing, -1, 12, 0),
    width: clampNum(raw.width, 480, 2400, 960),
    widthMode: allowedWidthModes.has(raw.widthMode) ? raw.widthMode : 'wide',
    margin: clampNum(raw.margin, 12, 120, 40),
    showLineNumbers: raw.showLineNumbers !== undefined ? Boolean(raw.showLineNumbers) : true,
    save: raw.save === 'auto' ? 'auto' : 'manual',
    delay: clampNum(raw.delay, 500, 60000, 2000),
    outlineStyle: raw.outlineStyle === 'floating' ? 'floating' : 'sidebar',
    outlinePosition: raw.outlinePosition === 'left' ? 'left' : 'right',
    outlineWidth: clampNum(raw.outlineWidth, 160, 480, 224),
    navWidth: clampNum(raw.navWidth, 180, 480, 244),
    editorPercent: clampNum(raw.editorPercent, 25, 75, 50),
    exportTheme: Boolean(raw.exportTheme),
    recursiveSearch: raw.recursiveSearch !== undefined ? Boolean(raw.recursiveSearch) : true,
    imageFolder: files.sanitizeImageFolder(raw.imageFolder),
    pins: filterRootPaths(raw.pins),
    recentFolders: filterRootPaths(raw.recentFolders),
    lastFolder: resolveRoot(raw.lastFolder) || '',
    sync: raw.sync !== undefined ? Boolean(raw.sync) : true,
    swapped: Boolean(raw.swapped),
    sidebar: raw.sidebar !== undefined ? Boolean(raw.sidebar) : true,
    outline: raw.outline !== undefined ? Boolean(raw.outline) : true,
  };
}

const handlers = {
  async bootstrap() {
    const initialSettings = await store.get('settings', {});
    settings = initialSettings && typeof initialSettings === 'object' && !Array.isArray(initialSettings) ? initialSettings : {};
    const toAuthorize = [
      ...(Array.isArray(settings.pins) ? settings.pins : []),
      ...(Array.isArray(settings.recentFolders) ? settings.recentFolders : []),
      ...(typeof settings.lastFolder === 'string' && settings.lastFolder ? [settings.lastFolder] : []),
    ];
    for (const p of [...new Set(toAuthorize)]) {
      try {
        await authorizeFolder(p);
      } catch {}
    }
    const drafts = await loadAllDrafts();
    initialDraftPaths.clear();
    for (const d of drafts) {
      if (typeof d?.path === 'string' && d.path) initialDraftPaths.add(pathKey(d.path));
    }
    const pending = pendingFiles.splice(0);
    rendererReady = true;
    return { settings, drafts, pending, platform: process.platform };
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
        authorizeFile(doc.path, doc.folder);
        docs.push(doc);
      } catch {}
    }
    return docs;
  },

  async listTree({ folder }) {
    return files.listTree(await allowed(folder), { imageFolder: settings.imageFolder });
  },

  async statDocument({ path: p }) {
    const real = await allowed(p, { exact: true });
    return files.statDocument(real);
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

  async imageData({ path: p, id, src }) {
    const base = p ? path.dirname(await allowed(p, { exact: true })) : await canonicalDraftFolder(id);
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
    const target = await files.prepareExportTarget(r.filePath, {
      protectedPaths: [source, ...known.values()].filter(Boolean),
    });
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
        if ([...roots.values()].some((r) => within(r, srcDir))) {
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
      const customImageFolder = files.sanitizeImageFolder(settings.imageFolder);
      // Recurse into authorized subdirectories
      for (const entry of entries) {
        if (
          entry.isDirectory() &&
          !entry.name.startsWith('.') &&
          !files.SKIP_DIRS.has(entry.name) &&
          entry.name !== 'assets' &&
          entry.name !== customImageFolder
        ) {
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
    known.set(pathKey(result.path), result.path);
    return result;
  },

  async createFolder({ folder, name }) {
    return files.createSubfolder(await allowed(folder), name);
  },

  async rename({ path: p, name }) {
    const source = await allowed(p, { exact: true });
    const result = await serial(source, () => files.renameDocument(source, name));
    known.delete(pathKey(source));
    known.set(pathKey(result.path), result.path);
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
    if (source && samePath(source, target) && !unavailable) {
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
    known.set(pathKey(result.path), result.path);
    if (arg.move && source) known.delete(pathKey(source));
    return result;
  },

  async trash({ path: p }) {
    if (!p) throw files.problem('INPUT', '路径无效');
    const { source } = await transferSource(p, { move: true });
    await serial(source, async () => {
      await transferSource(source, { move: true });
      await shell.trashItem(source);
    });
    known.delete(pathKey(source));
    return true;
  },

  async importImage(arg) {
    let folder;
    if (arg.path) {
      folder = path.dirname(await allowed(arg.path, { exact: true }));
    } else {
      folder = await canonicalDraftFolder(arg.id, { create: true });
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
    const customImageFolder = files.sanitizeImageFolder(settings.imageFolder);
    let fileCount = 0;
    const maxFiles = 2000;
    const collect = async (dir, depth = 0) => {
      if (fileCount >= maxFiles) return [];
      const items = await fs.readdir(dir, { withFileTypes: true });
      const found = [];
      for (const d of items) {
        if (d.isFile() && /\.(md|markdown)$/i.test(d.name)) {
          if (fileCount >= maxFiles) break;
          fileCount++;
          found.push({
            name: path.relative(folder, path.join(dir, d.name)).replace(/\\/g, '/'),
            path: path.join(dir, d.name),
          });
        }
      }
      if (recursive && depth < 5 && fileCount < maxFiles) {
        for (const sub of items.filter(
          (d) =>
            d.isDirectory() &&
            !d.name.startsWith('.') &&
            !files.SKIP_DIRS.has(d.name) &&
            d.name !== 'assets' &&
            d.name !== customImageFolder
        )) {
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
        if (receivingFiles()) {
          authorizeFile(doc.path, doc.folder);
          documents.push(doc);
        }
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
    const clean = sanitizeSettings(value);
    settings = clean;
    await store.set('settings', clean);
    return true;
  },

  // Fast single-document draft write (no full-tabs serialization!)
  async saveDraft(draft) {
    if (!draft || typeof draft !== 'object' || !draft.id) throw files.problem('INPUT', '草稿格式错误');
    if (draft.path) {
      await allowed(draft.path, { exact: true });
    }
    return serial('draft:' + draft.id, async () => {
      await fs.mkdir(draftsDir(), { recursive: true });
      const target = draftFile(draft.id);
      const tmp = target + '.' + crypto.randomUUID() + '.tmp';
      await fs.writeFile(tmp, JSON.stringify(draft), { mode: 0o600 });
      await fs.rename(tmp, target);
      return true;
    });
  },

  async deleteDraft({ id, path: docPath } = {}) {
    if (id) {
      await serial('draft:' + id, async () => {
        await fs.unlink(draftFile(id)).catch(() => {});
      });
    }
    if (typeof docPath === 'string' && docPath) {
      try {
        const entries = await fs.readdir(draftsDir(), { withFileTypes: true });
        for (const e of entries) {
          if (!e.isFile() || !e.name.endsWith('.json')) continue;
          const filePath = path.join(draftsDir(), e.name);
          try {
            const parsed = JSON.parse(await fs.readFile(filePath, 'utf8'));
            if (parsed?.path && samePath(parsed.path, docPath)) {
              await fs.unlink(filePath).catch(() => {});
            }
          } catch {}
        }
      } catch {}
    }
    return true;
  },

  async restoreDraft({ path: p }) {
    if (!p) return null;
    const drafts = await loadAllDrafts();
    if (
      typeof p !== 'string' ||
      !path.isAbsolute(p) ||
      path.resolve(p) !== p ||
      !drafts.some((d) => d.path && samePath(d.path, p)) ||
      (!initialDraftPaths.has(pathKey(p)) && !known.has(pathKey(p)))
    ) {
      throw files.problem('PERMISSION', '只能恢复已记录的草稿');
    }
    try {
      const real = await canonical(p);
      if (!samePath(p, real)) throw files.problem('CONFLICT', '草稿原路径已指向其他位置，请通过打开操作重新授权');
      const fresh = await files.readDocument(real);
      if (!samePath(real, fresh.path)) throw files.problem('CONFLICT', '草稿原文档位置发生变化');
      authorizeFile(fresh.path, fresh.folder);
      return fresh;
    } catch (error) {
      if (!unavailableSource(error)) throw error;
      try {
        if ((await fs.lstat(p)).isSymbolicLink()) throw files.problem('CONFLICT', '草稿原目标已发生变化，请重新打开');
      } catch (check) {
        if (!unavailableSource(check)) throw check;
      }
      known.set(pathKey(p), p);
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
    try {
      const u = new URL(request.url);
      const base = path.join(__dirname, '../dist');
      const file = path.resolve(base, '.' + decodeURIComponent(u.pathname));
      if (u.host !== 'bundle' || !within(base, file)) return new Response('Forbidden', { status: 403 });
      const res = await net.fetch(pathToFileURL(file).href);
      if (file.endsWith('.html')) {
        const headers = new Headers(res.headers);
        headers.set(
          'Content-Security-Policy',
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' a-image: data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'"
        );
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
      }
      return res;
    } catch {
      return new Response('Bad Request', { status: 400 });
    }
  });

  protocol.handle('a-image', async (request) => {
    try {
      const u = new URL(request.url);
      const doc = u.searchParams.get('doc');
      const src = u.searchParams.get('src');
      const id = u.searchParams.get('draft');
      let base;
      if (doc) base = path.dirname(await allowed(doc, { exact: true }));
      else base = await canonicalDraftFolder(id);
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
  const devOrigin = devUrl ? new URL(devUrl).origin : null;
  ipcMain.handle('desktop', async (event, method, arg) => {
    try {
      const frameUrl = event.senderFrame?.url || '';
      let frameOrigin = '';
      try {
        frameOrigin = frameUrl ? new URL(frameUrl).origin : '';
      } catch {}
      const validSender =
        !!window &&
        !window.isDestroyed() &&
        event.sender === window.webContents &&
        (frameUrl.startsWith('app://bundle/') || (!!devOrigin && frameOrigin === devOrigin));
      if (!validSender) return { ok: false, error: { code: 'PERMISSION', message: '无权限' } };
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

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('will-quit', () => {
  for (const t of watchTimers.values()) clearTimeout(t);
  watchTimers.clear();
  if (typeof boundsTimer !== 'undefined') clearTimeout(boundsTimer);
  for (const w of watchers.values()) w.close();
});
