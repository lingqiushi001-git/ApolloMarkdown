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
      style={{ width: `${width}px`, boxShadow: isFloating ? 'var(--md-shadow)' : undefined }}
      aria-label="本文目录"
      className={
        isFloating
          ? `animate-pop absolute top-3 ${position === 'left' ? 'left-3' : 'right-3'} z-30 max-h-[calc(100%-24px)] flex flex-col rounded-xl bg-[var(--md-elevated)] select-none`
          : `pane-contain relative shrink-0 h-full flex flex-col bg-[var(--md-bg)] select-none ${
              position === 'left' ? 'border-r border-[var(--md-line)] order-first' : 'border-l border-[var(--md-line)]'
            }`
      }
    >
      <div className="h-[38px] pl-3.5 pr-2.5 flex items-center justify-between shrink-0">
        <span className="text-[11.5px] font-semibold text-[var(--md-muted)]">本文目录</span>
        <button
          type="button"
          onClick={onClose}
          title="收起目录"
          aria-label="收起目录"
          className="inline-flex items-center justify-center w-[22px] h-[22px] rounded-md text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 pb-5 flex flex-col gap-0.5" aria-label="标题目录">
        {headings.length === 0 ? (
          <div className="px-2 py-4 text-[12px] text-[var(--md-muted)]">当前文档暂无标题</div>
        ) : (
          headings.map((h) => {
            const active = activeId === h.id;
            const levelCls =
              h.level === 1
                ? 'pl-2 font-semibold text-[var(--md-secondary)] text-[12px]'
                : h.level === 2
                  ? 'pl-4 font-normal text-[var(--md-muted)] text-[12px]'
                  : 'pl-[26px] font-normal text-[var(--md-muted)] text-[11.5px] opacity-85';
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => onSelect(h)}
                className={`relative w-full text-left py-[5px] pr-2 rounded-[6px] leading-[1.4] transition-colors cursor-pointer truncate ${levelCls} ${
                  active
                    ? '!bg-[var(--md-tint)] !text-[var(--md-accent)] !font-semibold !opacity-100'
                    : 'hover:bg-[var(--md-hover)] hover:text-[var(--md-ink)] hover:opacity-100'
                }`}
                title={h.text}
              >
                {active && (
                  <span className="absolute left-0 top-[5px] bottom-[5px] w-[2px] rounded-full bg-[var(--md-accent)]" />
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
