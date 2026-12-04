import type { AppSettings, DocTab } from '../types';
import { ipc } from './desktop';
import { renderMarkdownIncremental } from './markdown';
import { getCodeFontFamily, getReadingFontFamily, isDarkSurface, resolveAccentColors, resolveSurfaceColors } from './themes';

interface WordRun {
  text?: string;
  bold?: boolean;
  italics?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: string | null;
  image?: string;
  width?: number;
  height?: number;
}

interface WordTableCell {
  runs: WordRun[];
  align: 'left' | 'center' | 'right';
}

interface WordBlock {
  type: 'heading' | 'table' | 'paragraph';
  level?: number;
  runs?: WordRun[];
  rows?: WordTableCell[][];
  code?: boolean;
  quote?: boolean;
}

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
}

async function svgToPngData(svg: SVGSVGElement, background = '#ffffff'): Promise<{ image: string; width: number; height: number }> {
  const rect = svg.getBoundingClientRect();
  const vb = svg.viewBox?.baseVal;
  const width = Math.max(1, Math.round(rect.width || vb?.width || Number(svg.getAttribute('width')) || 600));
  const height = Math.max(1, Math.round(rect.height || vb?.height || Number(svg.getAttribute('height')) || 320));
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  const serialized = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialized);
  await img.decode();
  const scale = Math.min(2, 2400 / Math.max(1, width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { image: canvas.toDataURL('image/png'), width, height };
}

function collectRuns(root: Node, initialStyle: Partial<WordRun> = {}): WordRun[] {
  const runs: WordRun[] = [];
  const walk = (node: Node, style: Partial<WordRun> = {}) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent) runs.push({ text: node.textContent, ...style });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (el.classList?.contains('katex')) {
      const ann = el.querySelector('annotation[encoding="application/x-tex"]');
      runs.push({ text: ann ? ann.textContent || '' : el.textContent || '', italics: true, ...style });
      return;
    }
    const tag = el.tagName;
    const next = { ...style };
    if (tag === 'BR') {
      runs.push({ text: '\n' });
      return;
    }
    if (tag === 'INPUT' && (el as HTMLInputElement).type === 'checkbox') {
      runs.push({ text: (el as HTMLInputElement).checked ? '☑ ' : '☐ ', ...style });
      return;
    }
    if (tag === 'STRONG' || tag === 'B') next.bold = true;
    if (tag === 'EM' || tag === 'I') next.italics = true;
    if (tag === 'DEL' || tag === 'S') next.strike = true;
    if (tag === 'CODE') next.code = true;
    if (tag === 'A') next.link = el.getAttribute('href');
    if (tag === 'IMG') {
      const img = el as HTMLImageElement;
      let src = img.src;
      if (!/^data:image\/(png|jpeg|gif|bmp);base64,/.test(src)) {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 2400 / Math.max(1, img.naturalWidth, img.naturalHeight));
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
        src = canvas.toDataURL('image/png');
      }
      runs.push({ image: src, width: img.naturalWidth, height: img.naturalHeight });
      return;
    }
    for (const child of el.childNodes) walk(child, next);
  };
  walk(root, initialStyle);
  return runs;
}

export async function buildExportPayload(doc: DocTab, settings: AppSettings): Promise<{ html: string; blocks: WordBlock[] }> {
  const stage = document.createElement('div');
  stage.style.cssText = 'position:absolute;left:-20000px;top:0;width:900px;pointer-events:none';
  const article = document.createElement('article');
  article.className = 'prose';
  stage.append(article);
  document.body.append(stage);

  try {
    const useTheme = !!settings.exportTheme;
    const dark = useTheme && isDarkSurface(settings.theme);
    const surface = useTheme ? resolveSurfaceColors(settings.theme) : resolveSurfaceColors('pure');
    const accent = resolveAccentColors(settings.accent, dark);
    const fontFamily = getReadingFontFamily(settings.font);
    const codeFontFamily = getCodeFontFamily(settings.codeFont);

    await renderMarkdownIncremental(article, doc.text, { id: doc.id, path: doc.path }, dark);

    for (const btn of article.querySelectorAll('button')) btn.remove();

    for (const img of article.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '';
      if (src.startsWith('a-image:')) {
        const u = new URL(src);
        img.src = await ipc<string>('imageData', {
          path: doc.path,
          id: doc.id,
          src: u.searchParams.get('src'),
        });
      } else if (/^https?:/i.test(src)) {
        throw new Error('导出暂不包含远程图片，请先将图片保存到文档文件夹后插入。');
      }
      img.removeAttribute('loading');
    }

    await Promise.all(
      [...article.querySelectorAll('img')].map((img) =>
        img.decode().catch(() => {
          throw new Error('图片无法解码，导出已取消');
        })
      )
    );

    // Flatten .md-block wrappers for Word conversion
    const blocks: WordBlock[] = [];
    const topElements: Element[] = [];
    for (const wrapper of article.children) {
      if (wrapper.classList.contains('md-block')) {
        topElements.push(...wrapper.children);
      } else {
        topElements.push(wrapper);
      }
    }

    for (const el of topElements) {
      const targetEl = el.classList.contains('table-wrap')
        ? el.querySelector('table') || el
        : el.classList.contains('code-block')
          ? el.querySelector('pre') || el
          : el;
      const tag = targetEl.tagName;
      if (/^H[1-6]$/.test(tag)) {
        blocks.push({ type: 'heading', level: Number(tag[1]), runs: collectRuns(targetEl) });
      } else if (tag === 'TABLE') {
        const table = targetEl as HTMLTableElement;
        blocks.push({
          type: 'table',
          rows: [...table.rows].map((row) =>
            [...row.cells].map((cell) => ({
              runs: collectRuns(cell, cell.tagName === 'TH' ? { bold: true } : {}),
              align: cell.classList.contains('ta-center')
                ? 'center'
                : cell.classList.contains('ta-right')
                  ? 'right'
                  : 'left',
            }))
          ),
        });
      } else if (tag === 'UL' || tag === 'OL') {
        const children = [...targetEl.children];
        children.forEach((li, idx) => {
          blocks.push({
            type: 'paragraph',
            runs: [{ text: tag === 'UL' ? '• ' : `${idx + 1}. ` }, ...collectRuns(li)],
          });
        });
      } else if (tag === 'FIGURE' && targetEl.querySelector('svg')) {
        try {
          const png = await svgToPngData(targetEl.querySelector('svg')!, surface.bg);
          blocks.push({ type: 'paragraph', runs: [png] });
        } catch {
          blocks.push({ type: 'paragraph', runs: [{ text: '[流程图] ' + (targetEl.textContent || '').trim() }] });
        }
      } else {
        blocks.push({
          type: 'paragraph',
          runs: collectRuns(targetEl),
          code: tag === 'PRE',
          quote: tag === 'BLOCKQUOTE' || targetEl.classList.contains('callout'),
        });
      }
    }

    // Inline stylesheets (including KaTeX fonts)
    const cssParts: string[] = [];
    for (const sheet of document.styleSheets) {
      try {
        let css = [...sheet.cssRules].map((r) => r.cssText).join('\n');
        const base = sheet.href || document.baseURI;
        const urls = [...css.matchAll(/url\(["']?([^)'"\s]+)["']?\)/g)];
        for (const m of urls) {
          if (m[1].startsWith('data:')) continue;
          const u = new URL(m[1], base);
          if (u.origin !== location.origin) continue;
          const resp = await fetch(u);
          if (!resp.ok) continue;
          const blob = await resp.blob();
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          css = css.replaceAll(m[0], `url("${dataUrl}")`);
        }
        cssParts.push(css);
      } catch {}
    }

    const rootStyle = document.documentElement.style;
    const inheritedVars = Array.from({ length: rootStyle.length }, (_, i) => rootStyle[i])
      .filter((n) => n.startsWith('--'))
      .map((n) => `        ${n}: ${rootStyle.getPropertyValue(n)};`)
      .join('\n');

    const exportCss = `
      html, body {
        height: auto !important;
        overflow: visible !important;
        margin: 0;
        background: ${surface.bg};
        color: ${surface.ink};
${inheritedVars}
        --md-bg: ${surface.bg};
        --md-side: ${surface.side};
        --md-elevated: ${surface.elevated};
        --md-ink: ${surface.ink};
        --md-secondary: ${surface.secondary};
        --md-muted: ${surface.muted};
        --md-line: ${surface.line};
        --md-line-strong: ${surface.lineStrong};
        --md-code-bg: ${surface.codeBg};
        --md-code-head: ${surface.codeHead};
        --md-accent: ${accent.accent};
        --md-tint: ${accent.tint};
        --read-size: ${settings.size}px;
        --read-leading: ${settings.leading};
        --read-spacing: ${settings.spacing}px;
        --read-margin: ${settings.margin}px;
        --read-font: ${fontFamily};
        --code-font: ${codeFontFamily};
        --read-width: 900px;
      }
      .prose {
        display: block;
        max-width: 900px;
        margin: auto;
        padding: 28px ${settings.margin}px 44px;
      }
      .prose pre { white-space: pre-wrap; }
      .prose img { max-width: 100%; height: auto; }
      .mermaid svg { max-width: 100%; height: auto; }
      @page { margin: 12mm; }
      @media print { h1, h2, h3 { break-after: avoid; } img, tr { break-inside: avoid; } }
    `;

    const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline';"><title>${escapeHtml(
      doc.name
    )}</title><style>${cssParts.join('\n').replace(/<\/style/gi, '<\\/style')}\n${exportCss}</style></head><body><main><article class="prose">${
      article.innerHTML
    }</article></main></body></html>`;

    return { html, blocks };
  } finally {
    stage.remove();
  }
}
