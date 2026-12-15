import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  Link2,
  Maximize2,
  Minimize2,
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
import { shortcutLabel } from '../lib/platform';

interface TitleBarProps {
  platform: string;
  tabs: DocTab[];
  activeTabId: string | null;
  activeTab: DocTab | null;
  settings: AppSettings;
  zenMode: boolean;
  appearanceOpen: boolean;
  searchOpen: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewDoc: () => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onTabContextMenu: (e: React.MouseEvent, tabId: string) => void;
  onChangeMode: (mode: ViewMode) => void;
  onToggleSidebar: () => void;
  onToggleOutline: () => void;
  onToggleZen: () => void;
  onToggleSearch: () => void;
  onToggleAppearance: () => void;
  onOpenSettings: () => void;
  onToggleSync: () => void;
  onSwapSplit: () => void;
  onCycleWidth: () => void;
}

const MODES: { id: ViewMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'read', label: '阅读', icon: Eye },
  { id: 'edit', label: '编辑', icon: Pencil },
  { id: 'split', label: '对照', icon: Columns2 },
];

export const TitleBar: React.FC<TitleBarProps> = ({
  platform,
  tabs,
  activeTabId,
  activeTab,
  settings,
  zenMode,
  appearanceOpen,
  searchOpen,
  canGoBack,
  canGoForward,
  onSelectTab,
  onCloseTab,
  onNewDoc,
  onGoBack,
  onGoForward,
  onTabContextMenu,
  onChangeMode,
  onToggleSidebar,
  onToggleOutline,
  onToggleZen,
  onToggleSearch,
  onToggleAppearance,
  onOpenSettings,
  onToggleSync,
  onSwapSplit,
  onCycleWidth,
}) => {
  const isMac = platform === 'darwin';
  const hasDoc = !!activeTab;
  const mode: ViewMode = activeTab?.mode || 'read';

  const segRef = useRef<HTMLDivElement>(null);
  const modeBtnRefs = useRef<Record<ViewMode, HTMLButtonElement | null>>({
    read: null,
    edit: null,
    split: null,
  });
  const [sliderStyle, setSliderStyle] = useState<{ width: number; x: number; visible: boolean }>({
    width: 0,
    x: 0,
    visible: false,
  });

  const measureSlider = () => {
    const btn = modeBtnRefs.current[mode];
    if (!btn || !hasDoc) {
      setSliderStyle((prev) => ({ ...prev, visible: false }));
      return;
    }
    setSliderStyle({
      width: btn.offsetWidth,
      x: btn.offsetLeft - 2,
      visible: true,
    });
  };

  useLayoutEffect(() => {
    measureSlider();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, hasDoc]);

  useEffect(() => {
    const seg = segRef.current;
    if (!seg) return;
    const ro = new ResizeObserver(measureSlider);
    ro.observe(seg);
    window.addEventListener('resize', measureSlider);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measureSlider);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, hasDoc]);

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
    `no-drag inline-flex items-center justify-center w-7 h-7 rounded-[7px] transition-all duration-140 cursor-pointer active:scale-95 disabled:opacity-35 disabled:cursor-default disabled:pointer-events-none ${
      active
        ? 'bg-[var(--md-tint)] text-[var(--md-accent)]'
        : 'text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)]'
    }`;

  const pillIconBtn = (active = false) =>
    `no-drag inline-flex items-center justify-center w-[26px] h-[23px] rounded-[6px] transition-all duration-140 cursor-pointer active:scale-95 disabled:opacity-35 disabled:cursor-default disabled:pointer-events-none ${
      active
        ? 'bg-[var(--md-tint)] text-[var(--md-accent)]'
        : 'text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)]'
    }`;

  return (
    <header
      className={`editorial-titlebar drag-region flex items-center h-[42px] shrink-0 border-b border-[var(--md-line)] bg-[var(--md-side)] select-none pr-3 gap-2 z-20 ${
        isMac ? 'pl-[78px]' : 'pl-3'
      }`}
    >
      {/* Left: Sidebar toggle + History back/forward */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          className={iconBtn(settings.sidebar && !zenMode)}
          onClick={onToggleSidebar}
          title={settings.sidebar && !zenMode ? `收起工作区 (${shortcutLabel('Mod+\\', platform)})` : `展开工作区 (${shortcutLabel('Mod+\\', platform)})`}
          aria-label="切换工作区侧栏"
        >
          <PanelLeft className="w-[15px] h-[15px]" />
        </button>

        <div className="no-drag inline-flex items-center p-[2px] rounded-[8px] border border-[var(--md-line)] bg-[var(--md-hover)]/60">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={onGoBack}
            title={`后退 (${shortcutLabel('Alt+Left', platform)})`}
            aria-label="后退"
            className="inline-flex items-center justify-center w-[24px] h-[23px] rounded-[6px] text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-elevated)] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default disabled:pointer-events-none"
          >
            <ChevronLeft className="w-[14px] h-[14px]" />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={onGoForward}
            title={`前进 (${shortcutLabel('Alt+Right', platform)})`}
            aria-label="前进"
            className="inline-flex items-center justify-center w-[24px] h-[23px] rounded-[6px] text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-elevated)] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default disabled:pointer-events-none"
          >
            <ChevronRight className="w-[14px] h-[14px]" />
          </button>
        </div>
      </div>

      {/* Center: Scrollable compact tabs */}
      <div
        role="tablist"
        aria-label="已打开文档"
        className="no-drag flex items-center flex-1 min-w-0 h-full overflow-x-auto gap-1 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              onClick={() => onSelectTab(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              onContextMenu={(e) => onTabContextMenu(e, tab.id)}
              title={tab.path || '未命名草稿'}
              className={`group flex items-center gap-1.5 h-[28px] max-w-[196px] pl-2.5 pr-1.5 rounded-[7px] text-[12.5px] cursor-pointer shrink-0 transition-all border ${
                active
                  ? 'bg-[var(--md-elevated)] text-[var(--md-ink)] border-[var(--md-line)] shadow-[0_1px_2px_rgba(0,0,0,0.05)] font-medium'
                  : 'bg-transparent text-[var(--md-muted)] border-transparent hover:bg-[var(--md-hover)] hover:text-[var(--md-ink)]'
              }`}
            >
              {tab.dirty && (
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  title={tab.conflict ? '存在外部修改冲突' : '有未保存修改'}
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
                className="inline-flex items-center justify-center w-4 h-4 rounded hover:bg-[var(--md-hover)] text-[var(--md-muted)] hover:text-[var(--md-ink)] opacity-0 group-hover:opacity-75 hover:!opacity-100 transition-opacity shrink-0"
                style={{ opacity: active ? 0.72 : undefined }}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onNewDoc}
          title={`新建文档 (${shortcutLabel('Mod+N', platform)})`}
          aria-label="新建文档"
          className="inline-flex items-center justify-center w-7 h-7 rounded-[7px] text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] shrink-0 cursor-pointer transition-colors"
        >
          <Plus className="w-[15px] h-[15px]" />
        </button>
      </div>

      {/* Right: Mode segmented control with sliding indicator + utilities */}
      <div className="no-drag flex items-center gap-1.5 shrink-0">
        {hasDoc && mode === 'read' && (
          <button
            type="button"
            onClick={onCycleWidth}
            title="点击快速切换阅读版宽：居中 → 宽屏 → 超宽 → 平铺"
            className="inline-flex items-center gap-1.5 px-2 h-[26px] rounded-[6px] border border-[var(--md-line)] bg-[var(--md-elevated)] text-[11.5px] text-[var(--md-secondary)] hover:text-[var(--md-ink)] hover:border-[var(--md-accent)] cursor-pointer transition-colors"
          >
            <MoveHorizontal className="w-3 h-3 text-[var(--md-accent)]" />
            <span>{widthLabel}</span>
          </button>
        )}

        {hasDoc && mode === 'split' && (
          <div className="flex items-center gap-1 mr-0.5">
            <button
              type="button"
              onClick={onToggleSync}
              title={settings.sync ? '滚动联动已开启' : '滚动联动已关闭'}
              className={`inline-flex items-center gap-1 px-2 h-[26px] rounded-[6px] border text-[11.5px] cursor-pointer transition-colors ${
                settings.sync
                  ? 'bg-[var(--md-tint)] border-transparent text-[var(--md-accent)] font-medium'
                  : 'bg-[var(--md-elevated)] border-[var(--md-line)] text-[var(--md-secondary)] hover:text-[var(--md-ink)]'
              }`}
            >
              <Link2 className="w-3 h-3" />
              <span className="hidden sm:inline">联动</span>
            </button>
            <button
              type="button"
              onClick={onSwapSplit}
              title="交换编辑与阅读位置"
              aria-label="交换分屏位置"
              className={iconBtn(false)}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Segmented Mode Control with Continuous Sliding Pill */}
        <div
          ref={segRef}
          className="relative inline-flex items-center p-[2px] rounded-[8px] border border-[var(--md-line)] bg-[var(--md-hover)]"
          role="group"
          aria-label="视图模式"
        >
          <div
            className="mode-slider"
            style={{
              width: `${sliderStyle.width}px`,
              transform: `translateX(${sliderStyle.x}px)`,
              opacity: sliderStyle.visible ? 1 : 0,
            }}
          />
          {MODES.map(({ id, label, icon: Icon }) => {
            const selected = hasDoc && mode === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  modeBtnRefs.current[id] = el;
                }}
                type="button"
                disabled={!hasDoc}
                onClick={() => onChangeMode(id)}
                className={`relative z-[1] inline-flex items-center gap-1 px-2 h-[23px] rounded-[6px] text-[11.5px] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                  selected ? 'text-[var(--md-ink)] font-semibold' : 'text-[var(--md-muted)] hover:text-[var(--md-ink)]'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center gap-0.5 p-[2px] rounded-[8px] border border-[var(--md-line)] bg-[var(--md-elevated)]/65">
          <button
            type="button"
            className={pillIconBtn(searchOpen)}
            onClick={onToggleSearch}
            title={`查找与全局检索 (${shortcutLabel('Mod+F', platform)})`}
            aria-label="查找"
          >
            <Search className="w-[14px] h-[14px]" />
          </button>

          <button
            type="button"
            disabled={!hasDoc}
            className={pillIconBtn(hasDoc && settings.outline && !zenMode)}
            onClick={onToggleOutline}
            title={hasDoc ? `切换本文目录 (${shortcutLabel('Mod+Shift+L', platform)})` : '打开文档后可查看目录'}
            aria-label="目录"
          >
            <TableOfContents className="w-[14px] h-[14px]" />
          </button>

          <button
            type="button"
            className={pillIconBtn(appearanceOpen)}
            onClick={onToggleAppearance}
            title="外观、纸面主题与排版"
            aria-label="外观与排版"
          >
            <Palette className="w-[14px] h-[14px]" />
          </button>

          <button
            type="button"
            disabled={!hasDoc}
            className={pillIconBtn(hasDoc && zenMode)}
            onClick={onToggleZen}
            title={zenMode ? `退出专注阅读模式 (${shortcutLabel('Mod+Alt+Z', platform)})` : `专注阅读模式：收起双侧栏并淡化边栏 (${shortcutLabel('Mod+Alt+Z', platform)})`}
            aria-label="专注阅读"
          >
            {zenMode ? <Minimize2 className="w-[14px] h-[14px]" /> : <Maximize2 className="w-[14px] h-[14px]" />}
          </button>

          <button
            type="button"
            className={pillIconBtn(false)}
            onClick={onOpenSettings}
            title={`偏好设置 (${shortcutLabel('Mod+,', platform)})`}
            aria-label="偏好设置"
          >
            <Settings className="w-[14px] h-[14px]" />
          </button>
        </div>
      </div>
    </header>
  );
};
