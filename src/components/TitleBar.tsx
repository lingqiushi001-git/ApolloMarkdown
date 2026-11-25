import React from 'react';
import {
  ArrowLeftRight,
  Columns2,
  Eye,
  Link2,
  MoveHorizontal,
  Palette,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  Settings,
  TableOfContents,
  X,
} from 'lucide-react';
import type { AppSettings, DocTab, ViewMode } from '../types';

interface TitleBarProps {
  platform: string;
  tabs: DocTab[];
  activeTabId: string | null;
  activeTab: DocTab | null;
  settings: AppSettings;
  appearanceOpen: boolean;
  searchOpen: boolean;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewDoc: () => void;
  onTabContextMenu: (e: React.MouseEvent, tabId: string) => void;
  onChangeMode: (mode: ViewMode) => void;
  onToggleSidebar: () => void;
  onToggleOutline: () => void;
  onToggleSearch: () => void;
  onToggleAppearance: () => void;
  onOpenSettings: () => void;
  onToggleSync: () => void;
  onSwapSplit: () => void;
  onCycleWidth: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  platform,
  tabs,
  activeTabId,
  activeTab,
  settings,
  appearanceOpen,
  searchOpen,
  onSelectTab,
  onCloseTab,
  onNewDoc,
  onTabContextMenu,
  onChangeMode,
  onToggleSidebar,
  onToggleOutline,
  onToggleSearch,
  onToggleAppearance,
  onOpenSettings,
  onToggleSync,
  onSwapSplit,
  onCycleWidth,
}) => {
  const isMac = platform === 'darwin';
  const mode = activeTab?.mode || 'read';
  const widthLabel =
    settings.widthMode === 'full' || settings.widthMode === 'adaptive'
      ? '平铺'
      : settings.widthMode === 'ultrawide'
        ? '超宽'
        : settings.widthMode === 'wide'
          ? '宽屏'
          : settings.widthMode === 'custom'
            ? `${settings.width}px`
            : '居中';

  const iconBtn = (active = false) =>
    `no-drag inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors cursor-pointer ${
      active
        ? 'bg-[var(--md-tint)] text-[var(--md-accent)]'
        : 'text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[color-mix(in_srgb,var(--md-ink)_7%,transparent)]'
    }`;

  return (
    <header
      className={`drag-region flex items-center h-[42px] shrink-0 border-b border-[var(--md-line)] bg-[var(--md-side)] select-none pr-3 gap-2 ${
        isMac ? 'pl-[78px]' : 'pl-3'
      }`}
    >
      {/* Left: Sidebar toggle */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          className={iconBtn(settings.sidebar)}
          onClick={onToggleSidebar}
          title={settings.sidebar ? '收起工作区 (⌘\\)' : '展开工作区 (⌘\\)'}
          aria-label="切换工作区侧栏"
        >
          <PanelLeft className="w-[15px] h-[15px]" />
        </button>
      </div>

      {/* Center: Scrollable compact tabs */}
      <div className="no-drag flex items-center flex-1 min-w-0 h-full overflow-x-auto gap-1 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              onContextMenu={(e) => onTabContextMenu(e, tab.id)}
              title={tab.path || '未命名草稿'}
              className={`group flex items-center gap-1.5 h-[28px] max-w-[190px] pl-2.5 pr-1.5 rounded-md text-[12.5px] cursor-pointer shrink-0 transition-all border ${
                active
                  ? 'bg-[var(--md-bg)] text-[var(--md-ink)] border-[var(--md-line)] shadow-[0_1px_2px_rgba(0,0,0,0.04)] font-medium'
                  : 'bg-transparent text-[var(--md-muted)] border-transparent hover:bg-[color-mix(in_srgb,var(--md-ink)_5%,transparent)] hover:text-[var(--md-ink)]'
              }`}
            >
              {tab.dirty && (
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: tab.conflict ? '#d94848' : 'var(--md-accent)' }}
                />
              )}
              <span className="truncate">{tab.name}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
                aria-label={`关闭 ${tab.name}`}
                className="inline-flex items-center justify-center w-4 h-4 rounded hover:bg-[color-mix(in_srgb,var(--md-ink)_12%,transparent)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                style={{ opacity: active ? 0.7 : undefined }}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onNewDoc}
          title="新建文档 (⌘N)"
          aria-label="新建文档"
          className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[color-mix(in_srgb,var(--md-ink)_7%,transparent)] shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Right: Mode segmented control + utilities */}
      <div className="no-drag flex items-center gap-1.5 shrink-0">
        {activeTab && mode === 'read' && (
          <button
            type="button"
            onClick={onCycleWidth}
            title="点击快速切换阅读版宽：居中 → 宽屏 → 超宽 → 平铺"
            className="inline-flex items-center gap-1 px-2 h-[26px] rounded-md border border-[var(--md-line)] bg-[var(--md-bg)] text-[11.5px] text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:border-[var(--md-accent)] cursor-pointer transition-colors"
          >
            <MoveHorizontal className="w-3 h-3 text-[var(--md-accent)]" />
            <span>{widthLabel}</span>
          </button>
        )}

        {activeTab && mode === 'split' && (
          <div className="flex items-center gap-0.5 mr-1 px-1 py-0.5 rounded-md border border-[var(--md-line)] bg-[var(--md-bg)]">
            <button
              type="button"
              onClick={onToggleSync}
              title={settings.sync ? '滚动联动已开启' : '滚动联动已关闭'}
              className={`inline-flex items-center gap-1 px-1.5 h-[22px] rounded text-[11px] cursor-pointer transition-colors ${
                settings.sync ? 'bg-[var(--md-tint)] text-[var(--md-accent)] font-medium' : 'text-[var(--md-muted)] hover:text-[var(--md-ink)]'
              }`}
            >
              <Link2 className="w-3 h-3" />
              <span>联动</span>
            </button>
            <button
              type="button"
              onClick={onSwapSplit}
              title="交换编辑与阅读位置"
              className="inline-flex items-center justify-center w-[22px] h-[22px] rounded text-[var(--md-muted)] hover:text-[var(--md-ink)] cursor-pointer"
            >
              <ArrowLeftRight className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Segmented Mode Control */}
        <div
          className="flex items-center p-0.5 rounded-lg border border-[var(--md-line)] bg-[color-mix(in_srgb,var(--md-ink)_4%,transparent)]"
          role="group"
          aria-label="视图模式"
        >
          {(
            [
              { id: 'read', label: '阅读', icon: Eye },
              { id: 'edit', label: '编辑', icon: Pencil },
              { id: 'split', label: '对照', icon: Columns2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const selected = !!activeTab && mode === id;
            return (
              <button
                key={id}
                type="button"
                disabled={!activeTab}
                onClick={() => onChangeMode(id)}
                className={`inline-flex items-center gap-1 px-2 h-[24px] rounded-md text-[12px] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                  selected
                    ? 'bg-[var(--md-bg)] text-[var(--md-ink)] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'text-[var(--md-muted)] hover:text-[var(--md-ink)]'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="w-px h-4 bg-[var(--md-line)] mx-0.5" />

        <button
          type="button"
          className={iconBtn(searchOpen)}
          onClick={onToggleSearch}
          title="查找与全局检索 (⌘F)"
          aria-label="查找"
        >
          <Search className="w-[15px] h-[15px]" />
        </button>

        <button
          type="button"
          className={iconBtn(settings.outline)}
          onClick={onToggleOutline}
          title="切换目录 (⌘⇧L)"
          aria-label="目录"
        >
          <TableOfContents className="w-[15px] h-[15px]" />
        </button>

        <button
          type="button"
          className={iconBtn(appearanceOpen)}
          onClick={onToggleAppearance}
          title="外观、主题色与排版"
          aria-label="外观与排版"
        >
          <Palette className="w-[15px] h-[15px]" />
        </button>

        <button
          type="button"
          className={iconBtn(false)}
          onClick={onOpenSettings}
          title="偏好设置 (⌘,)"
          aria-label="偏好设置"
        >
          <Settings className="w-[15px] h-[15px]" />
        </button>
      </div>
    </header>
  );
};
