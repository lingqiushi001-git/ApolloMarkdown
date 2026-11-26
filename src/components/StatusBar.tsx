import React from 'react';
import type { DocTab } from '../types';

interface StatusBarProps {
  tab: DocTab | null;
  workspaceFolder: string;
  activeHeadingText: string | null;
  readProgress: number;
  onReload: () => void;
  onSaveAs: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  tab,
  workspaceFolder,
  activeHeadingText,
  readProgress,
  onReload,
  onSaveAs,
}) => {
  const charCount = tab ? tab.text.length : 0;
  const readMins = Math.max(1, Math.round(charCount / 420));

  const relPath =
    tab?.path && workspaceFolder && tab.path.startsWith(workspaceFolder)
      ? tab.path.slice(workspaceFolder.length).replace(/^[\\/]/, '')
      : tab?.path || (tab ? tab.name : '');

  return (
    <footer className="editorial-statusbar h-[26px] shrink-0 px-3.5 flex items-center justify-between gap-3 border-t border-[var(--md-line)] bg-[var(--md-side)] text-[11px] text-[var(--md-muted)] select-none">
      <div className="flex items-center gap-2.5 min-w-0">
        {tab?.conflict ? (
          <span className="flex items-center gap-2 text-[#c93636] font-medium shrink-0">
            <span>外部已修改</span>
            <button type="button" onClick={onReload} className="underline cursor-pointer">
              重新加载
            </button>
            <button type="button" onClick={onSaveAs} className="underline cursor-pointer">
              另存副本
            </button>
          </span>
        ) : (
          <span className="shrink-0">
            {!tab
              ? '就绪'
              : tab.transferring
                ? '文档处理中…'
                : tab.saving
                  ? '保存中…'
                  : tab.dirty
                    ? '未保存'
                    : '已保存'}
          </span>
        )}

        <span className="opacity-35 shrink-0">·</span>

        {!tab ? (
          <span className="truncate text-[var(--md-muted)]">未打开文档</span>
        ) : (
          <>
            {relPath && <span className="font-mono truncate text-[var(--md-secondary)]">{relPath}</span>}
            {activeHeadingText && (
              <>
                <span className="opacity-35 shrink-0 hidden md:inline">·</span>
                <span className="truncate text-[var(--md-secondary)] hidden md:inline">{activeHeadingText}</span>
              </>
            )}
          </>
        )}
      </div>

      {tab && (
        <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
          <span>阅读 {readProgress}%</span>
          <span className="opacity-35">·</span>
          <span>{charCount.toLocaleString()} 字符</span>
          <span className="hidden sm:inline">约 {readMins} 分钟阅读</span>
          <span className="font-mono">UTF-8</span>
        </div>
      )}
    </footer>
  );
};
