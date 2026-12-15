import React from 'react';
import type { DocTab } from '../types';

interface StatusBarProps {
  tab: DocTab | null;
  readProgress: number;
  onReload: () => void;
  onSaveAs: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  tab,
  readProgress,
  onReload,
  onSaveAs,
}) => {
  const charCount = tab ? tab.text.length : 0;
  const readMins = Math.max(1, Math.round(charCount / 420));

  const dotColor = !tab
    ? 'var(--md-muted)'
    : tab.conflict
      ? '#c93636'
      : tab.dirty || tab.saving || tab.transferring
        ? 'var(--md-accent)'
        : 'color-mix(in srgb, var(--md-accent) 65%, var(--md-muted))';

  const statusText = !tab
    ? '就绪'
    : tab.transferring
      ? '文档处理中…'
      : tab.saving
        ? '保存中…'
        : tab.dirty
          ? '未保存'
          : '已保存';

  return (
    <footer className="editorial-statusbar h-[24px] shrink-0 px-3.5 flex items-center justify-between gap-3 border-t border-[var(--md-line)] bg-[var(--md-side)] text-[11px] text-[var(--md-muted)] select-none">
      <div className="flex items-center gap-2 min-w-0">
        {tab?.conflict ? (
          <span className="flex items-center gap-2 text-[#c93636] font-medium shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#c93636]" aria-hidden="true" />
            <span>外部已修改</span>
            <button type="button" onClick={onReload} className="underline cursor-pointer">
              重新加载
            </button>
            <button type="button" onClick={onSaveAs} className="underline cursor-pointer">
              另存副本
            </button>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: dotColor }} aria-hidden="true" />
            <span>{statusText}</span>
          </span>
        )}
      </div>

      {tab && (
        <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
          <span>阅读 {readProgress}%</span>
          <span className="opacity-35">·</span>
          <span>{charCount.toLocaleString()} 字</span>
          <span className="hidden sm:inline">约 {readMins} 分钟</span>
        </div>
      )}
    </footer>
  );
};
