import React from 'react';
import { X } from 'lucide-react';
import type { HeadingItem } from '../types';

interface OutlinePaneProps {
  headings: HeadingItem[];
  activeId: string | null;
  width: number;
  style: 'sidebar' | 'floating';
  position: 'left' | 'right';
  onSelect: (heading: HeadingItem) => void;
  onClose: () => void;
  onResize: (width: number) => void;
}

export const OutlinePane: React.FC<OutlinePaneProps> = ({
  headings,
  activeId,
  width,
  style,
  position,
  onSelect,
  onClose,
  onResize,
}) => {
  const startResize = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const dir = position === 'left' ? 1 : -1;
    const onMove = (ev: PointerEvent) => {
      onResize(Math.max(170, Math.min(340, startW + (ev.clientX - startX) * dir)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const isFloating = style === 'floating';

  return (
    <aside
      style={{ width: `${width}px` }}
      className={
        isFloating
          ? `animate-pop absolute top-3 ${position === 'left' ? 'left-3' : 'right-3'} z-30 max-h-[calc(100%-24px)] flex flex-col rounded-xl border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-lg select-none`
          : `pane-contain relative shrink-0 h-full flex flex-col bg-[var(--md-bg)] select-none ${
              position === 'left' ? 'border-r border-[var(--md-line)] order-first' : 'border-l border-[var(--md-line)]'
            }`
      }
    >
      <div className="h-[36px] px-3 flex items-center justify-between shrink-0">
        <span className="text-[11.5px] font-semibold tracking-wide text-[var(--md-muted)] uppercase">本文目录</span>
        <button
          type="button"
          onClick={onClose}
          title="收起目录"
          className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[color-mix(in_srgb,var(--md-ink)_7%,transparent)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5" aria-label="标题目录">
        {headings.length === 0 ? (
          <div className="px-2 py-4 text-[12px] text-[var(--md-muted)]">当前文档暂无标题</div>
        ) : (
          headings.map((h) => {
            const active = activeId === h.id;
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => onSelect(h)}
                style={{ paddingLeft: `${8 + (h.level - 1) * 11}px` }}
                className={`relative w-full text-left py-1.5 pr-2 rounded-md text-[12.5px] leading-snug transition-colors cursor-pointer truncate ${
                  active
                    ? 'bg-[var(--md-tint)] text-[var(--md-accent)] font-medium'
                    : 'text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[color-mix(in_srgb,var(--md-ink)_5%,transparent)]'
                }`}
                title={h.text}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-[var(--md-accent)]" />
                )}
                {h.text}
              </button>
            );
          })
        )}
      </nav>

      {!isFloating && (
        <div
          onPointerDown={startResize}
          role="separator"
          aria-orientation="vertical"
          className={`absolute top-0 ${
            position === 'left' ? 'right-0' : 'left-0'
          } w-[5px] h-full cursor-col-resize hover:bg-[color-mix(in_srgb,var(--md-accent)_35%,transparent)] transition-colors`}
        />
      )}
    </aside>
  );
};
