import React, { useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from 'react';
import { FilePlus2, FileText, FolderOpen } from 'lucide-react';
import type { DocTab, FlatFileEntry, FrontMatter, HeadingItem } from '../types';
import { applySearchHighlights, parseFrontMatter, renderMarkdownIncremental } from '../lib/markdown';
import type { LightboxPayload } from './LightboxModal';
import { shortcutLabel } from '../lib/platform';

export interface ReaderHandle {
  scrollToLine: (line: number) => void;
  getLineAtTop: () => number;
}

interface ReaderPaneProps {
  tab: DocTab | null;
  dark: boolean;
  adaptiveWidth: boolean;
  localSearchQuery: string;
  workspaceFolder: string;
  recentFiles: FlatFileEntry[];
  onHeadingsChange: (headings: HeadingItem[]) => void;
  onActiveHeadingChange: (id: string | null) => void;
  onProgressChange: (percent: number) => void;
  onScrollLine?: (line: number) => void;
  onLinkClick: (href: string) => void;
  onToggleTask: (taskIndex: number) => void;
  onOpenLightbox: (payload: LightboxPayload) => void;
  onNewDoc: () => void;
  onChooseFolder: () => void;
  onOpenFile: () => void;
  onOpenDoc: (filePath: string) => void;
}

function folderHint(tab: DocTab, workspaceFolder: string): string {
  if (tab.folder && workspaceFolder && tab.folder.startsWith(workspaceFolder)) {
    const rel = tab.folder.slice(workspaceFolder.length).replace(/^[\\/]/, '');
    return rel || '根目录';
  }
  if (tab.folder) {
    return tab.folder.split(/[\\/]/).filter(Boolean).at(-1) || '本地文档';
  }
  return '本地草稿';
}

export const ReaderPane = forwardRef<ReaderHandle, ReaderPaneProps>(
  (
    {
      tab,
      dark,
      adaptiveWidth,
      localSearchQuery,
      workspaceFolder,
      recentFiles,
      onHeadingsChange,
      onActiveHeadingChange,
      onProgressChange,
      onScrollLine,
      onLinkClick,
      onToggleTask,
      onOpenLightbox,
      onNewDoc,
      onChooseFolder,
      onOpenFile,
      onOpenDoc,
    },
    ref
  ) => {
    const scrollRef = useRef<HTMLDivElement>(null);
    const proseRef = useRef<HTMLElement>(null);
    const suppressScrollRef = useRef(false);
    const timerRef = useRef<number | null>(null);
    const localSearchQueryRef = useRef(localSearchQuery);
    localSearchQueryRef.current = localSearchQuery;
    const [progress, setProgress] = useState(0);

    const frontMatter = useMemo<FrontMatter | null>(
      () => (tab ? parseFrontMatter(tab.text) : null),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [tab?.id, tab?.text]
    );

    // Reset progress when switching tabs
    useEffect(() => {
      setProgress(0);
      onProgressChange(0);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab?.id]);

    // Incremental block-diff render with adaptive debounce
    useEffect(() => {
      if (!tab || !proseRef.current) return;
      const delay = tab.text.length > 30000 ? 180 : 60;
      if (timerRef.current) window.clearTimeout(timerRef.current);

      let cancelled = false;
      timerRef.current = window.setTimeout(async () => {
        if (cancelled || !proseRef.current) return;
        const headings = await renderMarkdownIncremental(
          proseRef.current,
          tab.text,
          { id: tab.id, path: tab.path },
          dark
        );
        if (cancelled || !proseRef.current) return;
        onHeadingsChange(headings);
        if (headings.length > 0 && (scrollRef.current?.scrollTop || 0) < 24) {
          onActiveHeadingChange(headings[0].id);
        }
        if (localSearchQueryRef.current) {
          applySearchHighlights(proseRef.current, localSearchQueryRef.current);
        }
      }, delay);

      return () => {
        cancelled = true;
        if (timerRef.current) window.clearTimeout(timerRef.current);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab?.id, tab?.text, tab?.path, dark]);

    // Apply search highlights independently
    const hasTab = Boolean(tab);
    useEffect(() => {
      if (!proseRef.current || !hasTab) return;
      applySearchHighlights(proseRef.current, localSearchQuery);
    }, [localSearchQuery, hasTab]);

    // ScrollSpy + 2px Reading Progress Bar + scroll-sync reporting
    useEffect(() => {
      const container = scrollRef.current;
      if (!container) return;
      let rafId = 0;

      const onScroll = () => {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (!proseRef.current || !container) return;

          const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
          const pct = maxScroll > 0 ? Math.min(100, Math.round((container.scrollTop / maxScroll) * 100)) : 0;
          setProgress(pct);
          onProgressChange(pct);

          const containerTop = container.getBoundingClientRect().top;

          // Active heading detection
          const headingEls = proseRef.current.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]');
          let activeId: string | null = headingEls[0]?.id || null;
          for (const el of headingEls) {
            const top = el.getBoundingClientRect().top - containerTop;
            if (top <= 84) activeId = el.id;
            else break;
          }
          onActiveHeadingChange(activeId);

          if (!suppressScrollRef.current && onScrollLine) {
            const blocks = proseRef.current.querySelectorAll<HTMLElement>('.md-block[data-line]');
            for (const b of blocks) {
              const rect = b.getBoundingClientRect();
              if (rect.bottom >= containerTop + 8) {
                const startLine = Number(b.dataset.line) || 1;
                const endLine = Number(b.dataset.endLine) || startLine;
                const frac = Math.max(0, Math.min(1, (containerTop - rect.top) / Math.max(1, rect.height)));
                onScrollLine(startLine + frac * Math.max(1, endLine - startLine + 1));
                break;
              }
            }
          }
        });
      };

      container.addEventListener('scroll', onScroll, { passive: true });
      return () => {
        container.removeEventListener('scroll', onScroll);
        if (rafId) cancelAnimationFrame(rafId);
      };
    }, [onActiveHeadingChange, onProgressChange, onScrollLine]);

    useImperativeHandle(ref, () => ({
      scrollToLine(targetLine: number) {
        const container = scrollRef.current;
        const prose = proseRef.current;
        if (!container || !prose) return;
        const blocks = [...prose.querySelectorAll<HTMLElement>('.md-block[data-line]')];
        if (!blocks.length) return;

        let target = blocks[0];
        for (const b of blocks) {
          const line = Number(b.dataset.line) || 1;
          if (line <= targetLine) target = b;
          else break;
        }
        const startLine = Number(target.dataset.line) || 1;
        const endLine = Number(target.dataset.endLine) || startLine;
        const span = Math.max(1, endLine - startLine + 1);
        const frac = Math.max(0, Math.min(1, (targetLine - startLine) / span));

        suppressScrollRef.current = true;
        const top = target.offsetTop + frac * target.offsetHeight - 16;
        container.scrollTop = Math.max(0, top);
        requestAnimationFrame(() => {
          suppressScrollRef.current = false;
        });
      },
      getLineAtTop() {
        const container = scrollRef.current;
        const prose = proseRef.current;
        if (!container || !prose) return 1;
        const containerTop = container.getBoundingClientRect().top;
        for (const b of prose.querySelectorAll<HTMLElement>('.md-block[data-line]')) {
          const rect = b.getBoundingClientRect();
          if (rect.bottom >= containerTop + 8) {
            return Number(b.dataset.line) || 1;
          }
        }
        return 1;
      },
    }));

    const handleClick = (e: React.MouseEvent) => {
      const target = e.target as HTMLElement;

      const cb = target.closest<HTMLInputElement>('input.task-checkbox');
      if (cb && cb.dataset.taskIndex !== undefined) {
        onToggleTask(Number(cb.dataset.taskIndex));
        return;
      }

      const img = target.closest<HTMLImageElement>('img:not(.broken-image)');
      if (img && !target.closest('a')) {
        onOpenLightbox({ kind: 'image', src: img.src, alt: img.alt });
        return;
      }

      const fig = target.closest<HTMLElement>('figure.mermaid');
      if (fig) {
        const svg = fig.querySelector('svg');
        if (svg) {
          onOpenLightbox({ kind: 'svg', svgHtml: svg.outerHTML, alt: 'Mermaid 流程图' });
          return;
        }
      }

      const a = target.closest('a');
      if (!a) return;
      e.preventDefault();
      if (a.classList.contains('wiki-link') && a.dataset.target) {
        onLinkClick('wiki://' + encodeURIComponent(a.dataset.target));
        return;
      }
      const href = a.getAttribute('href') || '';
      if (href.startsWith('#') && proseRef.current) {
        const id = decodeURIComponent(href.slice(1));
        if (id) {
          const anchorTarget = proseRef.current.querySelector(`#${CSS.escape(id)}`);
          anchorTarget?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      onLinkClick(href);
    };

    if (!tab) {
      const quickList = recentFiles.slice(0, 5);
      return (
        <section className="pane-contain flex-1 flex items-center justify-center h-full bg-[var(--md-bg)] px-9 py-9 select-none overflow-y-auto">
          <div className="w-full max-w-[520px] flex flex-col gap-6">
            <div className="space-y-1.5">
              <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[var(--md-ink)]">ApolloMarkdown</h1>
              <p className="text-[13.5px] text-[var(--md-muted)] leading-[1.65]">
                本地优先的静谧阅读与写作书房。选择左侧工作区文档，或从下方快速开启一篇笔记。
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={onNewDoc}
                style={{ borderColor: 'color-mix(in srgb, var(--md-accent) 32%, transparent)' }}
                className="p-3.5 rounded-[11px] border bg-[var(--md-tint)] text-left flex flex-col gap-1 cursor-pointer transition-all hover:border-[var(--md-accent)] hover:-translate-y-[1px]"
              >
                <span className="text-[13px] font-semibold text-[var(--md-ink)] flex items-center gap-1.5">
                  <FilePlus2 className="w-3.5 h-3.5 text-[var(--md-accent)] shrink-0" />
                  <span>新建文档</span>
                </span>
                <span className="text-[11.5px] text-[var(--md-muted)]">立即写作 · {shortcutLabel('Mod+N')}</span>
              </button>

              <button
                type="button"
                onClick={onChooseFolder}
                className="p-3.5 rounded-[11px] border border-[var(--md-line)] bg-[var(--md-elevated)] text-left flex flex-col gap-1 cursor-pointer transition-all hover:border-[var(--md-accent)] hover:-translate-y-[1px]"
              >
                <span className="text-[13px] font-semibold text-[var(--md-ink)] flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-[var(--md-accent)] shrink-0" />
                  <span>打开工作区</span>
                </span>
                <span className="text-[11.5px] text-[var(--md-muted)]">切换目录 · {shortcutLabel('Mod+Shift+O')}</span>
              </button>

              <button
                type="button"
                onClick={onOpenFile}
                className="p-3.5 rounded-[11px] border border-[var(--md-line)] bg-[var(--md-elevated)] text-left flex flex-col gap-1 cursor-pointer transition-all hover:border-[var(--md-accent)] hover:-translate-y-[1px]"
              >
                <span className="text-[13px] font-semibold text-[var(--md-ink)] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[var(--md-muted)] shrink-0" />
                  <span>打开文档</span>
                </span>
                <span className="text-[11.5px] text-[var(--md-muted)]">单篇阅读 · {shortcutLabel('Mod+O')}</span>
              </button>
            </div>

            {quickList.length > 0 && (
              <div className="border-t border-[var(--md-line)] pt-4 flex flex-col gap-1">
                <div className="text-[11px] font-semibold text-[var(--md-muted)] tracking-[0.03em] mb-1">
                  工作区文档
                </div>
                {quickList.map((f) => {
                  const dir = f.relPath.includes('/') ? f.relPath.slice(0, f.relPath.lastIndexOf('/')) : '根目录';
                  return (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => onOpenDoc(f.path)}
                      className="-mx-2.5 px-2.5 py-[7px] rounded-[8px] flex items-center justify-between gap-4 text-[12.5px] text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors text-left"
                    >
                      <span className="truncate">{f.name}</span>
                      <span className="font-mono text-[11px] text-[var(--md-muted)] shrink-0">{dir}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      );
    }

    const eyebrowFolder = folderHint(tab, workspaceFolder);

    return (
      <section className="pane-contain relative flex-1 flex flex-col h-full min-w-0 bg-[var(--md-bg)]">
        {/* 2px Real-Time Reading Progress Hairline */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-transparent z-[6] pointer-events-none">
          <div
            className="h-full bg-[var(--md-accent)] opacity-80 transition-[width] duration-90 ease-linear"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto scroll-smooth">
          <div
            className={`prose ${adaptiveWidth ? 'adaptive-width' : ''}`}
            style={{ paddingBottom: 0, paddingTop: adaptiveWidth ? '24px' : '32px' }}
          >
            {/* Front matter metadata card */}
            {frontMatter && (
              <div className="mb-4 px-3.5 py-2.5 rounded-[10px] border border-[var(--md-line)] bg-[var(--md-elevated)] text-[12px] text-[var(--md-secondary)] space-y-1 select-none">
                {frontMatter.title && (
                  <div className="font-semibold text-[13.5px] text-[var(--md-ink)] leading-snug">
                    {frontMatter.title}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {frontMatter.author && (
                    <span className="flex items-center gap-1">
                      <span className="opacity-50">作者</span>
                      <span className="text-[var(--md-ink)]">{frontMatter.author}</span>
                    </span>
                  )}
                  {frontMatter.date && (
                    <span className="flex items-center gap-1">
                      <span className="opacity-50">日期</span>
                      <span className="font-mono tabular-nums">{String(frontMatter.date)}</span>
                    </span>
                  )}
                  {frontMatter.status && (
                    <span className="px-1.5 py-px rounded-md text-[11px] font-medium border border-[var(--md-accent)] text-[var(--md-accent)] bg-[var(--md-tint)]">
                      {String(frontMatter.status)}
                    </span>
                  )}
                </div>
                {frontMatter.description && (
                  <div className="text-[11.5px] text-[var(--md-secondary)] leading-relaxed">
                    {String(frontMatter.description)}
                  </div>
                )}
                {Array.isArray(frontMatter.tags) && frontMatter.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {frontMatter.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-px rounded-md text-[11px] bg-[var(--md-hover)] text-[var(--md-secondary)]"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="text-[11.5px] font-mono text-[var(--md-muted)] mb-2.5 flex items-center gap-2.5 select-none">
              <span>{eyebrowFolder}</span>
              <span className="opacity-45">·</span>
              <span className="tabular-nums">{tab.text.length.toLocaleString()} 字</span>
            </div>
          </div>
          <article
            ref={proseRef}
            onClick={handleClick}
            className={`prose ${adaptiveWidth ? 'adaptive-width' : ''}`}
            style={{ paddingTop: 0 }}
          />
        </div>
      </section>
    );
  }
);

ReaderPane.displayName = 'ReaderPane';
