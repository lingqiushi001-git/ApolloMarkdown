import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ExportFormat } from '../types';

export interface ContextMenuState {
  kind: 'tab' | 'file' | 'folder';
  x: number;
  y: number;
  target: string; // tabId, filePath, or folderPath
  title: string;
  hasPath: boolean;
}

export type ContextAction =
  | 'save'
  | 'saveas'
  | 'move'
  | 'rename'
  | 'reveal'
  | 'delete'
  | 'close-others'
  | 'close-all'
  | 'new-doc-in-folder'
  | 'new-subfolder';

interface ContextMenuProps {
  menu: ContextMenuState | null;
  platform: string;
  onAction: (action: ContextAction, target: string) => void;
  onExport: (format: ExportFormat, target: string) => void;
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ menu, platform, onAction, onExport, onClose }) => {
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    setExportOpen(false);
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.am-ctx-menu')) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const left = Math.max(8, Math.min(menu.x, window.innerWidth - 204));
  const top = Math.max(8, Math.min(menu.y, window.innerHeight - 320));
  const subLeft = left + 194 + 124 > window.innerWidth ? -126 : 192;

  const itemCls =
    'w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[12.5px] text-[var(--md-ink)] hover:bg-[var(--md-tint)] hover:text-[var(--md-accent)] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-default text-left';

  if (menu.kind === 'folder') {
    return (
      <div
        style={{ left, top }}
        className="am-ctx-menu animate-pop fixed z-50 w-[194px] rounded-xl border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-xl p-1 select-none"
      >
        <div className="px-2.5 py-1 text-[11px] text-[var(--md-muted)] truncate border-b border-[var(--md-line)] mb-1">
          {menu.title}
        </div>
        <button type="button" className={itemCls} onClick={() => { onAction('new-doc-in-folder', menu.target); onClose(); }}>
          在此新建文档…
        </button>
        <button type="button" className={itemCls} onClick={() => { onAction('new-subfolder', menu.target); onClose(); }}>
          新建子文件夹…
        </button>
        <div className="my-1 border-t border-[var(--md-line)]" />
        <button type="button" className={itemCls} onClick={() => { onAction('reveal', menu.target); onClose(); }}>
          {platform === 'darwin' ? '在访达中显示' : '在文件夹中显示'}
        </button>
      </div>
    );
  }

  return (
    <div
      style={{ left, top }}
      className="am-ctx-menu animate-pop fixed z-50 w-[194px] rounded-xl border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-xl p-1 select-none"
    >
      <div className="px-2.5 py-1 text-[11px] text-[var(--md-muted)] truncate border-b border-[var(--md-line)] mb-1">
        {menu.title}
      </div>

      <button type="button" className={itemCls} onClick={() => { onAction('save', menu.target); onClose(); }}>
        保存
      </button>
      <button type="button" className={itemCls} onClick={() => { onAction('saveas', menu.target); onClose(); }}>
        另存为…
      </button>
      <button type="button" className={itemCls} disabled={!menu.hasPath} onClick={() => { onAction('rename', menu.target); onClose(); }}>
        重命名…
      </button>
      <button type="button" className={itemCls} disabled={!menu.hasPath} onClick={() => { onAction('move', menu.target); onClose(); }}>
        移动到…
      </button>
      <button type="button" className={itemCls} disabled={!menu.hasPath} onClick={() => { onAction('reveal', menu.target); onClose(); }}>
        {platform === 'darwin' ? '在访达中显示' : '在文件夹中显示'}
      </button>

      <div className="relative" onMouseEnter={() => setExportOpen(true)} onMouseLeave={() => setExportOpen(false)}>
        <button type="button" className={itemCls} onClick={() => setExportOpen((v) => !v)}>
          <span>导出</span>
          <ChevronRight className="w-3.5 h-3.5 opacity-70" />
        </button>

        {exportOpen && (
          <div
            style={{ left: subLeft }}
            className="am-ctx-menu absolute top-0 w-[124px] rounded-xl border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-xl p-1"
          >
            {(
              [
                ['pdf', 'PDF 文档'],
                ['word', 'Word (.docx)'],
                ['html', '单文件 HTML'],
                ['png', 'PNG 长图'],
              ] as const
            ).map(([fmt, label]) => (
              <button
                key={fmt}
                type="button"
                className={itemCls}
                onClick={() => {
                  onExport(fmt, menu.target);
                  onClose();
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {menu.kind === 'tab' && (
        <>
          <div className="my-1 border-t border-[var(--md-line)]" />
          <button type="button" className={itemCls} onClick={() => { onAction('close-others', menu.target); onClose(); }}>
            关闭其他标签
          </button>
          <button type="button" className={itemCls} onClick={() => { onAction('close-all', menu.target); onClose(); }}>
            关闭全部标签
          </button>
        </>
      )}

      <div className="my-1 border-t border-[var(--md-line)]" />

      <button
        type="button"
        className="w-full px-2.5 py-1.5 rounded-md text-[12.5px] text-[#c93636] hover:bg-[#c93636]/10 cursor-pointer transition-colors text-left"
        onClick={() => {
          onAction('delete', menu.target);
          onClose();
        }}
      >
        移至废纸篓
      </button>
    </div>
  );
};
