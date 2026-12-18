import { Marked, type Token } from 'marked';
import DOMPurify from 'dompurify';
import type { FrontMatter, HeadingItem } from '../types';
import { escapeHtml, escapeRegExp } from './pathUtils';

// ---------------------------------------------------------------------------
// YAML Front Matter parser
// ---------------------------------------------------------------------------

/** Lightweight YAML-subset parser: handles string, date, and list values. */
function parseYamlValue(raw: string): string | string[] {
  const trimmed = raw.trim();
  // Inline array: [a, b, c]
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed
      .slice(1, -1)
      .split(',')
      .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
  }
  // Strip surrounding quotes
  return trimmed.replace(/^['"]|['"]$/g, '');
}

const FRONT_MATTER_RE = /^\uFEFF?---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;

function splitFrontMatter(text: string): { frontMatter: FrontMatter; body: string; lineOffset: number } | null {
  const normalized = text.replace(/\r\n/g, '\n');
  const match = FRONT_MATTER_RE.exec(normalized);
  if (!match) return null;
  const block = match[1];
  const fm: FrontMatter = {};
  let currentKey: string | null = null;
  let listItems: string[] = [];

  for (const rawLine of block.split('\n')) {
    const line = rawLine.trimEnd();
    // List item continuation
    if (currentKey && /^\s*-\s+/.test(line)) {
      listItems.push(line.replace(/^\s*-\s+/, '').replace(/^['"]|['"]$/g, ''));
      continue;
    }
    // Flush pending list
    if (currentKey && listItems.length > 0) {
      fm[currentKey] = listItems;
      listItems = [];
      currentKey = null;
    }
    const colonIdx = line.indexOf(':');
    if (colonIdx < 1) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const valueRaw = line.slice(colonIdx + 1).trim();
    if (!valueRaw) {
      // Empty value — might be followed by list items
      currentKey = key;
    } else {
      fm[key] = parseYamlValue(valueRaw);
      currentKey = null;
    }
  }
  if (currentKey && listItems.length > 0) fm[currentKey] = listItems;

  if (Object.keys(fm).length === 0) return null;
  return {
    frontMatter: fm,
    body: normalized.slice(match[0].length),
    lineOffset: countLines(match[0]),
  };
}

/** Parse YAML front matter block. Returns null when no front matter is present. */
export function parseFrontMatter(text: string): FrontMatter | null {
  return splitFrontMatter(text)?.frontMatter ?? null;
}

/** Return the document text with the front matter block removed. */
export function stripFrontMatter(text: string): string {
  return splitFrontMatter(text)?.body ?? text;
}

// ---------------------------------------------------------------------------
const mermaidCache = new Map<string, string>();
let mermaidInstance: typeof import('mermaid').default | null = null;
let hljsInstance: typeof import('highlight.js/lib/common').default | null = null;
let katexRenderFn: ((elem: HTMLElement, options?: Record<string, unknown>) => void) | null = null;
let diagramCounter = 0;
let mermaidQueue: Promise<void> = Promise.resolve();

function runMermaidSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = mermaidQueue.then(fn, fn);
  mermaidQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

const CALLOUT_META: Record<string, { label: string; cls: string }> = {
  NOTE: { label: '说明 · NOTE', cls: 'callout-note' },
  TIP: { label: '提示 · TIP', cls: 'callout-tip' },
  IMPORTANT: { label: '重要 · IMPORTANT', cls: 'callout-important' },
  WARNING: { label: '注意 · WARNING', cls: 'callout-warning' },
  CAUTION: { label: '警告 · CAUTION', cls: 'callout-caution' },
};

function countLines(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
  return n;
}

export interface ParsedBlock {
  token: Token;
  raw: string;
  line: number;
  endLine: number;
}

export function parseMarkdownBlocks(text: string, lineOffset = 0): { blocks: ParsedBlock[]; headings: HeadingItem[] } {
  const normalized = text.replace(/\r\n/g, '\n');
  const tokens = blockMarked.lexer(normalized);
  const blocks: ParsedBlock[] = [];
  const headings: HeadingItem[] = [];

  let currentLine = 1 + lineOffset;
  let headingIdx = 0;

  for (const token of tokens) {
    const raw = token.raw || '';
    const lineSpan = countLines(raw);
    const startLine = currentLine;
    const endLine = Math.max(startLine, startLine + lineSpan - (raw.endsWith('\n') ? 1 : 0));
    currentLine += lineSpan;

    if (token.type === 'space') continue;

    if (token.type === 'heading') {
      const hToken = token as Token & { depth: number; text: string };
      headings.push({
        id: `heading-${headingIdx++}`,
        text: hToken.text.replace(/[*`_~]/g, ''),
        level: hToken.depth,
        line: startLine,
      });
    }

    blocks.push({ token, raw, line: startLine, endLine });
  }

  return { blocks, headings };
}

export function extractHeadingsFast(text: string): HeadingItem[] {
  const fm = splitFrontMatter(text);
  const { headings } = parseMarkdownBlocks(fm ? fm.body : text, fm ? fm.lineOffset : 0);
  return headings;
}

/**
 * Toggle the N-th task list checkbox (`- [ ]` / `- [x]`) in raw Markdown,
 * ignoring fenced code blocks.
 */
export function toggleTaskCheckboxInMarkdown(text: string, targetIndex: number): string {
  const hasCrlf = /\r\n/.test(text);
  const normalized = text.replace(/\r\n/g, '\n');
  const fm = splitFrontMatter(normalized);
  const startLine = fm ? fm.lineOffset : 0;
  const lines = normalized.split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let idx = 0;

  for (let i = startLine; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceChar = fenceMatch[1][0];
        fenceLen = fenceMatch[1].length;
      } else if (
        fenceMatch[1][0] === fenceChar &&
        fenceMatch[1].length >= fenceLen &&
        /^[ \t]*$/.test(line.slice(fenceMatch[0].length))
      ) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }
    if (inFence) continue;

    const taskMatch = /^((?:\s*>)*\s*(?:[-*+]|\d+\.)\s+\[)([ xX])(\](?:[ \t]|$))/.exec(line);
    if (taskMatch) {
      if (idx === targetIndex) {
        const nextMark = taskMatch[2] === ' ' ? 'x' : ' ';
        lines[i] = taskMatch[1] + nextMark + taskMatch[3] + line.slice(taskMatch[0].length);
        const joined = lines.join('\n');
        return hasCrlf ? joined.replace(/\n/g, '\r\n') : joined;
      }
      idx++;
    }
  }
  return text;
}

async function getHljs() {
  if (!hljsInstance) {
    const mod = await import('highlight.js/lib/common');
    hljsInstance = mod.default;
  }
  return hljsInstance;
}

async function getKatexAutoRender() {
  if (!katexRenderFn) {
    const mod = (await import('katex/contrib/auto-render')) as unknown as {
      default?: (elem: HTMLElement, options?: Record<string, unknown>) => void;
    };
    katexRenderFn = mod.default || (mod as unknown as (elem: HTMLElement, options?: Record<string, unknown>) => void);
  }
  return katexRenderFn;
}

async function getMermaid(dark: boolean) {
  if (!mermaidInstance) {
    const mod = await import('mermaid');
    mermaidInstance = mod.default;
  }
  mermaidInstance.initialize({
    startOnLoad: false,
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    securityLevel: 'strict',
    theme: dark ? 'dark' : 'default',
    maxTextSize: 50000,
    suppressErrorRendering: true,
  });
  return mermaidInstance;
}

function transformCalloutHtml(html: string): string {
  const m = /^<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:<br\s*\/?>|\s*\n)?([\s\S]*?)<\/p>([\s\S]*)<\/blockquote>\s*$/i.exec(
    html.trim()
  );
  if (!m) return html;
  const kind = m[1].toUpperCase();
  const meta = CALLOUT_META[kind];
  if (!meta) return html;
  const firstBody = m[2].trim();
  const rest = m[3] || '';
  const bodyHtml = (firstBody ? `<p>${firstBody}</p>` : '') + rest;
  return `<div class="callout ${meta.cls}"><div class="callout-title">${meta.label}</div><div class="callout-body">${bodyHtml}</div></div>`;
}

type HeadingTokenWithId = Token & { headingId?: string };

// ---------------------------------------------------------------------------
// Wiki-style [[link]] inline extension
// Syntax: [[TargetDoc]] or [[TargetDoc|Display Text]]
// ---------------------------------------------------------------------------
const WIKI_LINK_RE = /^\[\[([^\][\n]+?)(?:\|([^\][\n]*?))?\]\]/;

const wikiLinkExtension: Parameters<InstanceType<typeof Marked>['use']>[0] = {
  extensions: [
    {
      name: 'wikiLink',
      level: 'inline' as const,
      start(src: string) {
        return src.indexOf('[[');
      },
      tokenizer(src: string) {
        const match = WIKI_LINK_RE.exec(src);
        if (!match) return undefined;
        const target = match[1].trim();
        if (!target) return undefined;
        return {
          type: 'wikiLink',
          raw: match[0],
          target,
          display: match[2]?.trim() || target,
          tokens: [],
        };
      },
      renderer(token: Record<string, unknown>) {
        const safeTarget = escapeHtml(String(token.target || ''));
        const safeDisplay = escapeHtml(String(token.display || safeTarget));
        return '<a href="#" class="wiki-link" data-target="' + safeTarget + '">' + safeDisplay + '</a>';
      },
    },
  ],
};


const blockMarked = new Marked({ gfm: true, breaks: false });
blockMarked.use({
  renderer: {
    heading(t) {
      const id = (t as HeadingTokenWithId).headingId;
      const idAttr = id ? ` id="${id}"` : '';
      return `<h${t.depth}${idAttr}>${this.parser.parseInline(t.tokens)}</h${t.depth}>`;
    },
    code(t) {
      const lang = (t.lang || '').split(/\s+/)[0];
      if (lang.toLowerCase() === 'mermaid') {
        return `<pre data-lang="mermaid"><code class="language-mermaid">${escapeHtml(t.text)}</code></pre>`;
      }
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      const label = escapeHtml((lang || 'TEXT').toUpperCase());
      return `<div class="code-block"><div class="code-head"><span class="code-lang">${label}</span></div><pre data-lang="${escapeHtml(lang)}"><code${cls}>${escapeHtml(t.text)}</code></pre></div>`;
    },
    table(t) {
      const alignClass = (align: string | null | undefined) =>
        align === 'left' || align === 'center' || align === 'right' ? ` class="ta-${align}"` : '';
      const head = t.header
        .map((cell) => `<th${alignClass(cell.align)}>${this.parser.parseInline(cell.tokens)}</th>`)
        .join('');
      const body = t.rows
        .map(
          (row) =>
            `<tr>${row
              .map((cell) => `<td${alignClass(cell.align)}>${this.parser.parseInline(cell.tokens)}</td>`)
              .join('')}</tr>`
        )
        .join('');
      return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
    },
  },
});

// Register the wiki [[link]] extension
blockMarked.use(wikiLinkExtension);

function renderSingleBlockHtml(token: Token, headingId?: string): string {
  if (headingId) {
    (token as HeadingTokenWithId).headingId = headingId;
  }
  let html = blockMarked.parser([token]);
  if (token.type === 'blockquote') {
    html = transformCalloutHtml(html);
  }
  return DOMPurify.sanitize(html, {
    FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'iframe', 'object', 'embed', 'video', 'audio'],
    FORBID_ATTR: ['style', 'data-line', 'data-end-line'],
    ALLOW_DATA_ATTR: true,
    SANITIZE_NAMED_PROPS: true,
  });
}

async function enhanceBlockElement(
  el: HTMLElement,
  raw: string,
  docInfo: { id: string; path: string | null },
  dark: boolean,
  isStale: () => boolean
): Promise<boolean> {
  // Rewrite local images to a-image:// protocol
  for (const img of el.querySelectorAll('img')) {
    const src = img.getAttribute('src') || '';
    img.loading = 'lazy';
    if (!/^(https?:|data:|a-image:)/i.test(src)) {
      const params = new URLSearchParams({ src, ...(docInfo.path ? { doc: docInfo.path } : { draft: docInfo.id }) });
      img.src = `a-image://local/?${params.toString()}`;
    }
    img.onerror = () => {
      img.alt = `图片无法显示：${img.alt || src}`;
      img.classList.add('broken-image');
    };
  }

  // Enable interactive task checkboxes & mark parent list item
  for (const input of el.querySelectorAll('input')) {
    const li = input.closest('li');
    if (input.type === 'checkbox' && li) {
      input.disabled = false;
      input.classList.add('task-checkbox');
      li.classList.add('task-item');
      li.classList.toggle('done', input.checked);
    } else {
      input.remove();
    }
  }

  let complete = true;
  const markIncomplete = () => {
    complete = false;
    delete el.dataset.blockKey;
  };

  const tasks: Promise<void>[] = [];

  // Code highlighting & integrated header copy button
  const codeEls = [...el.querySelectorAll('pre code')];
  const mermaidEls = codeEls.filter((c) => c.classList.contains('language-mermaid'));
  const regularCodes = codeEls.filter((c) => !c.classList.contains('language-mermaid'));

  if (regularCodes.length > 0) {
    // Attach subtle always-visible copy button into integrated .code-head immediately
    for (const codeEl of regularCodes) {
      const codeBlock = codeEl.closest('.code-block');
      const head = codeBlock?.querySelector('.code-head');
      if (head && !head.querySelector('.code-copy')) {
        const btn = document.createElement('button');
        btn.className = 'code-copy';
        btn.type = 'button';
        btn.textContent = '复制代码';
        btn.onclick = async () => {
          try {
            await navigator.clipboard.writeText(codeEl.textContent || '');
            btn.textContent = '已复制';
            setTimeout(() => {
              btn.textContent = '复制代码';
            }, 1400);
          } catch {}
        };
        head.appendChild(btn);
      }
    }

    tasks.push(
      getHljs().then((hljs) => {
        if (isStale()) {
          markIncomplete();
          return;
        }
        for (const codeEl of regularCodes) {
          const lang = [...codeEl.classList].find((c) => c.startsWith('language-'))?.slice(9) || '';
          if (lang && hljs.getLanguage(lang)) {
            codeEl.innerHTML = hljs.highlight(codeEl.textContent || '', { language: lang }).value;
          }
        }
      })
    );
  }

  // KaTeX math
  if (/\$|\\\(|\\\[/.test(raw)) {
    tasks.push(
      getKatexAutoRender().then((renderMath) => {
        if (isStale()) {
          markIncomplete();
          return;
        }
        renderMath(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false },
            { left: '\\[', right: '\\]', display: true },
          ],
          throwOnError: false,
          trust: false,
          strict: 'ignore',
        });
      })
    );
  }

  // Mermaid diagrams
  if (mermaidEls.length > 0) {
    tasks.push(
      (async () => {
        const themeKey = dark ? 'dark' : 'default';
        for (const codeEl of mermaidEls) {
          if (isStale()) {
            markIncomplete();
            return;
          }
          const src = codeEl.textContent || '';
          const cacheKey = `${themeKey}:${src}`;
          const fig = document.createElement('figure');
          fig.className = 'mermaid';
          fig.title = '点击放大查看图表';
          let svg = mermaidCache.get(cacheKey);
          if (svg) {
            mermaidCache.delete(cacheKey);
            mermaidCache.set(cacheKey, svg);
            fig.innerHTML = svg;
            codeEl.parentElement?.replaceWith(fig);
          } else {
            try {
              const rendered = await runMermaidSerialized(async () => {
                if (isStale()) return null;
                const mermaid = await getMermaid(dark);
                if (isStale()) return null;
                const res = await mermaid.render(`diagram-${++diagramCounter}`, src);
                return res.svg;
              });
              if (!rendered || isStale()) {
                markIncomplete();
                return;
              }
              svg = DOMPurify.sanitize(rendered, {
                USE_PROFILES: { svg: true, svgFilters: true },
                ADD_TAGS: ['foreignObject'],
                ADD_ATTR: ['xmlns'],
                SANITIZE_NAMED_PROPS: true,
              });
              if (mermaidCache.size >= 120) {
                const firstKey = mermaidCache.keys().next().value;
                if (firstKey) mermaidCache.delete(firstKey);
              }
              mermaidCache.set(cacheKey, svg);
              fig.innerHTML = svg;
              codeEl.parentElement?.replaceWith(fig);
            } catch {
              if (isStale()) {
                markIncomplete();
                return;
              }
              const err = document.createElement('div');
              err.className = 'render-error';
              err.textContent = '流程图语法有误，请在编辑模式检查。';
              codeEl.parentElement?.prepend(err);
            }
          }
        }
      })()
    );
  }

  const results = await Promise.allSettled(tasks);
  if (results.some((r) => r.status === 'rejected')) complete = false;
  return complete;
}

const renderVersions = new WeakMap<HTMLElement, number>();

export async function renderMarkdownIncremental(
  container: HTMLElement,
  text: string,
  docInfo: { id: string; path: string | null },
  dark: boolean
): Promise<HeadingItem[]> {
  const version = (renderVersions.get(container) || 0) + 1;
  renderVersions.set(container, version);
  const isStale = () => renderVersions.get(container) !== version;

  const fm = splitFrontMatter(text);
  const { blocks, headings } = parseMarkdownBlocks(fm ? fm.body : text, fm ? fm.lineOffset : 0);
  const existingByKey = new Map<string, HTMLElement[]>();
  for (const child of container.children) {
    const el = child as HTMLElement;
    const key = el.dataset.blockKey;
    if (!key) continue;
    const list = existingByKey.get(key);
    if (list) list.push(el);
    else existingByKey.set(key, [el]);
  }

  let headingCursor = 0;
  const enhanceQueue: Promise<void>[] = [];
  const nextNodes: HTMLElement[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const headingId = b.token.type === 'heading' ? headings[headingCursor++]?.id : undefined;
    const blockKey = `${docInfo.path || docInfo.id}|${dark ? 'd' : 'l'}|${b.raw}`;

    const bucket = existingByKey.get(blockKey);
    const existing = bucket?.shift();
    if (existing) {
      existing.dataset.line = String(b.line);
      existing.dataset.endLine = String(b.endLine);
      if (headingId) {
        existing.querySelector('h1,h2,h3,h4,h5,h6')?.setAttribute('id', headingId);
      }
      nextNodes.push(existing);
      continue;
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'md-block';
    wrapper.dataset.line = String(b.line);
    wrapper.dataset.endLine = String(b.endLine);
    wrapper.innerHTML = renderSingleBlockHtml(b.token, headingId);
    nextNodes.push(wrapper);

    enhanceQueue.push(
      enhanceBlockElement(wrapper, b.raw, docInfo, dark, isStale).then((completed) => {
        if (completed && !isStale()) {
          wrapper.dataset.blockKey = blockKey;
        }
      })
    );
  }

  for (let i = 0; i < nextNodes.length; i++) {
    const target = nextNodes[i];
    const currentAtIndex = container.children[i] as HTMLElement | undefined;
    if (currentAtIndex !== target) {
      container.insertBefore(target, currentAtIndex || null);
    }
  }

  while (container.children.length > nextNodes.length) {
    container.lastElementChild?.remove();
  }

  await Promise.allSettled(enhanceQueue);

  if (!isStale()) {
    let taskIdx = 0;
    for (const cb of container.querySelectorAll<HTMLInputElement>('input.task-checkbox')) {
      cb.dataset.taskIndex = String(taskIdx++);
    }
  }

  return headings;
}

export function applySearchHighlights(container: HTMLElement, query: string): void {
  for (const mark of container.querySelectorAll('mark[data-search]')) {
    mark.replaceWith(document.createTextNode(mark.textContent || ''));
  }
  container.normalize();
  const q = query.trim();
  if (!q) return;

  const re = new RegExp(escapeRegExp(q), 'giu');
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return node.parentElement?.closest('.katex,.mermaid,button,.code-head')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });

  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  for (const node of nodes) {
    const text = node.textContent || '';
    re.lastIndex = 0;
    let match = re.exec(text);
    if (!match) continue;
    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    while (match) {
      if (match.index > lastIdx) {
        frag.append(document.createTextNode(text.slice(lastIdx, match.index)));
      }
      const mark = document.createElement('mark');
      mark.dataset.search = 'true';
      mark.textContent = match[0];
      frag.append(mark);
      lastIdx = match.index + match[0].length;
      if (match[0].length === 0) break;
      match = re.exec(text);
    }
    if (lastIdx < text.length) {
      frag.append(document.createTextNode(text.slice(lastIdx)));
    }
    node.replaceWith(frag);
  }
}