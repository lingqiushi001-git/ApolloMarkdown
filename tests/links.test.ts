import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { resolveDocumentLink } = require('../desktop/links.cjs');

describe('desktop/links.cjs resolveDocumentLink', () => {
  it('resolves POSIX relative markdown links', () => {
    expect(resolveDocumentLink('/docs/notes/intro.md', './guide.md', { windows: false })).toBe(
      '/docs/notes/guide.md'
    );
    expect(resolveDocumentLink('/docs/notes/intro.md', '../readme.markdown#top', { windows: false })).toBe(
      '/docs/readme.markdown'
    );
  });

  it('resolves Windows relative markdown links', () => {
    expect(resolveDocumentLink('C:\\Docs\\notes\\intro.md', './sub/next.md', { windows: true })).toBe(
      'C:\\Docs\\notes\\sub\\next.md'
    );
  });

  it('rejects non-file URLs and non-markdown targets', () => {
    expect(() => resolveDocumentLink('/docs/a.md', 'https://example.com/a.md', { windows: false })).toThrow();
    expect(() => resolveDocumentLink('/docs/a.md', './script.sh', { windows: false })).toThrow();
    expect(() => resolveDocumentLink('relative.md', './b.md', { windows: false })).toThrow();
  });
});
