const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { fileURLToPath } = require('node:url');

const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const problem = (code, message) => Object.assign(new Error(message), { code });
const markdown = (p) => /\.(md|markdown)$/i.test(p);

function validName(name) {
  if (
    !name ||
    name !== path.basename(name) ||
    /[<>:"/\\|?*\x00-\x1f]/.test(name) ||
    /[. ]$/.test(name) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
  ) {
    throw problem('NAME', '文件名称无效，请使用普通文件名');
  }
  if (!markdown(name)) name += '.md';
  return name;
}

function documentFromBytes(canonical, bytes, stat) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text;
  try {
    text = decoder.decode(bytes);
  } catch {
    throw problem('ENCODING', '该文件不是 UTF-8 编码，请先转换为 UTF-8，原文件未修改');
  }
  return {
    path: canonical,
    name: path.basename(canonical),
    folder: path.dirname(canonical),
    text: text.replace(/\r\n/g, '\n'),
    revision: hash(bytes),
    eol: bytes.includes(Buffer.from('\r\n')) ? '\r\n' : '\n',
    bom: bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191,
    mtimeMs: stat?.mtimeMs ?? Date.now(),
    size: stat?.size ?? bytes.length,
  };
}

async function readDocument(file) {
  const canonical = await fs.realpath(file);
  if (!markdown(canonical)) throw problem('TYPE', '请选择 Markdown 文档');
  const stat = await fs.stat(canonical);
  if (!stat.isFile()) throw problem('TYPE', '不是普通文件');
  if (stat.size > 50 * 1024 * 1024) throw problem('SIZE', '文件超过 50 MB，请拆分后打开');
  const bytes = await fs.readFile(canonical);
  return documentFromBytes(canonical, bytes, stat);
}

async function statDocument(file) {
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile()) return { exists: false };
    return { exists: true, mtimeMs: stat.mtimeMs, size: stat.size };
  } catch {
    return { exists: false };
  }
}

const SKIP_DIRS = new Set(['node_modules', '.git', '.svn', '.hg', '.idea', '.vscode', 'dist', 'build', 'release']);

async function listTree(rootDir, { maxDepth = 5, maxFiles = 2000, imageFolder = 'assets' } = {}) {
  const rootReal = await fs.realpath(rootDir);
  const customImageFolder = sanitizeImageFolder(imageFolder);
  const flatFiles = [];
  let count = 0;

  async function walk(dir, depth) {
    if (depth > maxDepth || count >= maxFiles) return [];
    let items;
    try {
      items = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }

    const folders = [];
    const files = [];

    for (const d of items) {
      if (d.name.startsWith('.')) continue;
      const fullPath = path.join(dir, d.name);
      if (d.isDirectory()) {
        if (SKIP_DIRS.has(d.name)) continue;
        try {
          const realSub = await fs.realpath(fullPath);
          if (!within(rootReal, realSub)) continue;
          const children = await walk(realSub, depth + 1);
          // Skip empty image directories that have no markdown files
          if ((d.name === 'assets' || d.name === customImageFolder) && children.length === 0) continue;
          folders.push({
            kind: 'folder',
            name: d.name,
            path: realSub,
            relPath: path.relative(rootReal, realSub).replace(/\\/g, '/'),
            children,
          });
        } catch {
          // ignore unreadable subdirectory
        }
      } else if (d.isFile() && markdown(d.name)) {
        if (count >= maxFiles) break;
        count++;
        const relPath = path.relative(rootReal, fullPath).replace(/\\/g, '/');
        const entry = {
          kind: 'file',
          name: d.name,
          path: fullPath,
          relPath,
          folder: dir,
        };
        files.push(entry);
        flatFiles.push({ name: d.name, path: fullPath, relPath, folder: dir });
      }
    }

    folders.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true }));
    files.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true }));
    return [...folders, ...files];
  }

  const tree = await walk(rootReal, 0);
  return { root: rootReal, tree, flatFiles };
}

async function checkRevision(file, revision) {
  let bytes;
  try {
    bytes = await fs.readFile(file);
  } catch (e) {
    if (e.code === 'ENOENT') throw problem('CONFLICT', '文件已被移动或删除，请另存为以保留修改');
    throw e;
  }
  if (hash(bytes) !== revision) {
    throw problem('CONFLICT', '文件已被其他程序修改。请重新加载、先另存副本或处理冲突。');
  }
}

const encode = (text, eol = '\n', bom = false) =>
  Buffer.from((bom ? '\ufeff' : '') + text.replace(/\r\n/g, '\n').replace(/\n/g, eol), 'utf8');

const saveChanged = () => problem('CONFLICT', '文档路径或文件身份已变化，请重新打开或另存副本。');

async function checkSaveDirectory(target) {
  try {
    if (
      (await fs.realpath(target.selectedParent)) !== target.parent ||
      !sameEntry(target.directory, await fs.stat(target.parent))
    ) {
      throw saveChanged();
    }
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) throw saveChanged();
    throw error;
  }
}

async function checkSaveTarget(target) {
  await checkSaveDirectory(target);
  try {
    if (
      !sameFileState(target.entry, await fs.lstat(target.path)) ||
      (await fs.realpath(target.path)) !== path.join(target.parent, path.basename(target.path))
    ) {
      throw saveChanged();
    }
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) throw saveChanged();
    throw error;
  }
}

async function prepareSaveTarget(file) {
  const selected = path.resolve(file);
  const selectedParent = path.dirname(selected);
  let parent, directory, entry;
  try {
    parent = await fs.realpath(selectedParent);
    directory = await fs.stat(parent);
    entry = await fs.lstat(selected);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) throw saveChanged();
    throw error;
  }
  if (!directory.isDirectory() || !entry.isFile()) throw saveChanged();
  const target = {
    path: selected,
    selectedParent,
    parent,
    directory: { dev: directory.dev, ino: directory.ino },
    entry,
  };
  await checkSaveTarget(target);
  return target;
}

async function linkExclusive(tmp, target, bytes, mode = 0o600, captureIdentity = false) {
  try {
    await fs.link(tmp, target);
    return null;
  } catch (error) {
    if (!['ENOTSUP', 'EXDEV', 'EPERM'].includes(error.code)) throw error;
    try {
      await fs.lstat(target);
      const exists = new Error('Target already exists');
      exists.code = 'EEXIST';
      throw exists;
    } catch (statErr) {
      if (statErr.code !== 'ENOENT') throw statErr;
    }
    const handle = await fs.open(target, 'wx', mode);
    let published = null;
    try {
      await handle.writeFile(bytes);
      await handle.sync();
      if (captureIdentity) published = await handle.stat();
    } finally {
      await handle.close();
    }
    return published;
  }
}

async function renameWithRetry(src, dest) {
  const delays = [40, 80, 160];
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(src, dest);
      return;
    } catch (error) {
      if (process.platform !== 'win32' || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || attempt >= delays.length) {
        throw error;
      }
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
}

async function atomicWrite(file, bytes, { exclusive = false, revision, captureIdentity = false, saveTarget } = {}) {
  const tmp = path.join(
    saveTarget?.parent || path.dirname(file),
    '.' + path.basename(file) + '.' + crypto.randomUUID() + '.tmp'
  );
  if (exclusive) {
    let published;
    try {
      const h = await fs.open(tmp, 'wx', 0o600);
      try {
        await h.writeFile(bytes);
        await h.sync();
        if (captureIdentity) published = await h.stat();
      } finally {
        await h.close();
      }
      try {
        const fallbackPublished = await linkExclusive(tmp, file, bytes, 0o600, captureIdentity);
        if (fallbackPublished) published = fallbackPublished;
      } catch (error) {
        if (error.code === 'EEXIST') throw problem('EXISTS', '目标文件已存在，请更换名称');
        throw error;
      }
    } finally {
      await fs.unlink(tmp).catch(() => {});
    }
    return published;
  }
  let owned, staged;
  try {
    await checkSaveTarget(saveTarget);
    const h = await fs.open(tmp, 'wx', saveTarget.entry.mode);
    try {
      owned = await h.stat();
      await checkSaveTarget(saveTarget);
      await h.writeFile(bytes);
      await h.sync();
      staged = await h.stat();
    } finally {
      await h.close();
    }
    if (revision !== undefined) await checkRevision(file, revision);
    await checkSaveTarget(saveTarget);
    if (!sameFileState(staged, await fs.lstat(tmp))) throw saveChanged();
    await renameWithRetry(tmp, file);
  } finally {
    if (owned) {
      try {
        await checkSaveDirectory(saveTarget);
        const current = await fs.lstat(tmp);
        if (current.isFile() && sameEntry(owned, current)) await fs.unlink(tmp);
      } catch {}
    }
  }
}

async function saveDocument({ path: file, text, revision, eol = '\n', bom = false, expectedTarget }) {
  if (typeof text !== 'string' || !revision) throw problem('INPUT', '保存参数无效');
  const target = expectedTarget || (await prepareSaveTarget(file));
  if (target.path !== path.resolve(file)) throw saveChanged();
  await checkSaveTarget(target);
  await checkRevision(file, revision);
  await checkSaveTarget(target);
  const bytes = encode(text, eol, bom);
  if (bytes.length > 50 * 1024 * 1024) throw problem('SIZE', '文件超过 50 MB，请拆分后保存，原文件未修改');
  await atomicWrite(file, bytes, { revision, saveTarget: target });
  const stat = await fs.stat(file).catch(() => null);
  return documentFromBytes(file, bytes, stat);
}

function validFolderName(name) {
  if (
    !name ||
    name !== path.basename(name) ||
    name === '.' ||
    name === '..' ||
    /[<>:"/\\|?*\x00-\x1f]/.test(name) ||
    /[. ]$/.test(name) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
  ) {
    throw problem('NAME', '文件夹名称无效，请使用普通名称');
  }
  return name;
}

async function createSubfolder(parentDir, name) {
  const clean = validFolderName(name);
  const realParent = await fs.realpath(parentDir);
  const target = path.join(realParent, clean);
  try {
    await fs.mkdir(target);
  } catch (error) {
    if (error.code === 'EEXIST') throw problem('EXISTS', '同名文件夹已存在');
    throw error;
  }
  return { name: clean, path: target };
}

async function renameDocument(file, newName) {
  const clean = validName(newName);
  const realSource = await fs.realpath(file);
  if (!markdown(realSource)) throw problem('TYPE', '只能重命名 Markdown 文档');
  const dir = path.dirname(realSource);
  const target = path.join(dir, clean);
  if (target === realSource) return readDocument(realSource);
  let caseOnlyRename = false;
  try {
    await fs.access(target);
    const [srcStat, dstStat] = await Promise.all([fs.lstat(realSource), fs.lstat(target)]);
    if (!sameEntry(srcStat, dstStat) || realSource.toLowerCase() !== target.toLowerCase()) {
      throw problem('EXISTS', '目标名称已存在，请更换名称');
    }
    caseOnlyRename = true;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  if (caseOnlyRename) {
    const temp = path.join(dir, '.' + path.basename(realSource) + '.' + crypto.randomUUID() + '.case.tmp');
    await fs.rename(realSource, temp);
    try {
      await fs.rename(temp, target);
    } catch (err) {
      await fs.rename(temp, realSource).catch(() => {});
      throw err;
    }
  } else {
    await fs.rename(realSource, target);
  }
  return readDocument(target);
}

async function createDocument(dir, name, text = '') {
  const clean = validName(name);
  const file = path.join(await fs.realpath(dir), clean);
  const bytes = encode(text);
  if (bytes.length > 50 * 1024 * 1024) throw problem('SIZE', '文件超过 50 MB，请拆分后创建，目标文件未修改');
  await atomicWrite(file, bytes, { exclusive: true });
  const stat = await fs.stat(file).catch(() => null);
  return documentFromBytes(file, bytes, stat);
}

const sameEntry = (a, b) => a.dev === b.dev && a.ino === b.ino;
const sameFileState = (a, b) =>
  a.isFile() && b.isFile() && sameEntry(a, b) && a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;

async function exportSnapshot(file) {
  let stat;
  try {
    stat = await fs.lstat(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!stat.isFile()) throw problem('CONFLICT', '导出目标不是普通文件或已指向其他位置，请重新选择');
  const bytes = await fs.readFile(file);
  const after = await fs.lstat(file);
  if (!after.isFile() || !sameEntry(stat, after) || stat.size !== after.size || stat.mtimeMs !== after.mtimeMs) {
    throw problem('CONFLICT', '导出目标在读取期间发生变化，请重新选择');
  }
  return { dev: stat.dev, ino: stat.ino, mode: stat.mode, revision: hash(bytes) };
}

async function prepareExportTarget(file, { protectedPaths = [] } = {}) {
  const selected = path.resolve(file);
  const selectedParent = path.dirname(selected);
  const parent = await fs.realpath(selectedParent);
  const target = path.join(parent, path.basename(selected));
  const existing = await fs.realpath(target).catch((error) => {
    if (error.code === 'ENOENT') return target;
    throw error;
  });
  if (markdown(target) || markdown(existing) || protectedPaths.includes(target) || protectedPaths.includes(existing)) {
    throw problem('SOURCE', '导出不能覆盖源 Markdown 文档');
  }
  const directory = await fs.stat(parent);
  if (!directory.isDirectory()) throw problem('TYPE', '请选择有效的导出文件夹');
  return {
    path: target,
    parent,
    selectedParent,
    directory: { dev: directory.dev, ino: directory.ino },
    previous: await exportSnapshot(target),
  };
}

async function writeExport(target, bytes) {
  const changed = () => problem('CONFLICT', '导出目标在生成期间发生变化，原文件未由本次导出覆盖，请重新选择');
  const checkDirectory = async () => {
    if (
      (await fs.realpath(target.selectedParent)) !== target.parent ||
      !sameEntry(target.directory, await fs.stat(target.parent))
    ) {
      throw changed();
    }
  };
  await checkDirectory();
  const temporary = path.join(target.parent, '.' + path.basename(target.path) + '.' + crypto.randomUUID() + '.tmp');
  try {
    const handle = await fs.open(temporary, 'wx', target.previous?.mode ?? 0o600);
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await checkDirectory();
    const current = await exportSnapshot(target.path);
    const previous = target.previous;
    if (previous ? !current || !sameEntry(previous, current) || previous.revision !== current.revision : current) {
      throw changed();
    }
    if (previous) await renameWithRetry(temporary, target.path);
    else {
      try {
        await linkExclusive(temporary, target.path, bytes, 0o600);
      } catch (error) {
        if (error.code === 'EEXIST') throw changed();
        throw error;
      }
    }
    return { name: path.basename(target.path), path: target.path };
  } finally {
    await fs.unlink(temporary).catch(() => {});
  }
}

function imageReferences(text) {
  let masked = text
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[^\n]*(?:\n|$)/gm, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(`+)([^`]|(?!\1)`)*?\1/g, (m) => ' '.repeat(m.length));
  const refs = [];
  let m;
  const inline = /!\[(?:\\.|[^\]\\])*\]\(\s*(<[^>\n]+>|(?:\\.|[^\s()\\]|\([^()]*\))+)/g;
  while ((m = inline.exec(masked))) {
    let raw = m[1];
    let offset = m.index + m[0].lastIndexOf(raw);
    if (raw.startsWith('<')) {
      raw = raw.slice(1, -1);
      offset++;
    }
    refs.push({ start: offset, end: offset + raw.length, url: raw });
  }
  const used = new Set();
  const ref = /!\[((?:\\.|[^\]\\])*)\](?:\[([^\]]*)\])?/g;
  while ((m = ref.exec(masked))) {
    if (masked[m.index + m[0].length] === '(') continue;
    used.add((m[2] || m[1]).trim().replace(/\s+/g, ' ').toLowerCase());
  }
  const definitions = /^ {0,3}\[([^\]]+)\]:[ \t]*(<[^>\n]+>|\S+)/gm;
  while ((m = definitions.exec(masked))) {
    if (!used.has(m[1].trim().replace(/\s+/g, ' ').toLowerCase())) continue;
    let raw = m[2];
    let offset = m.index + m[0].lastIndexOf(raw);
    if (raw.startsWith('<')) {
      raw = raw.slice(1, -1);
      offset++;
    }
    refs.push({ start: offset, end: offset + raw.length, url: raw });
  }
  const html = /<img\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1/gi;
  while ((m = html.exec(masked))) {
    const offset = m.index + m[0].lastIndexOf(m[2]);
    refs.push({ start: offset, end: offset + m[2].length, url: m[2] });
  }
  return refs;
}

function resolveImage(base, url) {
  if (typeof url !== 'string' || /^(https?:|data:|blob:|\/\/|\\\\|#)/i.test(url)) return null;
  if (/^file:/i.test(url)) {
    try {
      const resolved = fileURLToPath(url);
      return resolved.startsWith('\\\\') ? null : resolved;
    } catch {
      return null;
    }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !path.win32.isAbsolute(url)) return null;
  let clean = url.split(/[?#]/)[0];
  try {
    clean = decodeURIComponent(clean);
  } catch {}
  clean = clean.replace(/\\([ ()])/g, '$1').replace(/&amp;/g, '&');
  if (clean.startsWith('\\\\') || clean.startsWith('//')) return null;
  return path.resolve(base, clean);
}

const within = (base, file) => {
  const rel = path.relative(base, file);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
};

async function stableImageRoots(roots) {
  const permitted = [];
  for (const root of roots) {
    if (typeof root !== 'string' || !path.isAbsolute(root)) continue;
    try {
      const real = await fs.realpath(root);
      if (path.relative(root, real) === '' && (await fs.stat(real)).isDirectory()) permitted.push(real);
    } catch {}
  }
  return permitted;
}

async function collectImages(file, text, allowedRoots, fixedBase = false) {
  const base = file ? path.dirname(file) : null;
  const refs = imageReferences(text);
  const images = [];
  let permitted;
  let realBase = null;
  if (base) {
    try {
      realBase = await fs.realpath(base);
    } catch {
      realBase = null;
    }
  }
  for (const ref of refs) {
    if (!base && !/^(https?:|data:|blob:|\/\/|\\\\|#)/i.test(ref.url)) {
      throw problem('MISSING_IMAGE', '未命名草稿中的本地图片需要先保存文档');
    }
    const resolveBase =
      !fixedBase && realBase && !/^file:/i.test(ref.url) && !path.isAbsolute(ref.url) && !path.win32.isAbsolute(ref.url)
        ? realBase
        : base || '.';
    const local = resolveImage(resolveBase, ref.url);
    if (!local) continue;
    if (fixedBase && !/^file:/i.test(ref.url) && !path.isAbsolute(ref.url) && !path.win32.isAbsolute(ref.url)) {
      if (!realBase || path.relative(base, realBase) !== '') {
        throw problem('PERMISSION', '原图片基目录已指向其他位置，未采用其他目录的同名图片');
      }
    }
    if (!permitted) {
      const candidates = allowedRoots === undefined ? (realBase ? [realBase] : []) : allowedRoots;
      permitted = await stableImageRoots(candidates);
    }
    if (!permitted.some((root) => within(root, local))) {
      throw problem('PERMISSION', '图片目录未授权或位置已变化：' + ref.url + '。请先通过打开操作授权原图片目录，当前内容已保留。');
    }
    let real;
    try {
      real = await fs.realpath(local);
    } catch (error) {
      throw problem(
        ['EACCES', 'EPERM'].includes(error.code) ? 'PERMISSION' : 'MISSING_IMAGE',
        '无法读取图片：' + ref.url + '。另存或移动未完成，当前内容已保留。'
      );
    }
    if (!permitted.some((root) => within(root, real))) {
      throw problem('PERMISSION', '图片目录未授权或位置已变化：' + ref.url + '。请先通过打开操作授权原图片目录，当前内容已保留。');
    }
    if (!/\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(real)) {
      throw problem('TYPE', '图片引用不是支持的图片文件：' + ref.url);
    }
    try {
      const stat = await fs.stat(real);
      if (stat.size > 30 * 1024 * 1024) throw problem('SIZE', '图片超过 30 MB：' + ref.url);
      const bytes = await fs.readFile(real);
      images.push({ ...ref, source: real, bytes, ext: path.extname(real).toLowerCase() });
    } catch (error) {
      if (error.code === 'SIZE') throw error;
      throw problem(
        ['EACCES', 'EPERM'].includes(error.code) ? 'PERMISSION' : 'MISSING_IMAGE',
        '无法读取图片：' + ref.url + '。另存或移动未完成，当前内容已保留。'
      );
    }
  }
  return images;
}

async function writeImageAsset(target, bytes) {
  const existing = async () => {
    try {
      if (!(await fs.lstat(target)).isFile()) throw problem('PERMISSION', '目标图片不是普通文件');
      if (!(await fs.readFile(target)).equals(bytes)) {
        throw problem('EXISTS', '已有图片内容不完整或不一致，原文件未修改');
      }
      return true;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  };
  if (await existing()) return;
  const temporary = path.join(path.dirname(target), '.' + path.basename(target) + '.' + crypto.randomUUID() + '.tmp');
  try {
    const handle = await fs.open(temporary, 'wx', 0o600);
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await linkExclusive(temporary, target, bytes, 0o600);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (!(await existing())) throw problem('CONFLICT', '目标图片在写入期间发生变化，请重试');
    }
  } finally {
    await fs.unlink(temporary).catch(() => {});
  }
}

function sanitizeImageFolder(imageFolder = 'assets') {
  const candidate = typeof imageFolder === 'string' ? imageFolder.trim() : '';
  if (
    !candidate ||
    candidate === '.' ||
    candidate === '..' ||
    candidate.length > 64 ||
    /[/\\<>:"|?*\x00-\x1f]/.test(candidate) ||
    /[. ]$/.test(candidate) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(candidate)
  ) {
    return 'assets';
  }
  return candidate;
}

async function transferDocument({
  path: file,
  text,
  revision,
  destination,
  name,
  move = false,
  eol = '\n',
  bom = false,
  allowedImageRoots,
  recoveryCopy = false,
  fixedSourceBase = false,
  imageFolder = 'assets',
}) {
  name = validName(name);
  const dest = await fs.realpath(destination);
  const target = path.join(dest, name);
  if (file && path.resolve(file) === target && (move || !recoveryCopy)) {
    throw problem('SAME', '目标位置与原文档相同');
  }
  await fs.access(target).then(
    () => {
      throw problem('EXISTS', '目标存在同名文档，请更换名称');
    },
    (e) => {
      if (e.code !== 'ENOENT') throw e;
    }
  );
  let sourceIdentity, sourceCanonical;
  const checkSource = async () => {
    if ((await fs.realpath(file)) !== sourceCanonical || !sameFileState(sourceIdentity, await fs.lstat(file))) {
      throw problem('CONFLICT', '源文档身份或内容状态已变化，源路径未由本应用移除');
    }
  };
  if (move && file) {
    sourceCanonical = await fs.realpath(file);
    if (fixedSourceBase && sourceCanonical !== path.resolve(file)) {
      throw problem('CONFLICT', '原文档路径已指向其他位置，请重新打开');
    }
    sourceIdentity = await fs.lstat(file);
    if (!sourceIdentity.isFile()) throw problem('CONFLICT', '源文档不是原有普通文件');
    await checkRevision(file, revision);
    await checkSource();
  }
  const folderName = sanitizeImageFolder(imageFolder);
  const images = await collectImages(file, text, allowedImageRoots, fixedSourceBase || recoveryCopy);
  let rewritten = text;
  for (const image of images) image.replacement = folderName + '/' + hash(image.bytes) + image.ext;
  for (const image of [...images].sort((a, b) => b.start - a.start)) {
    rewritten = rewritten.slice(0, image.start) + image.replacement + rewritten.slice(image.end);
  }
  const written = encode(rewritten, eol, bom);
  if (written.length > 50 * 1024 * 1024) {
    throw problem('SIZE', '转移后的文档超过 50 MB，请减少内容后重试；尚未写入目标文档或图片。');
  }
  if (images.length) {
    const destAssets = path.join(dest, folderName);
    await fs.mkdir(destAssets, { recursive: true });
    if (!within(dest, await fs.realpath(destAssets))) {
      throw problem('PERMISSION', `目标 ${folderName} 是指向其他目录的符号链接，请更换目标文件夹`);
    }
  }
  for (const image of images) await writeImageAsset(path.join(dest, image.replacement), image.bytes);
  const published = await atomicWrite(target, written, { exclusive: true, captureIdentity: move });
  const writtenRevision = hash(written);
  const verifiedCopy = async () => {
    const before = move ? await fs.lstat(target) : null;
    if (move && (!before.isFile() || !sameEntry(published, before))) {
      throw problem('CONFLICT', '目标副本已被替换，源路径未由本应用移除');
    }
    const result = await readDocument(target);
    if (result.revision !== writtenRevision || (move && (result.path !== target || !sameFileState(before, await fs.lstat(target))))) {
      throw problem('CONFLICT', '目标副本写入后已被其他程序修改');
    }
    return result;
  };
  let saved;
  try {
    saved = await verifiedCopy();
  } catch (e) {
    throw problem(
      move ? 'MOVE_PARTIAL' : 'COPY_PARTIAL',
      '目标副本已写入 ' + target + '，但无法确认读取结果，' + (move ? '原文档未由本应用移除：' : '另存未完成，当前内容仍保留：') + e.message
    );
  }
  if (move && file) {
    try {
      await checkRevision(file, revision);
      saved = await verifiedCopy();
      await checkSource();
      await fs.unlink(file);
    } catch (e) {
      throw problem('MOVE_PARTIAL', '目标副本已写入 ' + target + '，但删除前校验或移除未完成，源路径未由本应用移除：' + e.message);
    }
  }
  return saved;
}

async function importImage(dir, { bytes, name }, imageFolder = 'assets') {
  const buffer = Buffer.isBuffer(bytes)
    ? bytes
    : ArrayBuffer.isView(bytes)
      ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : Buffer.from(bytes);
  if (buffer.length > 30 * 1024 * 1024) throw problem('SIZE', '单张图片不能超过 30 MB');
  const ext = path.extname(name || 'image.png').toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif', '.bmp'].includes(ext)) {
    throw problem('TYPE', '不支持的图片格式');
  }
  // Sanitize the image sub-folder name: single relative path segment only
  const folderName = sanitizeImageFolder(imageFolder);
  const realDir = await fs.realpath(dir);
  const assetsDir = path.join(realDir, folderName);
  try {
    const existingStat = await fs.lstat(assetsDir);
    if (existingStat.isSymbolicLink() || !existingStat.isDirectory()) {
      const realExisting = await fs.realpath(assetsDir).catch(() => null);
      if (!realExisting || !within(realDir, realExisting)) {
        throw problem('PERMISSION', '图片目录不能指向其他文件夹');
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await fs.mkdir(assetsDir, { recursive: true });
  const realAssetsDir = await fs.realpath(assetsDir);
  if (!within(realDir, realAssetsDir) || path.resolve(realAssetsDir) === path.resolve(realDir)) {
    throw problem('PERMISSION', '图片目录不能指向其他文件夹');
  }
  const target = path.join(realAssetsDir, hash(buffer) + ext);
  await writeImageAsset(target, buffer);
  return folderName + '/' + path.basename(target);
}

module.exports = {
  SKIP_DIRS,
  stableImageRoots,
  readDocument,
  statDocument,
  listTree,
  saveDocument,
  prepareSaveTarget,
  transferDocument,
  createDocument,
  createSubfolder,
  renameDocument,
  prepareExportTarget,
  writeExport,
  importImage,
  sanitizeImageFolder,
  imageReferences,
  resolveImage,
  validName,
  hash,
  problem,
};
