import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, X } from 'lucide-react';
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
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const prevActiveIdRef = useRef<string | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
    };
  }, []);

  const { collapsibleIds, ancestorsById } = useMemo(() => {
    const collapsible = new Set<string>();
    const ancestors = new Map<string, string[]>();
    const stack: { id: string; level: number }[] = [];

    for (let i = 0; i < headings.length; i++) {
      const h = headings[i];
      while (stack.length > 0 && stack[stack.length - 1].level >= h.level) {
        stack.pop();
      }
      ancestors.set(
        h.id,
        stack.filter((s) => s.level >= 2).map((s) => s.id)
      );
      const hasChildren = i + 1 < headings.length && headings[i + 1].level > h.level;
      if (h.level >= 2 && hasChildren) {
        collapsible.add(h.id);
        stack.push({ id: h.id, level: h.level });
      } else if (h.level === 1) {
        stack.push({ id: h.id, level: h.level });
      }
    }

    return { collapsibleIds: collapsible, ancestorsById: ancestors };
  }, [headings]);

  const prevAncestorsRef = useRef(ancestorsById);

  // Auto-expand collapsed ancestors and scroll active heading into view when activeId or structure changes
  useEffect(() => {
    if (activeId === prevActiveIdRef.current && ancestorsById === prevAncestorsRef.current) return;
    prevActiveIdRef.current = activeId;
    prevAncestorsRef.current = ancestorsById;
    if (!activeId) return;

    const parentIds = ancestorsById.get(activeId) || [];
    if (parentIds.length > 0) {
      setCollapsedIds((prev) => {
        let changed = false;
        for (const id of parentIds) {
          if (prev.has(id)) {
            changed = true;
            break;
          }
        }
        if (!changed) return prev;
        const next = new Set(prev);
        for (const id of parentIds) next.delete(id);
        return next;
      });
    }

    const raf = requestAnimationFrame(() => {
      itemRefs.current.get(activeId)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [activeId, ancestorsById]);

  const visibleHeadings = useMemo(() => {
    return headings.filter((h) => {
      const parentIds = ancestorsById.get(h.id);
      if (!parentIds || parentIds.length === 0) return true;
      return !parentIds.some((id) => collapsedIds.has(id));
    });
  }, [headings, ancestorsById, collapsedIds]);

  const allCollapsed = useMemo(() => {
    if (collapsibleIds.size === 0) return false;
    for (const id of collapsibleIds) {
      if (!collapsedIds.has(id)) return false;
    }
    return true;
  }, [collapsibleIds, collapsedIds]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allCollapsed) {
      setCollapsedIds(new Set());
    } else {
      setCollapsedIds(new Set(collapsibleIds));
    }
  };

  const startResize = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    resizeCleanupRef.current?.();
    const startX = e.clientX;
    const startW = width;
    const dir = position === 'left' ? 1 : -1;
    const onMove = (ev: PointerEvent) => {
      onResize(Math.max(170, Math.min(340, startW + (ev.clientX - startX) * dir)));
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      resizeCleanupRef.current = null;
    };
    resizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const isFloating = style === 'floating';
  const activeAncestors = activeId ? ancestorsById.get(activeId) || [] : [];

  return (
    <aside
      style={{ width: `${width}px`, boxShadow: isFloating ? 'var(--md-shadow)' : undefined }}
      aria-label="本文目录"
      className={
        isFloating
          ? `animate-pop absolute top-10 ${position === 'left' ? 'left-3' : 'right-3'} z-30 max-h-[calc(100%-52px)] flex flex-col rounded-xl bg-[var(--md-elevated)] select-none`
          : `pane-contain relative shrink-0 h-full flex flex-col bg-[var(--md-bg)] select-none ${
              position === 'left' ? 'border-r border-[var(--md-line)] order-first' : 'border-l border-[var(--md-line)]'
            }`
      }
    >
      <div className="h-[38px] pl-3.5 pr-2.5 flex items-center justify-between shrink-0">
        <span className="text-[11.5px] font-semibold text-[var(--md-muted)]">本文目录</span>
        <div className="flex items-center gap-0.5">
          {collapsibleIds.size > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              title={allCollapsed ? '展开全部章节' : '折叠全部章节'}
              aria-label={allCollapsed ? '展开全部章节' : '折叠全部章节'}
              className="inline-flex items-center justify-center w-[22px] h-[22px] rounded-md text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--md-accent)]/60"
            >
              {allCollapsed ? <ChevronsUpDown className="w-3.5 h-3.5" /> : <ChevronsDownUp className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="收起目录"
            aria-label="收起目录"
            className="inline-flex items-center justify-center w-[22px] h-[22px] rounded-md text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--md-accent)]/60"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <nav className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-6 flex flex-col gap-0.5" aria-label="标题目录">
        {headings.length === 0 ? (
          <div className="px-2 py-4 text-[12px] text-[var(--md-muted)]">当前文档暂无标题</div>
        ) : (
          visibleHeadings.map((h, idx) => {
            const active = activeId === h.id;
            const hasChildren = collapsibleIds.has(h.id);
            const isCollapsed = hasChildren && collapsedIds.has(h.id);
            const containsActive = isCollapsed && activeAncestors.includes(h.id);
            const prev = idx > 0 ? visibleHeadings[idx - 1] : null;
            const needsSectionGap = idx > 0 && (h.level === 1 || (h.level === 2 && prev?.level !== 1));

            const textCls =
              h.level === 1
                ? 'font-semibold text-[var(--md-ink)] text-[12.5px]'
                : h.level === 2
                  ? 'font-medium text-[var(--md-secondary)] text-[12.5px]'
                  : h.level === 3
                    ? 'font-normal text-[var(--md-muted)] text-[12px]'
                    : 'font-normal text-[var(--md-muted)] text-[11.5px] opacity-85';

            const indentCls =
              h.level === 1
                ? 'pl-2'
                : h.level === 2
                  ? 'pl-1'
                  : h.level === 3
                    ? 'pl-5'
                    : 'pl-8';

            return (
              <div
                key={h.id}
                ref={(el) => {
                  if (el) itemRefs.current.set(h.id, el);
                  else itemRefs.current.delete(h.id);
                }}
                className={`group relative shrink-0 flex items-center rounded-[6px] transition-colors ${indentCls} ${
                  needsSectionGap ? 'mt-2.5' : ''
                } ${
                  active
                    ? 'bg-[var(--md-tint)] text-[var(--md-accent)]'
                    : containsActive
                      ? 'bg-[color-mix(in_srgb,var(--md-tint)_55%,transparent)] text-[var(--md-accent)]'
                      : 'hover:bg-[var(--md-hover)]'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-[6px] bottom-[6px] w-[2px] rounded-full bg-[var(--md-accent)]" />
                )}
                {!active && containsActive && (
                  <span className="absolute left-0 top-[9px] bottom-[9px] w-[2px] rounded-full bg-[var(--md-accent)]/55" />
                )}

                {h.level >= 3 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[13px] top-0 bottom-0 w-px bg-[var(--md-line)]"
                  />
                )}
                {h.level >= 4 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[25px] top-0 bottom-0 w-px bg-[var(--md-line)]"
                  />
                )}

                {h.level >= 2 &&
                  (hasChildren ? (
                    <button
                      type="button"
                      onClick={() => toggleCollapse(h.id)}
                      aria-label={isCollapsed ? `展开 ${h.text}` : `折叠 ${h.text}`}
                      aria-expanded={!isCollapsed}
                      className="inline-flex items-center justify-center w-[18px] h-[18px] shrink-0 rounded text-[var(--md-muted)] hover:text-[var(--md-ink)] cursor-pointer transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--md-accent)]/60"
                    >
                      {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  ) : (
                    <span className="w-[18px] shrink-0" aria-hidden="true" />
                  ))}

                <button
                  type="button"
                  onClick={() => onSelect(h)}
                  title={h.text}
                  className={`flex-1 min-w-0 text-left py-[6px] pr-2 leading-[1.5] cursor-pointer truncate focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--md-accent)]/60 rounded-[5px] ${textCls} ${
                    active
                      ? '!text-[var(--md-accent)] !font-semibold !opacity-100'
                      : containsActive
                        ? '!text-[var(--md-accent)] !opacity-100'
                        : 'group-hover:text-[var(--md-ink)] group-hover:opacity-100'
                  }`}
                >
                  {h.text}
                </button>
              </div>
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
