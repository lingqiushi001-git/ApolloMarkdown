import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView, keymap, highlightActiveLine, drawSelection, lineNumbers, highlightActiveLineGutter } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { syntaxHighlighting, HighlightStyle, bracketMatching } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { Bold, Code, Hash, Heading2, Image as ImageIcon, Italic, Link, List, Strikethrough } from 'lucide-react';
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

export const EditorPane = forwardRef<EditorHandle, EditorPaneProps>(
  ({ docId, text, readOnly, dark, editorSize, codeFont, showLineNumbers, onToggleLineNumbers, onChange, onScrollLine, onInsertImage, onPasteOrDropImages }, ref) => {
    const hostRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const stateCacheRef = useRef<Map<string, EditorState>>(new Map());
    const currentIdRef = useRef<string | null>(null);
    const suppressChangeRef = useRef(false);
    const suppressScrollRef = useRef(false);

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
      }),
    ];

    useEffect(() => {
      if (!hostRef.current) return;
      const view = new EditorView({
        parent: hostRef.current,
        state: EditorState.create({ doc: text, extensions: createExtensions() }),
      });
      viewRef.current = view;
      currentIdRef.current = docId;

      const onScroll = () => {
        if (suppressScrollRef.current || !onScrollLineRef.current) return;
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
        } else {
          view.setState(EditorState.create({ doc: text, extensions: createExtensions() }));
        }
        currentIdRef.current = docId;
        suppressChangeRef.current = false;
      } else if (view.state.doc.toString() !== text) {
        suppressChangeRef.current = true;
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
        suppressChangeRef.current = false;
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
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: readOnlyComp.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
      });
    }, [readOnly]);

    useImperativeHandle(ref, () => ({
      insert(before, after = '', placeholder = '') {
        const view = viewRef.current;
        if (!view) return;
        if (before === '[' && after === '](https://example.com)') {
          insertLink(view);
        } else if (before === after && ['**', '*', '`', '~~'].includes(before)) {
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
        suppressScrollRef.current = true;
        view.scrollDOM.scrollTop = view.documentPadding.top + block.top + frac * block.height;
        requestAnimationFrame(() => {
          suppressScrollRef.current = false;
        });
      },
      forgetDoc(id) {
        stateCacheRef.current.delete(id);
      },
      focus() {
        viewRef.current?.focus();
      },
    }));

    const toolbarItems = [
      { label: '标题', icon: Heading2, run: () => viewRef.current && wrapOrToggle(viewRef.current, '## ', '', '标题') },
      { label: `加粗 (${shortcutLabel('Mod+B')})`, icon: Bold, run: () => viewRef.current && wrapOrToggle(viewRef.current, '**', '**', '加粗文字') },
      { label: `斜体 (${shortcutLabel('Mod+I')})`, icon: Italic, run: () => viewRef.current && wrapOrToggle(viewRef.current, '*', '*', '斜体文字') },
      { label: '删除线', icon: Strikethrough, run: () => viewRef.current && wrapOrToggle(viewRef.current, '~~', '~~', '删除线') },
      { label: '列表', icon: List, run: () => viewRef.current && wrapOrToggle(viewRef.current, '- ', '', '列表项') },
      { label: `链接 (${shortcutLabel('Mod+K')})`, icon: Link, run: () => viewRef.current && insertLink(viewRef.current) },
      { label: `代码块 (${shortcutLabel('Mod+Shift+K')})`, icon: Code, run: () => viewRef.current && wrapOrToggle(viewRef.current, '```\n', '\n```', '代码') },
      { label: '插入图片', icon: ImageIcon, run: onInsertImage },
    ];

    return (
      <section className="pane-contain flex flex-col h-full min-w-0 bg-[var(--md-bg)]">
        {/* Slim contextual formatting bar (only shown when editing) */}
        <div className="h-[36px] shrink-0 px-3.5 flex items-center justify-between border-b border-[var(--md-line)] bg-[var(--md-bg)] select-none">
          <div className="flex items-center gap-0.5">
            {toolbarItems.map(({ label, icon: Icon, run }) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  run();
                  viewRef.current?.focus();
                }}
                title={label}
                className="inline-flex items-center justify-center w-[26px] h-[25px] rounded-[5px] text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors"
              >
                <Icon className="w-[13.5px] h-[13.5px]" />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLineNumbers}
              title={showLineNumbers ? '隐藏行号' : '显示行号'}
              className={`inline-flex items-center gap-1 px-1.5 h-[25px] rounded-[5px] text-[11.5px] cursor-pointer transition-colors ${
                showLineNumbers
                  ? 'bg-[var(--md-tint)] text-[var(--md-accent)] font-medium'
                  : 'text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)]'
              }`}
            >
              <Hash className="w-3 h-3" />
              <span>行号</span>
            </button>
          </div>
        </div>

        {/* CodeMirror host */}
        <div ref={hostRef} className="flex-1 min-h-0 overflow-hidden" />
      </section>
    );
  }
);

EditorPane.displayName = 'EditorPane';
