import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronDown, ChevronRight, FileText, Folder, LayoutGrid } from 'lucide-react';
import type { DocTab, FlatFileEntry, HeadingItem } from '../types';
import { buildBreadcrumbSegments, listFilesUnderPrefix, stripMarkdownExt } from '../lib/breadcrumb';

interface BreadcrumbBarProps {
  tab: DocTab;
  workspaceFolder: string;
  folderLabels: Record<string, string>;
  flatFiles: FlatFileEntry[];
  headings: HeadingItem[];
  activeHeadingId: string | null;
  onOpenQuickOpen: () => void;
  onOpenDoc: (filePath: string) => void;
  onSelectHeading: (heading: HeadingItem) => void;
}

export const BreadcrumbBar: React.FC<BreadcrumbBarProps> = ({
  tab,
  workspaceFolder,
  folderLabels,
  flatFiles,
  headings,
  activeHeadingId,
  onOpenQuickOpen,
  onOpenDoc,
  onSelectHeading,
}) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpenMenu(null);
  }, [tab.id, tab.path]);

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const model = useMemo(
    () => buildBreadcrumbSegments(tab, workspaceFolder, folderLabels),
    [tab, workspaceFolder, folderLabels]
  );

  const siblingFiles = useMemo(
    () => listFilesUnderPrefix(flatFiles, model.parentRelPrefix),
    [flatFiles, model.parentRelPrefix]
  );

  const activeHeading = useMemo(
    () => (activeHeadingId ? headings.find((h) => h.id === activeHeadingId) || null : null),
    [headings, activeHeadingId]
  );

  const toggleMenu = (key: string) => {
    setOpenMenu((prev) => (prev === key ? null : key));
  };

  const renderFileDropdown = (choices: ReturnType<typeof listFilesUnderPrefix>) => (
    <div
      role="menu"
      style={{ boxShadow: 'var(--md-shadow)' }}
      className="animate-pop absolute left-0 top-[calc(100%+4px)] z-40 min-w-[230px] max-w-[330px] max-h-[280px] overflow-y-auto rounded-[10px] border border-[var(--md-line)] bg-[var(--md-elevated)] p-1 text-[12px]"
    >
      {choices.map(({ file, subDir }) => {
        const isCurrent = tab.path === file.path;
        return (
          <button
            key={file.path}
            type="button"
            role="menuitem"
            onClick={() => {
              setOpenMenu(null);
              onOpenDoc(file.path);
            }}
            className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-[7px] text-left cursor-pointer transition-colors ${
              isCurrent
                ? 'bg-[var(--md-tint)] text-[var(--md-accent)] font-medium'
                : 'text-[var(--md-ink)] hover:bg-[var(--md-hover)]'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" />
              <span className="truncate">{stripMarkdownExt(file.name)}</span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              {subDir && <span className="font-mono text-[10.5px] text-[var(--md-muted)] truncate max-w-[110px]">{subDir}</span>}
              {isCurrent && <Check className="w-3 h-3 text-[var(--md-accent)]" />}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <nav
      ref={barRef}
      aria-label="文档路径导航"
      className="editorial-breadcrumb h-[32px] shrink-0 px-3 flex items-center gap-1 border-b border-[var(--md-line)]/70 bg-[var(--md-bg)] text-[12px] text-[var(--md-muted)] select-none relative z-20"
    >
      <button
        type="button"
        onClick={() => {
          setOpenMenu(null);
          onOpenQuickOpen();
        }}
        title="快速打开文档"
        aria-label="快速打开文档"
        className="inline-flex items-center justify-center w-6 h-6 rounded-[6px] text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors shrink-0"
      >
        <LayoutGrid className="w-[13.5px] h-[13.5px]" />
      </button>

      <span className="w-px h-3.5 bg-[var(--md-line)] mx-1 shrink-0" aria-hidden="true" />

      <div className="flex items-center gap-0.5 min-w-0 flex-1">
        {model.folders.map((seg, idx) => {
          const menuKey = `folder-${idx}`;
          const choices = listFilesUnderPrefix(flatFiles, seg.relPrefix);
          const interactive = choices.length > 0;
          const isOpen = openMenu === menuKey;

          return (
            <React.Fragment key={`${seg.label}-${idx}`}>
              <div className="relative shrink-0">
                <button
                  type="button"
                  disabled={!interactive}
                  onClick={() => interactive && toggleMenu(menuKey)}
                  title={interactive ? `浏览「${seg.label}」下文档 (${choices.length})` : seg.label}
                  className={`inline-flex items-center gap-1.5 h-[22px] px-1.5 rounded-[5px] transition-colors max-w-[160px] ${
                    isOpen
                      ? 'bg-[var(--md-tint)] text-[var(--md-accent)]'
                      : interactive
                        ? 'text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer'
                        : 'text-[var(--md-muted)] cursor-default'
                  }`}
                >
                  {idx === 0 && <Folder className="w-3.5 h-3.5 shrink-0 opacity-75" />}
                  <span className="truncate">{seg.label}</span>
                </button>
                {isOpen && interactive && renderFileDropdown(choices)}
              </div>
              <ChevronRight className="w-3 h-3 shrink-0 opacity-45" aria-hidden="true" />
            </React.Fragment>
          );
        })}

        {/* Document segment */}
        <div className="relative shrink-0 min-w-0">
          <button
            type="button"
            disabled={siblingFiles.length === 0}
            onClick={() => siblingFiles.length > 0 && toggleMenu('doc')}
            title={siblingFiles.length > 0 ? '切换同目录文档' : tab.name}
            className={`inline-flex items-center gap-1.5 h-[22px] px-1.5 rounded-[5px] transition-colors max-w-[220px] ${
              openMenu === 'doc'
                ? 'bg-[var(--md-tint)] text-[var(--md-accent)] font-medium'
                : siblingFiles.length > 0
                  ? 'text-[var(--md-secondary)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer'
                  : 'text-[var(--md-secondary)] cursor-default'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0 opacity-75" />
            <span className="truncate">{model.docLabel}</span>
          </button>
          {openMenu === 'doc' && siblingFiles.length > 0 && renderFileDropdown(siblingFiles)}
        </div>

        {/* Heading outline segment */}
        {headings.length > 0 && (
          <>
            <ChevronRight className="w-3 h-3 shrink-0 opacity-45" aria-hidden="true" />
            <div className="relative min-w-0">
              <button
                type="button"
                onClick={() => toggleMenu('outline')}
                title="点击快速跳转本文章节"
                className={`inline-flex items-center gap-1 h-[22px] px-1.5 rounded-[5px] transition-colors max-w-[260px] cursor-pointer ${
                  openMenu === 'outline'
                    ? 'bg-[var(--md-tint)] text-[var(--md-accent)] font-medium'
                    : 'text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)]'
                }`}
              >
                <span className="truncate">{activeHeading ? activeHeading.text : '文档目录'}</span>
                <ChevronDown className="w-3 h-3 shrink-0 opacity-55" />
              </button>

              {openMenu === 'outline' && (
                <div
                  role="menu"
                  style={{ boxShadow: 'var(--md-shadow)' }}
                  className="animate-pop absolute right-0 top-[calc(100%+4px)] z-40 min-w-[240px] max-w-[360px] max-h-[300px] overflow-y-auto rounded-[10px] border border-[var(--md-line)] bg-[var(--md-elevated)] p-1 text-[12px]"
                >
                  {headings.map((h) => {
                    const isActive = h.id === activeHeadingId;
                    const indent = Math.max(0, Math.min(4, h.level - 1)) * 12;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenu(null);
                          onSelectHeading(h);
                        }}
                        style={{ paddingLeft: `${10 + indent}px` }}
                        className={`w-full flex items-center justify-between gap-2 pr-2.5 py-1.5 rounded-[7px] text-left cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-[var(--md-tint)] text-[var(--md-accent)] font-semibold'
                            : h.level === 1
                              ? 'text-[var(--md-ink)] font-medium hover:bg-[var(--md-hover)]'
                              : 'text-[var(--md-secondary)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)]'
                        }`}
                      >
                        <span className="truncate">{h.text}</span>
                        {isActive && <Check className="w-3 h-3 shrink-0 text-[var(--md-accent)]" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </nav>
  );
};
