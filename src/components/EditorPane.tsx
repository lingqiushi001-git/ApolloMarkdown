import React, { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import { EditorState, Compartment, Transaction } from '@codemirror/state';
import { EditorView, keymap, highlightActiveLine, drawSelection, lineNumbers, highlightActiveLineGutter } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { syntaxHighlighting, HighlightStyle, bracketMatching } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  Hash,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  SquareCode,
  Strikethrough,
  Table2,
} from 'lucide-react';
import { shortcutLabel } from '../lib/platform';

const markdownHighlightStyle = HighlightStyle.define([
  { tag: tags.heading1, fontWeight: '700', fontSize: '1.22em', color: 'var(--md-accent)' },
  { tag: tags.heading2, fontWeight: '650', fontSize: '1.12em', color: 'var(--md-accent)' },
  { tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6], fontWeight: '600', color: 'var(--md-accent)' },
  { tag: tags.strong, fontWeight: '700', color: 'var(--md-ink)' },
  { tag: tags.emphasis, fontStyle: 'italic', color: 'var(--md-ink)' },
  { tag: tags.strikethrough, textDecoration: 'line-through', color: 'var(--md-muted)' },
  { tag: [tags.link, tags.url], color: 'var(--md-accent)', textDecoration: 'underline' },
  { tag: tags.monospace, backgroundColor: 'var(--md-code-bg)', borderRadius: '3px', padding: '1px 3px' },
  { tag: tags.quote, color: 'var(--md-muted)', fontStyle: 'italic' },
  { tag: [tags.processingInstruction, tags.punctuation, tags.meta], color: 'var(--md-muted)' },
]);

export interface EditorHandle {
  insert: (before: string, after?: string, placeholder?: string) => void;
  replaceSelection: (text: string) => void;
  replaceLine: (lineNum: number, nextLine: string) => void;
  goLine: (line: number) => void;
  getSourceLineAtTop: () => number;
  scrollToSourceLine: (line: number) => void;
  forgetDoc: (id: string) => void;
  focus: () => void;
}

interface EditorPaneProps {
  docId: string;
  text: string;
  readOnly: boolean;
  dark: boolean;
  editorSize: number;
  codeFont: string;
  showLineNumbers: boolean;
  onToggleLineNumbers: () => void;
  onChange: (text: string) => void;
  onScrollLine?: (line: number) => void;
  onInsertImage: () => void;
  onPasteOrDropImages: (files: File[]) => void;
}

function wrapOrToggle(view: EditorView, before: string, after = before, placeholder = ''): boolean {
  if (view.state.readOnly) return false;
  const sel = view.state.selection.main;
  const doc = view.state.doc;
  const selected = view.state.sliceDoc(sel.from, sel.to);

  if (selected.startsWith(before) && selected.endsWith(after) && selected.length >= before.length + after.length) {
    const inner = selected.slice(before.length, selected.length - after.length);
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: inner },
      selection: { anchor: sel.from, head: sel.from + inner.length },
    });
    return true;
  }

  const prev = sel.from >= before.length ? doc.sliceString(sel.from - before.length, sel.from) : '';
  const next = sel.to + after.length <= doc.length ? doc.sliceString(sel.to, sel.to + after.length) : '';
  if (prev === before && next === after) {
    view.dispatch({
      changes: { from: sel.from - before.length, to: sel.to + after.length, insert: selected },
      selection: { anchor: sel.from - before.length, head: sel.to - before.length },
    });
    return true;
  }

  const content = selected || placeholder;
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: before + content + after },
    selection: { anchor: sel.from + before.length, head: sel.from + before.length + content.length },
  });
  return true;
}

function insertLink(view: EditorView): boolean {
  if (view.state.readOnly) return false;
  const sel = view.state.selection.main;
  const selected = view.state.sliceDoc(sel.from, sel.to);
  if (/^https?:\/\/\S+$/i.test(selected.trim())) {
    const text = `[链接文字](${selected.trim()})`;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: text },
      selection: { anchor: sel.from + 1, head: sel.from + 5 },
    });
    return true;
  }
  const label = selected || '链接文字';
  const text = `[${label}](https://example.com)`;
  const urlStart = sel.from + label.length + 3;
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: text },
    selection: selected ? { anchor: urlStart, head: urlStart + 19 } : { anchor: sel.from + 1, head: sel.from + 1 + label.length },
  });
  return true;
}

function getActiveHeadingLevel(view: EditorView): number {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  const m = /^(#{1,4})(?:\s|$)/.exec(line.text);
  return m ? m[1].length : 0;
}

function setHeadingLevel(view: EditorView, level: 0 | 1 | 2 | 3 | 4): boolean {
  if (view.state.readOnly) return false;
  const sel = view.state.selection.main;
  const line = view.state.doc.lineAt(sel.head);
  const m = /^(#{1,6}\s*)/.exec(line.text);
  const oldPrefixLen = m ? m[1].length : 0;
  const newPrefix = level === 0 ? '' : '#'.repeat(level) + ' ';
  const offsetInLine = Math.max(0, sel.head - line.from - oldPrefixLen);
  const nextCursor = line.from + newPrefix.length + offsetInLine;
  view.dispatch({
    changes: { from: line.from, to: line.from + oldPrefixLen, insert: newPrefix },
    selection: { anchor: nextCursor, head: nextCursor },
  });
  return true;
}

function toggleLinePrefix(view: EditorView, prefix: string): boolean {
  if (view.state.readOnly) return false;
  const sel = view.state.selection.main;
  const line = view.state.doc.lineAt(sel.head);
  const indentMatch = /^(\s*)/.exec(line.text);
  const indent = indentMatch ? indentMatch[1] : '';
  const rest = line.text.slice(indent.length);
  const isOrderedToggle = prefix === '1. ';
  const orderedMatch = isOrderedToggle ? /^(\d+\. )/.exec(rest) : null;
  if (rest.startsWith(prefix) || orderedMatch) {
    const removeLen = orderedMatch ? orderedMatch[1].length : prefix.length;
    const nextCursor = Math.max(line.from + indent.length, sel.head - removeLen);
    view.dispatch({
      changes: { from: line.from + indent.length, to: line.from + indent.length + removeLen, insert: '' },
      selection: { anchor: nextCursor, head: nextCursor },
    });
    return true;
  }
  const existing = /^(- \[[ xX]\] |[-*+] |\d+\. |> )/.exec(rest);
  const replaceLen = existing ? existing[1].length : 0;
  const delta = prefix.length - replaceLen;
  const nextCursor = Math.max(line.from + indent.length + prefix.length, sel.head + delta);
  view.dispatch({
    changes: { from: line.from + indent.length, to: line.from + indent.length + replaceLen, insert: prefix },
    selection: { anchor: nextCursor, head: nextCursor },
  });
  return true;
}

function insertBlockTemplate(view: EditorView, snippet: string): boolean {
  if (view.state.readOnly) return false;
  const sel = view.state.selection.main;
  const line = view.state.doc.lineAt(sel.from);
  const needLeadingNl = line.text.trim().length > 0 ? '\n\n' : '';
  const afterText = view.state.sliceDoc(sel.to, Math.min(view.state.doc.length, sel.to + 2));
  const needTrailingNl = afterText.startsWith('\n') ? '' : '\n';
  const textToInsert = needLeadingNl + snippet + needTrailingNl;
  const pos = sel.from + textToInsert.length;
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: textToInsert },
    selection: { anchor: pos, head: pos },
  });
  return true;
}

export const EditorPane = forwardRef<EditorHandle, EditorPaneProps>(
  ({ docId, text, readOnly, dark, editorSize, codeFont, showLineNumbers, onToggleLineNumbers, onChange, onScrollLine, onInsertImage, onPasteOrDropImages }, ref) => {
    const hostRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const stateCacheRef = useRef<Map<string, EditorState>>(new Map());
    const currentIdRef = useRef<string | null>(null);
    const suppressChangeRef = useRef(false);
    const suppressUntilRef = useRef(0);
    const activeHeadingRef = useRef(0);
    const toolbarRef = useRef<HTMLDivElement>(null);

    const [activeHeadingLevel, setActiveHeadingLevel] = useState(0);
    const [openMenu, setOpenMenu] = useState<'heading' | 'list' | 'insert' | null>(null);

    const themeComp = useRef(new Compartment());
    const readOnlyComp = useRef(new Compartment());
    const gutterComp = useRef(new Compartment());

    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onScrollLineRef = useRef(onScrollLine);
    onScrollLineRef.current = onScrollLine;
    const onPasteOrDropRef = useRef(onPasteOrDropImages);
    onPasteOrDropRef.current = onPasteOrDropImages;

    const buildTheme = (isDark: boolean, size: number, font: string) =>
      EditorView.theme(
        {
          '&': {
            color: 'var(--md-ink)',
            backgroundColor: 'var(--md-bg)',
            fontSize: `${size}px`,
            height: '100%',
          },
          '.cm-content': {
            fontFamily: font,
            caretColor: 'var(--md-accent)',
          },
          '.cm-gutters': {
            backgroundColor: 'var(--md-bg)',
            color: 'color-mix(in srgb, var(--md-muted) 65%, transparent)',
            borderRight: '1px solid color-mix(in srgb, var(--md-line) 60%, transparent)',
            paddingRight: '6px',
            userSelect: 'none',
          },
          '.cm-activeLineGutter': {
            backgroundColor: 'transparent',
            color: 'var(--md-accent)',
            fontWeight: '600',
          },
          '.cm-activeLine': {
            backgroundColor: 'color-mix(in srgb, var(--md-tint) 42%, transparent)',
          },
          '.cm-selectionBackground, ::selection': {
            backgroundColor: 'var(--md-tint) !important',
          },
          '.cm-cursor': {
            borderLeftColor: 'var(--md-accent)',
            borderLeftWidth: '2px',
          },
        },
        { dark: isDark }
      );

    const createExtensions = () => [
      history(),
      drawSelection(),
      highlightActiveLine(),
      bracketMatching(),
      markdown(),
      syntaxHighlighting(markdownHighlightStyle),
      gutterComp.current.of(showLineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []),
      EditorView.lineWrapping,
      keymap.of([
        { key: 'Mod-b', run: (v) => wrapOrToggle(v, '**', '**', '加粗文字') },
        { key: 'Mod-i', run: (v) => wrapOrToggle(v, '*', '*', '斜体文字') },
        { key: 'Mod-k', run: insertLink },
        { key: 'Mod-`', run: (v) => wrapOrToggle(v, '`', '`', 'code') },
        { key: 'Mod-Shift-k', run: (v) => wrapOrToggle(v, '```\n', '\n```', '代码') },
        { key: 'Mod-Shift-x', run: (v) => wrapOrToggle(v, '~~', '~~', '删除线') },
        indentWithTab,
        ...defaultKeymap,
        ...historyKeymap,
      ]),
      readOnlyComp.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
      themeComp.current.of(buildTheme(dark, editorSize, codeFont)),
      EditorView.domEventHandlers({
        paste(event, view) {
          const imgFiles = [...(event.clipboardData?.items || [])]
            .filter((i) => i.type.startsWith('image/'))
            .map((i) => i.getAsFile())
            .filter(Boolean) as File[];
          if (imgFiles.length) {
            event.preventDefault();
            onPasteOrDropRef.current(imgFiles);
            return true;
          }
          const sel = view.state.selection.main;
          if (!sel.empty) {
            let clip = event.clipboardData?.getData('text/plain')?.trim() || '';
            if (/^(https?:\/\/|www\.)\S+$/i.test(clip)) {
              if (/^www\./i.test(clip)) clip = 'https://' + clip;
              event.preventDefault();
              view.dispatch({
                changes: [
                  { from: sel.from, insert: '[' },
                  { from: sel.to, insert: `](${clip})` },
                ],
                scrollIntoView: true,
              });
              return true;
            }
          }
          return false;
        },
        drop(event) {
          const imgFiles = [...(event.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/'));
          if (imgFiles.length) {
            event.preventDefault();
            onPasteOrDropRef.current(imgFiles);
            return true;
          }
          return false;
        },
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !suppressChangeRef.current) {
          onChangeRef.current(update.state.doc.toString());
        }
        if (update.selectionSet || update.docChanged) {
          const line = update.state.doc.lineAt(update.state.selection.main.head);
          const m = /^(#{1,4})(?:\s|$)/.exec(line.text);
          const lvl = m ? m[1].length : 0;
          if (lvl !== activeHeadingRef.current) {
            activeHeadingRef.current = lvl;
            setActiveHeadingLevel(lvl);
          }
        }
      }),
    ];

    useEffect(() => {
      if (!openMenu) return;
      const onDown = (e: MouseEvent) => {
        if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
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

    useEffect(() => {
      if (!hostRef.current) return;
      const view = new EditorView({
        parent: hostRef.current,
        state: EditorState.create({ doc: text, extensions: createExtensions() }),
      });
      viewRef.current = view;
      currentIdRef.current = docId;

      const onScroll = () => {
        if (performance.now() < suppressUntilRef.current || !onScrollLineRef.current) return;
        const top = Math.max(0, view.scrollDOM.scrollTop - view.documentPadding.top);
        const block = view.lineBlockAtHeight(top);
        const line = view.state.doc.lineAt(block.from).number;
        const frac = Math.max(0, Math.min(0.99, (top - block.top) / Math.max(1, block.height)));
        onScrollLineRef.current(line + frac);
      };
      view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });

      return () => {
        view.scrollDOM.removeEventListener('scroll', onScroll);
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Switch document state cleanly while preserving per-tab undo history
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      if (currentIdRef.current !== docId) {
        if (currentIdRef.current) {
          stateCacheRef.current.set(currentIdRef.current, view.state);
        }
        const cached = stateCacheRef.current.get(docId);
        suppressChangeRef.current = true;
        if (cached && cached.doc.toString() === text) {
          view.setState(cached);
          view.dispatch({
            effects: [
              themeComp.current.reconfigure(buildTheme(dark, editorSize, codeFont)),
              gutterComp.current.reconfigure(showLineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []),
              readOnlyComp.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
            ],
          });
        } else {
          view.setState(EditorState.create({ doc: text, extensions: createExtensions() }));
        }
        currentIdRef.current = docId;
        suppressChangeRef.current = false;
      } else if (view.state.doc.toString() !== text) {
        suppressChangeRef.current = true;
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
          annotations: Transaction.addToHistory.of(false),
        });
        suppressChangeRef.current = false;
      }
      const lvl = getActiveHeadingLevel(view);
      if (lvl !== activeHeadingRef.current) {
        activeHeadingRef.current = lvl;
        setActiveHeadingLevel(lvl);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [docId, text]);

    // Update theme/font/size dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({ effects: themeComp.current.reconfigure(buildTheme(dark, editorSize, codeFont)) });
    }, [dark, editorSize, codeFont]);

    // Update lineNumbers dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: gutterComp.current.reconfigure(showLineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []),
      });
    }, [showLineNumbers]);

    // Update readOnly dynamically
    useEffect(() => {
      if (readOnly) setOpenMenu(null);
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: readOnlyComp.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
      });
    }, [readOnly]);

    useImperativeHandle(ref, () => ({
      insert(before, after = '', placeholder = '') {
        const view = viewRef.current;
        if (!view || view.state.readOnly) return;
        if (before === '[' && after === '](https://example.com)') {
          insertLink(view);
        } else if (
          (before === after && ['**', '*', '`', '~~'].includes(before)) ||
          (before === '```\n' && after === '\n```')
        ) {
          wrapOrToggle(view, before, after, placeholder);
        } else {
          const sel = view.state.selection.main;
          const content = view.state.sliceDoc(sel.from, sel.to) || placeholder;
          view.dispatch({
            changes: { from: sel.from, to: sel.to, insert: before + content + after },
            selection: { anchor: sel.from + before.length, head: sel.from + before.length + content.length },
          });
        }
        view.focus();
      },
      replaceSelection(str) {
        const view = viewRef.current;
        if (!view || view.state.readOnly) return;
        const sel = view.state.selection.main;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: str },
          selection: { anchor: sel.from + str.length },
        });
        view.focus();
      },
      replaceLine(lineNum, nextLine) {
        const view = viewRef.current;
        if (!view || view.state.readOnly) return;
        const safe = Math.max(1, Math.min(lineNum, view.state.doc.lines));
        const info = view.state.doc.line(safe);
        view.dispatch({
          changes: { from: info.from, to: info.to, insert: nextLine },
        });
      },
      goLine(line) {
        const view = viewRef.current;
        if (!view) return;
        const safe = Math.max(1, Math.min(line, view.state.doc.lines));
        const info = view.state.doc.line(safe);
        view.dispatch({
          selection: { anchor: info.from },
          effects: EditorView.scrollIntoView(info.from, { y: 'start' }),
        });
      },
      getSourceLineAtTop() {
        const view = viewRef.current;
        if (!view) return 1;
        const top = Math.max(0, view.scrollDOM.scrollTop - view.documentPadding.top);
        const block = view.lineBlockAtHeight(top);
        const line = view.state.doc.lineAt(block.from).number;
        return line + Math.max(0, Math.min(0.99, (top - block.top) / Math.max(1, block.height)));
      },
      scrollToSourceLine(targetLine) {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(view.state.doc.lines, Math.floor(targetLine)));
        const frac = Math.max(0, targetLine - Math.floor(targetLine));
        const info = view.state.doc.line(clamped);
        const block = view.lineBlockAt(info.from);
        suppressUntilRef.current = performance.now() + 140;
        view.scrollDOM.scrollTop = view.documentPadding.top + block.top + frac * block.height;
      },
      forgetDoc(id) {
        stateCacheRef.current.delete(id);
      },
      focus() {
        viewRef.current?.focus();
      },
    }));

    const runAndFocus = (fn: (view: EditorView) => void) => {
      const view = viewRef.current;
      if (!view || readOnly) return;
      fn(view);
      setOpenMenu(null);
      view.focus();
    };

    const headingLabel = activeHeadingLevel === 0 ? '正文' : `标题 ${activeHeadingLevel}`;
    const pillClass =
      'inline-flex items-center rounded-full border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
    const inlineBtnClass =
      'inline-flex items-center justify-center w-[27px] h-[26px] rounded-full text-[var(--md-secondary)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors disabled:opacity-35 disabled:pointer-events-none';

    const headingOptions: { level: 0 | 1 | 2 | 3 | 4; label: string; tag: string; sizeCls: string }[] = [
      { level: 0, label: '正文', tag: 'P', sizeCls: 'text-[12.5px] font-normal' },
      { level: 1, label: '一级标题', tag: 'H1', sizeCls: 'text-[14.5px] font-bold' },
      { level: 2, label: '二级标题', tag: 'H2', sizeCls: 'text-[13.5px] font-semibold' },
      { level: 3, label: '三级标题', tag: 'H3', sizeCls: 'text-[12.5px] font-semibold' },
      { level: 4, label: '四级标题', tag: 'H4', sizeCls: 'text-[12px] font-medium' },
    ];

    return (
      <section className="pane-contain flex flex-col h-full min-w-0 bg-[var(--md-bg)]">
        {/* Floating pill-group formatting bar */}
        <div className="min-h-[42px] py-1.5 shrink-0 px-4 flex items-center justify-between gap-2 bg-[var(--md-bg)] select-none relative z-20">
          <div className="flex items-center">
            <button
              type="button"
              onClick={onToggleLineNumbers}
              title={showLineNumbers ? '隐藏行号' : '显示行号'}
              className={`inline-flex items-center gap-1 px-2.5 h-[28px] rounded-full border text-[11.5px] cursor-pointer transition-colors ${
                showLineNumbers
                  ? 'border-transparent bg-[var(--md-tint)] text-[var(--md-accent)] font-medium'
                  : 'border-[var(--md-line)] bg-[var(--md-elevated)] text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)]'
              }`}
            >
              <Hash className="w-3 h-3" />
              <span>行号</span>
            </button>
          </div>

          <div ref={toolbarRef} className="flex items-center gap-1.5 flex-wrap">
            {/* 1. Heading dropdown pill */}
            <div className="relative">
              <button
                type="button"
                disabled={readOnly}
                onClick={() => setOpenMenu((m) => (m === 'heading' ? null : 'heading'))}
                title="切换当前行标题级别"
                aria-label="标题级别"
                aria-expanded={openMenu === 'heading'}
                className={`${pillClass} h-[28px] px-2.5 gap-1 text-[12px] font-medium text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors disabled:opacity-35 disabled:pointer-events-none`}
              >
                <span>{headingLabel}</span>
                <ChevronDown className="w-3 h-3 text-[var(--md-muted)]" />
              </button>
              {openMenu === 'heading' && (
                <div
                  role="menu"
                  style={{ boxShadow: 'var(--md-shadow)' }}
                  className="animate-pop absolute right-0 top-[calc(100%+5px)] z-30 w-[164px] rounded-[11px] border border-[var(--md-line)] bg-[var(--md-elevated)] p-1 text-[12px]"
                >
                  {headingOptions.map((opt) => {
                    const active = activeHeadingLevel === opt.level;
                    return (
                      <button
                        key={opt.level}
                        type="button"
                        role="menuitem"
                        onClick={() => runAndFocus((v) => setHeadingLevel(v, opt.level))}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[7px] cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--md-tint)] text-[var(--md-accent)]'
                            : 'text-[var(--md-ink)] hover:bg-[var(--md-hover)]'
                        }`}
                      >
                        <span className={opt.sizeCls}>{opt.label}</span>
                        <span className="flex items-center gap-1.5 font-mono text-[10.5px] text-[var(--md-muted)]">
                          <span>{opt.tag}</span>
                          {active && <Check className="w-3 h-3 text-[var(--md-accent)]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Inline formatting pill (B / I / S / Code) */}
            <div className={`${pillClass} h-[28px] px-0.5`}>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => runAndFocus((v) => wrapOrToggle(v, '**', '**', '加粗文字'))}
                title={`加粗 (${shortcutLabel('Mod+B')})`}
                aria-label="加粗"
                className={inlineBtnClass}
              >
                <Bold className="w-[13px] h-[13px]" />
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => runAndFocus((v) => wrapOrToggle(v, '*', '*', '斜体文字'))}
                title={`斜体 (${shortcutLabel('Mod+I')})`}
                aria-label="斜体"
                className={inlineBtnClass}
              >
                <Italic className="w-[13px] h-[13px]" />
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => runAndFocus((v) => wrapOrToggle(v, '~~', '~~', '删除线'))}
                title={`删除线 (${shortcutLabel('Mod+Shift+X')})`}
                aria-label="删除线"
                className={inlineBtnClass}
              >
                <Strikethrough className="w-[13px] h-[13px]" />
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => runAndFocus((v) => wrapOrToggle(v, '`', '`', 'code'))}
                title={`行内代码 (${shortcutLabel('Mod+`')})`}
                aria-label="行内代码"
                className={inlineBtnClass}
              >
                <Code className="w-[13px] h-[13px]" />
              </button>
            </div>

            {/* 3. Link single pill */}
            <div className={`${pillClass} h-[28px]`}>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => runAndFocus((v) => insertLink(v))}
                title={`链接 (${shortcutLabel('Mod+K')})`}
                aria-label="插入链接"
                className="inline-flex items-center justify-center w-[28px] h-[26px] rounded-full text-[var(--md-secondary)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors disabled:opacity-35 disabled:pointer-events-none"
              >
                <Link2 className="w-[13.5px] h-[13.5px]" />
              </button>
            </div>

            {/* 4. List dropdown pill */}
            <div className="relative">
              <button
                type="button"
                disabled={readOnly}
                onClick={() => setOpenMenu((m) => (m === 'list' ? null : 'list'))}
                title="切换列表格式"
                aria-label="列表"
                aria-expanded={openMenu === 'list'}
                className={`${pillClass} h-[28px] px-2 gap-1 text-[var(--md-secondary)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors disabled:opacity-35 disabled:pointer-events-none`}
              >
                <List className="w-[13.5px] h-[13.5px]" />
                <ChevronDown className="w-3 h-3 text-[var(--md-muted)]" />
              </button>
              {openMenu === 'list' && (
                <div
                  role="menu"
                  style={{ boxShadow: 'var(--md-shadow)' }}
                  className="animate-pop absolute right-0 top-[calc(100%+5px)] z-30 w-[144px] rounded-[11px] border border-[var(--md-line)] bg-[var(--md-elevated)] p-1 text-[12px]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAndFocus((v) => toggleLinePrefix(v, '- '))}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors text-left"
                  >
                    <List className="w-3.5 h-3.5 text-[var(--md-muted)]" />
                    <span>无序列表</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAndFocus((v) => toggleLinePrefix(v, '1. '))}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors text-left"
                  >
                    <ListOrdered className="w-3.5 h-3.5 text-[var(--md-muted)]" />
                    <span>有序列表</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAndFocus((v) => toggleLinePrefix(v, '- [ ] '))}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors text-left"
                  >
                    <ListChecks className="w-3.5 h-3.5 text-[var(--md-muted)]" />
                    <span>任务列表</span>
                  </button>
                </div>
              )}
            </div>

            {/* 5. Insert dropdown pill (+) */}
            <div className="relative">
              <button
                type="button"
                disabled={readOnly}
                onClick={() => setOpenMenu((m) => (m === 'insert' ? null : 'insert'))}
                title="插入表格、引用、代码块或图片"
                aria-label="插入内容"
                aria-expanded={openMenu === 'insert'}
                className={`${pillClass} h-[28px] px-2 gap-1 text-[var(--md-secondary)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors disabled:opacity-35 disabled:pointer-events-none`}
              >
                <Plus className="w-[14px] h-[14px]" />
                <ChevronDown className="w-3 h-3 text-[var(--md-muted)]" />
              </button>
              {openMenu === 'insert' && (
                <div
                  role="menu"
                  style={{ boxShadow: 'var(--md-shadow)' }}
                  className="animate-pop absolute right-0 top-[calc(100%+5px)] z-30 w-[160px] rounded-[11px] border border-[var(--md-line)] bg-[var(--md-elevated)] p-1 text-[12px]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() =>
                      runAndFocus((v) =>
                        insertBlockTemplate(v, '| 列 1 | 列 2 | 列 3 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |')
                      )
                    }
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors text-left"
                  >
                    <Table2 className="w-3.5 h-3.5 text-[var(--md-muted)]" />
                    <span>表格</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAndFocus((v) => toggleLinePrefix(v, '> '))}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors text-left"
                  >
                    <Quote className="w-3.5 h-3.5 text-[var(--md-muted)]" />
                    <span>引用块</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAndFocus((v) => wrapOrToggle(v, '```\n', '\n```', '代码'))}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[7px] text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors text-left"
                  >
                    <span className="flex items-center gap-2">
                      <SquareCode className="w-3.5 h-3.5 text-[var(--md-muted)]" />
                      <span>代码块</span>
                    </span>
                    <span className="font-mono text-[10px] text-[var(--md-muted)]">{shortcutLabel('Mod+Shift+K')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      onInsertImage();
                      viewRef.current?.focus();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors text-left"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[var(--md-muted)]" />
                    <span>插入图片</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAndFocus((v) => insertBlockTemplate(v, '---'))}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors text-left"
                  >
                    <Minus className="w-3.5 h-3.5 text-[var(--md-muted)]" />
                    <span>分割线</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* CodeMirror host */}
        <div ref={hostRef} className="flex-1 min-h-0 overflow-hidden" />
      </section>
    );
  }
);

EditorPane.displayName = 'EditorPane';
