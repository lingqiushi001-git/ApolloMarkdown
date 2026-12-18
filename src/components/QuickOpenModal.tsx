import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Search } from 'lucide-react';
import type { FlatFileEntry } from '../types';

interface QuickOpenModalProps {
  open: boolean;
  files: FlatFileEntry[];
  onSelect: (path: string) => void;
  onClose: () => void;
}

function fuzzyScore(text: string, query: string): number {
  const t = text.toLocaleLowerCase();
  const q = query.toLocaleLowerCase();
  if (!q) return 1;
  const exact = t.indexOf(q);
  if (exact >= 0) return Math.max(10, 1000 - exact);
  let ti = 0;
  let score = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const found = t.indexOf(q[qi], ti);
    if (found < 0) return -1;
    score += found === ti ? 5 : 1;
    ti = found + 1;
  }
  return score;
}

export const QuickOpenModal: React.FC<QuickOpenModalProps> = ({ open, files, onSelect, onClose }) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const matches = useMemo(() => {
    if (!query.trim()) return files.slice(0, 40);
    return files
      .map((f) => ({ file: f, score: Math.max(fuzzyScore(f.name, query) * 2, fuzzyScore(f.relPath, query)) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 40)
      .map((x) => x.file);
  }, [files, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(matches.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing && matches[selectedIdx]) {
      e.preventDefault();
      onSelect(matches[selectedIdx].path);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center pt-[14vh] bg-black/25 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-pop w-[520px] max-w-[92vw] rounded-2xl border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-3.5 h-[46px] border-b border-[var(--md-line)]">
          <Search className="w-4 h-4 text-[var(--md-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="输入文件名快速跳转…"
            className="flex-1 bg-transparent text-[14px] text-[var(--md-ink)] placeholder:text-[var(--md-muted)] focus:outline-none"
          />
          <kbd className="text-[10.5px] px-1.5 py-0.5 rounded border border-[var(--md-line)] text-[var(--md-muted)]">ESC</kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-1.5">
          {matches.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[var(--md-muted)]">
              {files.length === 0 ? '请先选择一个工作区文件夹' : '没有匹配的 Markdown 文档'}
            </div>
          ) : (
            matches.map((f, idx) => (
              <button
                key={f.path}
                type="button"
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => {
                  onSelect(f.path);
                  onClose();
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left cursor-pointer transition-colors ${
                  idx === selectedIdx
                    ? 'bg-[var(--md-tint)] text-[var(--md-accent)]'
                    : 'text-[var(--md-ink)] hover:bg-[color-mix(in_srgb,var(--md-ink)_5%,transparent)]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <FileText className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  <span className="truncate text-[13px] font-medium">{f.name.replace(/\.(md|markdown)$/i, '')}</span>
                </span>
                <span className="truncate text-[11px] text-[var(--md-muted)] max-w-[220px]">{f.relPath}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
