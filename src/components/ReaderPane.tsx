import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { FileText, FolderOpen } from 'lucide-react';
import type { DocTab, HeadingItem } from '../types';
import { applySearchHighlights, renderMarkdownIncremental } from '../lib/markdown';
import type { LightboxPayload } from './LightboxModal';

export interface ReaderHandle {
  scrollToLine: (line: number) => void;
  getLineAtTop: () => number;
}

interface ReaderPaneProps {
  tab: DocTab | null;
  dark: boolean;
  adaptiveWidth: boolean;
  localSearchQuery: string;
  onHeadingsChange: (headings: HeadingItem[]) => void;
  onActiveHeadingChange: (id: string | null) => void;
  onScrollLine?: (line: number) => void;
  onLinkClick: (href: string) => void;
  onToggleTask: (taskIndex: number) => void;
  onOpenLightbox: (payload: LightboxPayload) => void;
  onChooseFolder: () => void;
  onOpenFile: () => void;
}

export const ReaderPane = forwardRef<ReaderHandle, ReaderPaneProps>(
  (
    {
      tab,
      dark,
      adaptiveWidth,
      localSearchQuery,
      onHeadingsChange,
      onActiveHeadingChange,
      onScrollLine,
      onLinkClick,
      onToggleTask,
      onOpenLightbox,
      onChooseFolder,
      onOpenFile,
    },
    ref
  ) => {
    const scrollRef = useRef<HTMLDivElement>(null);
    const proseRef = useRef<HTMLElement>(null);
    const suppressScrollRef = useRef(false);
    const timerRef = useRef<number | null>(null);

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
        if (localSearchQuery) {
          applySearchHighlights(proseRef.current, localSearchQuery);
        }
      }, delay);

      return () => {
        cancelled = true;
        if (timerRef.current) window.clearTimeout(timerRef.current);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab?.id, tab?.text, tab?.path, dark]);

    // Apply search highlights independently
    useEffect(() => {
      if (!proseRef.current || !tab) return;
      applySearchHighlights(proseRef.current, localSearchQuery);
    }, [localSearchQuery, tab?.id]);

    // ScrollSpy + scroll-sync reporting
    useEffect(() => {
      const container = scrollRef.current;
      if (!container) return;
      let rafId = 0;

      const onScroll = () => {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (!proseRef.current || !container) return;
          const containerTop = container.getBoundingClientRect().top;

          // Active heading detection
          const headingEls = proseRef.current.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]');
          let activeId: string | null = null;
          for (const el of headingEls) {
            const top = el.getBoundingClientRect().top - containerTop;
            if (top <= 72) activeId = el.id;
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
                const progress = Math.max(0, Math.min(1, (containerTop - rect.top) / Math.max(1, rect.height)));
                onScrollLine(startLine + progress * Math.max(1, endLine - startLine + 1));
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
    }, [onActiveHeadingChange, onScrollLine]);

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

      // Interactive task list checkbox
      const cb = target.closest<HTMLInputElement>('input.task-checkbox');
      if (cb && cb.dataset.taskIndex !== undefined) {
        onToggleTask(Number(cb.dataset.taskIndex));
        return;
      }

      // Clickable image -> Lightbox
      const img = target.closest<HTMLImageElement>('img:not(.broken-image)');
      if (img && !target.closest('a')) {
        onOpenLightbox({ kind: 'image', src: img.src, alt: img.alt });
        return;
      }

      // Clickable Mermaid diagram -> Lightbox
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
      const href = a.getAttribute('href') || '';
      if (href.startsWith('#') && proseRef.current) {
        const id = decodeURIComponent(href.slice(1));
        const anchorTarget = proseRef.current.querySelector(`#${CSS.escape(id)}`);
        anchorTarget?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      onLinkClick(href);
    };

    if (!tab) {
      return (
        <section className="pane-contain flex-1 flex flex-col items-center justify-center h-full bg-[var(--md-bg)] px-6 text-center select-none">
          <div className="max-w-sm space-y-5">
            <div className="space-y-2">
              <h1 className="text-xl font-semibold tracking-tight text-[var(--md-ink)]">ApolloMarkdown</h1>
              <p className="text-[13.5px] text-[var(--md-muted)] leading-relaxed">
                本地优先的静谧阅读与写作空间。打开一个工作区文件夹或直接拖入 Markdown 文档开始。
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onChooseFolder}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--md-accent)] text-white text-[13px] font-medium cursor-pointer hover:opacity-90 transition-opacity"
              >
                <FolderOpen className="w-4 h-4" />
                <span>打开工作区</span>
              </button>
              <button
                type="button"
                onClick={onOpenFile}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--md-line)] bg-[var(--md-side)] text-[var(--md-ink)] text-[13px] font-medium cursor-pointer hover:border-[var(--md-accent)] transition-colors"
              >
                <FileText className="w-4 h-4 text-[var(--md-muted)]" />
                <span>打开文档</span>
              </button>
            </div>
          </div>
        </section>
      );
    }

    return (
      <section ref={scrollRef} className="pane-contain flex-1 h-full min-w-0 overflow-y-auto bg-[var(--md-bg)]">
        <article
          ref={proseRef}
          onClick={handleClick}
          className={`prose ${adaptiveWidth ? 'adaptive-width' : ''}`}
        />
      </section>
    );
  }
);

ReaderPane.displayName = 'ReaderPane';
