import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type DocTab,
  type DocumentPayload,
  type DraftRecord,
  type ExportFormat,
  type FlatFileEntry,
  type HeadingItem,
  type TreeNode,
  type ViewMode,
  type WorkspaceTreeResult,
} from './types';
import { getPathForFile, ipc, onDesktopEvent } from './lib/desktop';
import {
  getCodeFontFamily,
  getReadingFontFamily,
  isDarkSurface,
  resolveAccentColors,
  resolveSurfaceColors,
} from './lib/themes';
import { extractHeadingsFast, toggleTaskCheckboxInMarkdown } from './lib/markdown';
import { buildExportPayload } from './lib/exportHtml';
import { baseName, normalizePathForCompare, samePath } from './lib/pathUtils';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { EditorPane, type EditorHandle } from './components/EditorPane';
import { ReaderPane, type ReaderHandle } from './components/ReaderPane';
import { OutlinePane } from './components/OutlinePane';
import { AppearancePopover } from './components/AppearancePopover';
import { QuickOpenModal } from './components/QuickOpenModal';
import { SearchPanel } from './components/SearchPanel';
import { SettingsModal } from './components/SettingsModal';
import { ContextMenu, type ContextAction, type ContextMenuState } from './components/ContextMenu';
import { StatusBar } from './components/StatusBar';
import { LightboxModal, type LightboxPayload } from './components/LightboxModal';
import { BreadcrumbBar } from './components/BreadcrumbBar';

type NavEntry = { tabId: string; path: string | null };

function makeTab(partial: Partial<DocTab> = {}): DocTab {
  return {
    id: crypto.randomUUID(),
    path: null,
    name: '未命名.md',
    folder: '',
    text: '',
    revision: null,
    eol: '\n',
    bom: false,
    mode: 'read',
    dirty: false,
    conflict: false,
    generation: 0,
    ...partial,
  };
}

export const App: React.FC = () => {
  const [platform, setPlatform] = useState('darwin');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
  );

  const [workspaceFolder, setWorkspaceFolder] = useState('');
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [flatFiles, setFlatFiles] = useState<FlatFileEntry[]>([]);
  const [folderLabels, setFolderLabels] = useState<Record<string, string>>({});

  const [tabs, setTabs] = useState<DocTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [headings, setHeadings] = useState<HeadingItem[]>([]);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [readProgress, setReadProgress] = useState(0);
  const [zenMode, setZenMode] = useState(false);
  const [splitDragging, setSplitDragging] = useState(false);

  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchScope, setSearchScope] = useState<'local' | 'global'>('local');
  const [searchQuery, setSearchQuery] = useState('');
  const [promptModal, setPromptModal] = useState<{
    kind: 'new-doc' | 'new-folder' | 'rename';
    targetDir?: string;
    targetPath?: string;
    value: string;
  } | null>(null);
  const [lightbox, setLightbox] = useState<LightboxPayload | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [isFileDragging, setIsFileDragging] = useState(false);

  const editorRef = useRef<EditorHandle>(null);
  const readerRef = useRef<ReaderHandle>(null);
  const panesRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const settingsTimerRef = useRef<number | null>(null);
  const draftTimersRef = useRef<Map<string, number>>(new Map());
  const autoSaveTimersRef = useRef<Map<string, number>>(new Map());
  const closingRef = useRef(false);
  const externalCheckGenRef = useRef(0);
  const lastExternalCheckRef = useRef(0);
  const lastBgErrorRef = useRef(0);
  const splitResizeCleanupRef = useRef<(() => void) | null>(null);
  const headingDebounceRef = useRef<number | null>(null);
  const inFlightOpensRef = useRef<Map<string, Promise<DocTab | null>>>(new Map());
  const pendingJumpRef = useRef<{ path: string; line?: number; headingSlug?: string } | null>(null);
  const navHistoryRef = useRef<{ entries: NavEntry[]; index: number }>({ entries: [], index: -1 });
  const navigatingHistoryRef = useRef(false);
  const [navState, setNavState] = useState({ canBack: false, canForward: false });

  const clearDocTimers = useCallback((tabId: string) => {
    const autoT = autoSaveTimersRef.current.get(tabId);
    if (autoT) {
      window.clearTimeout(autoT);
      autoSaveTimersRef.current.delete(tabId);
    }
    const draftT = draftTimersRef.current.get(tabId);
    if (draftT) {
      window.clearTimeout(draftT);
      draftTimersRef.current.delete(tabId);
    }
  }, []);

  useEffect(() => {
    const autoTimers = autoSaveTimersRef.current;
    const draftTimers = draftTimersRef.current;
    return () => {
      splitResizeCleanupRef.current?.();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (settingsTimerRef.current) window.clearTimeout(settingsTimerRef.current);
      if (headingDebounceRef.current) window.clearTimeout(headingDebounceRef.current);
      for (const t of autoTimers.values()) window.clearTimeout(t);
      autoTimers.clear();
      for (const t of draftTimers.values()) window.clearTimeout(t);
      draftTimers.clear();
    };
  }, []);

  // Latest state refs for IPC/event callbacks
  const platformRef = useRef(platform);
  platformRef.current = platform;
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const workspaceRef = useRef(workspaceFolder);
  workspaceRef.current = workspaceFolder;
  const modalOpenRef = useRef(false);
  modalOpenRef.current = !!(quickOpen || settingsOpen || promptModal || lightbox);

  const activeTab = useMemo(() => tabs.find((t) => t.id === activeTabId) || null, [tabs, activeTabId]);
  const dark = useMemo(
    () => (settings.theme === 'auto' ? systemDark : isDarkSurface(settings.theme)),
    [settings.theme, systemDark]
  );

  const showToast = useCallback((text: string, error = false) => {
    setToast({ text, error });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), error ? 6000 : 2800);
  }, []);

  const notifyBackgroundError = useCallback(
    (label: string, err: unknown) => {
      const now = Date.now();
      if (now - lastBgErrorRef.current < 5000) return;
      lastBgErrorRef.current = now;
      const msg = err instanceof Error ? err.message : String(err || '未知错误');
      showToast(`${label}：${msg}`, true);
    },
    [showToast]
  );

  // Listen to macOS system appearance change
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Apply theme, accent, and typography CSS variables
  useEffect(() => {
    const root = document.documentElement;
    const surface = resolveSurfaceColors(settings.theme, systemDark);
    const accent = resolveAccentColors(settings.accent, dark);

    root.dataset.dark = String(dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
    root.style.setProperty('--md-bg', surface.bg);
    root.style.setProperty('--md-side', surface.side);
    root.style.setProperty('--md-elevated', surface.elevated);
    root.style.setProperty('--md-ink', surface.ink);
    root.style.setProperty('--md-secondary', surface.secondary);
    root.style.setProperty('--md-muted', surface.muted);
    root.style.setProperty('--md-line', surface.line);
    root.style.setProperty('--md-line-strong', surface.lineStrong);
    root.style.setProperty('--md-code-bg', surface.codeBg);
    root.style.setProperty('--md-code-head', surface.codeHead);
    root.style.setProperty('--md-hover', surface.hover);
    root.style.setProperty('--md-shadow', surface.shadow);
    root.style.setProperty('--md-accent', accent.accent);
    root.style.setProperty('--md-tint', accent.tint);
    root.style.setProperty('--read-size', `${settings.size}px`);
    root.style.setProperty('--read-leading', String(settings.leading));
    root.style.setProperty('--read-spacing', `${settings.spacing}px`);
    root.style.setProperty('--read-margin', `${settings.margin}px`);
    root.style.setProperty('--read-width', `${settings.width}px`);
    root.style.setProperty('--read-font', getReadingFontFamily(settings.font));
    root.style.setProperty('--code-font', getCodeFontFamily(settings.codeFont));
  }, [settings, dark, systemDark]);

  const persistSettings = useCallback(
    (next: AppSettings) => {
      if (settingsTimerRef.current) window.clearTimeout(settingsTimerRef.current);
      settingsTimerRef.current = window.setTimeout(() => {
        ipc('settings', next).catch((err) => notifyBackgroundError('偏好设置保存失败', err));
      }, 200);
    },
    [notifyBackgroundError]
  );

  const updateSetting = useCallback(
    <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      const next = { ...settingsRef.current, [key]: value };
      settingsRef.current = next;
      setSettings(next);
      persistSettings(next);
    },
    [persistSettings]
  );

  // Refresh workspace folder tree & native folder labels
  const refreshWorkspace = useCallback(async (folder: string, pins?: string[], recent?: string[]) => {
    const pList = pins ?? settingsRef.current.pins;
    const rList = recent ?? settingsRef.current.recentFolders;
    const allPaths = [...new Set([folder, ...pList, ...rList].filter(Boolean))];
    try {
      const [labels, treeRes] = await Promise.all([
        allPaths.length ? ipc<Record<string, string>>('folderLabels', { paths: allPaths }) : Promise.resolve({}),
        folder ? ipc<WorkspaceTreeResult>('listTree', { folder }) : Promise.resolve(null),
      ]);
      setFolderLabels(labels);
      if (treeRes) {
        setTree(treeRes.tree);
        setFlatFiles(treeRes.flatFiles);
      } else {
        setTree([]);
        setFlatFiles([]);
      }
    } catch (e) {
      showToast((e as Error).message, true);
    }
  }, [showToast]);

  const selectWorkspace = useCallback(
    async (folder: string) => {
      setWorkspaceFolder(folder);
      const prev = settingsRef.current;
      const recent = [folder, ...prev.recentFolders.filter((f) => f !== folder)].slice(0, 10);
      const next = { ...prev, lastFolder: folder, recentFolders: recent };
      settingsRef.current = next;
      setSettings(next);
      persistSettings(next);
      refreshWorkspace(folder, next.pins, next.recentFolders);
    },
    [persistSettings, refreshWorkspace]
  );

  // Fast mtime-first single-tab conflict check (only hashes if mtimeMs or size actually changed)
  const checkSingleTabExternalChange = useCallback(async (tab: DocTab, gen?: number) => {
    if (!tab.path || tab.saving || tab.transferring) return;
    try {
      const stat = await ipc<{ exists: boolean; mtimeMs?: number; size?: number }>('statDocument', {
        path: tab.path,
      });
      if (gen !== undefined && externalCheckGenRef.current !== gen) return;
      const afterStat = tabsRef.current.find((t) => t.id === tab.id);
      if (!afterStat || !afterStat.path || afterStat.saving || afterStat.transferring) return;
      if (!stat.exists) {
        setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, conflict: true } : t)));
        return;
      }
      if (afterStat.mtimeMs !== undefined && stat.mtimeMs === afterStat.mtimeMs && stat.size === afterStat.size) {
        return; // Unchanged on disk! Zero file read or SHA-256 cost.
      }
      const fresh = await ipc<DocumentPayload>('open', { path: afterStat.path });
      if (gen !== undefined && externalCheckGenRef.current !== gen) return;
      const latest = tabsRef.current.find((t) => t.id === tab.id);
      if (!latest || latest.saving || latest.transferring) return;
      if (fresh.revision !== latest.revision) {
        setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, conflict: true } : t)));
      } else {
        setTabs((prev) =>
          prev.map((t) => (t.id === tab.id ? { ...t, mtimeMs: fresh.mtimeMs, size: fresh.size } : t))
        );
      }
    } catch (err) {
      const code = (err as Error & { code?: string })?.code;
      if (code === 'ENOENT') {
        setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, conflict: true } : t)));
      } else {
        notifyBackgroundError('检测外部修改失败', err);
      }
    }
  }, [notifyBackgroundError]);

  // Open a document payload into a tab (does NOT forcibly clobber current workspace!)
  const openDocPayload = useCallback((doc: Partial<DocTab> & { text: string; name: string }, forceEdit = false) => {
    const existing = doc.path
      ? tabsRef.current.find((t) => samePath(t.path, doc.path, platformRef.current))
      : undefined;
    if (existing) {
      activeTabIdRef.current = existing.id;
      setActiveTabId(existing.id);
      return existing;
    }
    const created = makeTab({
      ...doc,
      mode: forceEdit ? 'edit' : doc.mode || 'read',
    });
    const nextTabs = [...tabsRef.current, created];
    tabsRef.current = nextTabs;
    activeTabIdRef.current = created.id;
    setTabs(nextTabs);
    setActiveTabId(created.id);
    return created;
  }, []);

  const openFileByPath = useCallback(
    async (filePath: string): Promise<DocTab | null> => {
      const existing = tabsRef.current.find((t) => samePath(t.path, filePath, platformRef.current));
      if (existing) {
        activeTabIdRef.current = existing.id;
        setActiveTabId(existing.id);
        void checkSingleTabExternalChange(existing, externalCheckGenRef.current);
        return existing;
      }
      const key = normalizePathForCompare(filePath, platformRef.current);
      const pending = inFlightOpensRef.current.get(key);
      if (pending) return pending;

      const promise = (async () => {
        try {
          const doc = await ipc<DocumentPayload>('open', { path: filePath });
          return openDocPayload(doc);
        } catch (e) {
          showToast((e as Error).message, true);
          return null;
        } finally {
          inFlightOpensRef.current.delete(key);
        }
      })();
      inFlightOpensRef.current.set(key, promise);
      return promise;
    },
    [checkSingleTabExternalChange, openDocPayload, showToast]
  );

  const isNavReachable = useCallback((entry: NavEntry) => {
    return !!entry.path || tabsRef.current.some((t) => t.id === entry.tabId);
  }, []);

  const syncNavState = useCallback(() => {
    const { entries, index } = navHistoryRef.current;
    let canBack = false;
    for (let i = index - 1; i >= 0; i--) {
      if (isNavReachable(entries[i])) {
        canBack = true;
        break;
      }
    }
    let canForward = false;
    for (let i = index + 1; i < entries.length; i++) {
      if (isNavReachable(entries[i])) {
        canForward = true;
        break;
      }
    }
    setNavState({ canBack, canForward });
  }, [isNavReachable]);

  const currentTabId = activeTab?.id ?? null;
  const currentTabPath = activeTab?.path ?? null;

  useEffect(() => {
    if (navigatingHistoryRef.current) {
      navigatingHistoryRef.current = false;
      syncNavState();
      return;
    }
    if (!currentTabId) {
      syncNavState();
      return;
    }
    const hist = navHistoryRef.current;
    const current = hist.entries[hist.index];
    if (current && current.tabId === currentTabId) {
      if (current.path !== currentTabPath) {
        hist.entries[hist.index] = { tabId: currentTabId, path: currentTabPath };
      }
      syncNavState();
      return;
    }
    const nextEntries = [...hist.entries.slice(0, hist.index + 1), { tabId: currentTabId, path: currentTabPath }].slice(-50);
    hist.entries = nextEntries;
    hist.index = nextEntries.length - 1;
    syncNavState();
  }, [currentTabId, currentTabPath, syncNavState]);

  const handleNavigateHistory = useCallback(
    async (delta: -1 | 1) => {
      const hist = navHistoryRef.current;
      let targetIdx = hist.index + delta;
      while (targetIdx >= 0 && targetIdx < hist.entries.length) {
        const candidate = hist.entries[targetIdx];
        if (isNavReachable(candidate)) break;
        targetIdx += delta;
      }
      if (targetIdx < 0 || targetIdx >= hist.entries.length) {
        syncNavState();
        return;
      }

      const entry = hist.entries[targetIdx];
      const existing = tabsRef.current.find((t) => t.id === entry.tabId);
      if (existing) {
        hist.index = targetIdx;
        if (existing.id === activeTabIdRef.current) {
          syncNavState();
          return;
        }
        navigatingHistoryRef.current = true;
        setActiveTabId(existing.id);
        return;
      }

      if (entry.path) {
        const prevActiveId = activeTabIdRef.current;
        const reopened = await openFileByPath(entry.path);
        if (reopened) {
          const currentIdx = hist.entries.indexOf(entry);
          if (currentIdx >= 0) {
            hist.index = currentIdx;
            hist.entries[currentIdx] = { tabId: reopened.id, path: reopened.path };
          }
          if (reopened.id !== prevActiveId) {
            navigatingHistoryRef.current = true;
          }
          syncNavState();
        } else {
          const badIdx = hist.entries.indexOf(entry);
          if (badIdx >= 0) {
            hist.entries.splice(badIdx, 1);
            if (hist.index >= badIdx) hist.index = Math.max(-1, hist.index - 1);
          }
          syncNavState();
        }
      }
    },
    [isNavReachable, openFileByPath, syncNavState]
  );

  const handleChooseFolder = useCallback(async () => {
    try {
      const folder = await ipc<string | null>('chooseFolder', { folder: workspaceRef.current });
      if (folder) await selectWorkspace(folder);
    } catch (e) {
      showToast((e as Error).message, true);
    }
  }, [selectWorkspace, showToast]);

  const handleOpenFile = useCallback(async () => {
    try {
      const docs = await ipc<DocumentPayload[]>('openFileDialog', { folder: workspaceRef.current });
      for (const doc of docs) {
        openDocPayload(doc);
        // Only auto-set workspace if none is currently selected
        if (!workspaceRef.current && doc.folder) {
          await selectWorkspace(doc.folder);
        }
      }
    } catch (e) {
      showToast((e as Error).message, true);
    }
  }, [openDocPayload, selectWorkspace, showToast]);

  // Save a single tab
  const saveTab = useCallback(
    async (tabId: string): Promise<boolean> => {
      const tab = tabsRef.current.find((t) => t.id === tabId);
      if (!tab) return false;
      if (!tab.path) {
        return saveAsOrMoveTab(tabId, false);
      }
      if (tab.conflict) {
        showToast('文件存在外部修改冲突，请先重新加载或另存副本。', true);
        return false;
      }

      clearDocTimers(tab.id);
      externalCheckGenRef.current++;

      const snapshotText = tab.text;
      setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, saving: true } : t)));
      try {
        const saved = await ipc<DocumentPayload>('save', {
          path: tab.path,
          text: snapshotText,
          revision: tab.revision,
          eol: tab.eol,
          bom: tab.bom,
        });
        externalCheckGenRef.current++;
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tab.id
              ? {
                  ...t,
                  revision: saved.revision,
                  mtimeMs: saved.mtimeMs,
                  size: saved.size,
                  saving: false,
                  dirty: t.text !== snapshotText,
                }
              : t
          )
        );
        if (tabsRef.current.find((t) => t.id === tab.id)?.text === snapshotText) {
          ipc('deleteDraft', { id: tab.id, path: tab.path }).catch((err) => notifyBackgroundError('清理草稿失败', err));
        }
        return true;
      } catch (e) {
        const err = e as Error & { code?: string };
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tab.id ? { ...t, saving: false, conflict: err.code === 'CONFLICT' ? true : t.conflict } : t
          )
        );
        showToast('保存失败：' + err.message, true);
        return false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clearDocTimers, notifyBackgroundError, showToast]
  );

  const saveAsOrMoveTab = useCallback(
    async (tabId: string, move: boolean): Promise<boolean> => {
      const tab = tabsRef.current.find((t) => t.id === tabId);
      if (!tab) return false;
      if (move && !tab.path) {
        showToast('请先保存这篇草稿');
        return false;
      }
      const oldPath = tab.path;
      clearDocTimers(tab.id);
      setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, transferring: true } : t)));
      try {
        const res = await ipc<DocumentPayload | null>('transfer', {
          id: tab.id,
          path: tab.path,
          name: tab.name,
          text: tab.text,
          revision: tab.revision,
          eol: tab.eol,
          bom: tab.bom,
          move,
        });
        if (!res) {
          setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, transferring: false } : t)));
          return false;
        }
        clearDocTimers(tab.id);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tab.id
              ? {
                  ...t,
                  ...res,
                  dirty: false,
                  conflict: false,
                  transferring: false,
                }
              : t
          )
        );
        if (move && oldPath) {
          for (const entry of navHistoryRef.current.entries) {
            if (samePath(entry.path, oldPath, platformRef.current)) {
              entry.path = res.path;
            }
          }
          syncNavState();
        }
        ipc('deleteDraft', { id: tab.id, path: oldPath }).catch((err) => notifyBackgroundError('清理草稿失败', err));
        if (workspaceRef.current) refreshWorkspace(workspaceRef.current);
        showToast(move ? '文档及关联图片已移动' : '已保存文档');
        return true;
      } catch (e) {
        setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, transferring: false } : t)));
        showToast((e as Error).message, true);
        return false;
      }
    },
    [clearDocTimers, notifyBackgroundError, refreshWorkspace, showToast, syncNavState]
  );

  // Schedule single-document draft save + optional auto-save
  const handleEditorChange = useCallback(
    (newText: string) => {
      const id = activeTabIdRef.current;
      if (!id) return;
      setTabs((prev) =>
        prev.map((t) => (t.id === id ? { ...t, text: newText, dirty: true, generation: t.generation + 1 } : t))
      );

      // Update headings with debounce in edit-only mode
      const currentTab = tabsRef.current.find((t) => t.id === id);
      if (currentTab?.mode === 'edit') {
        if (headingDebounceRef.current) window.clearTimeout(headingDebounceRef.current);
        headingDebounceRef.current = window.setTimeout(() => {
          setHeadings(extractHeadingsFast(newText));
        }, 150);
      }

      // Per-document debounced draft write (zero cross-tab serialization!)
      const prevDraftTimer = draftTimersRef.current.get(id);
      if (prevDraftTimer) window.clearTimeout(prevDraftTimer);
      draftTimersRef.current.set(
        id,
        window.setTimeout(() => {
          const t = tabsRef.current.find((x) => x.id === id);
          if (!t || !t.dirty) return;
          const draft: DraftRecord = {
            id: t.id,
            path: t.path,
            name: t.name,
            text: t.text,
            revision: t.revision,
            eol: t.eol,
            bom: t.bom,
          };
          ipc('saveDraft', draft).catch((err) => notifyBackgroundError('草稿保存失败', err));
        }, 350)
      );

      // Auto-save timer
      const prevAuto = autoSaveTimersRef.current.get(id);
      if (prevAuto) window.clearTimeout(prevAuto);
      if (settingsRef.current.save === 'auto' && currentTab?.path && !currentTab.conflict) {
        autoSaveTimersRef.current.set(
          id,
          window.setTimeout(() => {
            const latest = tabsRef.current.find((x) => x.id === id);
            if (latest?.dirty && !latest.conflict) {
              void saveTab(id);
            }
          }, settingsRef.current.delay)
        );
      }
    },
    [notifyBackgroundError, saveTab]
  );

  const closeTab = useCallback(
    async (tabId: string): Promise<boolean> => {
      const tab = tabsRef.current.find((t) => t.id === tabId);
      if (!tab) return true;
      if (tab.dirty) {
        if (settingsRef.current.save === 'auto' && tab.path && !tab.conflict) {
          const ok = await saveTab(tabId);
          if (!ok) return false;
        } else {
          const choice = await ipc<number>('confirm', {
            title: '未保存的修改',
            message: `“${tab.name}”有未保存的修改。`,
            buttons: ['取消', '放弃修改', '保存'],
            defaultId: 2,
          });
          if (choice === 0) return false;
          if (choice === 2) {
            const ok = await saveTab(tabId);
            if (!ok) return false;
          }
        }
      }
      clearDocTimers(tabId);
      ipc('deleteDraft', { id: tabId, path: tab.path }).catch((err) => notifyBackgroundError('清理草稿失败', err));
      editorRef.current?.forgetDoc(tabId);

      const hist = navHistoryRef.current;
      const pruned: NavEntry[] = [];
      let newIndex = -1;
      for (let i = 0; i < hist.entries.length; i++) {
        const entry = hist.entries[i];
        const removeUntitled = !entry.path && entry.tabId === tabId;
        if (!removeUntitled) {
          pruned.push(entry);
          if (i <= hist.index) newIndex = pruned.length - 1;
        } else if (i <= hist.index && newIndex < 0) {
          newIndex = -1;
        }
      }
      hist.entries = pruned;
      hist.index = newIndex;

      const nextTabs = tabsRef.current.filter((t) => t.id !== tabId);
      tabsRef.current = nextTabs;
      setTabs(nextTabs);
      if (activeTabIdRef.current === tabId) {
        const fallbackId = nextTabs.at(-1)?.id || null;
        if (fallbackId) navigatingHistoryRef.current = true;
        activeTabIdRef.current = fallbackId;
        setActiveTabId(fallbackId);
      }
      syncNavState();
      return true;
    },
    [clearDocTimers, notifyBackgroundError, saveTab, syncNavState]
  );

  // Concurrent mtime-first conflict check with bounded concurrency and focus throttle
  const checkExternalChanges = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && now - lastExternalCheckRef.current < 2500) return;
      lastExternalCheckRef.current = now;
      const gen = ++externalCheckGenRef.current;
      const snapshot = [...tabsRef.current];
      for (let i = 0; i < snapshot.length; i += 8) {
        await Promise.allSettled(snapshot.slice(i, i + 8).map((tab) => checkSingleTabExternalChange(tab, gen)));
      }
    },
    [checkSingleTabExternalChange]
  );

  const reloadActiveTab = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
    if (!tab?.path) return;
    if (tab.dirty) {
      const choice = await ipc<number>('confirm', {
        title: '重新加载',
        message: `重新加载会放弃“${tab.name}”的未保存修改。`,
        buttons: ['取消', '重新加载'],
        defaultId: 0,
      });
      if (choice !== 1) return;
    }
    try {
      clearDocTimers(tab.id);
      const fresh = await ipc<DocumentPayload>('open', { path: tab.path });
      setTabs((prev) =>
        prev.map((t) => (t.id === tab.id ? { ...t, ...fresh, dirty: false, conflict: false } : t))
      );
      ipc('deleteDraft', { id: tab.id, path: tab.path }).catch((err) => notifyBackgroundError('清理草稿失败', err));
      showToast('已重新加载最新文档');
    } catch (e) {
      showToast((e as Error).message, true);
    }
  }, [clearDocTimers, notifyBackgroundError, showToast]);

  const trashTarget = useCallback(
    async (target: string) => {
      const tab = tabsRef.current.find((t) => t.id === target || samePath(t.path, target, platformRef.current));
      const targetPath = tab ? tab.path : target;
      const targetName = tab ? tab.name : baseName(target, '未命名.md');
      if (!targetPath) {
        if (tab) await closeTab(tab.id);
        return;
      }
      const choice = await ipc<number>('confirm', {
        title: '移至废纸篓',
        message: `将“${targetName}”移至废纸篓？${tab?.dirty ? '未保存修改将丢弃。' : ''}关联图片将保留。`,
        buttons: ['取消', '移至废纸篓'],
        defaultId: 0,
      });
      if (choice !== 1) return;
      try {
        await ipc('trash', { path: targetPath });
        if (tab) {
          clearDocTimers(tab.id);
          ipc('deleteDraft', { id: tab.id, path: targetPath }).catch((err) => notifyBackgroundError('清理草稿失败', err));
          editorRef.current?.forgetDoc(tab.id);
          const nextTabs = tabsRef.current.filter((t) => t.id !== tab.id);
          tabsRef.current = nextTabs;
          setTabs(nextTabs);
          if (activeTabIdRef.current === tab.id) {
            const fallbackId = nextTabs.at(-1)?.id || null;
            if (fallbackId) navigatingHistoryRef.current = true;
            activeTabIdRef.current = fallbackId;
            setActiveTabId(fallbackId);
          }
        }
        const hist = navHistoryRef.current;
        const kept: NavEntry[] = [];
        let nextIdx = -1;
        for (let i = 0; i < hist.entries.length; i++) {
          const entry = hist.entries[i];
          if (!samePath(entry.path, targetPath, platformRef.current)) {
            kept.push(entry);
            if (i <= hist.index) nextIdx = kept.length - 1;
          }
        }
        hist.entries = kept;
        hist.index = nextIdx;
        syncNavState();
        if (workspaceRef.current) refreshWorkspace(workspaceRef.current);
        showToast('已移至废纸篓');
      } catch (e) {
        showToast((e as Error).message, true);
      }
    },
    [clearDocTimers, closeTab, notifyBackgroundError, refreshWorkspace, showToast, syncNavState]
  );

  const exportTarget = useCallback(
    async (format: ExportFormat, target: string) => {
      try {
        let tab = tabsRef.current.find((t) => t.id === target || t.path === target);
        if (!tab) {
          const doc = await ipc<DocumentPayload>('open', { path: target });
          tab = makeTab(doc);
        }
        showToast('正在准备导出…');
        const { html, blocks } = await buildExportPayload(tab, settingsRef.current);
        const res = await ipc<{ name: string; path: string } | null>('export', {
          format,
          path: tab.path,
          name: tab.name,
          html,
          blocks,
        });
        if (res) showToast(`已导出：${res.name}`);
      } catch (e) {
        showToast('导出失败：' + (e as Error).message, true);
      }
    },
    [showToast]
  );

  const printActiveTab = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
    if (!tab) {
      showToast('请先打开一篇文档再打印');
      return;
    }
    try {
      const { html } = await buildExportPayload(tab, settingsRef.current);
      await ipc('print', { html });
    } catch (e) {
      showToast('打印失败：' + (e as Error).message, true);
    }
  }, [showToast]);

  const handlePromptSubmit = useCallback(async () => {
    if (!promptModal) return;
    const raw = promptModal.value.trim();
    if (!raw) {
      showToast('请输入名称');
      return;
    }
    try {
      if (promptModal.kind === 'new-doc') {
        const name = /\.(md|markdown)$/i.test(raw) ? raw : raw + '.md';
        const titleText = `# ${name.replace(/\.(md|markdown)$/i, '')}\n\n`;
        const dir = promptModal.targetDir || workspaceRef.current;
        if (dir) {
          const created = await ipc<DocumentPayload>('new', { folder: dir, name });
          openDocPayload({ ...created, text: titleText, dirty: true }, true);
          if (workspaceRef.current) refreshWorkspace(workspaceRef.current);
        } else {
          openDocPayload({ name, text: titleText, dirty: true }, true);
        }
      } else if (promptModal.kind === 'new-folder') {
        const dir = promptModal.targetDir || workspaceRef.current;
        if (!dir) {
          showToast('请先选择工作区文件夹');
          return;
        }
        await ipc('createFolder', { folder: dir, name: raw });
        if (workspaceRef.current) refreshWorkspace(workspaceRef.current);
        showToast(`已创建文件夹：${raw}`);
      } else if (promptModal.kind === 'rename' && promptModal.targetPath) {
        const oldPath = promptModal.targetPath;
        const renamed = await ipc<DocumentPayload>('rename', { path: oldPath, name: raw });
        const renamedTab = tabsRef.current.find((t) => samePath(t.path, oldPath, platformRef.current));
        const nextTabs = tabsRef.current.map((t) =>
          samePath(t.path, oldPath, platformRef.current)
            ? {
                ...t,
                path: renamed.path,
                name: renamed.name,
                folder: renamed.folder,
                revision: renamed.revision,
                mtimeMs: renamed.mtimeMs,
                size: renamed.size,
              }
            : t
        );
        tabsRef.current = nextTabs;
        setTabs(nextTabs);
        for (const entry of navHistoryRef.current.entries) {
          if (samePath(entry.path, oldPath, platformRef.current)) {
            entry.path = renamed.path;
          }
        }
        syncNavState();
        if (renamedTab?.dirty) {
          ipc('saveDraft', {
            id: renamedTab.id,
            path: renamed.path,
            name: renamed.name,
            text: renamedTab.text,
            revision: renamed.revision,
            eol: renamedTab.eol,
            bom: renamedTab.bom,
          }).catch((err) => notifyBackgroundError('草稿同步失败', err));
        }
        if (workspaceRef.current) refreshWorkspace(workspaceRef.current);
        showToast(`已重命名为：${renamed.name}`);
      }
      setPromptModal(null);
    } catch (e) {
      showToast((e as Error).message, true);
    }
  }, [notifyBackgroundError, openDocPayload, promptModal, refreshWorkspace, showToast, syncNavState]);

  const handleToggleTask = useCallback(
    (taskIndex: number) => {
      const tab = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
      if (!tab) return;
      const updated = toggleTaskCheckboxInMarkdown(tab.text, taskIndex);
      if (updated === tab.text) return;
      if (editorRef.current && (tab.mode === 'split' || tab.mode === 'edit')) {
        const oldLines = tab.text.replace(/\r\n/g, '\n').split('\n');
        const newLines = updated.replace(/\r\n/g, '\n').split('\n');
        if (oldLines.length === newLines.length) {
          const changedIdx = oldLines.findIndex((line, i) => line !== newLines[i]);
          if (changedIdx >= 0) {
            editorRef.current.replaceLine(changedIdx + 1, newLines[changedIdx]);
            return;
          }
        }
      }
      handleEditorChange(updated);
    },
    [handleEditorChange]
  );

  const handleCycleWidth = useCallback(() => {
    const s = settingsRef.current;
    const order: Array<{ mode: 'narrow' | 'wide' | 'ultrawide' | 'full'; px?: number }> = [
      { mode: 'narrow', px: 720 },
      { mode: 'wide', px: 960 },
      { mode: 'ultrawide', px: 1200 },
      { mode: 'full' },
    ];
    const currentIdx = order.findIndex(
      (o) =>
        o.mode === s.widthMode ||
        (o.mode === 'full' && s.widthMode === 'adaptive') ||
        (o.mode === 'narrow' && s.widthMode === 'fixed')
    );
    const next = order[(currentIdx + 1) % order.length];
    updateSetting('widthMode', next.mode);
    if (next.px) updateSetting('width', next.px);
  }, [updateSetting]);

  // Image importing (pick / paste / drop)
  const importImageFiles = useCallback(
    async (files: { name: string; bytes: Uint8Array }[]) => {
      const tab = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
      if (!tab || tab.mode === 'read') return;
      const targetTabId = tab.id;
      try {
        const mdParts: string[] = [];
        for (const f of files) {
          const rel = await ipc<string>('importImage', { id: tab.id, path: tab.path, name: f.name, bytes: f.bytes });
          const alt = (f.name || '图片').replace(/[\r\n[\]]+/g, ' ');
          mdParts.push(`![${alt}](${rel})`);
        }
        if (activeTabIdRef.current === targetTabId) {
          editorRef.current?.replaceSelection(mdParts.join('\n'));
        }
      } catch (e) {
        showToast('图片导入失败：' + (e as Error).message, true);
      }
    },
    [showToast]
  );

  const handlePickImage = useCallback(async () => {
    try {
      const picked = await ipc<{ name: string; bytes: Uint8Array } | null>('pickImage');
      if (picked) await importImageFiles([picked]);
    } catch (e) {
      showToast((e as Error).message, true);
    }
  }, [importImageFiles, showToast]);

  const handlePasteOrDropImages = useCallback(
    async (fileList: File[]) => {
      try {
        const converted = await Promise.all(
          fileList.map(async (f) => {
            if (f.size > 30 * 1024 * 1024) throw new Error('单张图片不能超过 30 MB');
            const buf = await f.arrayBuffer();
            return { name: f.name || '粘贴图片.png', bytes: new Uint8Array(buf) };
          })
        );
        await importImageFiles(converted);
      } catch (e) {
        showToast((e as Error).message, true);
      }
    },
    [importImageFiles, showToast]
  );

  // Sync window title & macOS represented filename
  useEffect(() => {
    ipc('windowState', {
      path: activeTab?.path || null,
      name: activeTab?.name || '',
      dirty: !!activeTab?.dirty,
    }).catch((err) => console.warn('windowState sync failed:', err));
  }, [activeTab?.path, activeTab?.name, activeTab?.dirty]);

  // Bootstrap once on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const boot = await ipc<{
          settings: Partial<AppSettings>;
          drafts: DraftRecord[];
          pending: DocumentPayload[];
          platform: string;
        }>('bootstrap');
        if (!mounted) return;
        setPlatform(boot.platform || 'darwin');

        const merged: AppSettings = { ...DEFAULT_SETTINGS, ...boot.settings };
        // Ensure valid defaults for upgraded fields
        if (!merged.accent) merged.accent = 'teal';
        if (!merged.codeFont) merged.codeFont = 'sf-mono';
        if (!merged.editorSize) merged.editorSize = 14;
        if (merged.showLineNumbers === undefined) merged.showLineNumbers = true;
        if (merged.widthMode === 'fixed' && merged.width === 740) {
          merged.widthMode = 'wide';
          merged.width = 960;
        }
        if (!Array.isArray(merged.recentFolders)) merged.recentFolders = [];
        setSettings(merged);

        if (merged.lastFolder) {
          setWorkspaceFolder(merged.lastFolder);
          refreshWorkspace(merged.lastFolder, merged.pins, merged.recentFolders);
        } else if (merged.pins.length || merged.recentFolders.length) {
          refreshWorkspace('', merged.pins, merged.recentFolders);
        }

        if (boot.drafts.length > 0) {
          const choice = await ipc<number>('confirm', {
            title: '发现未保存草稿',
            message: `发现 ${boot.drafts.length} 篇上次未保存的草稿，是否恢复？`,
            buttons: ['稍后恢复', '恢复草稿'],
            defaultId: 1,
          });
          if (!mounted) return;
          if (choice === 1) {
            const restored: DocTab[] = [];
            for (const d of boot.drafts) {
              let conflict = false;
              if (d.path) {
                try {
                  const res = await ipc<DocumentPayload & { unavailable?: boolean }>('restoreDraft', { path: d.path });
                  conflict = !res || !!res.unavailable || res.revision !== d.revision;
                } catch {
                  conflict = true;
                }
              }
              restored.push(makeTab({ ...d, dirty: true, mode: 'edit', conflict }));
            }
            if (!mounted) return;
            const nextTabs = [...tabsRef.current, ...restored];
            tabsRef.current = nextTabs;
            setTabs(nextTabs);
            if (restored[0]) {
              activeTabIdRef.current = restored[0].id;
              setActiveTabId(restored[0].id);
            }
          }
        }

        if (!mounted) return;
        for (const doc of boot.pending) {
          openDocPayload(doc);
        }
      } catch (e) {
        showToast((e as Error).message, true);
      }
    })();

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Desktop IPC events (menu actions, external open, folder watch, close-request)
  useEffect(() => {
    const unsub = onDesktopEvent(async (ev) => {
      if (ev.type === 'open' && ev.doc) {
        openDocPayload(ev.doc);
      } else if (ev.type === 'changed') {
        if (workspaceRef.current) refreshWorkspace(workspaceRef.current);
        checkExternalChanges(true);
      } else if (ev.type === 'close-request') {
        if (closingRef.current) return;
        closingRef.current = true;
        try {
          const discardIds: string[] = [];
          for (const t of [...tabsRef.current]) {
            if (!t.dirty) continue;
            if (settingsRef.current.save === 'auto' && t.path && !t.conflict) {
              const ok = await saveTab(t.id);
              if (!ok) {
                closingRef.current = false;
                return;
              }
            } else {
              const choice = await ipc<number>('confirm', {
                title: '未保存的修改',
                message: `“${t.name}”有未保存的修改。`,
                buttons: ['取消', '放弃修改', '保存'],
                defaultId: 2,
              });
              if (choice === 0) {
                closingRef.current = false;
                return;
              }
              if (choice === 2) {
                const ok = await saveTab(t.id);
                if (!ok) {
                  closingRef.current = false;
                  return;
                }
              } else {
                discardIds.push(t.id);
              }
            }
          }
          for (const id of discardIds) {
            const target = tabsRef.current.find((x) => x.id === id);
            clearDocTimers(id);
            await ipc('deleteDraft', { id, path: target?.path }).catch(() => {});
          }
          await ipc('settings', settingsRef.current);
          await ipc('close');
        } catch {
          closingRef.current = false;
        }
      } else if (ev.type === 'action') {
        const tab = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
        switch (ev.name) {
          case 'open-file':
            handleOpenFile();
            break;
          case 'choose-folder':
            handleChooseFolder();
            break;
          case 'quick-open':
            setQuickOpen(true);
            break;
          case 'new':
            setPromptModal({ kind: 'new-doc', targetDir: workspaceRef.current, value: '' });
            break;
          case 'save':
            if (tab) saveTab(tab.id);
            break;
          case 'saveas':
            if (tab) saveAsOrMoveTab(tab.id, false);
            break;
          case 'reveal': {
            const p = tab?.path || workspaceRef.current;
            if (p) ipc('reveal', { path: p }).catch((e) => showToast(e.message, true));
            break;
          }
          case 'print':
            printActiveTab();
            break;
          case 'close-tab':
            if (tab) closeTab(tab.id);
            break;
          case 'settings':
            setSettingsOpen((v) => !v);
            break;
          case 'sidebar':
            setZenMode(false);
            updateSetting('sidebar', !settingsRef.current.sidebar);
            break;
          case 'outline':
            setZenMode(false);
            updateSetting('outline', !settingsRef.current.outline);
            break;
          case 'zen':
            if (tab) {
              setZenMode((v) => {
                const next = !v;
                showToast(next ? '已进入专注阅读模式' : '已退出专注模式');
                return next;
              });
            }
            break;
          case 'search':
            setSearchScope('local');
            setSearchOpen(true);
            setAppearanceOpen(false);
            break;
          case 'search-global':
            setSearchScope('global');
            setSearchOpen(true);
            setAppearanceOpen(false);
            break;
          case 'toggle-mode':
            if (tab) {
              const nextMode: ViewMode = tab.mode === 'read' ? 'edit' : 'read';
              setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, mode: nextMode } : t)));
            }
            break;
          case 'split':
            if (tab) {
              if (window.innerWidth <= 1360) updateSetting('outline', false);
              setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, mode: 'split' } : t)));
            }
            break;
          case 'format-bold':
          case 'format-italic':
          case 'format-link':
          case 'format-code': {
            if (modalOpenRef.current || !tab || tab.mode === 'read') break;
            const el = document.activeElement as HTMLElement | null;
            const inOtherInput =
              !!el &&
              (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') &&
              !el.closest('.cm-editor');
            if (inOtherInput) break;
            if (ev.name === 'format-bold') editorRef.current?.insert('**', '**', '加粗文字');
            else if (ev.name === 'format-italic') editorRef.current?.insert('*', '*', '斜体文字');
            else if (ev.name === 'format-link') editorRef.current?.insert('[', '](https://example.com)', '链接文字');
            else editorRef.current?.insert('```\n', '\n```', '代码');
            break;
          }
        }
      }
    });

    const onFocus = () => checkExternalChanges(false);
    window.addEventListener('focus', onFocus);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
    };
  }, [
    checkExternalChanges,
    clearDocTimers,
    closeTab,
    handleChooseFolder,
    handleOpenFile,
    openDocPayload,
    printActiveTab,
    refreshWorkspace,
    saveAsOrMoveTab,
    saveTab,
    showToast,
    updateSetting,
  ]);

  // Global keyboard shortcuts (Cmd+1..9 Tab Switch, Alt+Arrow History)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || modalOpenRef.current) return;
      const el = document.activeElement as HTMLElement | null;
      const typing =
        !!el &&
        (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      const mod = e.metaKey || e.ctrlKey;
      if (typing && !mod) return;
      if (!typing && !mod && !e.shiftKey && e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        void handleNavigateHistory(e.key === 'ArrowLeft' ? -1 : 1);
      } else if (mod && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const target = tabsRef.current[idx];
        if (target) {
          e.preventDefault();
          setActiveTabId(target.id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleNavigateHistory]);

  // Keep outline headings & reading progress synchronized when ReaderPane is unmounted (edit mode or empty)
  useEffect(() => {
    if (!activeTab) {
      setHeadings([]);
      setActiveHeadingId(null);
      setReadProgress(0);
      return;
    }
    if (activeTab.mode === 'edit') {
      setHeadings(extractHeadingsFast(activeTab.text));
      setActiveHeadingId(null);
      setReadProgress(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab?.id, activeTab?.mode]);

  // Close promptModal on Escape regardless of focus
  useEffect(() => {
    if (!promptModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPromptModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [promptModal]);

  // Drag & Drop files/folders onto window
  const handleWindowDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      setIsFileDragging(true);
    }
  };

  const handleWindowDrop = async (e: React.DragEvent) => {
    setIsFileDragging(false);
    if (e.defaultPrevented) return;
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    e.preventDefault();
    const paths = files.map((f) => getPathForFile(f)).filter(Boolean);
    if (!paths.length) return;
    try {
      const res = await ipc<{ folders: string[]; documents: DocumentPayload[] }>('dropEntries', { paths });
      for (const f of res.folders) await selectWorkspace(f);
      for (const d of res.documents) openDocPayload(d);
    } catch (err) {
      showToast((err as Error).message, true);
    }
  };

  // Split view divider resize
  const startSplitResize = (e: React.PointerEvent) => {
    if (e.button !== 0 || !panesRef.current) return;
    e.preventDefault();
    splitResizeCleanupRef.current?.();
    setSplitDragging(true);
    const rect = panesRef.current.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => {
      const raw = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      const pct = settingsRef.current.swapped ? 100 - raw : raw;
      updateSetting('editorPercent', Math.max(25, Math.min(75, Math.round(pct))));
    };
    const cleanup = () => {
      setSplitDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      splitResizeCleanupRef.current = null;
    };
    splitResizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const handleLinkClick = async (href: string) => {
    try {
      if (/^https?:/i.test(href)) {
        await ipc('external', { url: href });
      } else if (href.startsWith('wiki://')) {
        // [[WikiLink]] or [[WikiLink#Section]] — resolve against current workspace
        const rawTarget = decodeURIComponent(href.slice(7));
        const hashPos = rawTarget.indexOf('#');
        const docTarget = hashPos >= 0 ? rawTarget.slice(0, hashPos).trim() : rawTarget;
        const headingSlug = hashPos >= 0 ? rawTarget.slice(hashPos + 1).trim() : '';
        if (!docTarget && headingSlug) {
          const matchH = headings.find((h) => h.text.trim().toLowerCase() === headingSlug.toLowerCase());
          if (matchH) readerRef.current?.scrollToLine(matchH.line);
          return;
        }
        const resolved = await ipc<string | null>('resolveWikiLink', {
          target: docTarget,
          folder: workspaceRef.current,
          source: activeTab?.path || null,
        });
        if (resolved) {
          if (headingSlug) pendingJumpRef.current = { path: resolved, headingSlug };
          const opened = await openFileByPath(resolved);
          if (opened && headingSlug && samePath(opened.path, activeTab?.path, platformRef.current)) {
            const matchH = headings.find((h) => h.text.trim().toLowerCase() === headingSlug.toLowerCase());
            if (matchH) {
              pendingJumpRef.current = null;
              readerRef.current?.scrollToLine(matchH.line);
            }
          }
        } else {
          showToast(`找不到文档「${docTarget}」，请检查名称或确认文件存在。`, true);
        }
      } else if (activeTab?.path && /\.(md|markdown)(?:#|$)/i.test(href)) {
        const resolved = await ipc<string>('resolveLink', { source: activeTab.path, href });
        await openFileByPath(resolved);
      }
    } catch (e) {
      showToast((e as Error).message, true);
    }
  };

  const mode = activeTab?.mode || 'read';
  const effectiveZen = zenMode && !!activeTab;
  const showEditor = !!activeTab && (mode === 'edit' || mode === 'split');
  const showReader = !activeTab || mode === 'read' || mode === 'split';
  const showSidebar = settings.sidebar && !effectiveZen;
  const showOutline = !!activeTab && settings.outline && !effectiveZen;

  const handleSelectHeading = useCallback((h: HeadingItem) => {
    setActiveHeadingId(h.id);
    readerRef.current?.scrollToLine(h.line);
    const currentMode = tabsRef.current.find((t) => t.id === activeTabIdRef.current)?.mode || 'read';
    if (currentMode === 'edit' || (currentMode === 'split' && settingsRef.current.sync)) {
      editorRef.current?.goLine(h.line);
    }
  }, []);

  const leftPct = settings.swapped ? 100 - settings.editorPercent : settings.editorPercent;

  return (
    <div
      className={`app-shell flex flex-col h-full w-full overflow-hidden bg-[var(--md-bg)] text-[var(--md-ink)] ${
        effectiveZen ? 'zen-active' : ''
      }`}
      onDragOver={handleWindowDragOver}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setIsFileDragging(false);
      }}
      onDrop={handleWindowDrop}
    >
      {/* Single-row macOS TitleBar */}
      <TitleBar
        platform={platform}
        tabs={tabs}
        activeTabId={activeTabId}
        activeTab={activeTab}
        settings={settings}
        zenMode={effectiveZen}
        appearanceOpen={appearanceOpen}
        searchOpen={searchOpen}
        canGoBack={navState.canBack}
        canGoForward={navState.canForward}
        onSelectTab={setActiveTabId}
        onCloseTab={closeTab}
        onNewDoc={() => setPromptModal({ kind: 'new-doc', targetDir: workspaceRef.current, value: '' })}
        onGoBack={() => void handleNavigateHistory(-1)}
        onGoForward={() => void handleNavigateHistory(1)}
        onTabContextMenu={(e, tabId) => {
          e.preventDefault();
          const t = tabs.find((x) => x.id === tabId);
          if (!t) return;
          setContextMenu({ kind: 'tab', x: e.clientX, y: e.clientY, target: t.id, title: t.name, hasPath: !!t.path });
        }}
        onChangeMode={(m) => {
          if (!activeTab) return;
          if (m === 'split' && window.innerWidth <= 1360) {
            updateSetting('outline', false);
          }
          setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, mode: m } : t)));
        }}
        onToggleSidebar={() => {
          setZenMode(false);
          updateSetting('sidebar', !settings.sidebar);
        }}
        onToggleOutline={() => {
          setZenMode(false);
          updateSetting('outline', !settings.outline);
        }}
        onToggleZen={() => {
          if (!activeTab) return;
          setZenMode((v) => {
            const next = !v;
            showToast(next ? '已进入专注阅读模式' : '已退出专注模式');
            return next;
          });
        }}
        onToggleSearch={() => {
          setSearchOpen((v) => !v);
          setAppearanceOpen(false);
        }}
        onToggleAppearance={() => {
          setAppearanceOpen((v) => !v);
          setSearchOpen(false);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleSync={() => updateSetting('sync', !settings.sync)}
        onSwapSplit={() => updateSetting('swapped', !settings.swapped)}
        onCycleWidth={handleCycleWidth}
      />

      {/* Main Workspace Area */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {showSidebar && (
          <Sidebar
            width={settings.navWidth}
            workspaceFolder={workspaceFolder}
            folderLabels={folderLabels}
            pins={settings.pins}
            recentFolders={settings.recentFolders}
            tree={tree}
            totalFiles={flatFiles.length}
            activeDocPath={activeTab?.path || null}
            onSelectWorkspace={selectWorkspace}
            onChooseFolder={handleChooseFolder}
            onOpenFile={handleOpenFile}
            onTogglePin={(folder) => {
              const pinned = settings.pins.includes(folder);
              const nextPins = pinned ? settings.pins.filter((p) => p !== folder) : [...settings.pins, folder];
              updateSetting('pins', nextPins);
            }}
            onOpenDoc={openFileByPath}
            onNewDoc={() => setPromptModal({ kind: 'new-doc', targetDir: workspaceRef.current, value: '' })}
            onOpenQuickOpen={() => setQuickOpen(true)}
            onDocContextMenu={(e, filePath) => {
              e.preventDefault();
              setContextMenu({
                kind: 'file',
                x: e.clientX,
                y: e.clientY,
                target: filePath,
                title: baseName(filePath),
                hasPath: true,
              });
            }}
            onFolderContextMenu={(e, folderPath) => {
              e.preventDefault();
              setContextMenu({
                kind: 'folder',
                x: e.clientX,
                y: e.clientY,
                target: folderPath,
                title: baseName(folderPath),
                hasPath: true,
              });
            }}
            onResize={(w) => updateSetting('navWidth', w)}
          />
        )}

        {/* Document Panes + Outline */}
        <main className="flex-1 flex min-w-0 h-full relative overflow-hidden">
          <div className="flex-1 flex flex-col min-w-0 h-full">
            {activeTab && (
              <BreadcrumbBar
                tab={activeTab}
                workspaceFolder={workspaceFolder}
                folderLabels={folderLabels}
                flatFiles={flatFiles}
                headings={headings}
                activeHeadingId={activeHeadingId}
                onOpenQuickOpen={() => setQuickOpen(true)}
                onOpenDoc={openFileByPath}
                onSelectHeading={handleSelectHeading}
              />
            )}
            <div
              ref={panesRef}
              className="flex-1 flex min-w-0 min-h-0 overflow-hidden"
              style={{ flexDirection: mode === 'split' && settings.swapped ? 'row-reverse' : 'row' }}
            >
              {showEditor && activeTab && (
                <div
                  style={{ width: mode === 'split' ? `${settings.swapped ? 100 - leftPct : leftPct}%` : '100%' }}
                  className="h-full min-w-0 flex flex-col"
                >
                  <EditorPane
                    ref={editorRef}
                    docId={activeTab.id}
                    text={activeTab.text}
                    readOnly={!!activeTab.transferring}
                    dark={dark}
                    editorSize={settings.editorSize}
                    codeFont={getCodeFontFamily(settings.codeFont)}
                    showLineNumbers={settings.showLineNumbers}
                    onToggleLineNumbers={() => updateSetting('showLineNumbers', !settings.showLineNumbers)}
                    onChange={handleEditorChange}
                    onScrollLine={(line) => {
                      if (mode === 'split' && settings.sync) {
                        readerRef.current?.scrollToLine(line);
                      }
                    }}
                    onInsertImage={handlePickImage}
                    onPasteOrDropImages={handlePasteOrDropImages}
                  />
                </div>
              )}

              {mode === 'split' && (
                <div
                  onPointerDown={startSplitResize}
                  onDoubleClick={() => {
                    updateSetting('editorPercent', 50);
                    showToast('已恢复 50 / 50 均分');
                  }}
                  title="拖拽调整比例，双击恢复 50/50 均分"
                  className={`split-handle ${splitDragging ? 'dragging' : ''}`}
                />
              )}

              {showReader && (
                <div className="flex-1 min-w-0 h-full flex flex-col">
                  <ReaderPane
                    ref={readerRef}
                    tab={activeTab}
                    dark={dark}
                    adaptiveWidth={settings.widthMode === 'full' || settings.widthMode === 'adaptive' || mode === 'split'}
                    localSearchQuery={searchOpen && searchScope === 'local' ? searchQuery : ''}
                    recentFiles={flatFiles}
                    onHeadingsChange={setHeadings}
                    onActiveHeadingChange={setActiveHeadingId}
                    onProgressChange={setReadProgress}
                    onScrollLine={(line) => {
                      if (mode === 'split' && settings.sync) {
                        editorRef.current?.scrollToSourceLine(line);
                      }
                    }}
                    onLinkClick={handleLinkClick}
                    onToggleTask={handleToggleTask}
                    onOpenLightbox={setLightbox}
                    onNewDoc={() => setPromptModal({ kind: 'new-doc', targetDir: workspaceRef.current, value: '' })}
                    onChooseFolder={handleChooseFolder}
                    onOpenFile={handleOpenFile}
                    onOpenDoc={openFileByPath}
                    onRendered={() => {
                      const pending = pendingJumpRef.current;
                      const current = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
                      if (!pending || !current || !samePath(pending.path, current.path, platformRef.current)) return;
                      pendingJumpRef.current = null;
                      if (pending.line) {
                        readerRef.current?.scrollToLine(pending.line);
                      } else if (pending.headingSlug) {
                        const slug = pending.headingSlug.toLowerCase();
                        const matchH = extractHeadingsFast(current.text).find(
                          (h) => h.text.trim().toLowerCase() === slug
                        );
                        if (matchH) readerRef.current?.scrollToLine(matchH.line);
                      }
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          {showOutline && (
            <OutlinePane
              key={activeTab?.id ?? 'empty'}
              headings={headings}
              activeId={activeHeadingId}
              width={settings.outlineWidth}
              style={settings.outlineStyle}
              position={settings.outlinePosition}
              onSelect={handleSelectHeading}
              onClose={() => updateSetting('outline', false)}
              onResize={(w) => updateSetting('outlineWidth', w)}
            />
          )}
        </main>
      </div>

      {/* Compact Bottom StatusBar */}
      <StatusBar
        tab={activeTab}
        readProgress={readProgress}
        onReload={reloadActiveTab}
        onSaveAs={() => activeTab && saveAsOrMoveTab(activeTab.id, false)}
      />

      {/* Popovers & Modals */}
      <AppearancePopover
        open={appearanceOpen}
        dark={dark}
        settings={settings}
        onUpdate={updateSetting}
        onReset={() => {
          const D = DEFAULT_SETTINGS;
          const appearanceKeys = ['theme', 'accent', 'font', 'codeFont', 'size', 'editorSize', 'leading', 'spacing', 'margin', 'width', 'widthMode'] as const;
          const next = { ...settingsRef.current };
          for (const k of appearanceKeys) {
            (next as Record<string, unknown>)[k] = D[k];
          }
          settingsRef.current = next;
          setSettings(next);
          persistSettings(next);
          showToast('外观已恢复为默认设置');
        }}
        onClose={() => setAppearanceOpen(false)}
      />

      <SearchPanel
        open={searchOpen}
        scope={searchScope}
        query={searchQuery}
        recursive={settings.recursiveSearch}
        activeTab={activeTab}
        workspaceFolder={workspaceFolder}
        onScopeChange={setSearchScope}
        onQueryChange={setSearchQuery}
        onRecursiveChange={(v) => updateSetting('recursiveSearch', v)}
        onJumpLocalLine={(line) => {
          if (mode === 'edit') editorRef.current?.goLine(line);
          else readerRef.current?.scrollToLine(line);
        }}
        onJumpGlobalMatch={async (filePath, line, matchQuery) => {
          const opened = await openFileByPath(filePath);
          // Switch panel to local scope and activate highlight for the matched term
          if (matchQuery) {
            setSearchScope('local');
            setSearchQuery(matchQuery);
          }
          if (!opened || !line) return;
          if (opened.mode === 'edit') {
            setTimeout(() => editorRef.current?.goLine(line), 20);
          } else {
            pendingJumpRef.current = { path: filePath, line };
            if (samePath(activeTab?.path, filePath, platformRef.current)) {
              pendingJumpRef.current = null;
              readerRef.current?.scrollToLine(line);
            }
          }
        }}
        onClose={() => setSearchOpen(false)}
      />

      <QuickOpenModal
        open={quickOpen}
        files={flatFiles}
        onSelect={openFileByPath}
        onClose={() => setQuickOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onUpdate={updateSetting}
        onClose={() => setSettingsOpen(false)}
      />

      <ContextMenu
        menu={contextMenu}
        platform={platform}
        onAction={async (action: ContextAction, target: string) => {
          if (action === 'new-doc-in-folder') {
            setPromptModal({ kind: 'new-doc', targetDir: target, value: '' });
            return;
          }
          if (action === 'new-subfolder') {
            setPromptModal({ kind: 'new-folder', targetDir: target, value: '' });
            return;
          }
          if (action === 'close-others') {
            for (const t of [...tabsRef.current]) {
              if (t.id !== target) {
                const ok = await closeTab(t.id);
                if (!ok) break;
              }
            }
            return;
          }
          if (action === 'close-all') {
            for (const t of [...tabsRef.current]) {
              const ok = await closeTab(t.id);
              if (!ok) break;
            }
            return;
          }
          if (action === 'reveal') {
            const tab = tabs.find((t) => t.id === target || samePath(t.path, target, platformRef.current));
            const p = tab ? tab.path : target;
            if (p) ipc('reveal', { path: p }).catch((e) => showToast(e.message, true));
            return;
          }
          if (action === 'rename') {
            const tab = tabs.find((t) => t.id === target || samePath(t.path, target, platformRef.current));
            const p = tab ? tab.path : target;
            if (!p) return;
            setPromptModal({ kind: 'rename', targetPath: p, value: baseName(p) });
            return;
          }
          if (action === 'delete') {
            await trashTarget(target);
            return;
          }
          let tab = tabs.find((t) => t.id === target || samePath(t.path, target, platformRef.current));
          if (!tab) {
            tab = (await openFileByPath(target)) || undefined;
          }
          if (!tab) return;
          if (action === 'save') await saveTab(tab.id);
          else if (action === 'saveas') await saveAsOrMoveTab(tab.id, false);
          else if (action === 'move') await saveAsOrMoveTab(tab.id, true);
        }}
        onExport={exportTarget}
        onClose={() => setContextMenu(null)}
      />

      {/* Unified Prompt Modal (New Doc / New Subfolder / Rename) */}
      {promptModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPromptModal(null);
          }}
        >
          <div className="animate-pop w-[410px] max-w-[90vw] rounded-2xl border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-2xl p-5 space-y-3.5 text-[13px]">
            <h2 className="text-[15px] font-semibold text-[var(--md-ink)]">
              {promptModal.kind === 'new-doc'
                ? '新建 Markdown 文档'
                : promptModal.kind === 'new-folder'
                  ? '新建子文件夹'
                  : '重命名文档'}
            </h2>
            <input
              autoFocus
              type="text"
              value={promptModal.value}
              onChange={(e) => setPromptModal((prev) => (prev ? { ...prev, value: e.target.value } : null))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) handlePromptSubmit();
                if (e.key === 'Escape') setPromptModal(null);
              }}
              placeholder={
                promptModal.kind === 'new-doc'
                  ? '输入文档名称，如 读书笔记.md'
                  : promptModal.kind === 'new-folder'
                    ? '输入文件夹名称'
                    : '输入新的文档名称'
              }
              className="w-full h-9 px-3 rounded-lg border border-[var(--md-line)] bg-[var(--md-bg)] text-[var(--md-ink)] focus:outline-none focus:border-[var(--md-accent)]"
            />
            <p className="text-[11.5px] text-[var(--md-muted)] truncate">
              {promptModal.kind === 'rename'
                ? `原路径：${promptModal.targetPath}`
                : promptModal.targetDir
                  ? `位置：${promptModal.targetDir}`
                  : '尚未选择工作区，将先创建本地草稿'}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPromptModal(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[var(--md-line)] text-[var(--md-ink)] cursor-pointer hover:bg-[var(--md-side)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handlePromptSubmit}
                className="px-4 py-1.5 rounded-lg bg-[var(--md-accent)] text-white font-medium cursor-pointer hover:opacity-90"
              >
                {promptModal.kind === 'rename' ? '确认重命名' : '创建'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox for Images & Mermaid */}
      <LightboxModal payload={lightbox} onClose={() => setLightbox(null)} />

      {/* Drag Overlay */}
      {isFileDragging && (
        <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-[color-mix(in_srgb,var(--md-accent)_12%,transparent)] border-2 border-dashed border-[var(--md-accent)] m-2 rounded-2xl">
          <div className="px-5 py-3 rounded-xl bg-[var(--md-elevated)] shadow-lg text-[14px] font-medium text-[var(--md-accent)]">
            松开以打开 Markdown 文档或切换工作区
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          role={toast.error ? 'alert' : 'status'}
          className={`animate-pop fixed bottom-9 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-xl text-[12.5px] shadow-xl border ${
            toast.error
              ? 'bg-[#b42318] text-white border-[#912018]'
              : 'bg-[var(--md-elevated)] text-[var(--md-ink)] border-[var(--md-line)]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
};
