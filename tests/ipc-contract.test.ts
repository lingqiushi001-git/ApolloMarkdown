import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
}

describe('IPC contract: renderer calls ↔ preload whitelist ↔ main handlers', () => {
  const preload = read('desktop/preload.cjs');
  const whitelist = new Set(
    [...(/const methods = \[([\s\S]*?)\];/.exec(preload)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1])
  );

  const rendererCalls = new Set<string>();
  for (const file of walk('src')) {
    for (const m of read(file).matchAll(/\bipc\b[^(]*\(\s*'(\w+)'/g)) rendererCalls.add(m[1]);
  }

  it('discovers renderer IPC calls and the preload whitelist', () => {
    expect(whitelist.size).toBeGreaterThan(10);
    expect(rendererCalls.has('resolveWikiLink')).toBe(true);
  });

  it('every method the renderer calls is registered in preload.cjs', () => {
    const missing = [...rendererCalls].filter((m) => !whitelist.has(m));
    expect(missing).toEqual([]);
  });

  it('every preload method has a handler in main.cjs and no orphan methods remain', () => {
    const main = read('desktop/main.cjs');
    const start = main.indexOf('const handlers = {');
    const end = main.indexOf('\n};', start);
    const body = main.slice(start, end > start ? end : undefined);
    const handlerNames = new Set([...body.matchAll(/^ {2}(?:async )?(\w+)\(/gm)].map((m) => m[1]));
    const missing = [...whitelist].filter((m) => !handlerNames.has(m));
    expect(missing).toEqual([]);

    const orphanPreload = [...whitelist].filter((m) => !rendererCalls.has(m));
    expect(orphanPreload).toEqual([]);

    const orphanHandlers = [...handlerNames].filter((m) => !whitelist.has(m));
    expect(orphanHandlers).toEqual([]);
  });

  it('keeps createRequire usable for CJS modules (sanity)', () => {
    const req = createRequire(import.meta.url);
    expect(typeof req('../desktop/links.cjs').resolveDocumentLink).toBe('function');
  });

  it('all desktop CJS modules parse without syntax errors', () => {
    const cjsFiles = fs.readdirSync(path.join(root, 'desktop')).filter((f) => f.endsWith('.cjs'));
    expect(cjsFiles.length).toBeGreaterThan(0);
    for (const file of cjsFiles) {
      const code = read(path.join('desktop', file));
      expect(() => new Function('exports', 'require', 'module', '__filename', '__dirname', code)).not.toThrow();
    }
  });
});
