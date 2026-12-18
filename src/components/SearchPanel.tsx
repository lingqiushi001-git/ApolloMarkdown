import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { DocTab, SearchMatch } from '../types';
import { ipc } from '../lib/desktop';
import { escapeRegExp } from '../lib/pathUtils';

/** Render snippet with the query term highlighted */
function SnippetHighlight({ text, query }: { text: string; query: string }) {
  if (!query) return <span>{text}</span>;
  const re = new RegExp(escapeRegExp(query), 'iu');
  const match = re.exec(text);
  if (!match) return <span>{text}</span>;
  const idx = match.index;
  const len = match[0].length;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[var(--md-accent)] text-white rounded-[2px] px-px not-italic">{text.slice(idx, idx + len)}</mark>
      {text.slice(idx + len)}
    </>
  );
}

interface SearchPanelProps {
  open: boolean;
  scope: 'local' | 'global';
  query: string;
  recursive: boolean;
  activeTab: DocTab | null;
  workspaceFolder: string;
  onScopeChange: (scope: 'local' | 'global') => void;
  onQueryChange: (q: string) => void;
  onRecursiveChange: (recursive: boolean) => void;
  onJumpLocalLine: (line: number) => void;
  onJumpGlobalMatch: (filePath: string, line?: number, query?: string) => void;
  onClose: () => void;
}

export const SearchPanel: React.FC<SearchPanelProps> = ({
  open,
  scope,
  query,
  recursive,
  activeTab,
  workspaceFolder,
  onScopeChange,
  onQueryChange,
  onRecursiveChange,
  onJumpLocalLine,
  onJumpGlobalMatch,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [globalResults, setGlobalResults] = useState<SearchMatch[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open, scope]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || scope !== 'global') {
      setLoading(false);
      return;
    }
    const trimmed = query.trim();
    if (!trimmed || !workspaceFolder) {
      setLoading(false);
      setGlobalResults([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await ipc<SearchMatch[]>('search', {
          folder: workspaceFolder,
          query: trimmed,
          recursive,
        });
        if (!cancelled) setGlobalResults(res);
      } catch {
        if (!cancelled) setGlobalResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, scope, query, recursive, workspaceFolder]);

  if (!open) return null;

  const localMatches: { index: number; line: number; snippet: string }[] = [];
  if (scope === 'local' && activeTab && query.trim()) {
    const q = query.trim().toLocaleLowerCase();
    const lower = activeTab.text.toLocaleLowerCase();
    let from = 0;
    while (from < lower.length && localMatches.length < 300) {
      const idx = lower.indexOf(q, from);
      if (idx < 0) break;
      const line = activeTab.text.slice(0, idx).split('\n').length;
      const snippet = activeTab.text.slice(Math.max(0, idx - 16), idx + 70).replace(/\n/g, ' ');
      localMatches.push({ index: idx, line, snippet });
      from = idx + Math.max(1, q.length);
    }
  }

  return (
    <section className="animate-pop fixed right-3 top-[48px] z-40 w-[340px] max-h-[calc(100vh-84px)] flex flex-col rounded-2xl border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-2xl overflow-hidden text-[12.5px]">
      <div className="px-3.5 pt-3 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[color-mix(in_srgb,var(--md-ink)_5%,transparent)]">
          <button
            type="button"
            onClick={() => onScopeChange('local')}
            className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
              scope === 'local' ? 'bg-[var(--md-bg)] text-[var(--md-ink)] font-medium shadow-xs' : 'text-[var(--md-muted)]'
            }`}
          >
            当前文档
          </button>
          <button
            type="button"
            onClick={() => onScopeChange('global')}
            className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors ${
              scope === 'global' ? 'bg-[var(--md-bg)] text-[var(--md-ink)] font-medium shadow-xs' : 'text-[var(--md-muted)]'
            }`}
          >
            全局工作区
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--md-muted)] hover:text-[var(--md-ink)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="px-3.5 pb-2 space-y-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--md-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && onClose()}
            placeholder={scope === 'local' ? '查找当前文档正文…' : '检索整个工作区文档…'}
            className="w-full h-[32px] pl-8 pr-2.5 rounded-lg border border-[var(--md-line)] bg-[var(--md-bg)] text-[12.5px] text-[var(--md-ink)] placeholder:text-[var(--md-muted)] focus:outline-none focus:border-[var(--md-accent)]"
          />
        </div>

        {scope === 'global' && (
          <label className="flex items-center gap-1.5 text-[11.5px] text-[var(--md-muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={recursive}
              onChange={(e) => onRecursiveChange(e.target.checked)}
              className="accent-[var(--md-accent)]"
            />
            <span>包含子文件夹</span>
          </label>
        )}
      </div>

      <div className="flex-1 overflow-y-auto border-t border-[var(--md-line)] p-1.5 space-y-0.5 max-h-[380px]">
        {!query.trim() ? (
          <div className="py-6 text-center text-[12px] text-[var(--md-muted)]">输入关键词开始检索</div>
        ) : scope === 'local' ? (
          !activeTab ? (
            <div className="py-6 text-center text-[12px] text-[var(--md-muted)]">请先打开文档</div>
          ) : localMatches.length === 0 ? (
            <div className="py-6 text-center text-[12px] text-[var(--md-muted)]">没有匹配结果</div>
          ) : (
            <>
              <div className="px-2 py-1 text-[11px] text-[var(--md-muted)]">共 {localMatches.length} 处匹配</div>
              {localMatches.map((m, i) => (
                <button
                  key={`${m.index}-${i}`}
                  type="button"
                  onClick={() => onJumpLocalLine(m.line)}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[var(--md-tint)] cursor-pointer transition-colors"
                >
                  <div className="text-[11px] font-medium text-[var(--md-accent)]">第 {m.line} 行</div>
                  <div className="text-[12px] text-[var(--md-ink)] truncate">
                    <SnippetHighlight text={m.snippet} query={query.trim()} />
                  </div>
                </button>
              ))}
            </>
          )
        ) : !workspaceFolder ? (
          <div className="py-6 text-center text-[12px] text-[var(--md-muted)]">请先选择工作区文件夹</div>
        ) : loading ? (
          <div className="py-6 text-center text-[12px] text-[var(--md-muted)]">检索中…</div>
        ) : globalResults.length === 0 ? (
          <div className="py-6 text-center text-[12px] text-[var(--md-muted)]">没有匹配结果</div>
        ) : (
          globalResults.map((m, i) => (
            <button
              key={`${m.path}-${m.index}-${i}`}
              type="button"
              onClick={() => onJumpGlobalMatch(m.path, m.line, query.trim())}
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[var(--md-tint)] cursor-pointer transition-colors"
            >
              <div className="text-[11.5px] font-medium text-[var(--md-accent)] truncate">
                {m.name} {m.line ? `· 第 ${m.line} 行` : ''}
              </div>
              <div className="text-[11.5px] text-[var(--md-muted)] truncate">
                {m.error ? m.error : <SnippetHighlight text={m.snippet || ''} query={query.trim()} />}
              </div>
            </button>
          ))
        )}
      </div>
    </section>
  );
};
