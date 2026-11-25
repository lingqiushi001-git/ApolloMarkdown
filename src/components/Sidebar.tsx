import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  Pin,
  PinOff,
  Search,
  Sparkles,
} from 'lucide-react';
import type { TreeNode } from '../types';

interface SidebarProps {
  width: number;
  workspaceFolder: string;
  folderLabels: Record<string, string>;
  pins: string[];
  recentFolders: string[];
  tree: TreeNode[];
  totalFiles: number;
  activeDocPath: string | null;
  onSelectWorkspace: (folder: string) => void;
  onChooseFolder: () => void;
  onOpenFile: () => void;
  onTogglePin: (folder: string) => void;
  onOpenDoc: (filePath: string) => void;
  onNewDoc: () => void;
  onOpenQuickOpen: () => void;
  onDocContextMenu: (e: React.MouseEvent, filePath: string) => void;
  onFolderContextMenu: (e: React.MouseEvent, folderPath: string) => void;
  onResize: (width: number) => void;
}

function baseName(p: string): string {
  return p.split(/[\\/]/).filter(Boolean).at(-1) || p;
}

function filterTree(nodes: TreeNode[], query: string): TreeNode[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return nodes;
  const result: TreeNode[] = [];
  for (const node of nodes) {
    if (node.kind === 'file') {
      if (node.name.toLocaleLowerCase().includes(q) || node.relPath.toLocaleLowerCase().includes(q)) {
        result.push(node);
      }
    } else if (node.children) {
      const filteredChildren = filterTree(node.children, q);
      if (filteredChildren.length > 0 || node.name.toLocaleLowerCase().includes(q)) {
        result.push({ ...node, children: filteredChildren });
      }
    }
  }
  return result;
}

export const Sidebar: React.FC<SidebarProps> = ({
  width,
  workspaceFolder,
  folderLabels,
  pins,
  recentFolders,
  tree,
  totalFiles,
  activeDocPath,
  onSelectWorkspace,
  onChooseFolder,
  onOpenFile,
  onTogglePin,
  onOpenDoc,
  onNewDoc,
  onOpenQuickOpen,
  onDocContextMenu,
  onFolderContextMenu,
  onResize,
}) => {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(() => new Set());
  const switcherRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!switcherOpen) return;
    const onDown = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [switcherOpen]);

  const filteredTree = useMemo(() => filterTree(tree, filterText), [tree, filterText]);
  const isPinned = !!workspaceFolder && pins.includes(workspaceFolder);
  const currentLabel = workspaceFolder ? folderLabels[workspaceFolder] || baseName(workspaceFolder) : '选择工作区';
  const unpinnedRecent = recentFolders.filter((f) => f && !pins.includes(f)).slice(0, 6);

  const toggleDir = (dirPath: string) => {
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const startResize = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: PointerEvent) => {
      onResize(Math.max(190, Math.min(380, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const renderNodes = (nodes: TreeNode[], depth = 0) =>
    nodes.map((node) => {
      if (node.kind === 'folder') {
        const isCollapsed = !filterText.trim() && collapsedDirs.has(node.path);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              onContextMenu={(e) => onFolderContextMenu(e, node.path)}
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              className="w-full flex items-center gap-1.5 py-1.5 pr-2 rounded-md text-[12.5px] text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[color-mix(in_srgb,var(--md-ink)_5%,transparent)] cursor-pointer transition-colors text-left"
            >
              {isCollapsed ? (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-70" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
              )}
              <Folder className="w-3.5 h-3.5 shrink-0 opacity-75" />
              <span className="truncate font-medium">{node.name}</span>
            </button>
            {!isCollapsed && node.children && node.children.length > 0 && (
              <div>{renderNodes(node.children, depth + 1)}</div>
            )}
          </div>
        );
      }

      const active = activeDocPath === node.path;
      const displayName = node.name.replace(/\.(md|markdown)$/i, '');
      return (
        <button
          key={node.path}
          type="button"
          onClick={() => onOpenDoc(node.path)}
          onContextMenu={(e) => onDocContextMenu(e, node.path)}
          title={node.relPath}
          style={{ paddingLeft: `${12 + depth * 14}px` }}
          className={`w-full flex items-center gap-2 py-1.5 pr-2.5 rounded-md text-[13px] cursor-pointer transition-colors text-left ${
            active
              ? 'bg-[var(--md-tint)] text-[var(--md-accent)] font-medium'
              : 'text-[var(--md-ink)] hover:bg-[color-mix(in_srgb,var(--md-ink)_5%,transparent)]'
          }`}
        >
          <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" />
          <span className="truncate">{displayName}</span>
        </button>
      );
    });

  return (
    <aside
      style={{ width: `${width}px` }}
      className="pane-contain relative flex flex-col shrink-0 h-full border-r border-[var(--md-line)] bg-[var(--md-side)] select-none"
    >
      {/* Workspace Switcher Header */}
      <div className="relative px-2.5 pt-2.5 pb-2" ref={switcherRef}>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSwitcherOpen((v) => !v)}
            className="flex-1 min-w-0 flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--md-line)] bg-[var(--md-bg)] hover:border-[var(--md-accent)] transition-colors cursor-pointer text-left"
            title={workspaceFolder || '点击切换工作区文件夹'}
          >
            <span className="flex items-center gap-2 min-w-0">
              <FolderOpen className="w-4 h-4 shrink-0 text-[var(--md-accent)]" />
              <span className="truncate text-[13px] font-semibold text-[var(--md-ink)]">{currentLabel}</span>
            </span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--md-muted)]" />
          </button>

          <button
            type="button"
            onClick={onNewDoc}
            title="在当前工作区新建文档 (⌘N)"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-transparent hover:border-[var(--md-line)] hover:bg-[var(--md-bg)] text-[var(--md-muted)] hover:text-[var(--md-ink)] cursor-pointer transition-colors shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
          </button>
        </div>

        {/* Workspace Switcher Popover */}
        {switcherOpen && (
          <div className="animate-pop absolute left-2.5 right-2.5 top-[46px] z-40 rounded-xl border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-xl p-1.5 text-[12.5px]">
            <button
              type="button"
              onClick={() => {
                setSwitcherOpen(false);
                onChooseFolder();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-[var(--md-tint)] text-[var(--md-ink)] hover:text-[var(--md-accent)] cursor-pointer transition-colors font-medium"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>打开 / 切换工作区文件夹…</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSwitcherOpen(false);
                onOpenFile();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[color-mix(in_srgb,var(--md-ink)_6%,transparent)] text-[var(--md-ink)] cursor-pointer transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[var(--md-muted)]" />
              <span>仅打开单个文档…</span>
            </button>

            {workspaceFolder && (
              <button
                type="button"
                onClick={() => {
                  onTogglePin(workspaceFolder);
                  setSwitcherOpen(false);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[color-mix(in_srgb,var(--md-ink)_6%,transparent)] text-[var(--md-ink)] cursor-pointer transition-colors"
              >
                {isPinned ? (
                  <>
                    <PinOff className="w-3.5 h-3.5 text-[var(--md-muted)]" />
                    <span>取消固定当前工作区</span>
                  </>
                ) : (
                  <>
                    <Pin className="w-3.5 h-3.5 text-[var(--md-accent)]" />
                    <span>固定当前工作区</span>
                  </>
                )}
              </button>
            )}

            {pins.length > 0 && (
              <>
                <div className="my-1.5 border-t border-[var(--md-line)]" />
                <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--md-muted)] flex items-center gap-1">
                  <Pin className="w-3 h-3" />
                  <span>已固定工作区</span>
                </div>
                {pins.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onSelectWorkspace(p);
                    }}
                    title={p}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors text-left ${
                      p === workspaceFolder
                        ? 'bg-[var(--md-tint)] text-[var(--md-accent)] font-medium'
                        : 'text-[var(--md-ink)] hover:bg-[color-mix(in_srgb,var(--md-ink)_6%,transparent)]'
                    }`}
                  >
                    <span className="truncate">{folderLabels[p] || baseName(p)}</span>
                  </button>
                ))}
              </>
            )}

            {unpinnedRecent.length > 0 && (
              <>
                <div className="my-1.5 border-t border-[var(--md-line)]" />
                <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--md-muted)] flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>最近工作区</span>
                </div>
                {unpinnedRecent.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onSelectWorkspace(p);
                    }}
                    title={p}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors text-left ${
                      p === workspaceFolder
                        ? 'bg-[var(--md-tint)] text-[var(--md-accent)] font-medium'
                        : 'text-[var(--md-ink)] hover:bg-[color-mix(in_srgb,var(--md-ink)_6%,transparent)]'
                    }`}
                  >
                    <span className="truncate">{folderLabels[p] || baseName(p)}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Filter & Quick Open */}
      {workspaceFolder && (
        <div className="px-2.5 pb-2 flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[var(--md-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="筛选文件…"
              className="w-full h-[28px] pl-7 pr-2 rounded-md border border-[var(--md-line)] bg-[var(--md-bg)] text-[12px] text-[var(--md-ink)] placeholder:text-[var(--md-muted)] focus:outline-none focus:border-[var(--md-accent)]"
            />
          </div>
          <button
            type="button"
            onClick={onOpenQuickOpen}
            title="快速跳转 (⌘P)"
            className="h-[28px] px-2 rounded-md border border-[var(--md-line)] bg-[var(--md-bg)] text-[11px] text-[var(--md-muted)] hover:text-[var(--md-ink)] cursor-pointer shrink-0"
          >
            ⌘P
          </button>
        </div>
      )}

      {/* Recursive Workspace Tree */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
        {!workspaceFolder ? (
          <div className="px-3 py-8 text-center space-y-3">
            <div className="w-10 h-10 mx-auto rounded-xl bg-[var(--md-tint)] text-[var(--md-accent)] flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <p className="text-[12.5px] text-[var(--md-muted)] leading-relaxed">
              选择一个本地文件夹作为工作区，自动展示所有子目录与 Markdown 文档。
            </p>
            <button
              type="button"
              onClick={onChooseFolder}
              className="px-3 py-1.5 rounded-lg bg-[var(--md-accent)] text-white text-[12.5px] font-medium cursor-pointer hover:opacity-90 transition-opacity"
            >
              选择工作区文件夹
            </button>
          </div>
        ) : filteredTree.length === 0 ? (
          <div className="px-3 py-6 text-center text-[12px] text-[var(--md-muted)]">
            {filterText.trim() ? '没有匹配的文件' : '此工作区暂无 Markdown 文档'}
          </div>
        ) : (
          renderNodes(filteredTree, 0)
        )}
      </div>

      {/* Footer summary */}
      <div className="h-[26px] px-3 flex items-center justify-between border-t border-[var(--md-line)] text-[11px] text-[var(--md-muted)] shrink-0">
        <span>{workspaceFolder ? `${totalFiles} 篇文档 · 含子目录` : '未选择工作区'}</span>
        {workspaceFolder && (
          <button
            type="button"
            onClick={() => onTogglePin(workspaceFolder)}
            title={isPinned ? '取消固定' : '固定工作区'}
            className={`cursor-pointer transition-colors ${isPinned ? 'text-[var(--md-accent)]' : 'hover:text-[var(--md-ink)]'}`}
          >
            <Pin className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Resize grip */}
      <div
        onPointerDown={startResize}
        role="separator"
        aria-orientation="vertical"
        className="absolute top-0 right-0 w-[5px] h-full cursor-col-resize hover:bg-[color-mix(in_srgb,var(--md-accent)_35%,transparent)] transition-colors z-10"
      />
    </aside>
  );
};
