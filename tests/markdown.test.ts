import { describe, expect, it } from 'vitest';
import {
  extractHeadingsFast,
  parseFrontMatter,
  parseMarkdownBlocks,
  stripFrontMatter,
  toggleTaskCheckboxInMarkdown,
} from '../src/lib/markdown';
import { isMacPlatform, shortcutLabel } from '../src/lib/platform';

describe('src/lib/markdown', () => {
  it('parses blocks with accurate 1-based line ranges and heading ids', () => {
    const md = '# Title\n\nParagraph line\n\n## Sub\n\n- item';
    const { blocks, headings } = parseMarkdownBlocks(md);

    expect(headings).toEqual([
      { id: 'heading-0', text: 'Title', level: 1, line: 1 },
      { id: 'heading-1', text: 'Sub', level: 2, line: 5 },
    ]);
    expect(extractHeadingsFast(md)).toEqual(headings);
    expect(blocks.length).toBe(4);
    expect(blocks[0].line).toBe(1);
    expect(blocks[2].line).toBe(5);
  });

  it('toggles N-th task checkbox while skipping fenced code blocks', () => {
    const md = [
      '```md',
      '- [ ] inside fence',
      '```',
      '',
      '- [ ] real first',
      '- [x] real second',
    ].join('\n');

    const toggled0 = toggleTaskCheckboxInMarkdown(md, 0);
    expect(toggled0).toContain('- [ ] inside fence');
    expect(toggled0).toContain('- [x] real first');
    expect(toggled0).toContain('- [x] real second');

    const toggled1 = toggleTaskCheckboxInMarkdown(toggled0, 1);
    expect(toggled1).toContain('- [ ] real second');
  });

  it('respects fence length and info strings when toggling task checkboxes', () => {
    const md = [
      '````md',
      '- [ ] inside 4-tick fence',
      '```',
      '- [ ] still inside 4-tick fence',
      '```ts',
      '- [ ] still inside after info string',
      '````',
      '- [ ] outside target',
    ].join('\n');

    const toggled = toggleTaskCheckboxInMarkdown(md, 0);
    expect(toggled).toContain('- [ ] inside 4-tick fence');
    expect(toggled).toContain('- [ ] still inside 4-tick fence');
    expect(toggled).toContain('- [ ] still inside after info string');
    expect(toggled).toContain('- [x] outside target');
  });

  it('parses and strips valid YAML front matter while ignoring invalid blocks', () => {
    const crlfWithBom =
      '\uFEFF---\r\ntitle: "Audit Report"\r\ndate: 2026-12-13\r\ntags: [md, \'electron\']\r\nauthors:\r\n  - "Alice"\r\n  - Bob\r\n---\r\n# Intro\r\nBody';

    expect(parseFrontMatter(crlfWithBom)).toEqual({
      title: 'Audit Report',
      date: '2026-12-13',
      tags: ['md', 'electron'],
      authors: ['Alice', 'Bob'],
    });
    expect(stripFrontMatter(crlfWithBom)).toBe('# Intro\nBody');

    const tightClose = '---\ntitle: Tight\n---tight\n# Heading';
    expect(parseFrontMatter(tightClose)).toBeNull();
    expect(stripFrontMatter(tightClose)).toBe(tightClose);

    const horizontalRules = '---\nJust text without keys\n\n---\n# Heading';
    expect(parseFrontMatter(horizontalRules)).toBeNull();
    expect(stripFrontMatter(horizontalRules)).toBe(horizontalRules);
  });

  it('preserves 1-based raw document line numbers for headings after front matter', () => {
    const md = [
      '---',
      'title: Doc',
      'status: draft',
      '---',
      '# Heading on Line 5',
      '',
      '## Sub on Line 7',
    ].join('\n');

    expect(extractHeadingsFast(md)).toEqual([
      { id: 'heading-0', text: 'Heading on Line 5', level: 1, line: 5 },
      { id: 'heading-1', text: 'Sub on Line 7', level: 2, line: 7 },
    ]);

    const body = stripFrontMatter(md);
    const { blocks } = parseMarkdownBlocks(body, 4);
    expect(blocks[0].line).toBe(5);
    expect(blocks[1].line).toBe(7);
  });

  it('tokenizes inline [[WikiLink]] syntax with and without display aliases', () => {
    const md = 'See [[TargetDoc]] and [[Other Doc|Custom Alias]] and ignore [[   ]].';
    const { blocks } = parseMarkdownBlocks(md);
    const para = blocks[0].token as { tokens?: Array<{ type: string; target?: string; display?: string }> };
    const wikiTokens = (para.tokens || []).filter((t) => t.type === 'wikiLink');

    expect(wikiTokens).toEqual([
      expect.objectContaining({ type: 'wikiLink', target: 'TargetDoc', display: 'TargetDoc' }),
      expect.objectContaining({ type: 'wikiLink', target: 'Other Doc', display: 'Custom Alias' }),
    ]);
  });

  it('handles CRLF fences, blockquote tasks, and zero-indent YAML lists safely', () => {
    const crlf = [
      '---',
      'title: CRLF Doc',
      'tags:',
      '- alpha',
      '- beta',
      '---',
      '```md',
      '- [ ] inside fence',
      '```',
      '> - [ ] quoted task',
      '- [ ] real task',
    ].join('\r\n');

    expect(parseFrontMatter(crlf)).toEqual({
      title: 'CRLF Doc',
      tags: ['alpha', 'beta'],
    });

    const toggledQuoted = toggleTaskCheckboxInMarkdown(crlf, 0);
    expect(toggledQuoted).toContain('> - [x] quoted task\r\n');
    expect(toggledQuoted).toContain('- [ ] inside fence\r\n');

    const toggledReal = toggleTaskCheckboxInMarkdown(crlf, 1);
    expect(toggledReal).toContain('- [x] real task');
    expect(toggledReal).toContain('\r\n');
  });
});

describe('src/lib/platform', () => {
  it('formats platform-specific shortcut labels cleanly', () => {
    expect(isMacPlatform('darwin')).toBe(true);
    expect(isMacPlatform('win32')).toBe(false);

    expect(shortcutLabel('Mod+N', 'darwin')).toBe('⌘N');
    expect(shortcutLabel('Mod+Shift+O', 'darwin')).toBe('⌘⇧O');
    expect(shortcutLabel('Mod+Alt+Z', 'darwin')).toBe('⌥⌘Z');

    expect(shortcutLabel('Mod+N', 'win32')).toBe('Ctrl+N');
    expect(shortcutLabel('Mod+Shift+O', 'win32')).toBe('Ctrl+Shift+O');
    expect(shortcutLabel('Mod+Alt+Z', 'win32')).toBe('Ctrl+Alt+Z');
  });
});
