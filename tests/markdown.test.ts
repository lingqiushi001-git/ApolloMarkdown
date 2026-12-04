import { describe, expect, it } from 'vitest';
import { extractHeadingsFast, parseMarkdownBlocks, toggleTaskCheckboxInMarkdown } from '../src/lib/markdown';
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
